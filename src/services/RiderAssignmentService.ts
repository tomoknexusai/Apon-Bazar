/**
 * Dynamic Nearest Rider & Logistics Resolution Service
 * Project: Apon Bazar (Ghorer Bazar BD)
 * 
 * Enforces:
 * 1. Dynamic database lookup from real registered users and logistics points (NO hardcoded riders).
 * 2. Strict eligibility filters (Active account, Available/Online status, Capacity limits, Vehicle compatibility).
 * 3. Exact road distance calculation via calculateRoadDistanceKm (Haversine + 1.28 road factor).
 * 4. Automatic nearest eligible selection.
 * 5. Clean empty state ("রাইডার পাওয়া যায়নি") when no eligible rider is available within service radius.
 * 6. Real-time recalculation on address/GPS change and pre-order verification.
 */

import {
  UserProfile,
  ServiceAddress,
  Order,
  SuperAdminDeliveryConfig,
  DeliveryMode,
  LogisticsAssignment,
  Warehouse,
  DealerPoint,
  CartItem,
  Product,
  DeliveryPricingCategory
} from '../types';
import { normalizeUserRole } from '../lib/rbac';
import { calculateRoadDistanceKm } from '../lib/deliveryWeightCalculator';
import {
  tryResolveZoneFromAddress,
  resolveStrictUserZone,
  canonicalizeZoneId,
  isSameZone,
  getZoneById,
  resolveValidatedCoordinatesForZone,
  DeliveryZone
} from './DeliveryZoneService';
import {
  getProductZoneDealer,
  resolveProductPrimaryZoneId
} from './DealerInventoryService';

export interface NearestRiderCandidate {
  riderId: string;
  riderName: string;
  riderPhone: string;
  riderVehicle: string;
  riderDistanceKm: number;
  riderLat?: number;
  riderLng?: number;
  activeOrdersCount: number;
  accountStatus: string;
  isAvailable: boolean;
  status: 'Available' | 'Busy' | 'Offline';
  matchedZoneId?: string;
  matchedZoneName?: string;
  matchedDivision?: string;
  matchedDistrict?: string;
  matchedUpazila?: string;
}

export interface RiderResolutionResult {
  found: boolean;
  rider: NearestRiderCandidate | null;
  message: string;
  searchedCount: number;
  eligibleCount: number;
  allEligibleRidersSorted: NearestRiderCandidate[];
}

export interface RiderResolutionOptions {
  totalWeightKg?: number;
  deliveryMode?: DeliveryMode;
  activeOrders?: Order[];
  maxCapacityPerRider?: number;
  deliveryConfig?: SuperAdminDeliveryConfig;
  forcedRiderRadiusKm?: number;
  targetZoneId?: string;
  excludeRiderIds?: string[];
}

export type ZoneRoutingOutcome =
  | 'SAME_ZONE_ASSIGNED'
  | 'OUT_OF_ZONE_APPROVAL_REQUIRED'
  | 'PENDING_NO_RIDER';

export interface ZoneOrderRoutingResult {
  routingOutcome: ZoneRoutingOutcome;
  deliveryCategory: DeliveryPricingCategory;
  customerZone: DeliveryZone | null;
  dealerZone: DeliveryZone | null;
  dealerVerified: boolean;
  dealerStockAvailable: boolean;
  stockCheckMessage: string;
  sameZoneRidersCount: number;
  sameZoneUnavailableReason?: string;
  candidateOutOfZoneRider: NearestRiderCandidate | null;
  allOutOfZoneCandidates: NearestRiderCandidate[];
  logistics: LogisticsAssignment;
}

/**
 * Checks vehicle compatibility based on delivery mode and weight
 */
export function isRiderVehicleCompatible(
  vehicleType: string | undefined,
  totalWeightKg: number = 0,
  deliveryMode: DeliveryMode = 'courier'
): boolean {
  const v = (vehicleType || '').toLowerCase();

  const isMotorcycle =
    v.includes('মোটরসাইকেল') ||
    v.includes('motorcycle') ||
    v.includes('bike') ||
    v.includes('বাইক') ||
    v.includes('scooter') ||
    v.includes('স্কুটার');

  if (deliveryMode === 'road_cargo' || totalWeightKg > 25) {
    const isHeavyVehicle =
      v.includes('van') ||
      v.includes('ভ্যান') ||
      v.includes('pickup') ||
      v.includes('পিকআপ') ||
      v.includes('truck') ||
      v.includes('ট্রাক') ||
      v.includes('cargo') ||
      v.includes('কাভার্ড');
    return isHeavyVehicle;
  }

  if (totalWeightKg > 5 && !isMotorcycle) {
    if (v.includes('bicycle') || v.includes('সাইকেল') || v.includes('বাইসাইকেল')) {
      return false;
    }
  }

  return true;
}

/**
 * Extracts GPS coordinates from a user profile or mandatory address
 */
export function getRiderCoordinates(rider: UserProfile): { lat?: number; lng?: number } {
  if (rider.latitude && rider.longitude && rider.latitude !== 0 && rider.longitude !== 0) {
    return { lat: rider.latitude, lng: rider.longitude };
  }
  if (
    rider.mandatoryAddress?.latitude &&
    rider.mandatoryAddress?.longitude &&
    rider.mandatoryAddress.latitude !== 0 &&
    rider.mandatoryAddress.longitude !== 0
  ) {
    return { lat: rider.mandatoryAddress.latitude, lng: rider.mandatoryAddress.longitude };
  }
  return { lat: undefined, lng: undefined };
}

/**
 * Dynamically resolves the nearest eligible delivery rider STRICTLY WITHIN the customer's Zone.
 * Zero cross-zone fallback: riders from other zones are NEVER eligible.
 */
export function resolveNearestRider(
  customerAddress: ServiceAddress | null | undefined,
  allUsers: UserProfile[],
  options?: RiderResolutionOptions
): RiderResolutionResult {
  const totalWeightKg = options?.totalWeightKg || 0;
  const deliveryMode = options?.deliveryMode || 'courier';
  const activeOrders = options?.activeOrders || [];
  const maxCapacity = options?.maxCapacityPerRider || 6;
  const config = options?.deliveryConfig;

  if (!customerAddress) {
    return {
      found: false,
      rider: null,
      message: 'গ্রাহকের ডেলিভারি ঠিকানা পাওয়া যায়নি।',
      searchedCount: 0,
      eligibleCount: 0,
      allEligibleRidersSorted: []
    };
  }

  // Strictly determine required targetZoneId
  const resolvedCustomerZone = tryResolveZoneFromAddress(customerAddress);
  const targetZoneId = canonicalizeZoneId(options?.targetZoneId) || resolvedCustomerZone?.zone_id;

  if (!targetZoneId) {
    return {
      found: false,
      rider: null,
      message: 'সঠিক ডেলিভারি জোন নির্ধারণ করা যায়নি।',
      searchedCount: 0,
      eligibleCount: 0,
      allEligibleRidersSorted: []
    };
  }

  const validCustomerCoords = resolveValidatedCoordinatesForZone(
    customerAddress.latitude,
    customerAddress.longitude,
    targetZoneId
  );
  const customerLat = validCustomerCoords.lat;
  const customerLng = validCustomerCoords.lng;

  // 1. Filter all users with delivery_rider role
  const allRiderProfiles = allUsers.filter((u) => {
    const hasRiderRole =
      normalizeUserRole(u.primaryRole) === 'delivery_rider' ||
      Boolean(u.roles && u.roles.some((r) => normalizeUserRole(r) === 'delivery_rider'));
    return hasRiderRole;
  });

  const searchedCount = allRiderProfiles.length;
  if (searchedCount === 0) {
    return {
      found: false,
      rider: null,
      message: 'রাইডার পাওয়া যায়নি',
      searchedCount: 0,
      eligibleCount: 0,
      allEligibleRidersSorted: []
    };
  }

  let maxAllowedRadiusKm = 35;
  if (config?.distanceRule?.enabled && config.distanceRule.maxDistanceKm) {
    maxAllowedRadiusKm = config.distanceRule.maxDistanceKm;
  }
  if (totalWeightKg > 10 && config?.localHeavyConfig?.enabled && config.localHeavyConfig.maxDistanceKm) {
    maxAllowedRadiusKm = Math.min(maxAllowedRadiusKm, config.localHeavyConfig.maxDistanceKm);
  }
  if (options?.forcedRiderRadiusKm) {
    maxAllowedRadiusKm = options.forcedRiderRadiusKm;
  }

  // 2. Filter eligible riders STRICTLY within targetZoneId
  const excludedSet = new Set(options?.excludeRiderIds || []);
  const eligibleCandidates: NearestRiderCandidate[] = [];

  for (const rider of allRiderProfiles) {
    if (excludedSet.has(rider.id)) {
      continue;
    }
    if (rider.accountStatus !== 'active') {
      continue;
    }

    if ((rider as any).isAvailable === false || (rider as any).isOnline === false) {
      continue;
    }

    // STRICT ZONE ISOLATION: Rider must belong to the EXACT SAME zone_id
    const riderZone = resolveStrictUserZone(rider);
    if (!riderZone || !isSameZone(riderZone.zone_id, targetZoneId)) {
      continue;
    }

    const riderVehicle = rider.vehicleType || rider.motorcycleModel || 'মোটরসাইকেল';
    if (!isRiderVehicleCompatible(riderVehicle, totalWeightKg, deliveryMode)) {
      continue;
    }

    const riderActiveOrders = activeOrders.filter((o) => {
      const isAssigned =
        o.assignedDeliveryRiderId === rider.id ||
        o.assignmentLock?.lockedRiderId === rider.id ||
        (o.logistics && o.logistics.riderId === rider.id);
      const isUncompleted =
        o.orderStatus !== 'delivered' &&
        o.orderStatus !== 'completed' &&
        o.orderStatus !== 'cancelled' &&
        o.orderStatus !== 'returned_to_dealer';
      return isAssigned && isUncompleted;
    });

    if (riderActiveOrders.length >= maxCapacity) {
      continue;
    }

    // Distance calculation within the same zone using zone-validated coordinates
    const rawCoords = getRiderCoordinates(rider);
    const coords = resolveValidatedCoordinatesForZone(rawCoords.lat, rawCoords.lng, riderZone);
    let distanceKm = 2.5;

    if (customerLat && customerLng && coords.lat && coords.lng) {
      const distCalc = calculateRoadDistanceKm(coords.lat, coords.lng, customerLat, customerLng);
      distanceKm = distCalc.distanceKm;
    }

    if (distanceKm > maxAllowedRadiusKm) {
      continue;
    }

    eligibleCandidates.push({
      riderId: rider.id,
      riderName: rider.fullName || rider.name || 'রাইডার',
      riderPhone: rider.mobileNumber || '',
      riderVehicle,
      riderDistanceKm: Number(distanceKm.toFixed(2)),
      riderLat: coords.lat,
      riderLng: coords.lng,
      activeOrdersCount: riderActiveOrders.length,
      accountStatus: rider.accountStatus,
      isAvailable: true,
      status: 'Available',
      matchedZoneId: riderZone.zone_id,
      matchedZoneName: riderZone.zone_name_bn,
      matchedDivision: rider.mandatoryAddress?.division || riderZone.division_name,
      matchedDistrict: rider.mandatoryAddress?.district || riderZone.district_name,
      matchedUpazila: rider.mandatoryAddress?.upazila || riderZone.upazila_name
    });
  }

  eligibleCandidates.sort((a, b) => a.riderDistanceKm - b.riderDistanceKm);

  if (eligibleCandidates.length === 0) {
    return {
      found: false,
      rider: null,
      message: 'এই জোনের জন্য বর্তমানে কোনো সক্রিয় রাইডার পাওয়া যায়নি।',
      searchedCount,
      eligibleCount: 0,
      allEligibleRidersSorted: []
    };
  }

  const nearest = eligibleCandidates[0];

  return {
    found: true,
    rider: nearest,
    message: `${nearest.riderName} (${nearest.riderDistanceKm} km দূরে)`,
    searchedCount,
    eligibleCount: eligibleCandidates.length,
    allEligibleRidersSorted: eligibleCandidates
  };
}

/**
 * Dynamically resolves complete logistics assignments STRICTLY WITHIN the Customer's Zone.
 * NEVER transfers or falls back to dealers, warehouses, operations officers, or riders of another Zone.
 */
export function resolveCompleteLogistics(
  customerAddress: ServiceAddress,
  allUsers: UserProfile[],
  warehouses: Warehouse[],
  dealerPoints: DealerPoint[],
  activeOrders: Order[],
  deliveryConfig?: SuperAdminDeliveryConfig,
  options?: {
    totalWeightKg?: number;
    deliveryMode?: DeliveryMode;
    targetZoneId?: string;
    cartItems?: CartItem[];
    products?: Product[];
  }
): LogisticsAssignment {
  const resolvedCustomerZone = tryResolveZoneFromAddress(customerAddress);
  const targetZoneId = canonicalizeZoneId(options?.targetZoneId) || resolvedCustomerZone?.zone_id;
  const validCustomerCoords = resolveValidatedCoordinatesForZone(
    customerAddress.latitude,
    customerAddress.longitude,
    targetZoneId || resolvedCustomerZone || customerAddress
  );
  const custLat = validCustomerCoords.lat;
  const custLng = validCustomerCoords.lng;

  // Check if the cart/product specifically references a dealer in targetZoneId (via dealerStocks or primary dealer)
  const firstProd = options?.cartItems?.[0]?.product ||
    (options?.cartItems?.[0]?.productId && options?.products?.find((p) => p.id === options.cartItems?.[0]?.productId)) ||
    undefined;
  const matchedZoneDealerStock = firstProd && targetZoneId ? getProductZoneDealer(firstProd, targetZoneId) : undefined;
  const preferredDealerId = matchedZoneDealerStock?.dealerId || firstProd?.dealer_id || firstProd?.vendorId;

  // 1. Resolve Active Dealer Point STRICTLY in targetZoneId
  const activeDealerPoints = dealerPoints.filter((dp) => {
    if (!dp.isActive) return false;
    if (!targetZoneId) return false;
    const dpZoneId =
      canonicalizeZoneId(dp.zoneId) ||
      tryResolveZoneFromAddress({ upazila: dp.upazila, district: dp.district, division: dp.division })?.zone_id;
    return isSameZone(dpZoneId, targetZoneId);
  });

  let closestDealerPoint: DealerPoint | null = null;
  let minDealerDistance = Infinity;

  if (preferredDealerId && activeDealerPoints.length > 0) {
    const exactPref = activeDealerPoints.find(
      (dp) => dp.dealerId === preferredDealerId || dp.id === preferredDealerId
    );
    if (exactPref) {
      const dpCoords = resolveValidatedCoordinatesForZone(exactPref.latitude, exactPref.longitude, targetZoneId);
      minDealerDistance = calculateRoadDistanceKm(dpCoords.lat, dpCoords.lng, custLat, custLng).distanceKm;
      closestDealerPoint = exactPref;
    }
  }

  if (!closestDealerPoint) {
    for (const dp of activeDealerPoints) {
      const dpCoords = resolveValidatedCoordinatesForZone(dp.latitude, dp.longitude, targetZoneId);
      const calc = calculateRoadDistanceKm(dpCoords.lat, dpCoords.lng, custLat, custLng);
      if (calc.distanceKm < minDealerDistance) {
        minDealerDistance = calc.distanceKm;
        closestDealerPoint = dp;
      }
    }
  }

  // Fallback to a registered seller/dealer user profile in that exact Zone if no DealerPoint entry matches
  const zoneDealerUser = !closestDealerPoint && targetZoneId
    ? allUsers.find((u) => {
        const isDealer =
          u.accountStatus === 'active' &&
          (normalizeUserRole(u.primaryRole) === 'seller' ||
            Boolean(u.roles && u.roles.some((r) => normalizeUserRole(r) === 'seller')));
        if (!isDealer) return false;
        const uZone = resolveStrictUserZone(u);
        return Boolean(uZone && isSameZone(uZone.zone_id, targetZoneId));
      })
    : undefined;

  const vendorId = closestDealerPoint?.id || matchedZoneDealerStock?.dealerId || zoneDealerUser?.id || '';
  const vendorShopName =
    closestDealerPoint?.tradeLicenseBusinessName ||
    closestDealerPoint?.name ||
    matchedZoneDealerStock?.tradeLicenseBusinessName ||
    zoneDealerUser?.tradeLicenseBusinessName ||
    zoneDealerUser?.shopName ||
    (resolvedCustomerZone ? `${resolvedCustomerZone.zone_name_bn} ডিলার পয়েন্ট` : 'ডিলার অনুপলব্ধ');
  const vendorAddress =
    closestDealerPoint?.address ||
    matchedZoneDealerStock?.address ||
    zoneDealerUser?.mandatoryAddress?.fullServiceAddress ||
    resolvedCustomerZone?.zone_point_address ||
    '';
  const vendorDistanceKm = minDealerDistance === Infinity ? 2.0 : Number(minDealerDistance.toFixed(1));
  const dealerId = closestDealerPoint?.id || matchedZoneDealerStock?.dealerId || zoneDealerUser?.id;
  const dealerName = closestDealerPoint?.contactPerson || matchedZoneDealerStock?.dealerOwnerName || zoneDealerUser?.fullName;
  const dealerShopName =
    closestDealerPoint?.tradeLicenseBusinessName ||
    closestDealerPoint?.name ||
    matchedZoneDealerStock?.tradeLicenseBusinessName ||
    zoneDealerUser?.tradeLicenseBusinessName ||
    zoneDealerUser?.shopName;

  // 2. Resolve Warehouse STRICTLY matching same zone or division (label accurately)
  let closestWarehouse: Warehouse | null = null;
  let minWarehouseDistance = Infinity;

  for (const wh of warehouses) {
    const whZone = tryResolveZoneFromAddress({ upazila: (wh as any).upazila, district: wh.district, division: wh.division });
    if (targetZoneId && whZone && isSameZone(whZone.zone_id, targetZoneId)) {
      closestWarehouse = wh;
      minWarehouseDistance = 2.5;
      break;
    }
  }

  const hubId = closestWarehouse?.id || (targetZoneId ? `hub-${targetZoneId}` : '');
  const hubCode = closestWarehouse?.code || (targetZoneId ? `ZN-${targetZoneId.toUpperCase()}` : '');
  const hubAddress = closestWarehouse?.name || (resolvedCustomerZone ? `${resolvedCustomerZone.zone_name_bn} অপারেশন হাব` : '');
  const hubDistanceKm = minWarehouseDistance === Infinity ? 3.0 : Number(minWarehouseDistance.toFixed(1));

  // 3. Resolve Upazila Admin / Operational Officer STRICTLY in targetZoneId (NO cross-zone [0] fallback)
  const matchedPartner = targetZoneId
    ? allUsers.find((u) => {
        if (u.accountStatus !== 'active') return false;
        const isPartner =
          normalizeUserRole(u.primaryRole) === 'upazila_admin' ||
          Boolean(u.roles && u.roles.some((r) => normalizeUserRole(r) === 'upazila_admin'));
        if (!isPartner) return false;
        const pZone = resolveStrictUserZone(u);
        return Boolean(pZone && isSameZone(pZone.zone_id, targetZoneId));
      })
    : undefined;

  const opPartnerId = matchedPartner?.id;
  const opPartnerName = matchedPartner?.fullName;

  // 4. Resolve Dynamic Nearest Eligible Delivery Rider STRICTLY in targetZoneId
  const riderResolution = resolveNearestRider(customerAddress, allUsers, {
    totalWeightKg: options?.totalWeightKg,
    deliveryMode: options?.deliveryMode,
    activeOrders,
    deliveryConfig,
    targetZoneId
  });

  if (riderResolution.found && riderResolution.rider) {
    const r = riderResolution.rider;
    return {
      vendorId,
      vendorShopName,
      vendorAddress,
      vendorDistanceKm,
      hubId,
      hubCode,
      hubAddress,
      hubDistanceKm,
      riderFound: true,
      riderId: r.riderId,
      riderName: r.riderName,
      riderPhone: r.riderPhone,
      riderVehicle: r.riderVehicle,
      riderDistanceKm: r.riderDistanceKm,
      riderLat: r.riderLat,
      riderLng: r.riderLng,
      riderStatus: 'Available',
      nearestRider: {
        id: r.riderId,
        name: r.riderName,
        phone: r.riderPhone,
        vehicle: r.riderVehicle,
        distanceKm: r.riderDistanceKm
      },
      opPartnerId,
      opPartnerName,
      dealerId,
      dealerName,
      dealerShopName,
      status: 'auto_assigned'
    };
  }

  return {
    vendorId,
    vendorShopName,
    vendorAddress,
    vendorDistanceKm,
    hubId,
    hubCode,
    hubAddress,
    hubDistanceKm,
    riderFound: false,
    riderId: undefined,
    riderName: 'রাইডার পাওয়া যায়নি',
    riderPhone: '',
    riderVehicle: '',
    riderDistanceKm: undefined,
    riderLat: undefined,
    riderLng: undefined,
    riderStatus: 'Unavailable',
    riderUnavailableReason: riderResolution.message || 'রাইডার পাওয়া যায়নি',
    opPartnerId,
    opPartnerName,
    dealerId,
    dealerName,
    dealerShopName,
    status: 'rider_not_found'
  };
}

/**
 * Searches for eligible active riders in neighboring / other zones ONLY as fallback
 * when NO eligible rider exists in the customer's zone.
 * Does NOT auto-confirm assignment; returns ranked candidates for Operational Officer approval.
 */
export function resolveOutOfZoneFallbackRider(
  customerAddress: ServiceAddress | null | undefined,
  allUsers: UserProfile[],
  excludeZoneId?: string | null,
  options?: RiderResolutionOptions
): RiderResolutionResult {
  const totalWeightKg = options?.totalWeightKg || 0;
  const deliveryMode = options?.deliveryMode || 'courier';
  const activeOrders = options?.activeOrders || [];
  const maxCapacity = options?.maxCapacityPerRider || 6;
  const excludedSet = new Set(options?.excludeRiderIds || []);

  if (!customerAddress) {
    return {
      found: false,
      rider: null,
      message: 'গ্রাহকের ডেলিভারি ঠিকানা পাওয়া যায়নি।',
      searchedCount: 0,
      eligibleCount: 0,
      allEligibleRidersSorted: []
    };
  }

  const normalizedExclude = canonicalizeZoneId(excludeZoneId);
  const customerLat = customerAddress.latitude;
  const customerLng = customerAddress.longitude;

  const allRiderProfiles = allUsers.filter((u) => {
    const hasRiderRole =
      normalizeUserRole(u.primaryRole) === 'delivery_rider' ||
      Boolean(u.roles && u.roles.some((r) => normalizeUserRole(r) === 'delivery_rider'));
    return hasRiderRole;
  });

  const candidates: NearestRiderCandidate[] = [];

  for (const rider of allRiderProfiles) {
    if (excludedSet.has(rider.id)) continue;
    if (rider.accountStatus !== 'active') continue;
    if ((rider as any).isAvailable === false || (rider as any).isOnline === false) continue;

    const riderZone = resolveStrictUserZone(rider);
    if (!riderZone) continue;

    // Only riders from OTHER zones qualify for out-of-zone fallback
    if (normalizedExclude && isSameZone(riderZone.zone_id, normalizedExclude)) {
      continue;
    }

    const riderVehicle = rider.vehicleType || rider.motorcycleModel || 'মোটরসাইকেল';
    if (!isRiderVehicleCompatible(riderVehicle, totalWeightKg, deliveryMode)) {
      continue;
    }

    const riderActiveOrders = activeOrders.filter((o) => {
      const isAssigned =
        o.assignedDeliveryRiderId === rider.id ||
        o.assignmentLock?.lockedRiderId === rider.id ||
        (o.logistics && o.logistics.riderId === rider.id);
      const isUncompleted =
        o.orderStatus !== 'delivered' &&
        o.orderStatus !== 'completed' &&
        o.orderStatus !== 'cancelled' &&
        o.orderStatus !== 'returned_to_dealer';
      return isAssigned && isUncompleted;
    });

    if (riderActiveOrders.length >= maxCapacity) continue;

    const coords = getRiderCoordinates(rider);
    let distanceKm = 15;

    if (
      customerLat !== undefined &&
      customerLng !== undefined &&
      customerLat !== 0 &&
      customerLng !== 0 &&
      coords.lat !== undefined &&
      coords.lng !== undefined &&
      coords.lat !== 0 &&
      coords.lng !== 0
    ) {
      distanceKm = calculateRoadDistanceKm(coords.lat, coords.lng, customerLat, customerLng).distanceKm;
    } else if (
      customerAddress.district &&
      riderZone.district_name &&
      customerAddress.district.trim() === riderZone.district_name.trim()
    ) {
      distanceKm = 8.5;
    } else if (
      customerAddress.division &&
      riderZone.division_name &&
      customerAddress.division.trim() === riderZone.division_name.trim()
    ) {
      distanceKm = 25;
    } else {
      distanceKm = 65;
    }

    candidates.push({
      riderId: rider.id,
      riderName: rider.fullName || rider.name || 'রাইডার',
      riderPhone: rider.mobileNumber || '',
      riderVehicle,
      riderDistanceKm: Number(distanceKm.toFixed(2)),
      riderLat: coords.lat,
      riderLng: coords.lng,
      activeOrdersCount: riderActiveOrders.length,
      accountStatus: rider.accountStatus,
      isAvailable: true,
      status: 'Available',
      matchedZoneId: riderZone.zone_id,
      matchedZoneName: riderZone.zone_name_bn,
      matchedDivision: rider.mandatoryAddress?.division || riderZone.division_name,
      matchedDistrict: rider.mandatoryAddress?.district || riderZone.district_name,
      matchedUpazila: rider.mandatoryAddress?.upazila || riderZone.upazila_name
    });
  }

  candidates.sort((a, b) => a.riderDistanceKm - b.riderDistanceKm);

  if (candidates.length === 0) {
    return {
      found: false,
      rider: null,
      message: 'আশেপাশের কোনো জোনেও বর্তমানে ফ্রি রাইডার পাওয়া যায়নি।',
      searchedCount: allRiderProfiles.length,
      eligibleCount: 0,
      allEligibleRidersSorted: []
    };
  }

  return {
    found: true,
    rider: candidates[0],
    message: `আউট-অব-জোন রাইডার পাওয়া গেছে: ${candidates[0].riderName} (${candidates[0].matchedZoneName}, ${candidates[0].riderDistanceKm} km)`,
    searchedCount: allRiderProfiles.length,
    eligibleCount: candidates.length,
    allEligibleRidersSorted: candidates
  };
}

/**
 * Complete Zone-Based Order Routing Orchestrator:
 * 1. Identifies customer's canonical delivery zone.
 * 2. Finds & verifies active same-zone Dealer + product availability.
 * 3. Searches same-zone eligible riders first.
 * 4. If none available, triggers Out-of-Zone fallback search (requires Officer Approval + Customer Consent).
 * 5. Keeps assignment pending if no rider exists anywhere.
 */
export function resolveZoneOrderRouting(params: {
  customerAddress: ServiceAddress;
  cartItems?: CartItem[];
  products?: Product[];
  allUsers: UserProfile[];
  warehouses: Warehouse[];
  dealerPoints: DealerPoint[];
  activeOrders: Order[];
  deliveryConfig?: SuperAdminDeliveryConfig;
  totalWeightKg?: number;
  deliveryMode?: DeliveryMode;
  excludeRiderIds?: string[];
}): ZoneOrderRoutingResult {
  const {
    customerAddress,
    cartItems = [],
    products = [],
    allUsers,
    warehouses,
    dealerPoints,
    activeOrders,
    deliveryConfig,
    totalWeightKg = 0,
    deliveryMode = 'courier',
    excludeRiderIds = []
  } = params;

  const customerZone = tryResolveZoneFromAddress(customerAddress) || null;
  const targetZoneId = customerZone?.zone_id;

  // Verify stock & active same-zone dealer
  let dealerStockAvailable = true;
  let stockCheckMessage = 'স্টক যাচাই সম্পন্ন';
  if (cartItems.length > 0 && targetZoneId) {
    for (const item of cartItems) {
      const prod = item.product || products.find((p) => p.id === item.productId);
      if (!prod) continue;
      const totalStock = prod.stockQuantity ?? prod.stock ?? 0;
      if (totalStock < item.quantity && prod.inStock === false) {
        dealerStockAvailable = false;
        stockCheckMessage = `'${prod.titleBn || prod.title}' পণ্যের পর্যাপ্ত স্টক নেই`;
        break;
      }
      if (prod.dealerStocks && prod.dealerStocks.length > 0) {
        const zoneStock = prod.dealerStocks.find((ds) => isSameZone(ds.zoneId, targetZoneId));
        if (zoneStock && (zoneStock.availableStock ?? zoneStock.stock) < item.quantity) {
          dealerStockAvailable = false;
          stockCheckMessage = `${customerZone?.zone_name_bn} জোনের ডিলারে '${prod.titleBn || prod.title}' পর্যাপ্ত মজুদ নেই`;
          break;
        }
      }
    }
  }

  // Same-zone logistics & rider search
  const logistics = resolveCompleteLogistics(
    customerAddress,
    allUsers,
    warehouses,
    dealerPoints,
    activeOrders,
    deliveryConfig,
    {
      totalWeightKg,
      deliveryMode,
      targetZoneId,
      cartItems,
      products
    }
  );

  // Filter out any explicitly excluded riderIds if passed
  const sameZoneResolution = resolveNearestRider(customerAddress, allUsers, {
    totalWeightKg,
    deliveryMode,
    activeOrders,
    deliveryConfig,
    targetZoneId,
    excludeRiderIds
  });

  const dealerVerified = Boolean(logistics.dealerId && logistics.vendorId);

  // Determine true Dealer Pickup Zone (checking zone-matched dealerStocks first)
  let dealerZone: DeliveryZone | null = targetZoneId ? getZoneById(targetZoneId) || customerZone : customerZone;
  if (cartItems.length > 0 && targetZoneId) {
    const firstProd = cartItems[0]?.product || products.find((p) => p.id === cartItems[0]?.productId);
    if (firstProd) {
      const sameZoneStockDealer = getProductZoneDealer(firstProd, targetZoneId);
      if (sameZoneStockDealer) {
        dealerZone = getZoneById(sameZoneStockDealer.zoneId) || customerZone;
      } else {
        const primaryZId = resolveProductPrimaryZoneId(firstProd);
        if (primaryZId && !isSameZone(primaryZId, targetZoneId)) {
          dealerZone = getZoneById(primaryZId) || dealerZone;
        }
      }
    }
  }

  const isDealerCustomerSameZone = Boolean(
    customerZone && dealerZone && isSameZone(customerZone.zone_id, dealerZone.zone_id)
  );

  if (sameZoneResolution.found && sameZoneResolution.rider) {
    const r = sameZoneResolution.rider;
    return {
      routingOutcome: 'SAME_ZONE_ASSIGNED',
      deliveryCategory: isDealerCustomerSameZone ? 'WITHIN_ZONE' : 'OUT_OF_ZONE',
      customerZone,
      dealerZone,
      dealerVerified,
      dealerStockAvailable,
      stockCheckMessage,
      sameZoneRidersCount: sameZoneResolution.eligibleCount,
      candidateOutOfZoneRider: null,
      allOutOfZoneCandidates: [],
      logistics: {
        ...logistics,
        riderFound: true,
        riderId: r.riderId,
        riderName: r.riderName,
        riderPhone: r.riderPhone,
        riderVehicle: r.riderVehicle,
        riderDistanceKm: r.riderDistanceKm,
        riderLat: r.riderLat,
        riderLng: r.riderLng,
        riderStatus: 'Available',
        nearestRider: {
          id: r.riderId,
          name: r.riderName,
          phone: r.riderPhone,
          vehicle: r.riderVehicle,
          distanceKm: r.riderDistanceKm
        },
        status: 'auto_assigned'
      }
    };
  }

  // No eligible same-zone rider found -> Initiate Out-of-Zone fallback search
  const sameZoneUnavailableReason =
    sameZoneResolution.message ||
    `${customerZone?.zone_name_bn || 'এই জোনে'} বর্তমানে কোনো সক্রিয় ও ফ্রি রাইডার পাওয়া যায়নি।`;

  const outOfZoneResolution = resolveOutOfZoneFallbackRider(customerAddress, allUsers, targetZoneId, {
    totalWeightKg,
    deliveryMode,
    activeOrders,
    deliveryConfig,
    excludeRiderIds
  });

  if (outOfZoneResolution.found && outOfZoneResolution.rider) {
    return {
      routingOutcome: 'OUT_OF_ZONE_APPROVAL_REQUIRED',
      deliveryCategory: 'OUT_OF_ZONE',
      customerZone,
      dealerZone,
      dealerVerified,
      dealerStockAvailable,
      stockCheckMessage,
      sameZoneRidersCount: 0,
      sameZoneUnavailableReason,
      candidateOutOfZoneRider: outOfZoneResolution.rider,
      allOutOfZoneCandidates: outOfZoneResolution.allEligibleRidersSorted,
      logistics: {
        ...logistics,
        riderFound: false,
        riderId: undefined,
        riderName: 'অফিসার অনুমোদন অপেক্ষমাণ (Out-of-Zone)',
        riderPhone: '',
        riderVehicle: '',
        riderDistanceKm: undefined,
        nearestRider: undefined,
        riderStatus: 'OutOfZonePendingApproval',
        riderUnavailableReason: sameZoneUnavailableReason,
        status: 'out_of_zone_approval_required'
      }
    };
  }

  // Zero eligible riders anywhere
  return {
    routingOutcome: 'PENDING_NO_RIDER',
    deliveryCategory: isDealerCustomerSameZone ? 'WITHIN_ZONE' : 'OUT_OF_ZONE',
    customerZone,
    dealerZone,
    dealerVerified,
    dealerStockAvailable,
    stockCheckMessage,
    sameZoneRidersCount: 0,
    sameZoneUnavailableReason,
    candidateOutOfZoneRider: null,
    allOutOfZoneCandidates: [],
    logistics: {
      ...logistics,
      riderFound: false,
      riderId: undefined,
      riderName: 'রাইডার পাওয়া যায়নি',
      riderPhone: '',
      riderVehicle: '',
      nearestRider: undefined,
      riderStatus: 'Unavailable',
      riderUnavailableReason: `${sameZoneUnavailableReason} এবং আশেপাশের জোনেও রাইডার পাওয়া যায়নি।`,
      status: 'rider_not_found'
    }
  };
}

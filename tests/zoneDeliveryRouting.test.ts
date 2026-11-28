import assert from 'node:assert/strict';
import {
  DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG,
  DEFAULT_DEALER_POINTS,
  calculateCourierShippingCharge,
  calculateCartDelivery
} from '../src/lib/deliveryWeightCalculator';
import {
  tryResolveZoneFromAddress,
  isSameZone,
  canonicalizeZoneId,
  calculateZoneDeliveryCost,
  getZoneById
} from '../src/services/DeliveryZoneService';
import {
  resolveNearestRider,
  resolveOutOfZoneFallbackRider,
  resolveZoneOrderRouting,
  resolveCompleteLogistics
} from '../src/services/RiderAssignmentService';
import { calculateCheckoutOrderTotals } from '../src/lib/pricing';
import type {
  UserProfile,
  ServiceAddress,
  SuperAdminDeliveryConfig,
  Product
} from '../src/types';

function makeConfig(overrides: Partial<SuperAdminDeliveryConfig> = {}): SuperAdminDeliveryConfig {
  return {
    ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG,
    withinZonePolicy: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.withinZonePolicy! },
    outOfZonePolicy: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.outOfZonePolicy! },
    specialEmergencyCharge: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.specialEmergencyCharge! },
    localHeavyConfig: {
      ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.localHeavyConfig!,
      slabs: [...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.localHeavyConfig!.slabs]
    },
    distanceRule: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.distanceRule },
    paurashavaRule: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.paurashavaRule },
    courierSlabs: [...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.courierSlabs!],
    roadCargoConfig: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.roadCargoConfig! },
    zoneConfigs: {},
    ...overrides
  };
}

function makeAddress(params: {
  id?: string;
  userId?: string;
  division: string;
  district: string;
  upazila: string;
  unionName?: string;
  area?: string;
  latitude?: number;
  longitude?: number;
  isPaurashava?: boolean;
  distanceKm?: number;
}): ServiceAddress {
  return {
    id: params.id || 'addr-1',
    userId: params.userId || 'cust-1',
    title: 'ডেলিভারি ঠিকানা',
    division: params.division,
    district: params.district,
    upazila: params.upazila,
    unionName: params.unionName || `${params.upazila} পৌরসভা`,
    area: params.area || params.upazila,
    postalCode: '5100',
    fullServiceAddress: `${params.area || params.upazila}, ${params.district}`,
    latitude: params.latitude,
    longitude: params.longitude,
    isPaurashava: params.isPaurashava ?? true,
    distanceKm: params.distanceKm,
    isMandatoryServiceAddress: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  };
}

function makeRider(params: {
  id: string;
  name: string;
  zoneId: string;
  division: string;
  district: string;
  upazila: string;
  lat: number;
  lng: number;
  vehicleType?: string;
  accountStatus?: UserProfile['accountStatus'];
  isAvailable?: boolean;
}): UserProfile {
  return {
    id: params.id,
    email: `${params.id}@aponbazar.test`,
    fullName: params.name,
    mobileNumber: '+8801700000001',
    languagePreference: 'bn',
    accountStatus: params.accountStatus ?? 'active',
    verificationStatus: 'verified',
    tomokTokenBalance: 0,
    roles: ['delivery_rider'],
    primaryRole: 'delivery_rider',
    zoneId: params.zoneId,
    vehicleType: params.vehicleType || 'মোটরসাইকেল',
    latitude: params.lat,
    longitude: params.lng,
    mandatoryAddress: makeAddress({
      id: `addr-${params.id}`,
      userId: params.id,
      division: params.division,
      district: params.district,
      upazila: params.upazila,
      latitude: params.lat,
      longitude: params.lng
    }),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...(params.isAvailable === false ? ({ isAvailable: false } as Record<string, unknown>) : {})
  };
}

const thakurgaonAddress = makeAddress({
  division: 'রংপুর',
  district: 'ঠাকুরগাঁও',
  upazila: 'ঠাকুরগাঁও সদর',
  latitude: 26.035,
  longitude: 88.465
});

const dinajpurAddress = makeAddress({
  id: 'addr-din',
  division: 'রংপুর',
  district: 'দিনাজপুর',
  upazila: 'দিনাজপুর সদর',
  latitude: 25.63,
  longitude: 88.635
});

const dhakaMirpurAddress = makeAddress({
  id: 'addr-dhk',
  division: 'ঢাকা',
  district: 'ঢাকা',
  upazila: 'মিরপুর',
  unionName: 'মিরপুর-১০',
  latitude: 23.8069,
  longitude: 90.3687
});

const thakurgaonDealer = DEFAULT_DEALER_POINTS.find((d) => d.id === 'DLR-THAK-001')!;
const dhakaDealer = DEFAULT_DEALER_POINTS.find((d) => d.id === 'DLR-DHK-004')!;

function runTests() {
  let passed = 0;
  const test = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // 1. Canonical Zone ID Isolation & Comparison
  test('Canonicalizes legacy zone aliases and compares zone IDs strictly', () => {
    assert.equal(canonicalizeZoneId('upz_408'), 'upz_412');
    assert.equal(canonicalizeZoneId('upz_101'), 'upz_493');
    assert.equal(isSameZone('upz_408', 'upz_412'), true);
    assert.equal(isSameZone('upz_435', 'upz_412'), false);

    const thkZone = tryResolveZoneFromAddress(thakurgaonAddress);
    const dinZone = tryResolveZoneFromAddress(dinajpurAddress);
    assert.equal(thkZone?.zone_id, 'upz_435');
    assert.equal(dinZone?.zone_id, 'upz_412');
  });

  // 2. Same-Zone Rider Priority Routing
  test('Prioritizes eligible same-zone rider strictly over closer/active out-of-zone riders', () => {
    const thkRider = makeRider({
      id: 'rider-thk-1',
      name: 'রহিম (ঠাকুরগাঁও)',
      zoneId: 'upz_435',
      division: 'রংপুর',
      district: 'ঠাকুরগাঁও',
      upazila: 'ঠাকুরগাঁও সদর',
      lat: 26.05,
      lng: 88.48
    });
    const dinRider = makeRider({
      id: 'rider-din-1',
      name: 'করিম (দিনাজপুর)',
      zoneId: 'upz_412',
      division: 'রংপুর',
      district: 'দিনাজপুর',
      upazila: 'দিনাজপুর সদর',
      lat: 25.63,
      lng: 88.64
    });

    const result = resolveZoneOrderRouting({
      customerAddress: thakurgaonAddress,
      allUsers: [dinRider, thkRider],
      warehouses: [],
      dealerPoints: DEFAULT_DEALER_POINTS,
      activeOrders: [],
      deliveryConfig: makeConfig(),
      totalWeightKg: 2
    });

    assert.equal(result.routingOutcome, 'SAME_ZONE_ASSIGNED');
    assert.equal(result.deliveryCategory, 'WITHIN_ZONE');
    assert.equal(result.customerZone?.zone_id, 'upz_435');
    assert.equal(result.logistics.riderFound, true);
    assert.equal(result.logistics.riderId, 'rider-thk-1');
    assert.equal(result.candidateOutOfZoneRider, null);
    assert.equal(result.dealerVerified, true);
  });

  // 3. Out-of-Zone Fallback Search Requires Officer Approval (Never Auto-Confirm)
  test('Triggers OUT_OF_ZONE_APPROVAL_REQUIRED without auto-assigning rider when same-zone riders are unavailable', () => {
    const offlineThkRider = makeRider({
      id: 'rider-thk-off',
      name: 'অফলাইন রাইডার',
      zoneId: 'upz_435',
      division: 'রংপুর',
      district: 'ঠাকুরগাঁও',
      upazila: 'ঠাকুরগাঁও সদর',
      lat: 26.03,
      lng: 88.46,
      isAvailable: false
    });
    const dinRider = makeRider({
      id: 'rider-din-1',
      name: 'দিনাজপুর রাইডার',
      zoneId: 'upz_412',
      division: 'রংপুর',
      district: 'দিনাজপুর',
      upazila: 'দিনাজপুর সদর',
      lat: 25.63,
      lng: 88.64
    });

    const sameZoneCheck = resolveNearestRider(thakurgaonAddress, [offlineThkRider, dinRider]);
    assert.equal(sameZoneCheck.found, false);

    const outFallback = resolveOutOfZoneFallbackRider(thakurgaonAddress, [offlineThkRider, dinRider], 'upz_435');
    assert.equal(outFallback.found, true);
    assert.equal(outFallback.rider?.riderId, 'rider-din-1');

    const result = resolveZoneOrderRouting({
      customerAddress: thakurgaonAddress,
      allUsers: [offlineThkRider, dinRider],
      warehouses: [],
      dealerPoints: DEFAULT_DEALER_POINTS,
      activeOrders: [],
      deliveryConfig: makeConfig(),
      totalWeightKg: 3
    });

    assert.equal(result.routingOutcome, 'OUT_OF_ZONE_APPROVAL_REQUIRED');
    assert.equal(result.deliveryCategory, 'OUT_OF_ZONE');
    assert.equal(result.sameZoneRidersCount, 0);
    assert.equal(result.candidateOutOfZoneRider?.riderId, 'rider-din-1');
    assert.equal(result.logistics.riderFound, false);
    assert.equal(result.logistics.riderId, undefined);
    assert.equal(result.logistics.status, 'out_of_zone_approval_required');
  });

  // 4. Pending No Rider State When Zero Active Riders Exist Anywhere
  test('Returns PENDING_NO_RIDER when no eligible riders exist in any zone', () => {
    const suspendedRider = makeRider({
      id: 'rider-susp',
      name: 'সাসপেন্ডেড রাইডার',
      zoneId: 'upz_435',
      division: 'রংপুর',
      district: 'ঠাকুরগাঁও',
      upazila: 'ঠাকুরগাঁও সদর',
      lat: 26.03,
      lng: 88.46,
      accountStatus: 'suspended'
    });

    const result = resolveZoneOrderRouting({
      customerAddress: thakurgaonAddress,
      allUsers: [suspendedRider],
      warehouses: [],
      dealerPoints: DEFAULT_DEALER_POINTS,
      activeOrders: [],
      deliveryConfig: makeConfig(),
      totalWeightKg: 2
    });

    assert.equal(result.routingOutcome, 'PENDING_NO_RIDER');
    assert.equal(result.candidateOutOfZoneRider, null);
    assert.equal(result.logistics.riderFound, false);
    assert.equal(result.logistics.status, 'rider_not_found');
  });

  // 5. Within-Zone 10-50 KG Fixed Distance Slabs vs 0-10 KG Regular Pricing
  test('Applies Within-Zone 0-10 KG regular rates and exact 10-50 KG fixed distance slabs (20/50/70/90/120/180)', () => {
    const exactDistanceConfig = makeConfig({
      distanceRule: {
        ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.distanceRule,
        roundingMode: 'exact'
      }
    });

    // 0-10 KG Within-Zone Regular (2 KG in Thakurgaon, 1 km distance, with default courier slab outside_dhaka = 140)
    const withinRegular = calculateCourierShippingCharge(
      2000,
      thakurgaonAddress,
      undefined,
      1,
      exactDistanceConfig,
      undefined,
      thakurgaonDealer
    );
    assert.equal(withinRegular.deliveryCategory, 'WITHIN_ZONE');
    assert.ok(withinRegular.appliedRule.includes('Within-Zone Local Regular'));

    // 10-50 KG Within-Zone Local Heavy Slabs (25 KG)
    const expectedSlabs: Array<[number, number]> = [
      [0.4, 20],
      [0.8, 50],
      [1.5, 70],
      [2.5, 90],
      [4.5, 120],
      [8.0, 180]
    ];

    for (const [distanceKm, expectedCharge] of expectedSlabs) {
      const res = calculateCourierShippingCharge(
        25000,
        thakurgaonAddress,
        undefined,
        distanceKm,
        exactDistanceConfig,
        undefined,
        thakurgaonDealer
      );
      assert.equal(res.deliveryCategory, 'WITHIN_ZONE');
      assert.equal(res.totalDeliveryCharge, expectedCharge, `Expected ${expectedCharge} at ${distanceKm}km`);
      assert.equal(res.deliverySnapshot.baseDeliveryCharge, expectedCharge);
    }
  });

  // 6. Strict Security Rule: Out-of-Zone NEVER applies Within-Zone 10-50 KG Fixed Distance Slabs
  test('Never applies Within-Zone 10-50 KG fixed distance slabs to Out-of-Zone orders', () => {
    const exactConfig = makeConfig({
      distanceRule: {
        ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.distanceRule,
        roundingMode: 'exact'
      }
    });

    // Even if distance is forced to 2 km (where Within-Zone would charge 70), Out-of-Zone 25 KG must use Road Cargo
    const outCargo = calculateCourierShippingCharge(
      25000,
      dhakaMirpurAddress,
      undefined,
      2,
      exactConfig,
      undefined,
      thakurgaonDealer // Customer Mirpur (upz_493) != Dealer Thakurgaon (upz_435)
    );
    assert.equal(outCargo.deliveryCategory, 'OUT_OF_ZONE');
    assert.equal(outCargo.deliveryMode, 'road_cargo');
    assert.ok(outCargo.totalDeliveryCharge >= 450, 'Out-of-Zone 25kg must never drop to ৳70 local heavy slab');
    assert.equal(outCargo.isCustomQuote, false);

    // When roadCargoEnabled = false & customQuoteEnabled = true, Out-of-Zone 10-50 KG uses Custom Quote
    const customQuoteConfig = makeConfig({
      outOfZonePolicy: {
        enabled: true,
        courierEnabled: true,
        roadCargoEnabled: false,
        customQuoteEnabled: true
      }
    });
    const outQuote = calculateCourierShippingCharge(
      25000,
      dhakaMirpurAddress,
      undefined,
      2,
      customQuoteConfig,
      undefined,
      thakurgaonDealer
    );
    assert.equal(outQuote.deliveryCategory, 'OUT_OF_ZONE');
    assert.equal(outQuote.isCustomQuote, true);
    assert.ok(outQuote.appliedRule.includes('Custom Freight Quotation'));
  });

  // 7. Special Emergency Charge & Zone Admin Override Configs
  test('Applies specialEmergencyCharge and per-zone admin overrides accurately', () => {
    const cfg = makeConfig({
      specialEmergencyCharge: {
        enabled: true,
        amount: 40,
        label: 'Flood Emergency Surcharge',
        labelBn: 'জরুরি আবহাওয়া সারচার্জ'
      },
      zoneConfigs: {
        upz_435: {
          zoneId: 'upz_435',
          withinZoneEnabled: true,
          outOfZoneEnabled: true,
          withinZoneBaseRate: 35,
          specialChargeEnabled: true,
          specialChargeAmount: 25
        }
      }
    });

    const result = calculateCourierShippingCharge(
      500, // 0-0.5kg -> slabDiff = 0 -> configuredBase = 35
      thakurgaonAddress,
      undefined,
      1,
      cfg,
      undefined,
      thakurgaonDealer
    );

    assert.equal(result.deliveryCategory, 'WITHIN_ZONE');
    assert.equal(result.baseCharge, 35);
    assert.equal(result.specialCharge, 25); // zone override supersedes global specialEmergencyCharge (40)
    assert.equal(result.totalDeliveryCharge, 60);
  });

  // 8. Cart Delivery Category Resolution & Historical Order Snapshot Immutability
  test('Preserves immutable historical deliverySnapshot even after Super Admin rate updates', () => {
    const initialConfig = makeConfig({
      withinZonePolicy: {
        enabled: true,
        localRegularEnabled: true,
        localHeavyEnabled: true,
        baseCharge: 55
      }
    });

    const sampleProduct: Product = {
      id: 'prod-rice-1',
      title: 'Miniket Rice 5kg',
      titleBn: 'মিনিকেট চাল ৫ কেজি',
      slug: 'miniket-rice-5kg',
      description: 'Premium Rice',
      category: 'চাল ও ডাল',
      mrp: 420,
      discount: 20,
      campaignPrice: 400,
      price: 400,
      dealerPrice: 370,
      stock: 50,
      inStock: true,
      weightKg: 5,
      images: [],
      variants: [],
      rating: 5,
      reviewsCount: 1,
      vendorId: thakurgaonDealer.id,
      vendorShopName: thakurgaonDealer.name,
      dealer_id: thakurgaonDealer.id,
      zone_id: 'upz_435',
      createdAt: '2026-01-01T00:00:00.000Z'
    };

    const historicalOrderCart = calculateCartDelivery(
      [{ product: sampleProduct, quantity: 1 }],
      thakurgaonAddress,
      undefined,
      [sampleProduct],
      1,
      initialConfig
    );

    const savedOrderSnapshot = structuredClone(historicalOrderCart.deliverySnapshot);
    const savedCharge = savedOrderSnapshot.finalDeliveryCharge;

    // Now simulate Super Admin dramatically changing delivery rates later
    const mutatedConfig = makeConfig({
      withinZonePolicy: {
        enabled: true,
        localRegularEnabled: true,
        localHeavyEnabled: true,
        baseCharge: 220
      },
      specialEmergencyCharge: {
        enabled: true,
        amount: 99,
        label: 'Surge',
        labelBn: 'জরুরি সার্জ'
      }
    });

    const newOrderCart = calculateCartDelivery(
      [{ product: sampleProduct, quantity: 1 }],
      thakurgaonAddress,
      undefined,
      [sampleProduct],
      1,
      mutatedConfig
    );

    assert.ok(newOrderCart.totalDeliveryCharge > savedCharge);
    assert.equal(savedOrderSnapshot.finalDeliveryCharge, savedCharge, 'Historical snapshot charge must remain immutable');
    assert.equal(savedOrderSnapshot.originZoneId, 'upz_435');
    assert.equal(savedOrderSnapshot.destinationZoneId, 'upz_435');
    assert.equal(savedOrderSnapshot.deliveryCategory, 'WITHIN_ZONE');

    // Out-of-zone check via dealer Dhaka vs customer Thakurgaon
    const crossZoneCheck = calculateCourierShippingCharge(
      1000,
      thakurgaonAddress,
      undefined,
      300,
      mutatedConfig,
      undefined,
      dhakaDealer
    );
    assert.equal(crossZoneCheck.deliveryCategory, 'OUT_OF_ZONE');
    assert.equal(crossZoneCheck.deliverySnapshot.originZoneId, 'upz_493');
    assert.equal(crossZoneCheck.deliverySnapshot.destinationZoneId, 'upz_435');
  });

  // 9. Required Scenario 1: Same Thakurgaon Sadar Zone (upz_435), 25 KG Product, Road Cargo Mode & Stale Coordinates
  test('Scenario 1: Same Thakurgaon Sadar Zone (upz_435) 25 KG never charges 530 or shows Out-of-Dhaka or bogus 68.7 KM', () => {
    const staleCoordsThkAddress = makeAddress({
      id: 'addr-stale-thk',
      division: 'রংপুর',
      district: 'ঠাকুরগাঁও',
      upazila: 'ঠাকুরগাঁও সদর',
      // Simulate stale Dhaka or cross-district coords that previously triggered 68.7 KM / 408 KM
      latitude: 23.7461,
      longitude: 90.3742
    });

    const heavyProduct: Product = {
      id: 'prod-25kg-rice',
      title: 'BRRI-28 Rice 25 KG Sack',
      titleBn: 'বিআর-২৮ চাল ২৫ কেজি বস্তা',
      slug: 'rice-25kg',
      description: 'Premium 25kg sack',
      category: 'চাল ও ডাল',
      mrp: 1850,
      discount: 0,
      campaignPrice: 1850,
      price: 1850,
      dealerPrice: 1650,
      stock: 40,
      inStock: true,
      weightKg: 25,
      images: [],
      variants: [],
      rating: 5,
      reviewsCount: 12,
      vendorId: thakurgaonDealer.id,
      vendorShopName: thakurgaonDealer.name,
      dealer_id: thakurgaonDealer.id,
      zone_id: 'upz_435',
      createdAt: '2026-01-01T00:00:00.000Z'
    };

    // Even when preferredMode is 'road_cargo' and configured base rate is 50, geographical category stays WITHIN_ZONE
    const directCharge = calculateCourierShippingCharge(
      25000,
      staleCoordsThkAddress,
      undefined,
      undefined,
      makeConfig({
        distanceRule: {
          ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.distanceRule,
          roundingMode: 'exact'
        }
      }),
      'road_cargo',
      thakurgaonDealer
    );

    assert.equal(directCharge.deliveryCategory, 'WITHIN_ZONE');
    assert.notEqual(directCharge.totalDeliveryCharge, 530);
    assert.ok(directCharge.totalDeliveryCharge <= 180, `Within-zone 25 KG charge should use local slab (got ${directCharge.totalDeliveryCharge})`);
    assert.equal(directCharge.zoneNameBn, 'ঠাকুরগাঁও সদর জোন');
    assert.equal(directCharge.zoneNameBn.includes('ঢাকার বাইরে'), false);
    assert.equal(directCharge.rateBreakdown.includes('ঢাকার বাইরে'), false);
    assert.ok(directCharge.distanceKm < 25, `Distance inside same zone should be realistic (< 25 km), got ${directCharge.distanceKm}`);

    // Also test Cart calculation with 1 KM distance (local heavy slab 0.51-1 KM = ৳50) and 2.5 KM distance (2.01-3 KM = ৳90)
    const cart1Km = calculateCartDelivery(
      [{ product: heavyProduct, quantity: 1 }],
      staleCoordsThkAddress,
      undefined,
      [heavyProduct],
      1,
      makeConfig()
    );
    assert.equal(cart1Km.deliveryCategory, 'WITHIN_ZONE');
    assert.equal(cart1Km.totalDeliveryCharge, 50);
    assert.equal(cart1Km.zoneNameBn, 'ঠাকুরগাঁও সদর জোন');

    const cart25Km = calculateCartDelivery(
      [{ product: heavyProduct, quantity: 1 }],
      staleCoordsThkAddress,
      undefined,
      [heavyProduct],
      2.5,
      makeConfig({
        distanceRule: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.distanceRule, roundingMode: 'exact' }
      })
    );
    assert.equal(cart25Km.deliveryCategory, 'WITHIN_ZONE');
    assert.equal(cart25Km.totalDeliveryCharge, 90);

    // Also verify calculateZoneDeliveryCost does NOT compute 50 + 24*20 = 530 for Within-Zone 25 KG
    const thkZoneObj = getZoneById('upz_435')!;
    const zoneCost1Km = calculateZoneDeliveryCost({
      dealerZone: thkZoneObj,
      customerZone: thkZoneObj,
      totalWeightKg: 25,
      distanceKm: 1
    });
    assert.equal(zoneCost1Km.deliveryType, 'WITHIN_ZONE');
    assert.equal(zoneCost1Km.totalCost, 50);
    assert.notEqual(zoneCost1Km.totalCost, 530);

    // Also verify resolveCompleteLogistics eliminates stale 68.7 KM dealer distance
    const thkRider = makeRider({
      id: 'rider-thk-s1',
      name: 'আরিফুল ইসলাম',
      zoneId: 'upz_435',
      division: 'রংপুর',
      district: 'ঠাকুরগাঁও',
      upazila: 'ঠাকুরগাঁও সদর',
      lat: 26.034,
      lng: 88.463
    });
    const logistics = resolveCompleteLogistics(
      staleCoordsThkAddress,
      [thkRider],
      [],
      DEFAULT_DEALER_POINTS,
      [],
      makeConfig(),
      { cartItems: [{ productId: heavyProduct.id, product: heavyProduct, quantity: 1, unitPrice: heavyProduct.price || 1850 }], products: [heavyProduct] }
    );
    assert.ok(logistics.vendorDistanceKm < 25, `Vendor distance inside upz_435 must not be 68.7 KM (got ${logistics.vendorDistanceKm})`);
    assert.ok(logistics.hubDistanceKm < 25, `Hub distance inside upz_435 must be local (got ${logistics.hubDistanceKm})`);
  });

  // 10. Required Scenario 2: Same Zone, Lightweight Product (0.5 KG)
  test('Scenario 2: Same Thakurgaon Sadar Zone lightweight product applies Within-Zone base rate (৳50) without Out-of-Dhaka label', () => {
    const res = calculateCourierShippingCharge(
      500,
      thakurgaonAddress,
      undefined,
      1,
      makeConfig(),
      undefined,
      thakurgaonDealer
    );
    assert.equal(res.deliveryCategory, 'WITHIN_ZONE');
    assert.equal(res.baseCharge, 50);
    assert.equal(res.totalDeliveryCharge, 50);
    assert.equal(res.zoneNameBn, 'ঠাকুরগাঁও সদর জোন');
    assert.equal(res.rateBreakdown.includes('ঢাকার বাইরে'), false);
  });

  // 11. Required Scenario 3: Same Zone, 25 KG Product with No Eligible Same-Zone Rider
  test('Scenario 3: Same Zone 25 KG with no eligible same-zone rider preserves Within-Zone base fee and triggers approval/pending', () => {
    const heavyProduct: Product = {
      id: 'prod-25kg-s3',
      title: 'Potato 25 KG Sack',
      titleBn: 'আলু ২৫ কেজি বস্তা',
      slug: 'potato-25kg',
      description: 'Fresh potato sack',
      category: 'সবজি',
      mrp: 900,
      discount: 0,
      campaignPrice: 900,
      price: 900,
      dealerPrice: 750,
      stock: 20,
      inStock: true,
      weightKg: 25,
      images: [],
      variants: [],
      rating: 5,
      reviewsCount: 3,
      vendorId: thakurgaonDealer.id,
      vendorShopName: thakurgaonDealer.name,
      dealer_id: thakurgaonDealer.id,
      zone_id: 'upz_435',
      createdAt: '2026-01-01T00:00:00.000Z'
    };

    const backupDinRider = makeRider({
      id: 'rider-din-backup',
      name: 'দিনাজপুর ব্যাকআপ রাইডার',
      zoneId: 'upz_412',
      division: 'রংপুর',
      district: 'দিনাজপুর',
      upazila: 'দিনাজপুর সদর',
      lat: 25.63,
      lng: 88.64
    });

    const initialWithinCharge = calculateCartDelivery(
      [{ product: heavyProduct, quantity: 1 }],
      thakurgaonAddress,
      undefined,
      [heavyProduct],
      1,
      makeConfig(),
      undefined,
      { pricingCategoryOverride: 'WITHIN_ZONE' }
    );

    const routingWithFallback = resolveZoneOrderRouting({
      customerAddress: thakurgaonAddress,
      cartItems: [{ productId: heavyProduct.id, product: heavyProduct, quantity: 1, unitPrice: heavyProduct.price || 900 }],
      products: [heavyProduct],
      allUsers: [backupDinRider],
      warehouses: [],
      dealerPoints: DEFAULT_DEALER_POINTS,
      activeOrders: [],
      deliveryConfig: makeConfig(),
      totalWeightKg: 25
    });

    assert.equal(initialWithinCharge.deliveryCategory, 'WITHIN_ZONE');
    assert.equal(initialWithinCharge.totalDeliveryCost, 50);
    assert.equal(routingWithFallback.routingOutcome, 'OUT_OF_ZONE_APPROVAL_REQUIRED');
    assert.equal(routingWithFallback.logistics.riderFound, false);
    assert.equal(routingWithFallback.candidateOutOfZoneRider?.riderId, 'rider-din-backup');

    const routingNoRidersAnywhere = resolveZoneOrderRouting({
      customerAddress: thakurgaonAddress,
      cartItems: [{ productId: heavyProduct.id, product: heavyProduct, quantity: 1, unitPrice: heavyProduct.price || 900 }],
      products: [heavyProduct],
      allUsers: [],
      warehouses: [],
      dealerPoints: DEFAULT_DEALER_POINTS,
      activeOrders: [],
      deliveryConfig: makeConfig(),
      totalWeightKg: 25
    });
    assert.equal(routingNoRidersAnywhere.routingOutcome, 'PENDING_NO_RIDER');
    assert.equal(routingNoRidersAnywhere.logistics.riderFound, false);
  });

  // 12. Required Scenario 4: Different Zones, Normal Delivery
  test('Scenario 4: Different zones (Dealer upz_435 vs Customer upz_493 Mirpur) uses OUT_OF_ZONE pricing', () => {
    const lightCrossZone = calculateCourierShippingCharge(
      1000,
      dhakaMirpurAddress,
      undefined,
      300,
      makeConfig(),
      undefined,
      thakurgaonDealer
    );
    assert.equal(lightCrossZone.deliveryCategory, 'OUT_OF_ZONE');
    assert.ok(lightCrossZone.totalDeliveryCharge >= 100);

    const heavyCrossZone = calculateCourierShippingCharge(
      25000,
      dhakaMirpurAddress,
      undefined,
      300,
      makeConfig(),
      undefined,
      thakurgaonDealer
    );
    assert.equal(heavyCrossZone.deliveryCategory, 'OUT_OF_ZONE');
    assert.equal(heavyCrossZone.deliveryMode, 'road_cargo');
    assert.ok(heavyCrossZone.totalDeliveryCharge >= 450);
  });

  // 13. Required Scenario 5: Different Zones / Out-of-Zone Approval Workflow Calculation Consistency
  test('Scenario 5: Out-of-zone rider surcharge calculation keeps initial charge until officer approval & customer consent', () => {
    const heavyProduct: Product = {
      id: 'prod-25kg-s5',
      title: 'Atta 25 KG Sack',
      titleBn: 'আটা ২৫ কেজি বস্তা',
      slug: 'atta-25kg',
      description: 'Atta sack',
      category: 'আটা ও ময়দা',
      mrp: 1500,
      discount: 0,
      campaignPrice: 1500,
      price: 1500,
      dealerPrice: 1320,
      stock: 15,
      inStock: true,
      weightKg: 25,
      images: [],
      variants: [],
      rating: 5,
      reviewsCount: 2,
      vendorId: thakurgaonDealer.id,
      vendorShopName: thakurgaonDealer.name,
      dealer_id: thakurgaonDealer.id,
      zone_id: 'upz_435',
      createdAt: '2026-01-01T00:00:00.000Z'
    };

    const withinCalc = calculateCartDelivery(
      [{ product: heavyProduct, quantity: 1 }],
      thakurgaonAddress,
      undefined,
      [heavyProduct],
      1,
      makeConfig(),
      undefined,
      { pricingCategoryOverride: 'WITHIN_ZONE' }
    );
    const outOfZoneCalc = calculateCartDelivery(
      [{ product: heavyProduct, quantity: 1 }],
      thakurgaonAddress,
      undefined,
      [heavyProduct],
      1,
      makeConfig(),
      undefined,
      { pricingCategoryOverride: 'OUT_OF_ZONE' }
    );

    assert.equal(withinCalc.totalDeliveryCost, 50);
    assert.ok(outOfZoneCalc.totalDeliveryCost > withinCalc.totalDeliveryCost);
    const additionalCharge = Number((outOfZoneCalc.totalDeliveryCost - withinCalc.totalDeliveryCost).toFixed(2));
    assert.equal(withinCalc.totalDeliveryCost + additionalCharge, outOfZoneCalc.totalDeliveryCost);
  });

  // 14. Required Scenario 6: COD + All Online Payment Methods + TOMOK Wallet Total Parity
  test('Scenario 6: Checkout & Invoice total parity holds across COD, bKash, Nagad, Rocket, Bank Transfer, and TOMOK Wallet', () => {
    const productIncludedVat: Product = {
      id: 'prod-parity-1',
      title: 'Sugar 25 KG',
      titleBn: 'চিনি ২৫ কেজি',
      slug: 'sugar-25kg',
      description: 'Sugar 25kg',
      category: 'নিত্যপ্রয়োজনীয়',
      mrp: 3000,
      discount: 0,
      campaignPrice: 3000,
      price: 3000,
      dealerPrice: 2700,
      stock: 30,
      inStock: true,
      weightKg: 25,
      taxMode: 'included',
      taxSource: 'custom',
      taxRate: 5,
      vatTax: 5,
      images: [],
      variants: [],
      rating: 5,
      reviewsCount: 5,
      vendorId: thakurgaonDealer.id,
      vendorShopName: thakurgaonDealer.name,
      dealer_id: thakurgaonDealer.id,
      zone_id: 'upz_435',
      createdAt: '2026-01-01T00:00:00.000Z'
    };

    const shippingWithinZone = 50; // 25 KG @ 1 KM Within-Zone Thakurgaon Sadar
    const customCharges = {
      codRate: 0,
      bkashRate: 1.8,
      nagadRate: 1.8,
      rocketRate: 1.8,
      bankRate: 0
    };

    const paymentMethods: Array<{ method: string; expectedRate: number }> = [
      { method: 'cod', expectedRate: 0 },
      { method: 'online_bkash', expectedRate: 0.018 },
      { method: 'online_nagad', expectedRate: 0.018 },
      { method: 'online_rocket', expectedRate: 0.018 },
      { method: 'bank_transfer', expectedRate: 0 },
      { method: 'wallet', expectedRate: 0 }
    ];

    for (const { method, expectedRate } of paymentMethods) {
      const totals = calculateCheckoutOrderTotals({
        items: [{ product: productIncludedVat, quantity: 1 }],
        shippingCharge: shippingWithinZone,
        paymentMethod: method,
        couponDiscount: 0,
        customPaymentCharges: customCharges
      });

      const expectedSubtotal = 3000 + 50; // 3050 (VAT included in selling price)
      const expectedPayCharge = Number((expectedSubtotal * expectedRate).toFixed(2));
      const expectedGrandTotal = Number((expectedSubtotal + expectedPayCharge).toFixed(2));

      assert.equal(totals.sellingPriceTotal, 3000);
      assert.equal(totals.hasExcludedVat, false);
      assert.equal(totals.shippingCharge, 50);
      assert.equal(totals.checkoutSubtotal, expectedSubtotal, `Subtotal mismatch for ${method}`);
      assert.equal(totals.paymentCharge, expectedPayCharge, `Payment charge mismatch for ${method}`);
      assert.equal(totals.grandTotal, expectedGrandTotal, `Grand total mismatch for ${method}`);
    }

    // Verify Excluded VAT mode also adds tax consistently to subtotal before payment fee
    const productExcludedVat: Product = {
      ...productIncludedVat,
      id: 'prod-parity-excl',
      mrp: 3150,
      mrpExclTax: 3000,
      mrpInclTax: 3150,
      sellingPriceExclTax: 3000,
      sellingPriceInclTax: 3150,
      taxMode: 'excluded',
      taxSource: 'custom',
      taxRate: 5,
      vatTax: 5
    };
    const exclBkash = calculateCheckoutOrderTotals({
      items: [{ product: productExcludedVat, quantity: 1 }],
      shippingCharge: shippingWithinZone,
      paymentMethod: 'online_bkash',
      couponDiscount: 0,
      customPaymentCharges: customCharges
    });
    // Selling = 3150 + VAT (5% on 3000 = 150) + Delivery (50) = 3350; bKash 1.8% = 60.3; Total = 3410.3
    assert.equal(exclBkash.hasExcludedVat, true);
    assert.equal(exclBkash.taxAddedToTotal, 150);
    assert.equal(exclBkash.checkoutSubtotal, 3350);
    assert.equal(exclBkash.paymentCharge, 60.3);
    assert.equal(exclBkash.grandTotal, 3410.3);
  });

  console.log(`\nAll ${passed} zone delivery & routing tests passed!`);
}

runTests();

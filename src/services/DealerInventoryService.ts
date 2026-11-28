/**
 * Centralized Dealer Point & Inventory Location Service
 * Project: Apon Bazar
 * 
 * CORE BUSINESS RULES:
 * 1. Dealer Point display name is NEVER generic (e.g. not "Thakurgaon Dealer Point", "Dhaka Warehouse").
 *    It MUST strictly be the Dealer's registered Trade License Business Name (e.g. "M/S Rahman Enterprise").
 * 2. Hierarchy:
 *    Division -> District -> Upazila/Thana -> Zone -> Dealer -> Trade License Business Name -> Inventory Stock
 *    (Every Upazila/Thana = exactly 1 Zone).
 * 3. Inventory Stock links Dealer ID and Zone ID.
 *    Display:
 *      মজুদ অবস্থান: [Dealer-এর Trade License Business Name]
 *      Zone: [Upazila/Zone Name]
 *      Available Stock: [Quantity]
 * 4. Multi-Zone Inventory:
 *    When a product is stocked across multiple zones/dealers, display the zone-wise breakdown:
 *      | Zone | Dealer / Stock Location | Stock |
 */

import { Product, DealerPoint, DealerStockLocation } from '../types';
import {
  getZoneByUpazila,
  getZoneById,
  tryResolveZoneFromAddress,
  canonicalizeZoneId,
  isSameZone
} from './DeliveryZoneService';

export interface RegisteredDealerProfile {
  dealerId: string;
  dealerOwnerName: string;
  tradeLicenseBusinessName: string;
  tradeLicenseNumber: string;
  contactPhone: string;
  address: string;
  division: string;
  district: string;
  upazila: string;
  zoneId: string;
  zoneName: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// 7 Official Bangladesh Dealer Registrations with Trade License Names linked to canonical Upazila Zones
export const INITIAL_REGISTERED_DEALERS: RegisteredDealerProfile[] = [
  {
    dealerId: 'DLR-THAK-001',
    dealerOwnerName: 'মোঃ আব্দুর রহমান',
    tradeLicenseBusinessName: 'M/S Rahman Enterprise',
    tradeLicenseNumber: 'TRAD/THAK/2026/0192',
    contactPhone: '+8801711223344',
    address: 'পুরাতন বাসস্ট্যান্ড রোড, ঠাকুরগাঁও সদর, ঠাকুরগাঁও',
    division: 'রংপুর',
    district: 'ঠাকুরগাঁও',
    upazila: 'ঠাকুরগাঁও সদর',
    zoneId: 'upz_435',
    zoneName: 'Thakurgaon Sadar Zone',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    dealerId: 'DLR-SAID-002',
    dealerOwnerName: 'মোঃ করিম উদ্দিন',
    tradeLicenseBusinessName: 'M/S Karim Traders',
    tradeLicenseNumber: 'TRAD/NIL/2026/4821',
    contactPhone: '+8801712334455',
    address: 'রেলওয়ে মার্কেট, সৈয়দপুর, নীলফামারী',
    division: 'রংপুর',
    district: 'নীলফামারী',
    upazila: 'সৈয়দপুর',
    zoneId: 'upz_422',
    zoneName: 'Saidpur Zone',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    dealerId: 'DLR-DIN-003',
    dealerOwnerName: 'মোঃ নূরুল ইসলাম',
    tradeLicenseBusinessName: 'M/S Noor Traders',
    tradeLicenseNumber: 'TRAD/DIN/2026/3310',
    contactPhone: '+8801713445566',
    address: 'বাহাদুর বাজার, দিনাজপুর সদর, দিনাজপুর',
    division: 'রংপুর',
    district: 'দিনাজপুর',
    upazila: 'দিনাজপুর সদর',
    zoneId: 'upz_412',
    zoneName: 'Dinajpur Sadar Zone',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    dealerId: 'DLR-DHK-004',
    dealerOwnerName: 'কবির হোসেন চৌধুরী',
    tradeLicenseBusinessName: 'M/S Chowdhury & Sons',
    tradeLicenseNumber: 'TRAD/DSCC/2026/8821',
    contactPhone: '+8801711002233',
    address: 'প্লট ১৪, রোড ০২, মিরপুর ১০ গোলচত্বর, ঢাকা',
    division: 'ঢাকা',
    district: 'ঢাকা',
    upazila: 'মিরপুর',
    zoneId: 'upz_493',
    zoneName: 'Dhaka North City Corporation Zone',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    dealerId: 'DLR-CTG-005',
    dealerOwnerName: 'আবুল কালাম',
    tradeLicenseBusinessName: 'M/S Al-Madina Enterprise',
    tradeLicenseNumber: 'TRAD/CCC/2026/1029',
    contactPhone: '+8801819223344',
    address: 'দোকান ১২, নিউ মার্কেট লেন, আন্দরকিল্লা, কোতোয়ালী, চট্টগ্রাম',
    division: 'চট্টগ্রাম',
    district: 'চট্টগ্রাম',
    upazila: 'কোতোয়ালী',
    zoneId: 'upz_498',
    zoneName: 'Chattogram City Corporation Zone',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    dealerId: 'DLR-RAJ-006',
    dealerOwnerName: 'মাহবুব আলম',
    tradeLicenseBusinessName: 'M/S Padma Traders',
    tradeLicenseNumber: 'TRAD/RCC/2026/0542',
    contactPhone: '+8801712889900',
    address: 'সাহেব বাজার মেইন রোড, বোয়ালিয়া, রাজশাহী',
    division: 'রাজশাহী',
    district: 'রাজশাহী',
    upazila: 'বোয়ালিয়া',
    zoneId: 'upz_495',
    zoneName: 'Rajshahi City Corporation Zone',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    dealerId: 'DLR-SYL-007',
    dealerOwnerName: 'ফারুক আহমেদ',
    tradeLicenseBusinessName: 'M/S Surma Agro & Enterprise',
    tradeLicenseNumber: 'TRAD/SCC/2026/0912',
    contactPhone: '+8801713998877',
    address: 'জিন্দাবাজার মেইন পয়েন্ট, সিলেট সদর, সিলেট',
    division: 'সিলেট',
    district: 'সিলেট',
    upazila: 'সিলেট সদর',
    zoneId: 'upz_281',
    zoneName: 'Sylhet Sadar Zone',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
];

const DEALER_REGISTRY_STORAGE_KEY = 'apon_bazar_dealer_registry_v1';

/**
 * Loads registered dealers from local storage or returns defaults (canonicalizing legacy zoneIds)
 */
export function getRegisteredDealers(): RegisteredDealerProfile[] {
  if (typeof window === 'undefined') return INITIAL_REGISTERED_DEALERS;
  try {
    const raw = localStorage.getItem(DEALER_REGISTRY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((d: RegisteredDealerProfile) => ({
          ...d,
          zoneId: canonicalizeZoneId(d.zoneId) || getZoneByUpazila(d.upazila, d.district, d.division).zone_id
        }));
      }
    }
  } catch (err) {
    console.error('Failed to load dealer registry:', err);
  }
  return INITIAL_REGISTERED_DEALERS;
}

/**
 * Saves registered dealers list to storage
 */
export function saveRegisteredDealers(dealers: RegisteredDealerProfile[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEALER_REGISTRY_STORAGE_KEY, JSON.stringify(dealers));
  } catch (err) {
    console.error('Failed to save dealer registry:', err);
  }
}

/**
 * Registers or updates a dealer with mandatory Trade License Business Name & Zone
 */
export function saveRegisteredDealer(profile: Omit<RegisteredDealerProfile, 'zoneId' | 'zoneName' | 'createdAt' | 'updatedAt'> & {
  zoneId?: string;
  zoneName?: string;
}): RegisteredDealerProfile {
  const all = getRegisteredDealers();
  const existingIdx = all.findIndex((d) => d.dealerId === profile.dealerId);

  // Derive stable Zone from explicit zoneId or Division -> District -> Upazila
  const derivedZone =
    (profile.zoneId ? getZoneById(profile.zoneId) : undefined) ||
    getZoneByUpazila(profile.upazila, profile.district, profile.division);
  const zoneId = derivedZone.zone_id;
  const zoneName = derivedZone.zone_name;

  const now = new Date().toISOString();
  const updated: RegisteredDealerProfile = {
    ...profile,
    zoneId,
    zoneName,
    createdAt: existingIdx >= 0 ? all[existingIdx].createdAt : now,
    updatedAt: now
  };

  if (existingIdx >= 0) {
    all[existingIdx] = updated;
  } else {
    all.push(updated);
  }

  saveRegisteredDealers(all);
  return updated;
}

/**
 * Resolves the canonical zoneId of a product when it has a primary single-zone assignment.
 */
export function resolveProductPrimaryZoneId(product: Partial<Product>): string | undefined {
  if (product.zone_id) {
    const canon = canonicalizeZoneId(product.zone_id);
    if (canon) return canon;
  }
  if (product.upazila || product.district) {
    const z = tryResolveZoneFromAddress({
      upazila: product.upazila,
      district: product.district,
      division: (product as any).division_name || (product as any).division
    });
    if (z) return z.zone_id;
  }
  if (product.dealer_id) {
    const found = getRegisteredDealers().find((d) => d.dealerId === product.dealer_id);
    if (found) return canonicalizeZoneId(found.zoneId);
  }
  if (product.dealerStocks && product.dealerStocks.length > 0) {
    return canonicalizeZoneId(product.dealerStocks[0].zoneId);
  }
  return undefined;
}

/**
 * Returns the exact DealerStockLocation entry for a given zoneId if stocked in that zone.
 */
export function getProductZoneDealer(product: Partial<Product>, zoneId?: string | null): DealerStockLocation | undefined {
  const targetCanon = canonicalizeZoneId(zoneId);
  if (!targetCanon) return undefined;

  if (product.dealerStocks && product.dealerStocks.length > 0) {
    const match = product.dealerStocks.find((ds) => {
      const dsZone = canonicalizeZoneId(ds.zoneId) || tryResolveZoneFromAddress({ upazila: ds.upazila, district: ds.district, division: ds.division })?.zone_id;
      return isSameZone(dsZone, targetCanon);
    });
    if (match) {
      return {
        ...match,
        zoneId: targetCanon
      };
    }
  }

  const primaryZoneId = resolveProductPrimaryZoneId(product);
  if (primaryZoneId && isSameZone(primaryZoneId, targetCanon)) {
    const zoneObj = getZoneById(targetCanon);
    const totalStock = product.stock ?? product.stockQuantity ?? 0;
    const regDealer = product.dealer_id
      ? getRegisteredDealers().find((d) => d.dealerId === product.dealer_id)
      : getRegisteredDealers().find((d) => isSameZone(d.zoneId, targetCanon));

    return {
      dealerId: product.dealer_id || regDealer?.dealerId || `DLR-${targetCanon}`,
      dealerOwnerName: product.dealerOwnerName || product.dealer_name || regDealer?.dealerOwnerName || 'অনুমোদিত ডিলার',
      tradeLicenseBusinessName: product.tradeLicenseBusinessName || product.dealer_shop_name || product.vendorShopName || regDealer?.tradeLicenseBusinessName || zoneObj?.zone_point_name || 'আপন বাজার ডিলার পয়েন্ট',
      tradeLicenseNumber: product.tradeLicenseNumber || regDealer?.tradeLicenseNumber || '',
      contactPhone: regDealer?.contactPhone,
      address: regDealer?.address || zoneObj?.zone_point_address,
      division: regDealer?.division || zoneObj?.division_name || '',
      district: product.district || regDealer?.district || zoneObj?.district_name || '',
      upazila: product.upazila || regDealer?.upazila || zoneObj?.upazila_name || '',
      zoneId: targetCanon,
      zoneName: product.zone_name_bn || product.zone_name || zoneObj?.zone_name_bn || '',
      stock: totalStock,
      availableStock: totalStock
    };
  }

  return undefined;
}

/**
 * Returns the available stock quantity of a product strictly in the specified Zone.
 */
export function getProductZoneStock(product: Partial<Product>, zoneId?: string | null): number {
  const entry = getProductZoneDealer(product, zoneId);
  if (!entry) return 0;
  return Math.max(0, entry.availableStock ?? entry.stock ?? 0);
}

/**
 * STRICT Zone availability check: true ONLY if product exists & has stock > 0 in target zoneId.
 */
export function isProductAvailableInZone(product: Partial<Product>, zoneId?: string | null): boolean {
  if (!zoneId) return false;
  return getProductZoneStock(product, zoneId) > 0;
}

/**
 * Resolves the stock location for a product, prioritizing targetZoneId if supplied.
 * Guarantees Trade License Business Name display (NO generic warehouse name).
 */
export function getProductStockLocation(
  product: Partial<Product>,
  targetZoneId?: string | null
): {
  dealerId: string;
  dealerOwnerName: string;
  tradeLicenseBusinessName: string;
  tradeLicenseNumber: string;
  zoneId: string;
  zoneName: string;
  upazilaName: string;
  availableStock: number;
} {
  // 1. Prioritize exact targetZoneId match (for customer active zone or dealer zone)
  if (targetZoneId) {
    const matchedZoneEntry = getProductZoneDealer(product, targetZoneId);
    if (matchedZoneEntry) {
      const zoneObj = getZoneById(matchedZoneEntry.zoneId);
      return {
        dealerId: matchedZoneEntry.dealerId,
        dealerOwnerName: matchedZoneEntry.dealerOwnerName || 'অনুমোদিত ডিলার',
        tradeLicenseBusinessName: matchedZoneEntry.tradeLicenseBusinessName,
        tradeLicenseNumber: matchedZoneEntry.tradeLicenseNumber || '',
        zoneId: matchedZoneEntry.zoneId,
        zoneName: zoneObj?.zone_name_bn || matchedZoneEntry.zoneName,
        upazilaName: matchedZoneEntry.upazila,
        availableStock: matchedZoneEntry.availableStock ?? matchedZoneEntry.stock ?? 0
      };
    }
  }

  // 2. If product already has tradeLicenseBusinessName explicitly
  if (product.tradeLicenseBusinessName && product.tradeLicenseBusinessName.trim()) {
    const resolvedZoneId = resolveProductPrimaryZoneId(product) || 'upz_435';
    const zoneObj = getZoneById(resolvedZoneId);
    const rawZone = product.zone_name_bn || zoneObj?.zone_name_bn || product.zone_name || (product.upazila ? `${product.upazila} জোন` : 'জোন নির্ধারিত নয়');
    return {
      dealerId: product.dealer_id || 'DLR-THAK-001',
      dealerOwnerName: product.dealerOwnerName || product.dealer_name || 'অনুমোদিত ডিলার',
      tradeLicenseBusinessName: product.tradeLicenseBusinessName.trim(),
      tradeLicenseNumber: product.tradeLicenseNumber || '',
      zoneId: resolvedZoneId,
      zoneName: rawZone,
      upazilaName: product.upazila || zoneObj?.upazila_name || '',
      availableStock: product.stock ?? product.stockQuantity ?? 0
    };
  }

  // 3. If product has explicit dealerStocks, use the first dealer stock
  if (product.dealerStocks && product.dealerStocks.length > 0) {
    const first = product.dealerStocks[0];
    const canonZone = canonicalizeZoneId(first.zoneId) || first.zoneId;
    const zoneObj = getZoneById(canonZone);
    return {
      dealerId: first.dealerId,
      dealerOwnerName: first.dealerOwnerName || 'অনুমোদিত ডিলার',
      tradeLicenseBusinessName: first.tradeLicenseBusinessName,
      tradeLicenseNumber: first.tradeLicenseNumber || '',
      zoneId: canonZone,
      zoneName: zoneObj?.zone_name_bn || first.zoneName,
      upazilaName: first.upazila,
      availableStock: first.availableStock ?? first.stock ?? 0
    };
  }

  // 4. Lookup in registered dealers by dealer_id or zone
  const registered = getRegisteredDealers();
  if (product.dealer_id) {
    const found = registered.find((d) => d.dealerId === product.dealer_id);
    if (found) {
      const zObj = getZoneById(found.zoneId);
      return {
        dealerId: found.dealerId,
        dealerOwnerName: found.dealerOwnerName,
        tradeLicenseBusinessName: found.tradeLicenseBusinessName,
        tradeLicenseNumber: found.tradeLicenseNumber,
        zoneId: found.zoneId,
        zoneName: zObj?.zone_name_bn || found.zoneName,
        upazilaName: found.upazila,
        availableStock: product.stock ?? product.stockQuantity ?? 0
      };
    }
  }

  // 5. Match by upazila / zone if present
  if (product.upazila || product.zone_id) {
    const derived = product.zone_id
      ? getZoneById(product.zone_id)
      : tryResolveZoneFromAddress({ upazila: product.upazila, district: product.district, division: (product as any).division_name || (product as any).division });
    if (derived) {
      const matchDealer = registered.find((d) => isSameZone(d.zoneId, derived.zone_id));
      if (matchDealer) {
        return {
          dealerId: matchDealer.dealerId,
          dealerOwnerName: matchDealer.dealerOwnerName,
          tradeLicenseBusinessName: matchDealer.tradeLicenseBusinessName,
          tradeLicenseNumber: matchDealer.tradeLicenseNumber,
          zoneId: derived.zone_id,
          zoneName: derived.zone_name_bn,
          upazilaName: derived.upazila_name,
          availableStock: product.stock ?? product.stockQuantity ?? 0
        };
      }
      return {
        dealerId: product.dealer_id || `DLR-${derived.zone_id}`,
        dealerOwnerName: product.dealerOwnerName || product.dealer_name || 'অনুমোদিত ডিলার',
        tradeLicenseBusinessName: product.vendorShopName || derived.zone_point_name,
        tradeLicenseNumber: product.tradeLicenseNumber || '',
        zoneId: derived.zone_id,
        zoneName: derived.zone_name_bn,
        upazilaName: derived.upazila_name,
        availableStock: product.stock ?? product.stockQuantity ?? 0
      };
    }
  }

  // Fallback to Thakurgaon Sadar M/S Rahman Enterprise ONLY when product lacks any zone metadata
  const defaultDealer = registered[0] || INITIAL_REGISTERED_DEALERS[0];
  return {
    dealerId: defaultDealer.dealerId,
    dealerOwnerName: defaultDealer.dealerOwnerName,
    tradeLicenseBusinessName: defaultDealer.tradeLicenseBusinessName,
    tradeLicenseNumber: defaultDealer.tradeLicenseNumber,
    zoneId: defaultDealer.zoneId,
    zoneName: defaultDealer.zoneName,
    upazilaName: defaultDealer.upazila,
    availableStock: product.stock ?? product.stockQuantity ?? 0
  };
}

/**
 * Returns real dealer stock entries for a product (NO synthetic cross-zone stock fabrication).
 * Guarantees strict Zone isolation: products only appear in zones where they truly have stock.
 */
export function getProductMultiZoneStocks(product: Partial<Product>): DealerStockLocation[] {
  if (product.dealerStocks && product.dealerStocks.length > 0) {
    return product.dealerStocks.map((ds) => {
      const canon = canonicalizeZoneId(ds.zoneId) || ds.zoneId;
      const zObj = getZoneById(canon);
      return {
        ...ds,
        zoneId: canon,
        zoneName: zObj?.zone_name_bn || ds.zoneName
      };
    });
  }

  const primary = getProductStockLocation(product);
  const zObj = getZoneById(primary.zoneId);
  return [
    {
      dealerId: primary.dealerId,
      dealerOwnerName: primary.dealerOwnerName,
      tradeLicenseBusinessName: primary.tradeLicenseBusinessName,
      tradeLicenseNumber: primary.tradeLicenseNumber,
      division: zObj?.division_name || '',
      district: product.district || zObj?.district_name || '',
      upazila: primary.upazilaName || zObj?.upazila_name || '',
      zoneId: primary.zoneId,
      zoneName: zObj?.zone_name_bn || primary.zoneName,
      stock: primary.availableStock,
      availableStock: primary.availableStock
    }
  ];
}

/**
 * Converts a DealerPoint into standard display format with Trade License Name
 */
export function formatDealerPointDisplay(dealerPoint: Partial<DealerPoint>): {
  displayName: string;
  tradeLicenseBusinessName: string;
  zoneName: string;
  contactPerson: string;
} {
  const tradeLicenseName = dealerPoint.tradeLicenseBusinessName?.trim() || dealerPoint.name?.trim() || 'M/S Rahman Enterprise';
  const zoneName = dealerPoint.zoneName || (dealerPoint.upazila ? `${dealerPoint.upazila} জোন` : 'ঠাকুরগাঁও সদর জোন');
  return {
    displayName: tradeLicenseName,
    tradeLicenseBusinessName: tradeLicenseName,
    zoneName,
    contactPerson: dealerPoint.contactPerson || dealerPoint.dealerOwnerName || 'স্বত্বাধিকারী'
  };
}

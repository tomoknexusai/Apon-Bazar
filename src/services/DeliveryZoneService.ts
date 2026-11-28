/**
 * Centralized Delivery Zone Foundation Service
 * Project: Apon Bazar
 * 
 * CORE BUSINESS RULES:
 * 1. Every Bangladesh Upazila/Thana = One Active Delivery Zone (1 Upazila = 1 Zone).
 * 2. Uses the official Bangladesh geographic database (504 Upazilas, 64 Districts, 8 Divisions).
 *    No duplicate or disconnected location database.
 * 3. Stable unique Zone ID = Upazila ID (e.g. upz_435 -> zone_id: upz_435).
 * 4. Dealer Zone is strictly derived from Dealer Division -> District -> Upazila.
 * 5. Customer Zone is strictly identified from Customer Division -> District -> Upazila during checkout.
 * 6. Delivery Decision:
 *    - Dealer Zone ID === Customer Zone ID => WITHIN ZONE
 *    - Dealer Zone ID !== Customer Zone ID => ZONE TO ZONE
 * 7. Delivery Rates are NOT hardcoded permanently: Super Admin configurable via ZoneDeliveryRateConfig.
 */

import {
  BD_UPAZILAS_TABLE,
  BD_DISTRICTS_TABLE,
  BD_DIVISIONS_TABLE,
  BD_UNIONS_TABLE
} from './BangladeshAdministrativeDatabase';
import { UpazilaRecord } from '../types/local-address';

export interface DeliveryZone {
  zone_id: string; // matches Upazila ID, e.g. "upz_435"
  zone_name: string; // e.g. "Thakurgaon Sadar Zone"
  zone_name_bn: string; // e.g. "ঠাকুরগাঁও সদর জোন"
  zone_name_en: string; // e.g. "Thakurgaon Sadar Zone"
  division_id: string; // e.g. "div_55"
  division_name: string; // e.g. "রংপুর"
  division_name_en?: string;
  district_id: string; // e.g. "dist_94"
  district_name: string; // e.g. "ঠাকুরগাঁও"
  district_name_en?: string;
  upazila_id: string; // e.g. "upz_435"
  upazila_name: string; // e.g. "ঠাকুরগাঁও সদর"
  upazila_name_en?: string; // e.g. "Thakurgaon Sadar"
  zone_point_name: string;
  zone_point_address: string;
  latitude?: number;
  longitude?: number;
  operation_office_id?: string;
  operation_office_name?: string;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

export type ZoneDeliveryType = 'WITHIN_ZONE' | 'ZONE_TO_ZONE';

export interface ZoneDeliveryDecision {
  deliveryType: ZoneDeliveryType;
  deliveryTypeBn: string; // "একই জোন (Within Zone)" | "জোন টু জোন (Zone to Zone)"
  isSameZone: boolean;
  isSameDistrict: boolean;
  isSameDivision: boolean;
  appliedReason: string;
}

export interface ZoneDeliveryRateConfig {
  withinZoneBaseRate: number; // e.g. 50 ৳
  zoneToZoneBaseRate: number; // e.g. 100 ৳
  interDistrictBaseRate: number; // e.g. 130 ৳
  interDivisionBaseRate: number; // e.g. 150 ৳
  weightSurchargePerKg: number; // e.g. 20 ৳/kg above 1kg
  freeDeliveryThreshold: number; // e.g. 2500 ৳
  status: 'active' | 'inactive';
  version: number;
  updatedAt: string;
  updatedBy: string;
}

export interface OrderZoneSnapshot {
  customerZone: {
    zone_id: string;
    zone_name: string;
    zone_name_bn: string;
    division: string;
    district: string;
    upazila: string;
  };
  dealerZone: {
    zone_id: string;
    zone_name: string;
    zone_name_bn: string;
    division: string;
    district: string;
    upazila: string;
    dealerId?: string;
    dealerName?: string;
    dealerShopName?: string;
    dealerAddress?: string;
  };
  deliveryType: ZoneDeliveryType;
  deliveryTypeBn: string;
  isSameZone: boolean;
  baseRate: number;
  finalDeliveryCost: number;
  rateBreakdown: string;
  snapshotTimestamp: string;
  rateVersion: number;
}

// Default Super Admin Configurable Rate Store
export const DEFAULT_ZONE_RATE_CONFIG: ZoneDeliveryRateConfig = {
  withinZoneBaseRate: 50,
  zoneToZoneBaseRate: 100,
  interDistrictBaseRate: 130,
  interDivisionBaseRate: 150,
  weightSurchargePerKg: 20,
  freeDeliveryThreshold: 3000,
  status: 'active',
  version: 1,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedBy: 'SUPER_ADMIN'
};

const ZONE_RATE_CONFIG_STORAGE_KEY = 'apon_bazar_zone_delivery_rate_config_v1';
const ZONE_OVERRIDES_STORAGE_KEY = 'apon_bazar_zone_overrides_v1';

// Canonical migration map for any legacy non-canonical upz_* IDs
export const LEGACY_ZONE_ID_ALIASES: Record<string, string> = {
  upz_425: 'upz_422', // Saidpur
  upz_408: 'upz_412', // Dinajpur Sadar
  upz_101: 'upz_493', // Dhaka North (Mirpur)
  upz_490: 'upz_493', // Dhaka North (Mirpur)
  upz_201: 'upz_498', // Chattogram CC (Kotwali)
  upz_060: 'upz_498', // Chattogram CC (Kotwali)
  upz_301: 'upz_495', // Rajshahi CC (Boalia)
  upz_280: 'upz_495', // Rajshahi CC (Boalia)
  upz_501: 'upz_281', // Sylhet Sadar (legacy alias used in seeds)
  upz_410: 'upz_281', // Sylhet Sadar
  upz_220: 'upz_494'  // Khulna CC (Khulna Sadar)
};

export function canonicalizeZoneId(zoneId?: string | null): string | undefined {
  if (!zoneId) return undefined;
  const trimmed = zoneId.trim();
  return LEGACY_ZONE_ID_ALIASES[trimmed] || trimmed;
}

// Internal indexed caches for high performance
let zonesCache: DeliveryZone[] | null = null;
const zoneByIdMap = new Map<string, DeliveryZone>();
const zoneByNameMap = new Map<string, DeliveryZone>();
const zoneByDistrictAndUpazilaMap = new Map<string, DeliveryZone>();
const unionZoneByDistrictAndNameMap = new Map<string, DeliveryZone>();
const unionZoneByNameMap = new Map<string, DeliveryZone>();

// Explicit disambiguation for City Corporation sub-thanas where BD_UNIONS_TABLE overlaps
const CITY_CORP_SUBTHANA_OVERRIDES: Record<string, string> = {
  'ঢাকা_ধানমন্ডি': 'upz_492',
  'ঢাকা_dhanmondi': 'upz_492',
  'ঢাকা_কোতোয়ালী': 'upz_492',
  'ঢাকা_kotoyali': 'upz_492',
  'ঢাকা_kotwali': 'upz_492',
  'ঢাকা_মতিঝিল': 'upz_492',
  'ঢাকা_mothijhil': 'upz_492',
  'ঢাকা_motijheel': 'upz_492',
  'ঢাকা_লালবাগ': 'upz_492',
  'ঢাকা_lalbag': 'upz_492',
  'ঢাকা_পল্টন': 'upz_492',
  'ঢাকা_শাহবাগ': 'upz_492',
  'ঢাকা_রমনা': 'upz_492',
  'ঢাকা_মোহাম্মদপুর': 'upz_493',
  'ঢাকা_মিরপুর': 'upz_493',
  'ঢাকা_mirpur': 'upz_493',
  'ঢাকা_উত্তরা': 'upz_493',
  'ঢাকা_uttara': 'upz_493',
  'ঢাকা_গুলশান': 'upz_493',
  'ঢাকা_gulshan': 'upz_493',
  'ঢাকা_বনানী': 'upz_493',
  'ঢাকা_banani': 'upz_493',
  'ঢাকা_বাড্ডা': 'upz_493',
  'ঢাকা_badda': 'upz_493',
  'চট্টগ্রাম_কোতোয়ালী': 'upz_498',
  'চট্টগ্রাম_kotowali': 'upz_498',
  'চট্টগ্রাম_kotwali': 'upz_498',
  'রাজশাহী_বোয়ালিয়া': 'upz_495',
  'রাজশাহী_boalia': 'upz_495',
  'খুলনা_খুলনাসদর': 'upz_494',
  'খুলনা_khulnasadar': 'upz_494'
};

/**
 * Normalizes text for robust geographical string matching
 */
export function normalizeGeoText(text?: string | null): string {
  if (!text) return '';
  return text
    .normalize('NFC')
    .replace(/\u09AF\u09BC/g, 'য়')
    .replace(/\u09A1\u09BC/g, 'ড়')
    .replace(/\u09A2\u09BC/g, 'ঢ়')
    .replace(/য়/g, 'য়')
    .replace(/ড়/g, 'ড়')
    .replace(/ঢ়/g, 'ঢ়')
    .replace(/কোতয়ালী|কোতয়ালি|কোতোয়ালি|কোতোয়ালী/g, 'কোতোয়ালী')
    .replace(/বোয়ালিয়া|বোয়ালিয়া/g, 'বোয়ালিয়া')
    .replace(/চট্রগ্রাম|চট্টগ্রাম|chattogram|chittagong/gi, 'চট্টগ্রাম')
    .replace(/thakurgaon/gi, 'ঠাকুরগাঁও')
    .replace(/dhaka/gi, 'ঢাকা')
    .replace(/rajshahi/gi, 'রাজশাহী')
    .replace(/sylhet|sylet/gi, 'সিলেট')
    .replace(/khulna/gi, 'খুলনা')
    .replace(/dinajpur/gi, 'দিনাজপুর')
    .replace(/saidpur|syedpur/gi, 'সৈয়দপুর')
    .toLowerCase()
    .trim()
    .replace(/[^\u0980-\u09FFa-z0-9]/g, '');
}

/**
 * Builds standard DeliveryZone from UpazilaRecord
 */
function buildDeliveryZoneFromUpazila(upz: UpazilaRecord, overrides?: Partial<DeliveryZone>): DeliveryZone {
  const zoneNameEn = upz.nameEn ? `${upz.nameEn} Zone` : `${upz.nameBn} Zone`;
  const zoneNameBn = `${upz.nameBn} জোন`;

  return {
    zone_id: upz.id,
    zone_name: zoneNameEn,
    zone_name_bn: zoneNameBn,
    zone_name_en: zoneNameEn,
    division_id: upz.divisionId || upz.division_id || '',
    division_name: upz.divisionName || '',
    division_name_en: upz.divisionName,
    district_id: upz.districtId || upz.district_id || '',
    district_name: upz.districtName || '',
    district_name_en: upz.districtName,
    upazila_id: upz.id,
    upazila_name: upz.nameBn,
    upazila_name_en: upz.nameEn,
    zone_point_name: `${upz.nameBn} জোন পয়েন্ট`,
    zone_point_address: `${upz.nameBn}, ${upz.districtName}`,
    operation_office_id: `office_${upz.id}`,
    operation_office_name: `${upz.nameBn} অপারেশন অফিস`,
    status: 'active',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

/**
 * Load Super Admin zone overrides from storage
 */
export function getZoneOverrides(): Record<string, Partial<DeliveryZone>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ZONE_OVERRIDES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (err) {
    console.error('Failed to load zone overrides:', err);
    return {};
  }
}

/**
 * Save zone override by Super Admin (e.g. custom point, status, coordinates)
 */
export function saveZoneOverride(zoneId: string, override: Partial<DeliveryZone>): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const current = getZoneOverrides();
    current[zoneId] = { ...(current[zoneId] || {}), ...override, updated_at: new Date().toISOString() };
    localStorage.setItem(ZONE_OVERRIDES_STORAGE_KEY, JSON.stringify(current));
    // Invalidate cache
    zonesCache = null;
    zoneByIdMap.clear();
    zoneByNameMap.clear();
    zoneByDistrictAndUpazilaMap.clear();
    unionZoneByDistrictAndNameMap.clear();
    unionZoneByNameMap.clear();
    return true;
  } catch (err) {
    console.error('Failed to save zone override:', err);
    return false;
  }
}

/**
 * Returns all active Bangladesh Upazila Delivery Zones
 */
export function getAllDeliveryZones(): DeliveryZone[] {
  if (zonesCache) return zonesCache;

  const overrides = getZoneOverrides();
  const list: DeliveryZone[] = [];

  BD_UPAZILAS_TABLE.forEach((upz) => {
    const override = overrides[upz.id] || {};
    const zone = buildDeliveryZoneFromUpazila(upz, override);
    list.push(zone);

    zoneByIdMap.set(zone.zone_id, zone);
    zoneByIdMap.set(upz.id, zone);

    const keyNameBn = normalizeGeoText(zone.upazila_name);
    const keyNameEn = normalizeGeoText(zone.upazila_name_en);
    if (keyNameBn) zoneByNameMap.set(keyNameBn, zone);
    if (keyNameEn) zoneByNameMap.set(keyNameEn, zone);

    const distNorm = normalizeGeoText(zone.district_name);
    const distUpzKeyBn = `${distNorm}_${keyNameBn}`;
    const distUpzKeyEn = `${normalizeGeoText(zone.district_name_en)}_${keyNameEn}`;
    if (distUpzKeyBn) zoneByDistrictAndUpazilaMap.set(distUpzKeyBn, zone);
    if (distUpzKeyEn) zoneByDistrictAndUpazilaMap.set(distUpzKeyEn, zone);
  });

  // Index unions (especially City Corporation sub-thanas like Mirpur, Uttara, Gulshan, Dhanmondi, Boalia, Kotwali)
  BD_UNIONS_TABLE.forEach((un) => {
    const parentUpzId = un.upazila_id || un.upazilaId;
    const parentZone = parentUpzId ? zoneByIdMap.get(parentUpzId) : undefined;
    if (!parentZone) return;

    const uDist = normalizeGeoText(un.districtName || parentZone.district_name);
    const uBn = normalizeGeoText(un.unionName || un.union_name_bn);
    const uEn = normalizeGeoText(un.unionNameEn || un.union_name_en);

    if (uBn) {
      if (uDist && !unionZoneByDistrictAndNameMap.has(`${uDist}_${uBn}`)) {
        unionZoneByDistrictAndNameMap.set(`${uDist}_${uBn}`, parentZone);
      }
      if (!unionZoneByNameMap.has(uBn)) {
        unionZoneByNameMap.set(uBn, parentZone);
      }
    }
    if (uEn) {
      if (uDist && !unionZoneByDistrictAndNameMap.has(`${uDist}_${uEn}`)) {
        unionZoneByDistrictAndNameMap.set(`${uDist}_${uEn}`, parentZone);
      }
      if (!unionZoneByNameMap.has(uEn)) {
        unionZoneByNameMap.set(uEn, parentZone);
      }
    }
  });

  zonesCache = list;
  return list;
}

/**
 * Find Zone by exact Zone ID or Upazila ID (supporting legacy ID aliases)
 */
export function getZoneById(zoneId?: string | null): DeliveryZone | undefined {
  if (!zoneId) return undefined;
  getAllDeliveryZones(); // ensure cache populated
  const direct = zoneByIdMap.get(zoneId.trim());
  if (direct) return direct;
  const canonical = canonicalizeZoneId(zoneId);
  return canonical ? zoneByIdMap.get(canonical) : undefined;
}

/**
 * Strictly compares two zone IDs after canonical normalization
 */
export function isSameZone(zoneIdA?: string | null, zoneIdB?: string | null): boolean {
  const a = canonicalizeZoneId(zoneIdA);
  const b = canonicalizeZoneId(zoneIdB);
  return Boolean(a && b && a === b);
}

/**
 * STRICT Zone resolution from Upazila/Thana & District (NEVER falls back silently to Thakurgaon or arbitrary upazila).
 * Returns undefined when no canonical Zone matches.
 */
export function tryResolveZoneFromUpazila(
  upazilaIdOrName?: string | null,
  districtIdOrName?: string | null,
  _divisionIdOrName?: string | null
): DeliveryZone | undefined {
  getAllDeliveryZones();
  if (!upazilaIdOrName || !upazilaIdOrName.trim()) return undefined;

  // 1. Direct Upazila/Zone ID match
  const byId = getZoneById(upazilaIdOrName);
  if (byId) return byId;

  const normUpz = normalizeGeoText(upazilaIdOrName);
  const normDist = normalizeGeoText(districtIdOrName);
  if (!normUpz) return undefined;

  // 2. Explicit City Corporation sub-thana override check (e.g. Dhaka -> Dhanmondi vs Mirpur)
  if (normDist) {
    for (const [overrideKey, targetUpzId] of Object.entries(CITY_CORP_SUBTHANA_OVERRIDES)) {
      const [oDistRaw, oUpzRaw] = overrideKey.split('_');
      if (normalizeGeoText(oDistRaw) === normDist && normalizeGeoText(oUpzRaw) === normUpz) {
        const z = zoneByIdMap.get(targetUpzId);
        if (z) return z;
      }
    }
  }

  // 3. District + Upazila compound match
  if (normDist) {
    const matched = zoneByDistrictAndUpazilaMap.get(`${normDist}_${normUpz}`);
    if (matched) return matched;

    // 4. District + City Corp Sub-thana / Union match
    const unionMatch = unionZoneByDistrictAndNameMap.get(`${normDist}_${normUpz}`);
    if (unionMatch) return unionMatch;
  }

  // 5. Unambiguous Upazila name match across upazilas (only if district agrees or no district provided)
  const matchedByName = zoneByNameMap.get(normUpz);
  if (matchedByName) {
    if (!normDist || normalizeGeoText(matchedByName.district_name) === normDist) {
      return matchedByName;
    }
  }

  // 6. Substring search within District's upazilas
  for (const z of zonesCache || []) {
    const zUpz = normalizeGeoText(z.upazila_name);
    const zUpzEn = normalizeGeoText(z.upazila_name_en);
    const upzMatches =
      (zUpz && (zUpz === normUpz || zUpz.includes(normUpz) || normUpz.includes(zUpz))) ||
      (zUpzEn && (zUpzEn === normUpz || zUpzEn.includes(normUpz)));
    if (upzMatches) {
      if (
        !normDist ||
        normalizeGeoText(z.district_name) === normDist ||
        normalizeGeoText(z.district_name).includes(normDist) ||
        normDist.includes(normalizeGeoText(z.district_name))
      ) {
        return z;
      }
    }
  }

  // 7. Union fallback without district ONLY if district was omitted
  if (!normDist) {
    // Check city corp sub-thana override by name alone
    for (const [overrideKey, targetUpzId] of Object.entries(CITY_CORP_SUBTHANA_OVERRIDES)) {
      const [, oUpzRaw] = overrideKey.split('_');
      if (normalizeGeoText(oUpzRaw) === normUpz) {
        const z = zoneByIdMap.get(targetUpzId);
        if (z) return z;
      }
    }
    const unionAlone = unionZoneByNameMap.get(normUpz);
    if (unionAlone) return unionAlone;
  }

  return undefined;
}

/**
 * STRICT Zone resolution from an address object (NEVER falls back silently to another zone).
 */
export function tryResolveZoneFromAddress(
  address?: {
    zoneId?: string | null;
    zoneName?: string | null;
    upazila?: string | null;
    district?: string | null;
    division?: string | null;
    unionName?: string | null;
    area?: string | null;
    fullServiceAddress?: string | null;
  } | null
): DeliveryZone | undefined {
  if (!address) return undefined;

  if (address.zoneId) {
    const byId = getZoneById(address.zoneId);
    if (byId) return byId;
  }

  if (address.upazila) {
    const byUpz = tryResolveZoneFromUpazila(address.upazila, address.district, address.division);
    if (byUpz) return byUpz;
  }

  if (address.zoneName) {
    const byName = resolveZoneFromNameOrText(address.zoneName);
    if (byName) return byName;
  }

  if (address.unionName && address.district) {
    const byUnion = tryResolveZoneFromUpazila(address.unionName, address.district, address.division);
    if (byUnion) return byUnion;
  }

  if (address.fullServiceAddress && address.fullServiceAddress.trim()) {
    const byFull = resolveZoneFromNameOrText(address.fullServiceAddress);
    if (byFull) return byFull;
  }

  return undefined;
}

/**
 * STRICT Zone resolution for a UserProfile (NEVER defaults to Thakurgaon unless user is actually there).
 */
export function resolveStrictUserZone(
  user?: {
    zoneId?: string | null;
    zoneName?: string | null;
    mandatoryAddress?: {
      zoneId?: string | null;
      upazila?: string;
      district?: string;
      division?: string;
      unionName?: string;
      fullServiceAddress?: string;
    } | null;
  } | null
): DeliveryZone | undefined {
  if (!user) return undefined;
  if (user.zoneId) {
    const byId = getZoneById(user.zoneId);
    if (byId) return byId;
  }
  if (user.zoneName) {
    const byName = resolveZoneFromNameOrText(user.zoneName);
    if (byName) return byName;
  }
  if (user.mandatoryAddress) {
    return tryResolveZoneFromAddress(user.mandatoryAddress);
  }
  return undefined;
}

/**
 * Automatically identify Delivery Zone from Division -> District -> Upazila/Thana
 * Core Rule: 1 Upazila/Thana = 1 Delivery Zone
 */
export function getZoneByUpazila(
  upazilaIdOrName?: string | null,
  districtIdOrName?: string | null,
  divisionIdOrName?: string | null
): DeliveryZone {
  const strictMatch = tryResolveZoneFromUpazila(upazilaIdOrName, districtIdOrName, divisionIdOrName);
  if (strictMatch) return strictMatch;

  // Fallback: match by District
  if (districtIdOrName) {
    const normDist = normalizeGeoText(districtIdOrName);
    const districtZones = (zonesCache || []).filter(
      (z) => normalizeGeoText(z.district_name).includes(normDist) || normDist.includes(normalizeGeoText(z.district_name))
    );
    if (districtZones.length > 0) {
      const sadar = districtZones.find(
        (z) =>
          z.upazila_name.includes('সদর') ||
          (z.upazila_name_en && z.upazila_name_en.toLowerCase().includes('sadar')) ||
          z.upazila_name.includes('সিটি কর্পোরেশন') ||
          (z.upazila_name_en && z.upazila_name_en.toLowerCase().includes('city corporation'))
      );
      return sadar || districtZones[0];
    }
  }

  // Safe Default: Thakurgaon Sadar Zone
  const fallback = zoneByIdMap.get('upz_435') || (zonesCache && zonesCache[0]);
  if (fallback) return fallback;

  return {
    zone_id: 'upz_435',
    zone_name: 'Thakurgaon Sadar Zone',
    zone_name_bn: 'ঠাকুরগাঁও সদর জোন',
    zone_name_en: 'Thakurgaon Sadar Zone',
    division_id: 'div_55',
    division_name: 'রংপুর',
    district_id: 'dist_94',
    district_name: 'ঠাকুরগাঁও',
    upazila_id: 'upz_435',
    upazila_name: 'ঠাকুরগাঁও সদর',
    zone_point_name: 'ঠাকুরগাঁও সদর জোন পয়েন্ট',
    zone_point_address: 'ঠাকুরগাঁও সদর, ঠাকুরগাঁও',
    status: 'active',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
}

/**
 * Resolve canonical DeliveryZone from a Zone Name, Upazila Name, or District Name (Bangla or English)
 */
export function resolveZoneFromNameOrText(zoneText?: string | null): DeliveryZone | undefined {
  if (!zoneText || !zoneText.trim()) return undefined;
  const allZones = getAllDeliveryZones();
  const trimmed = zoneText.trim();

  // Direct Zone ID
  const directById = getZoneById(trimmed);
  if (directById) return directById;

  const normText = normalizeGeoText(trimmed);
  if (!normText) return undefined;

  // Check City Corp sub-thana override embedded in text
  for (const [overrideKey, targetUpzId] of Object.entries(CITY_CORP_SUBTHANA_OVERRIDES)) {
    const [, oUpzRaw] = overrideKey.split('_');
    const normSub = normalizeGeoText(oUpzRaw);
    if (normSub && (normText === normSub || normText.includes(normSub))) {
      const z = zoneByIdMap.get(targetUpzId);
      if (z) return z;
    }
  }

  // Exact match on zone_name / zone_name_bn / upazila_name / upazila_name_en
  const exactZone = allZones.find((z) => {
    const candidates = [
      z.zone_name,
      z.zone_name_bn,
      z.zone_name_en,
      z.upazila_name,
      z.upazila_name_en
    ];
    return candidates.some((c) => c && normalizeGeoText(c) === normText);
  });
  if (exactZone) return exactZone;

  // Exact or close District match
  const aliasDist =
    normText.includes('চট্টগ্রাম')
      ? 'চট্টগ্রাম'
      : normText.includes('ঠাকুরগাঁও')
      ? 'ঠাকুরগাঁও'
      : null;

  const districtMatches = allZones.filter((z) => {
    const dBn = normalizeGeoText(z.district_name);
    const dEn = normalizeGeoText(z.district_name_en);
    if (aliasDist && dBn === normalizeGeoText(aliasDist)) return true;
    return (
      (dBn && (dBn === normText || normText.includes(dBn))) ||
      (dEn && (dEn === normText || normText.includes(dEn)))
    );
  });

  if (districtMatches.length > 0) {
    const upzInDistrict = districtMatches.find((z) => {
      const uBn = normalizeGeoText(z.upazila_name);
      const uEn = normalizeGeoText(z.upazila_name_en);
      return (uBn && normText.includes(uBn)) || (uEn && normText.includes(uEn));
    });
    if (upzInDistrict) return upzInDistrict;

    const sadar = districtMatches.find(
      (z) =>
        z.upazila_name.includes('সদর') ||
        (z.upazila_name_en && z.upazila_name_en.toLowerCase().includes('sadar')) ||
        z.upazila_name.includes('সিটি কর্পোরেশন') ||
        (z.upazila_name_en && z.upazila_name_en.toLowerCase().includes('city corporation'))
    );
    return sadar || districtMatches[0];
  }

  // Substring match against zone_name / upazila
  const partialZone = allZones.find((z) => {
    const zBn = normalizeGeoText(z.zone_name_bn);
    const zEn = normalizeGeoText(z.zone_name_en);
    const uBn = normalizeGeoText(z.upazila_name);
    const uEn = normalizeGeoText(z.upazila_name_en);
    return (
      (zBn && (normText.includes(zBn) || zBn.includes(normText))) ||
      (zEn && (normText.includes(zEn) || zEn.includes(normText))) ||
      (uBn && (normText.includes(uBn) || uBn.includes(normText))) ||
      (uEn && (normText.includes(uEn) || uEn.includes(normText)))
    );
  });
  return partialZone;
}

/**
 * Resolve Dealer/Shop DeliveryZone from explicit zoneId / zoneName first, then mandatoryAddress.
 */
export function resolveDealerZone(
  dealer?: {
    zoneId?: string | null;
    zoneName?: string | null;
    mandatoryAddress?: {
      upazila?: string;
      district?: string;
      division?: string;
      fullServiceAddress?: string;
    } | null;
  } | null
): DeliveryZone {
  const strict = resolveStrictUserZone(dealer);
  if (strict) return strict;
  return getZoneByUpazila('ঠাকুরগাঁও সদর', 'ঠাকুরগাঁও', 'রংপুর');
}

/**
 * Determine Dealer/Seller Zone from Dealer registered address (or optional explicit zoneId/zoneName)
 * Rule: Dealer/Seller Division -> District -> Upazila/Thana => Zone ID = Upazila ID
 */
export function getZoneForDealer(
  dealerAddress?: {
    upazila?: string;
    district?: string;
    division?: string;
    fullServiceAddress?: string;
  } | null,
  explicitZone?: { zoneId?: string | null; zoneName?: string | null } | string | null
): DeliveryZone {
  if (explicitZone) {
    const zId = typeof explicitZone === 'string' ? explicitZone : explicitZone.zoneId;
    const zName = typeof explicitZone === 'string' ? explicitZone : explicitZone.zoneName;
    if (zId) {
      const byId = getZoneById(zId);
      if (byId) return byId;
    }
    if (zName) {
      const byName = resolveZoneFromNameOrText(zName);
      if (byName) return byName;
    }
  }
  if (!dealerAddress || (!dealerAddress.upazila && !dealerAddress.district && !dealerAddress.division)) {
    return getZoneByUpazila('ঠাকুরগাঁও সদর', 'ঠাকুরগাঁও', 'রংপুর');
  }

  return getZoneByUpazila(
    dealerAddress.upazila,
    dealerAddress.district,
    dealerAddress.division
  );
}

/**
 * Determine Customer Delivery Zone from Customer selected checkout location
 * Rule: Customer Division -> District -> Upazila/Thana => Customer Zone
 */
export function getZoneForCustomer(
  customerAddress?: {
    upazila?: string;
    district?: string;
    division?: string;
    fullServiceAddress?: string;
  } | null
): DeliveryZone {
  if (!customerAddress) {
    return getZoneByUpazila('ঠাকুরগাঁও সদর', 'ঠাকুরগাঁও', 'রংপুর');
  }

  return getZoneByUpazila(
    customerAddress.upazila,
    customerAddress.district,
    customerAddress.division
  );
}

/**
 * Compares Dealer Zone ID vs Customer Zone ID
 * Case A — Same Zone:
 *   Dealer Zone ID = Customer Zone ID => WITHIN ZONE
 * Case B — Different Zone:
 *   Dealer Zone ID != Customer Zone ID => ZONE TO ZONE
 */
export function determineZoneDeliveryType(
  dealerZone: DeliveryZone | null,
  customerZone: DeliveryZone | null
): ZoneDeliveryDecision {
  const dZone = dealerZone || getZoneByUpazila('ঠাকুরগাঁও সদর', 'ঠাকুরগাঁও', 'রংপুর');
  const cZone = customerZone || getZoneByUpazila('ঠাকুরগাঁও সদর', 'ঠাকুরগাঁও', 'রংপুর');

  const isSameZone = dZone.zone_id === cZone.zone_id;
  const isSameDistrict = normalizeGeoText(dZone.district_name) === normalizeGeoText(cZone.district_name);
  const isSameDivision = normalizeGeoText(dZone.division_name) === normalizeGeoText(cZone.division_name);

  if (isSameZone) {
    return {
      deliveryType: 'WITHIN_ZONE',
      deliveryTypeBn: 'একই জোন ডেলিভারি (Within Zone)',
      isSameZone: true,
      isSameDistrict: true,
      isSameDivision: true,
      appliedReason: `ডিলার জোন (${dZone.zone_name_bn}) এবং গ্রাহক জোন (${cZone.zone_name_bn}) একই। তাই এটি Within Zone ডেলিভারি।`
    };
  }

  return {
    deliveryType: 'ZONE_TO_ZONE',
    deliveryTypeBn: 'জোন টু জোন ডেলিভারি (Zone to Zone)',
    isSameZone: false,
    isSameDistrict,
    isSameDivision,
    appliedReason: `ডিলার জোন (${dZone.zone_name_bn}) এবং গ্রাহক জোন (${cZone.zone_name_bn}) ভিন্ন। তাই এটি Zone-to-Zone ডেলিভারি।`
  };
}

/**
 * Read configurable Super Admin Zone Delivery Rates
 */
export function getStoredZoneRateConfig(): ZoneDeliveryRateConfig {
  if (typeof window === 'undefined') return DEFAULT_ZONE_RATE_CONFIG;
  try {
    const raw = localStorage.getItem(ZONE_RATE_CONFIG_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(ZONE_RATE_CONFIG_STORAGE_KEY, JSON.stringify(DEFAULT_ZONE_RATE_CONFIG));
      return DEFAULT_ZONE_RATE_CONFIG;
    }
    return { ...DEFAULT_ZONE_RATE_CONFIG, ...JSON.parse(raw) };
  } catch (err) {
    console.error('Failed to read zone rate config:', err);
    return DEFAULT_ZONE_RATE_CONFIG;
  }
}

/**
 * Save Super Admin Zone Delivery Rates (Not hard-coded)
 */
export function saveStoredZoneRateConfig(config: ZoneDeliveryRateConfig): { success: boolean; message: string } {
  if (typeof window === 'undefined') return { success: false, message: 'Window not available' };
  try {
    const updated: ZoneDeliveryRateConfig = {
      ...config,
      version: (config.version || 1) + 1,
      updatedAt: new Date().toISOString()
    };
    localStorage.setItem(ZONE_RATE_CONFIG_STORAGE_KEY, JSON.stringify(updated));
    return { success: true, message: 'জোন ডেলিভারি রেট কনফিগারেশন সফলভাবে আপডেট করা হয়েছে।' };
  } catch (err) {
    return { success: false, message: (err as Error).message };
  }
}

const ZONE_COORDINATES_LOOKUP: Record<string, { lat: number; lng: number }> = {
  // Specific Upazila / City Corporation Zone Centers
  upz_435: { lat: 26.0333, lng: 88.4667 }, // Thakurgaon Sadar
  upz_412: { lat: 25.6279, lng: 88.6332 }, // Dinajpur Sadar
  upz_422: { lat: 25.7785, lng: 88.8974 }, // Saidpur
  upz_493: { lat: 23.8067, lng: 90.3686 }, // Dhaka North City Corporation
  upz_495: { lat: 24.3636, lng: 88.6241 }, // Rajshahi City Corporation
  upz_498: { lat: 22.3569, lng: 91.7832 }, // Chattogram City Corporation
  upz_281: { lat: 24.8949, lng: 91.8687 }, // Sylhet Sadar
  upz_494: { lat: 22.8456, lng: 89.5403 }, // Khulna City Corporation
  // District Centers (Bangla & English normalized keys)
  'ঠাকুরগাঁও': { lat: 26.0333, lng: 88.4667 },
  'thakurgaon': { lat: 26.0333, lng: 88.4667 },
  'দিনাজপুর': { lat: 25.6279, lng: 88.6332 },
  'dinajpur': { lat: 25.6279, lng: 88.6332 },
  'নীলফামারী': { lat: 25.9317, lng: 88.8560 },
  'nilphamari': { lat: 25.9317, lng: 88.8560 },
  'সৈয়দপুর': { lat: 25.7785, lng: 88.8974 },
  'saidpur': { lat: 25.7785, lng: 88.8974 },
  'পঞ্চগড়': { lat: 26.3411, lng: 88.5542 },
  'panchagarh': { lat: 26.3411, lng: 88.5542 },
  'রংপুর': { lat: 25.7439, lng: 89.2752 },
  'rangpur': { lat: 25.7439, lng: 89.2752 },
  'কুড়িগ্রাম': { lat: 25.8054, lng: 89.6361 },
  'kurigram': { lat: 25.8054, lng: 89.6361 },
  'লালমনিরহাট': { lat: 25.9923, lng: 89.2847 },
  'lalmonirhat': { lat: 25.9923, lng: 89.2847 },
  'গাইবান্ধা': { lat: 25.3287, lng: 89.5280 },
  'gaibandha': { lat: 25.3287, lng: 89.5280 },
  'ঢাকা': { lat: 23.7461, lng: 90.3742 },
  'dhaka': { lat: 23.7461, lng: 90.3742 },
  'গাজীপুর': { lat: 23.9999, lng: 90.4203 },
  'gazipur': { lat: 23.9999, lng: 90.4203 },
  'নারায়ণগঞ্জ': { lat: 23.6238, lng: 90.5000 },
  'নারায়ণগঞ্জ': { lat: 23.6238, lng: 90.5000 },
  'narayanganj': { lat: 23.6238, lng: 90.5000 },
  'সাভার': { lat: 23.8583, lng: 90.2667 },
  'savar': { lat: 23.8583, lng: 90.2667 },
  'চট্টগ্রাম': { lat: 22.3569, lng: 91.7832 },
  'চট্রগ্রাম': { lat: 22.3569, lng: 91.7832 },
  'chattogram': { lat: 22.3569, lng: 91.7832 },
  'chittagong': { lat: 22.3569, lng: 91.7832 },
  'কক্সবাজার': { lat: 21.4272, lng: 92.0058 },
  "cox's bazar": { lat: 21.4272, lng: 92.0058 },
  'কুমিল্লা': { lat: 23.4607, lng: 91.1809 },
  'cumilla': { lat: 23.4607, lng: 91.1809 },
  'রাজশাহী': { lat: 24.3636, lng: 88.6241 },
  'rajshahi': { lat: 24.3636, lng: 88.6241 },
  'বগুড়া': { lat: 24.8465, lng: 89.3773 },
  'বগুড়া': { lat: 24.8465, lng: 89.3773 },
  'bogura': { lat: 24.8465, lng: 89.3773 },
  'সিলেট': { lat: 24.8949, lng: 91.8687 },
  'sylhet': { lat: 24.8949, lng: 91.8687 },
  'খুলনা': { lat: 22.8456, lng: 89.5403 },
  'khulna': { lat: 22.8456, lng: 89.5403 },
  'যশোর': { lat: 23.1634, lng: 89.2182 },
  'jashore': { lat: 23.1634, lng: 89.2182 },
  'jessore': { lat: 23.1634, lng: 89.2182 },
  'বরিশাল': { lat: 22.7010, lng: 90.3535 },
  'barishal': { lat: 22.7010, lng: 90.3535 },
  'ময়মনসিংহ': { lat: 24.7471, lng: 90.4203 },
  'ময়মনসিংহ': { lat: 24.7471, lng: 90.4203 },
  'mymensingh': { lat: 24.7471, lng: 90.4203 }
};

const DIVISION_CENTER_COORDS: Record<string, { lat: number; lng: number }> = {
  'ঢাকা': { lat: 23.7461, lng: 90.3742 },
  'dhaka': { lat: 23.7461, lng: 90.3742 },
  'রংপুর': { lat: 25.7439, lng: 89.2752 },
  'rangpur': { lat: 25.7439, lng: 89.2752 },
  'চট্টগ্রাম': { lat: 22.3569, lng: 91.7832 },
  'chattogram': { lat: 22.3569, lng: 91.7832 },
  'রাজশাহী': { lat: 24.3636, lng: 88.6241 },
  'rajshahi': { lat: 24.3636, lng: 88.6241 },
  'সিলেট': { lat: 24.8949, lng: 91.8687 },
  'sylhet': { lat: 24.8949, lng: 91.8687 },
  'খুলনা': { lat: 22.8456, lng: 89.5403 },
  'khulna': { lat: 22.8456, lng: 89.5403 },
  'বরিশাল': { lat: 22.7010, lng: 90.3535 },
  'barishal': { lat: 22.7010, lng: 90.3535 },
  'ময়মনসিংহ': { lat: 24.7471, lng: 90.4203 },
  'ময়মনসিংহ': { lat: 24.7471, lng: 90.4203 },
  'mymensingh': { lat: 24.7471, lng: 90.4203 }
};

function haversineKmInternal(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Returns authoritative center coordinates for a canonical zone, district, upazila, or address.
 */
export function getZoneCenterCoordinates(
  target?:
    | DeliveryZone
    | {
        zoneId?: string | null;
        zone_id?: string | null;
        upazila?: string | null;
        district?: string | null;
        division?: string | null;
      }
    | string
    | null
): { lat: number; lng: number } {
  if (!target) return { lat: 23.7461, lng: 90.3742 };

  if (typeof target === 'string') {
    const canon = canonicalizeZoneId(target);
    if (canon && ZONE_COORDINATES_LOOKUP[canon]) return ZONE_COORDINATES_LOOKUP[canon];
    const norm = target.trim().toLowerCase();
    if (ZONE_COORDINATES_LOOKUP[norm]) return ZONE_COORDINATES_LOOKUP[norm];
    const resolved = getZoneById(target) || resolveZoneFromNameOrText(target);
    if (resolved) return getZoneCenterCoordinates(resolved);
    return { lat: 23.7461, lng: 90.3742 };
  }

  const rawZoneId = 'zone_id' in target ? target.zone_id : target.zoneId;
  const canonZoneId = canonicalizeZoneId(rawZoneId);
  if (canonZoneId && ZONE_COORDINATES_LOOKUP[canonZoneId]) {
    return ZONE_COORDINATES_LOOKUP[canonZoneId];
  }

  const resolvedZone =
    'zone_name' in target && target.zone_id
      ? (target as DeliveryZone)
      : tryResolveZoneFromAddress({
          zoneId: rawZoneId,
          upazila: 'upazila_name' in target ? target.upazila_name : target.upazila,
          district: 'district_name' in target ? target.district_name : target.district,
          division: 'division_name' in target ? target.division_name : target.division
        });

  if (resolvedZone) {
    if (ZONE_COORDINATES_LOOKUP[resolvedZone.zone_id]) {
      return ZONE_COORDINATES_LOOKUP[resolvedZone.zone_id];
    }
    const upzKey = resolvedZone.upazila_name?.trim().toLowerCase();
    if (upzKey && ZONE_COORDINATES_LOOKUP[upzKey]) return ZONE_COORDINATES_LOOKUP[upzKey];
    const distKey = resolvedZone.district_name?.trim().toLowerCase();
    if (distKey && ZONE_COORDINATES_LOOKUP[distKey]) return ZONE_COORDINATES_LOOKUP[distKey];
    const distEnKey = resolvedZone.district_name_en?.trim().toLowerCase();
    if (distEnKey && ZONE_COORDINATES_LOOKUP[distEnKey]) return ZONE_COORDINATES_LOOKUP[distEnKey];
    const divKey = resolvedZone.division_name?.trim().toLowerCase();
    if (divKey && DIVISION_CENTER_COORDS[divKey]) return DIVISION_CENTER_COORDS[divKey];
  }

  const distRaw = ('district_name' in target ? target.district_name : target.district)?.trim().toLowerCase();
  if (distRaw && ZONE_COORDINATES_LOOKUP[distRaw]) return ZONE_COORDINATES_LOOKUP[distRaw];
  const divRaw = ('division_name' in target ? target.division_name : target.division)?.trim().toLowerCase();
  if (divRaw && DIVISION_CENTER_COORDS[divRaw]) return DIVISION_CENTER_COORDS[divRaw];

  return { lat: 23.7461, lng: 90.3742 };
}

/**
 * Checks whether (lat, lng) are valid and geographically plausible for the given zone/address
 * (prevents stale cross-district coords like Dhaka 23.7461,90.3742 or 68.7 KM Dinajpur coords on Thakurgaon upz_435).
 */
export function areCoordinatesPlausibleForZone(
  lat: number | undefined | null,
  lng: number | undefined | null,
  target?:
    | DeliveryZone
    | {
        zoneId?: string | null;
        zone_id?: string | null;
        upazila?: string | null;
        district?: string | null;
        division?: string | null;
      }
    | string
    | null,
  maxRadiusKm: number = 40
): boolean {
  if (lat === undefined || lng === undefined || lat === null || lng === null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) return false;
  if (lat < 20.5 || lat > 26.7 || lng < 88.0 || lng > 92.7) return false;
  if (!target) return true;

  const center = getZoneCenterCoordinates(target);
  const straightKm = haversineKmInternal(center.lat, center.lng, lat, lng);
  return straightKm <= maxRadiusKm;
}

/**
 * Returns validated coordinates for a zone/address. If stored coordinates are stale or outside the zone,
 * replaces them with the authoritative zone center coordinates.
 */
export function resolveValidatedCoordinatesForZone(
  lat: number | undefined | null,
  lng: number | undefined | null,
  target?:
    | DeliveryZone
    | {
        zoneId?: string | null;
        zone_id?: string | null;
        upazila?: string | null;
        district?: string | null;
        division?: string | null;
      }
    | string
    | null,
  maxRadiusKm: number = 40
): { lat: number; lng: number; wasCorrected: boolean } {
  if (areCoordinatesPlausibleForZone(lat, lng, target, maxRadiusKm)) {
    return { lat: Number(lat), lng: Number(lng), wasCorrected: false };
  }
  const center = getZoneCenterCoordinates(target);
  return { lat: center.lat, lng: center.lng, wasCorrected: true };
}

/**
 * Calculates delivery cost based on Zone Foundation & Super Admin configuration
 */
export function calculateZoneDeliveryCost(params: {
  dealerZone: DeliveryZone | null;
  customerZone: DeliveryZone | null;
  totalWeightKg?: number;
  distanceKm?: number;
  rateConfig?: ZoneDeliveryRateConfig;
  orderSubtotal?: number;
}): {
  deliveryType: ZoneDeliveryType;
  deliveryTypeBn: string;
  baseRate: number;
  weightSurcharge: number;
  totalCost: number;
  explanation: string;
  decision: ZoneDeliveryDecision;
} {
  const config = params.rateConfig || getStoredZoneRateConfig();
  const decision = determineZoneDeliveryType(params.dealerZone, params.customerZone);
  const weightKg = Math.max(0.2, params.totalWeightKg || 1);
  const distKm = Math.max(0.2, params.distanceKm !== undefined ? params.distanceKm : 1);

  let baseRate = config.withinZoneBaseRate;
  let weightSurcharge = 0;

  if (decision.deliveryType === 'WITHIN_ZONE') {
    if (weightKg > 10 && weightKg <= 50) {
      // Within-Zone Local Heavy Fixed Distance Slabs (10-50 KG)
      if (distKm <= 0.5) baseRate = 20;
      else if (distKm <= 1.0) baseRate = 50;
      else if (distKm <= 2.0) baseRate = 70;
      else if (distKm <= 3.0) baseRate = 90;
      else if (distKm <= 5.0) baseRate = 120;
      else if (distKm <= 10.0) baseRate = 180;
      else baseRate = 180 + Math.ceil(distKm - 10) * 10;
      weightSurcharge = 0;
    } else if (weightKg <= 10) {
      // Within-Zone Local Regular Pricing (0-10 KG)
      baseRate = config.withinZoneBaseRate;
      weightSurcharge = 0;
    } else {
      // Above 50 KG heavy within-zone
      baseRate = config.withinZoneBaseRate;
      weightSurcharge = Math.ceil(weightKg - 50) * config.weightSurchargePerKg;
    }
  } else {
    // Out-of-Zone (Zone to Zone)
    if (!decision.isSameDistrict) {
      baseRate = !decision.isSameDivision ? config.interDivisionBaseRate : config.interDistrictBaseRate;
    } else {
      baseRate = config.zoneToZoneBaseRate;
    }

    if (weightKg > 1.0) {
      const extraKg = Math.ceil(weightKg - 1.0);
      weightSurcharge = extraKg * config.weightSurchargePerKg;
    }
  }

  let totalCost = baseRate + weightSurcharge;

  // Free delivery threshold check
  if (params.orderSubtotal && config.freeDeliveryThreshold > 0 && params.orderSubtotal >= config.freeDeliveryThreshold) {
    totalCost = 0;
  }

  const explanation = `${decision.deliveryTypeBn}: বেস রেট ৳${baseRate}${weightSurcharge > 0 ? ` + অতিরিক্ত ওজন চার্জ (${weightKg} kg) ৳${weightSurcharge}` : ''} = মোট ৳${totalCost}`;

  return {
    deliveryType: decision.deliveryType,
    deliveryTypeBn: decision.deliveryTypeBn,
    baseRate,
    weightSurcharge,
    totalCost,
    explanation,
    decision
  };
}

/**
 * Creates an immutable Order Zone Snapshot for permanent persistence
 */
export function createOrderZoneSnapshot(
  dealerZone: DeliveryZone | null,
  customerZone: DeliveryZone | null,
  dealerInfo?: {
    dealerId?: string;
    dealerName?: string;
    dealerShopName?: string;
    dealerAddress?: string;
  },
  finalDeliveryCost?: number,
  rateConfig?: ZoneDeliveryRateConfig
): OrderZoneSnapshot {
  const dZone = dealerZone || getZoneByUpazila('ঠাকুরগাঁও সদর', 'ঠাকুরগাঁও', 'রংপুর');
  const cZone = customerZone || getZoneByUpazila('ঠাকুরগাঁও সদর', 'ঠাকুরগাঁও', 'রংপুর');
  const decision = determineZoneDeliveryType(dZone, cZone);
  const config = rateConfig || getStoredZoneRateConfig();

  const baseRate = decision.deliveryType === 'WITHIN_ZONE'
    ? config.withinZoneBaseRate
    : (!decision.isSameDistrict ? config.interDistrictBaseRate : config.zoneToZoneBaseRate);

  const cost = finalDeliveryCost !== undefined ? finalDeliveryCost : baseRate;

  return {
    customerZone: {
      zone_id: cZone.zone_id,
      zone_name: cZone.zone_name,
      zone_name_bn: cZone.zone_name_bn,
      division: cZone.division_name,
      district: cZone.district_name,
      upazila: cZone.upazila_name
    },
    dealerZone: {
      zone_id: dZone.zone_id,
      zone_name: dZone.zone_name,
      zone_name_bn: dZone.zone_name_bn,
      division: dZone.division_name,
      district: dZone.district_name,
      upazila: dZone.upazila_name,
      dealerId: dealerInfo?.dealerId || 'DLR-DEFAULT',
      dealerName: dealerInfo?.dealerName || 'Official Dealer',
      dealerShopName: dealerInfo?.dealerShopName || dZone.zone_point_name,
      dealerAddress: dealerInfo?.dealerAddress || dZone.zone_point_address
    },
    deliveryType: decision.deliveryType,
    deliveryTypeBn: decision.deliveryTypeBn,
    isSameZone: decision.isSameZone,
    baseRate,
    finalDeliveryCost: cost,
    rateBreakdown: `${decision.deliveryTypeBn} (বেস রেট: ৳${baseRate})`,
    snapshotTimestamp: new Date().toISOString(),
    rateVersion: config.version
  };
}

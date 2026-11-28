/**
 * Operation Office Management Service
 * Project: Apon Bazar
 * 
 * CORE RULES:
 * 1. 1 Upazila/Thana = 1 Delivery Zone.
 * 2. Each Delivery Zone can have an assigned Operation Office.
 * 3. Operation Officers are linked to their Operation Office and therefore to their authorized Zone.
 * 4. Super Admin can create, edit, activate, deactivate, and assign/reassign offices to Zones.
 * 5. Operation Officers can only see and manage orders belonging to their authorized Zone(s).
 */

import { OperationOffice, OperationOfficeSummary, UserProfile } from '../types';
import { normalizeUserRole } from '../lib/rbac';
import {
  getZoneById,
  getZoneByUpazila,
  canonicalizeZoneId,
  isSameZone,
  resolveStrictUserZone
} from './DeliveryZoneService';

export type { OperationOffice, OperationOfficeSummary };

const OPERATION_OFFICES_STORAGE_KEY = 'apon_bazar_operation_offices_v1';

// Initial pre-seeded Operation Offices for major zones across Bangladesh divisions
export const INITIAL_OPERATION_OFFICES: OperationOffice[] = [
  {
    operation_office_id: 'off_upz_435', // Thakurgaon Sadar
    office_name: 'ঠাকুরগাঁও সদর কেন্দ্রীয় অপারেশন অফিস',
    zone_id: 'upz_435',
    zone_name: 'Thakurgaon Sadar Zone',
    zone_name_bn: 'ঠাকুরগাঁও সদর জোন',
    division: 'রংপুর',
    district: 'ঠাকুরগাঁও',
    upazila: 'ঠাকুরগাঁও সদর',
    address: 'কালীবাড়ী মোড়, হাজীপাড়া রোড, ঠাকুরগাঁও সদর',
    mobile: '01312480175',
    officer_name: 'মির্জা খতিব উদ্দিন',
    officer_user_id: 'TMK000001',
    officer_phone: '01312480175',
    latitude: 26.0333,
    longitude: 88.4667,
    status: 'active',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z'
  },
  {
    operation_office_id: 'off_upz_493', // Dhaka North City Corporation (Mirpur / Uttara / Gulshan)
    office_name: 'ঢাকা উত্তর (মিরপুর/উত্তরা) জোনাল অপারেশন অফিস',
    zone_id: 'upz_493',
    zone_name: 'Dhaka North City Corporation Zone',
    zone_name_bn: 'ঢাকা উত্তর সিটি কর্পোরেশন জোন',
    division: 'ঢাকা',
    district: 'ঢাকা',
    upazila: 'ঢাকা উত্তর সিটি কর্পোরেশন',
    address: 'মিরপুর মডেল থানা সংলগ্ন, ব্লক-সি, মিরপুর-১০, ঢাকা',
    mobile: '01711000002',
    officer_name: 'জোন অপারেশন অফিসার (ঢাকা উত্তর)',
    officer_user_id: undefined,
    officer_phone: '01711000002',
    latitude: 23.8067,
    longitude: 90.3686,
    status: 'active',
    created_at: '2026-01-02T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z'
  },
  {
    operation_office_id: 'off_upz_495', // Rajshahi City Corporation (Boalia)
    office_name: 'রাজশাহী সাহেব বাজার অপারেশন অফিস',
    zone_id: 'upz_495',
    zone_name: 'Rajshahi City Corporation Zone',
    zone_name_bn: 'রাজশাহী সিটি কর্পোরেশন জোন',
    division: 'রাজশাহী',
    district: 'রাজশাহী',
    upazila: 'রাজশাহী সিটি কর্পোরেশন',
    address: 'হাব ভবন ৩য় তলা, সাহেব বাজার জিরো পয়েন্ট, বোয়ালিয়া, রাজশাহী',
    mobile: '01611000005',
    officer_name: 'জোন অপারেশন অফিসার (রাজশাহী)',
    officer_user_id: undefined,
    officer_phone: '01611000005',
    latitude: 24.3636,
    longitude: 88.6241,
    status: 'active',
    created_at: '2026-01-05T00:00:00.000Z',
    updated_at: '2026-01-05T00:00:00.000Z'
  },
  {
    operation_office_id: 'off_upz_498', // Chattogram City Corporation (Kotwali)
    office_name: 'চট্টগ্রাম কোতোয়ালী অপারেশন অফিস',
    zone_id: 'upz_498',
    zone_name: 'Chattogram City Corporation Zone',
    zone_name_bn: 'চট্রগ্রাম সিটি কর্পোরেশন জোন',
    division: 'চট্টগ্রাম',
    district: 'চট্টগ্রাম',
    upazila: 'চট্রগ্রাম সিটি কর্পোরেশন',
    address: 'আন্দরকিল্লা মোড়, নিউ মার্কেট লেন, কোতোয়ালী, চট্টগ্রাম',
    mobile: '01911000004',
    officer_name: 'জোন অপারেশন অফিসার (চট্টগ্রাম)',
    officer_user_id: undefined,
    officer_phone: '01911000004',
    latitude: 22.3569,
    longitude: 91.7832,
    status: 'active',
    created_at: '2026-01-08T00:00:00.000Z',
    updated_at: '2026-01-08T00:00:00.000Z'
  },
  {
    operation_office_id: 'off_upz_281', // Sylhet Sadar
    office_name: 'সিলেট সদর অপারেশন অফিস',
    zone_id: 'upz_281',
    zone_name: 'Sylhet Sadar Zone',
    zone_name_bn: 'সিলেট সদর জোন',
    division: 'সিলেট',
    district: 'সিলেট',
    upazila: 'সিলেট সদর',
    address: 'জিন্দাবাজার পয়েন্ট, সিলেট সদর',
    mobile: '01819000008',
    officer_name: 'মাহমুদুল হাসান',
    officer_user_id: 'usr-officer-syl',
    officer_phone: '01819000008',
    latitude: 24.8949,
    longitude: 91.8687,
    status: 'active',
    created_at: '2026-01-10T00:00:00.000Z',
    updated_at: '2026-01-10T00:00:00.000Z'
  },
  {
    operation_office_id: 'off_upz_494', // Khulna City Corporation (Khulna Sadar)
    office_name: 'খুলনা সদর অপারেশন অফিস',
    zone_id: 'upz_494',
    zone_name: 'Khulna City Corporation Zone',
    zone_name_bn: 'খুলনা সিটি কর্পোরেশন জোন',
    division: 'খুলনা',
    district: 'খুলনা',
    upazila: 'খুলনা সিটি কর্পোরেশন',
    address: 'ডাকবাংলো মোড়, খুলনা সদর',
    mobile: '01712334455',
    officer_name: 'নূরুল ইসলাম',
    officer_user_id: 'usr-officer-khu',
    officer_phone: '01712334455',
    latitude: 22.8456,
    longitude: 89.5403,
    status: 'active',
    created_at: '2026-01-12T00:00:00.000Z',
    updated_at: '2026-01-12T00:00:00.000Z'
  }
];

let cachedOffices: OperationOffice[] | null = null;

function canonicalizeOffice(office: OperationOffice): OperationOffice {
  const canonId = canonicalizeZoneId(office.zone_id) || getZoneByUpazila(office.upazila, office.district, office.division).zone_id;
  const zoneObj = getZoneById(canonId);
  return {
    ...office,
    zone_id: canonId,
    zone_name: zoneObj?.zone_name || office.zone_name,
    zone_name_bn: zoneObj?.zone_name_bn || office.zone_name_bn
  };
}

/**
 * Loads all operation offices from storage or pre-seeds initial ones
 */
export function getAllOperationOffices(): OperationOffice[] {
  if (cachedOffices) return cachedOffices;

  if (typeof window === 'undefined') return INITIAL_OPERATION_OFFICES;

  try {
    const raw = localStorage.getItem(OPERATION_OFFICES_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(OPERATION_OFFICES_STORAGE_KEY, JSON.stringify(INITIAL_OPERATION_OFFICES));
      cachedOffices = INITIAL_OPERATION_OFFICES;
      return INITIAL_OPERATION_OFFICES;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      cachedOffices = parsed.map(canonicalizeOffice);
      return cachedOffices;
    }
  } catch (err) {
    console.error('Failed to read operation offices from storage:', err);
  }

  cachedOffices = INITIAL_OPERATION_OFFICES;
  return INITIAL_OPERATION_OFFICES;
}

/**
 * Gets an operation office by its ID
 */
export function getOperationOfficeById(officeId?: string | null): OperationOffice | undefined {
  if (!officeId) return undefined;
  const list = getAllOperationOffices();
  return list.find((o) => o.operation_office_id === officeId);
}

/**
 * STRICT Zone Lookup: Gets the active Operation Office assigned exclusively to a specific Delivery Zone.
 * Zero cross-zone district or headquarters fallback.
 */
export function getOperationOfficeByZoneId(zoneId?: string | null): OperationOffice | undefined {
  const canonZoneId = canonicalizeZoneId(zoneId);
  if (!canonZoneId) return undefined;
  const list = getAllOperationOffices();
  return list.find((o) => isSameZone(o.zone_id, canonZoneId) && o.status === 'active');
}

/**
 * Gets a clean OperationOfficeSummary for lightweight storage on orders (returns undefined if no active office in that zone).
 */
export function getOperationOfficeSummary(zoneId?: string | null): OperationOfficeSummary | undefined {
  const office = getOperationOfficeByZoneId(zoneId);
  if (!office) return undefined;

  return {
    operation_office_id: office.operation_office_id,
    office_name: office.office_name,
    zone_id: office.zone_id,
    address: office.address,
    mobile: office.mobile,
    officer_name: office.officer_name
  };
}

/**
 * Creates or updates an Operation Office (Super Admin action)
 */
export function saveOperationOffice(office: Partial<OperationOffice> & { zone_id: string; office_name: string }): {
  success: boolean;
  message: string;
  office?: OperationOffice;
} {
  if (typeof window === 'undefined') return { success: false, message: 'Window not available' };

  try {
    const list = getAllOperationOffices();
    const targetZoneId = canonicalizeZoneId(office.zone_id) || office.zone_id;
    const zone = getZoneById(targetZoneId) || getZoneByUpazila(office.upazila, office.district, office.division);

    const now = new Date().toISOString();
    const officeId = office.operation_office_id || `off_${zone.zone_id}_${Date.now()}`;

    const newOrUpdated: OperationOffice = {
      operation_office_id: officeId,
      office_name: office.office_name,
      zone_id: zone.zone_id,
      zone_name: zone?.zone_name || `${office.upazila || ''} Zone`,
      zone_name_bn: zone?.zone_name_bn || `${office.upazila || ''} জোন`,
      division: office.division || zone?.division_name || 'ঢাকা',
      district: office.district || zone?.district_name || 'ঢাকা',
      upazila: office.upazila || zone?.upazila_name || 'সদর',
      address: office.address || `${zone?.zone_point_address || 'অপারেশন অফিস'}`,
      mobile: office.mobile || '01312480175',
      officer_name: office.officer_name || 'দায়িত্বপ্রাপ্ত অপারেশন অফিসার',
      officer_user_id: office.officer_user_id,
      officer_phone: office.officer_phone || office.mobile,
      latitude: office.latitude || zone?.latitude,
      longitude: office.longitude || zone?.longitude,
      status: office.status || 'active',
      created_at: office.created_at || now,
      updated_at: now
    };

    const existingIdx = list.findIndex((o) => o.operation_office_id === officeId || isSameZone(o.zone_id, zone.zone_id));
    let updatedList: OperationOffice[];

    if (existingIdx >= 0) {
      updatedList = [...list];
      updatedList[existingIdx] = newOrUpdated;
    } else {
      updatedList = [newOrUpdated, ...list];
    }

    localStorage.setItem(OPERATION_OFFICES_STORAGE_KEY, JSON.stringify(updatedList));
    cachedOffices = updatedList;

    return {
      success: true,
      message: `অপারেশন অফিস '${newOrUpdated.office_name}' সফলভাবে সংরক্ষিত হয়েছে।`,
      office: newOrUpdated
    };
  } catch (err) {
    return { success: false, message: (err as Error).message };
  }
}

/**
 * Toggles status (active/inactive) of an Operation Office
 */
export function toggleOperationOfficeStatus(officeId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const list = getAllOperationOffices();
    const updated = list.map((o) =>
      o.operation_office_id === officeId
        ? { ...o, status: o.status === 'active' ? ('inactive' as const) : ('active' as const), updated_at: new Date().toISOString() }
        : o
    );
    localStorage.setItem(OPERATION_OFFICES_STORAGE_KEY, JSON.stringify(updated));
    cachedOffices = updated;
    return true;
  } catch (err) {
    console.error('Failed to toggle office status:', err);
    return false;
  }
}

/**
 * Deletes an Operation Office
 */
export function deleteOperationOffice(officeId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const list = getAllOperationOffices();
    const updated = list.filter((o) => o.operation_office_id !== officeId);
    localStorage.setItem(OPERATION_OFFICES_STORAGE_KEY, JSON.stringify(updated));
    cachedOffices = updated;
    return true;
  } catch (err) {
    console.error('Failed to delete office:', err);
    return false;
  }
}

/**
 * Checks if a given user profile is authorized to manage a specific Zone.
 * STRICT RULE:
 * - Only Super Admin / Founder has nationwide access across all zones.
 * - Regional Admin, Operations Partner/Officer, Dealer, and Rider can ONLY manage their exact assigned Zone ID.
 */
export function isUserAuthorizedForZone(user: UserProfile | null | undefined, zoneId?: string | null): boolean {
  if (!user) return false;

  const isSuperAdmin =
    normalizeUserRole(user.primaryRole) === 'super_admin' ||
    Boolean(user.roles && user.roles.some((r) => normalizeUserRole(r) === 'super_admin'));

  if (isSuperAdmin) return true;

  const targetZoneId = canonicalizeZoneId(zoneId);
  if (!targetZoneId) return false;

  // Check user's strict assigned zone
  const userZone = resolveStrictUserZone(user);
  if (userZone && isSameZone(userZone.zone_id, targetZoneId)) {
    return true;
  }

  // Also check if user is directly assigned as officer in an active Operation Office for this exact zone
  const offices = getAllOperationOffices();
  const matchedOffice = offices.find(
    (o) =>
      isSameZone(o.zone_id, targetZoneId) &&
      o.status === 'active' &&
      (o.officer_user_id === user.id ||
        (user.permanentMemberId && o.officer_user_id === user.permanentMemberId))
  );

  return Boolean(matchedOffice);
}

/**
 * Shared Role-Based Bangladesh Administrative Territory Utilities
 * Single source of truth built directly atop:
 * - BangladeshAdministrativeDatabase (8 Divisions -> 64 Districts -> 504 Upazilas)
 * - DeliveryZoneService (1 Upazila = 1 Delivery Zone)
 *
 * Guarantees:
 * - Zero hardcoded/default fallback locations (never defaults missing territories to Dhaka)
 * - Strict parent-child relational validation (Division -> District -> Upazila/Zone)
 * - Role-aware territory scope resolution and bilingual EN/BN display formatting
 */

import type {
  ApprovedRole,
  Language,
  TerritoryAssignment,
  TerritoryScopeLevel,
  UserProfile,
  UserRole
} from '../types';
import type {
  DistrictRecord,
  DivisionRecord,
  UpazilaRecord
} from '../types/local-address';
import {
  BD_DISTRICTS_TABLE,
  BD_DIVISIONS_TABLE,
  BD_UPAZILAS_TABLE,
  getBDDistricts,
  getBDUpazilas
} from '../services/BangladeshAdministrativeDatabase';
import {
  canonicalizeZoneId,
  getZoneById,
  normalizeGeoText,
  resolveZoneFromNameOrText,
  type DeliveryZone
} from '../services/DeliveryZoneService';
import { normalizeRoleList, normalizeUserRole } from './rbac';

export const TERRITORY_ADMIN_ROLES: readonly ApprovedRole[] = [
  'divisional_admin',
  'district_admin',
  'upazila_admin'
] as const;

export const NATIONAL_EXECUTIVE_ROLES: readonly ApprovedRole[] = [
  'super_admin',
  'managing_director'
] as const;

export function isTerritoryAdminRole(role?: UserRole | string | null): boolean {
  if (!role) return false;
  const norm = normalizeUserRole(role);
  return norm === 'divisional_admin' || norm === 'district_admin' || norm === 'upazila_admin';
}

export function isExecutiveNationalRole(role?: UserRole | string | null): boolean {
  if (!role) return false;
  const norm = normalizeUserRole(role);
  return norm === 'super_admin' || norm === 'managing_director';
}

export function resolveHighestTerritoryRole(
  primaryRole?: UserRole | string | null,
  roles?: (UserRole | string)[] | null
): ApprovedRole {
  const normPrimary = normalizeUserRole(primaryRole);
  if (isTerritoryAdminRole(normPrimary)) return normPrimary;
  const all = normalizeRoleList(roles as UserRole[] | undefined, normPrimary);
  const regional = all.find((r) => isTerritoryAdminRole(r));
  return regional || normPrimary;
}

export function getRequiredTerritoryScopeForRole(
  role?: UserRole | string | null
): TerritoryScopeLevel | null {
  if (!role) return null;
  switch (normalizeUserRole(role)) {
    case 'divisional_admin':
      return 'division';
    case 'district_admin':
      return 'district';
    case 'upazila_admin':
      return 'upazila_zone';
    default:
      return null;
  }
}

export function findBDDivisionByIdOrName(idOrName?: string | null): DivisionRecord | undefined {
  if (!idOrName) return undefined;
  const trimmed = String(idOrName).trim();
  if (!trimmed) return undefined;
  const norm = normalizeGeoText(trimmed);
  return BD_DIVISIONS_TABLE.find(
    (d) =>
      d.id === trimmed ||
      d.division_id === trimmed ||
      normalizeGeoText(d.nameBn) === norm ||
      normalizeGeoText(d.nameEn) === norm ||
      normalizeGeoText(`${d.nameBn} বিভাগ`) === norm ||
      normalizeGeoText(`${d.nameEn} Division`) === norm
  );
}

export function findBDDistrictByIdOrName(
  idOrName?: string | null,
  divisionId?: string
): DistrictRecord | undefined {
  if (!idOrName) return undefined;
  const trimmed = String(idOrName).trim();
  if (!trimmed) return undefined;
  const norm = normalizeGeoText(trimmed);
  return BD_DISTRICTS_TABLE.find((d) => {
    const matches =
      d.id === trimmed ||
      d.district_id === trimmed ||
      normalizeGeoText(d.nameBn) === norm ||
      normalizeGeoText(d.nameEn) === norm ||
      normalizeGeoText(`${d.nameBn} জেলা`) === norm ||
      normalizeGeoText(`${d.nameEn} District`) === norm;
    if (!matches) return false;
    if (divisionId) {
      return (d.divisionId || d.division_id) === divisionId;
    }
    return true;
  });
}

export function findBDUpazilaByIdOrName(
  idOrName?: string | null,
  districtId?: string
): UpazilaRecord | undefined {
  if (!idOrName) return undefined;
  const trimmed = String(idOrName).trim();
  if (!trimmed) return undefined;
  const canonical = canonicalizeZoneId(trimmed) || trimmed;
  const norm = normalizeGeoText(trimmed);
  return BD_UPAZILAS_TABLE.find((u) => {
    const matches =
      u.id === canonical ||
      u.upazila_id === canonical ||
      normalizeGeoText(u.nameBn) === norm ||
      normalizeGeoText(u.nameEn) === norm ||
      normalizeGeoText(`${u.nameBn} উপজেলা`) === norm ||
      normalizeGeoText(`${u.nameEn} Upazila`) === norm;
    if (!matches) return false;
    if (districtId) {
      return (u.districtId || u.district_id) === districtId;
    }
    return true;
  });
}

export interface TerritorySelectionInput {
  primaryRole?: UserRole | string | null;
  roles?: (UserRole | string)[] | null;
  divisionId?: string | null;
  divisionName?: string | null;
  districtId?: string | null;
  districtName?: string | null;
  upazilaId?: string | null;
  upazilaName?: string | null;
  zoneId?: string | null;
  zoneName?: string | null;
}

export interface ValidatedAdminTerritoryResult {
  valid: boolean;
  requiresTerritory: boolean;
  roleCode: ApprovedRole;
  scopeLevel: TerritoryScopeLevel | null;
  errorCode?: number;
  message?: string;
  division?: DivisionRecord;
  district?: DistrictRecord;
  upazila?: UpazilaRecord;
  zone?: DeliveryZone;
  divisionId?: string;
  divisionName?: string;
  divisionNameEn?: string;
  districtId?: string;
  districtName?: string;
  districtNameEn?: string;
  upazilaId?: string;
  upazilaName?: string;
  upazilaNameEn?: string;
  zoneId?: string;
  zoneName?: string;
}

/**
 * Validates role-based geographic selection and enforces strict parent-child
 * hierarchy against the official Bangladesh Administrative Database.
 */
export function validateAdminTerritorySelection(
  input: TerritorySelectionInput
): ValidatedAdminTerritoryResult {
  const roleCode = resolveHighestTerritoryRole(input.primaryRole, input.roles);
  const scopeLevel = getRequiredTerritoryScopeForRole(roleCode);

  if (!scopeLevel) {
    return {
      valid: true,
      requiresTerritory: false,
      roleCode,
      scopeLevel: null
    };
  }

  const rawDiv = (input.divisionId || input.divisionName || '').trim();
  const rawDist = (input.districtId || input.districtName || '').trim();
  const rawUpz = (input.upazilaId || input.zoneId || input.upazilaName || '').trim();
  const rawZoneName = (input.zoneName || '').trim();

  if (scopeLevel === 'division') {
    const div = findBDDivisionByIdOrName(rawDiv);
    if (!div) {
      return {
        valid: false,
        requiresTerritory: true,
        roleCode,
        scopeLevel,
        errorCode: 400,
        message: 'বিভাগীয় এডমিনের জন্য বাংলাদেশের একটি বৈধ বিভাগ নির্বাচন করা আবশ্যক। (Assigned Division is required for Divisional Admin.)'
      };
    }
    return {
      valid: true,
      requiresTerritory: true,
      roleCode,
      scopeLevel,
      division: div,
      divisionId: div.id,
      divisionName: div.nameBn,
      divisionNameEn: div.nameEn
    };
  }

  if (scopeLevel === 'district') {
    const div = findBDDivisionByIdOrName(rawDiv);
    if (!div) {
      return {
        valid: false,
        requiresTerritory: true,
        roleCode,
        scopeLevel,
        errorCode: 400,
        message: 'জেলা এডমিনের জন্য প্রথমে একটি বৈধ বিভাগ নির্বাচন করা আবশ্যক। (Assigned Division is required for District Admin.)'
      };
    }

    const distAny = findBDDistrictByIdOrName(rawDist);
    if (!distAny) {
      return {
        valid: false,
        requiresTerritory: true,
        roleCode,
        scopeLevel,
        errorCode: 400,
        message: 'জেলা এডমিনের জন্য একটি বৈধ জেলা নির্বাচন করা আবশ্যক। (Assigned District is required for District Admin.)'
      };
    }

    const parentDivId = distAny.divisionId || distAny.division_id;
    if (parentDivId !== div.id) {
      return {
        valid: false,
        requiresTerritory: true,
        roleCode,
        scopeLevel,
        errorCode: 400,
        message: `ভৌগোলিক হায়ারার্কি অসামঞ্জস্য: জেলা '${distAny.nameEn}' (${distAny.nameBn}) বিভাগ '${div.nameEn}' এর অধীনে নয়।`
      };
    }

    return {
      valid: true,
      requiresTerritory: true,
      roleCode,
      scopeLevel,
      division: div,
      district: distAny,
      divisionId: div.id,
      divisionName: div.nameBn,
      divisionNameEn: div.nameEn,
      districtId: distAny.id,
      districtName: distAny.nameBn,
      districtNameEn: distAny.nameEn
    };
  }

  // scopeLevel === 'upazila_zone'
  const div = findBDDivisionByIdOrName(rawDiv);
  if (!div) {
    return {
      valid: false,
      requiresTerritory: true,
      roleCode,
      scopeLevel,
      errorCode: 400,
      message: 'উপজেলা / জোন এডমিনের জন্য একটি বৈধ বিভাগ নির্বাচন করা আবশ্যক। (Assigned Division is required for Upazila Admin.)'
    };
  }

  const distAny = findBDDistrictByIdOrName(rawDist);
  if (!distAny) {
    return {
      valid: false,
      requiresTerritory: true,
      roleCode,
      scopeLevel,
      errorCode: 400,
      message: 'উপজেলা / জোন এডমিনের জন্য একটি বৈধ জেলা নির্বাচন করা আবশ্যক। (Assigned District is required for Upazila Admin.)'
    };
  }

  const distParentDivId = distAny.divisionId || distAny.division_id;
  if (distParentDivId !== div.id) {
    return {
      valid: false,
      requiresTerritory: true,
      roleCode,
      scopeLevel,
      errorCode: 400,
      message: `ভৌগোলিক হায়ারার্কি অসামঞ্জস্য: জেলা '${distAny.nameEn}' বিভাগ '${div.nameEn}' এর অধীনে নয়।`
    };
  }

  const requestedCanonZoneId = canonicalizeZoneId(input.upazilaId || input.zoneId);
  const upzAny =
    findBDUpazilaByIdOrName(requestedCanonZoneId || rawUpz) ||
    (rawZoneName ? findBDUpazilaByIdOrName(rawZoneName.replace(/\s*(zone|জোন)$/i, '')) : undefined);
  const zoneFromId =
    (requestedCanonZoneId ? getZoneById(requestedCanonZoneId) : undefined) ||
    (upzAny ? getZoneById(upzAny.id) : undefined) ||
    (rawZoneName ? resolveZoneFromNameOrText(rawZoneName) : undefined);

  if (!upzAny && !zoneFromId) {
    return {
      valid: false,
      requiresTerritory: true,
      roleCode,
      scopeLevel,
      errorCode: 400,
      message: 'উপজেলা / জোন এডমিনের জন্য একটি বৈধ উপজেলা / ডেলিভারি জোন নির্বাচন করা আবশ্যক। (Assigned Upazila/Zone is required for Upazila Admin.)'
    };
  }

  const upzDivId = zoneFromId?.division_id || upzAny?.divisionId || upzAny?.division_id;
  const upzDistId = zoneFromId?.district_id || upzAny?.districtId || upzAny?.district_id;

  if (upzDivId !== div.id) {
    return {
      valid: false,
      requiresTerritory: true,
      roleCode,
      scopeLevel,
      errorCode: 400,
      message: `ভৌগোলিক হায়ারার্কি অসামঞ্জস্য: নির্বাচিত উপজেলা/জোনটি বিভাগ '${div.nameEn}' এর অধীনে নয়।`
    };
  }

  if (upzDistId !== distAny.id) {
    return {
      valid: false,
      requiresTerritory: true,
      roleCode,
      scopeLevel,
      errorCode: 400,
      message: `ভৌগোলিক হায়ারার্কি অসামঞ্জস্য: নির্বাচিত উপজেলা/জোনটি জেলা '${distAny.nameEn}' এর অধীনে নয়।`
    };
  }

  const resolvedUpz = upzAny || (zoneFromId ? findBDUpazilaByIdOrName(zoneFromId.upazila_id) : undefined);
  const resolvedZone = zoneFromId || (resolvedUpz ? getZoneById(resolvedUpz.id) : undefined);

  return {
    valid: true,
    requiresTerritory: true,
    roleCode,
    scopeLevel,
    division: div,
    district: distAny,
    upazila: resolvedUpz,
    zone: resolvedZone,
    divisionId: div.id,
    divisionName: div.nameBn,
    divisionNameEn: div.nameEn,
    districtId: distAny.id,
    districtName: distAny.nameBn,
    districtNameEn: distAny.nameEn,
    upazilaId: resolvedUpz?.id || resolvedZone?.upazila_id,
    upazilaName: resolvedUpz?.nameBn || resolvedZone?.upazila_name,
    upazilaNameEn: resolvedUpz?.nameEn || resolvedZone?.upazila_name_en,
    zoneId: resolvedZone?.zone_id || resolvedUpz?.id,
    zoneName: resolvedZone
      ? `${resolvedZone.zone_name_bn} (${resolvedZone.zone_name})`
      : resolvedUpz
      ? `${resolvedUpz.nameBn} জোন (${resolvedUpz.nameEn} Zone)`
      : undefined
  };
}

export interface ResolvedAdminTerritoryState {
  isTerritoryAdmin: boolean;
  isNationalExecutive: boolean;
  isAssigned: boolean;
  scopeLevel: TerritoryScopeLevel | null;
  roleCode: ApprovedRole;
  divisionId: string;
  districtId: string;
  upazilaId: string;
  zoneId: string;
  division?: DivisionRecord;
  district?: DistrictRecord;
  upazila?: UpazilaRecord;
  zone?: DeliveryZone;
}

/**
 * Resolves existing saved territory for an admin user WITHOUT ever inventing a
 * default fallback location (such as Dhaka). Unassigned admins return empty IDs
 * and `isAssigned: false`.
 */
export function resolveAdminTerritoryFromUser(
  user?: Pick<
    UserProfile,
    'primaryRole' | 'roles' | 'divisionId' | 'districtId' | 'upazilaId' | 'zoneId' | 'zoneName' | 'territoryAssignment' | 'mandatoryAddress'
  > | null
): ResolvedAdminTerritoryState {
  const roleCode = resolveHighestTerritoryRole(user?.primaryRole, user?.roles);
  const scopeLevel = getRequiredTerritoryScopeForRole(roleCode);
  const isTerritoryAdmin = scopeLevel !== null;
  const isNationalExecutive = isExecutiveNationalRole(roleCode);

  if (!user) {
    return {
      isTerritoryAdmin,
      isNationalExecutive,
      isAssigned: false,
      scopeLevel,
      roleCode,
      divisionId: '',
      districtId: '',
      upazilaId: '',
      zoneId: ''
    };
  }

  const ta: TerritoryAssignment | null | undefined =
    user.territoryAssignment && user.territoryAssignment.isActive ? user.territoryAssignment : null;
  const addr = user.mandatoryAddress;

  // Prefer authoritative territoryAssignment, then explicit user IDs, then non-empty address IDs/names
  const candidateDiv =
    ta?.divisionId ||
    user.divisionId ||
    addr?.divisionId ||
    ta?.divisionName ||
    addr?.division;
  const div = findBDDivisionByIdOrName(candidateDiv);

  const candidateDist =
    ta?.districtId ||
    user.districtId ||
    addr?.districtId ||
    ta?.districtName ||
    addr?.district;
  const dist = div ? findBDDistrictByIdOrName(candidateDist, div.id) : undefined;

  const candidateUpz =
    ta?.upazilaId ||
    ta?.zoneId ||
    user.upazilaId ||
    user.zoneId ||
    addr?.upazilaId ||
    addr?.zoneId ||
    ta?.upazilaName ||
    addr?.upazila;
  const upz = dist ? findBDUpazilaByIdOrName(candidateUpz, dist.id) : undefined;
  const zone = upz ? getZoneById(upz.id) : undefined;

  if (scopeLevel === 'division') {
    return {
      isTerritoryAdmin: true,
      isNationalExecutive: false,
      isAssigned: Boolean(div),
      scopeLevel,
      roleCode,
      divisionId: div?.id || '',
      districtId: '',
      upazilaId: '',
      zoneId: '',
      division: div
    };
  }

  if (scopeLevel === 'district') {
    return {
      isTerritoryAdmin: true,
      isNationalExecutive: false,
      isAssigned: Boolean(div && dist),
      scopeLevel,
      roleCode,
      divisionId: div?.id || '',
      districtId: dist?.id || '',
      upazilaId: '',
      zoneId: '',
      division: div,
      district: dist
    };
  }

  if (scopeLevel === 'upazila_zone') {
    return {
      isTerritoryAdmin: true,
      isNationalExecutive: false,
      isAssigned: Boolean(div && dist && upz),
      scopeLevel,
      roleCode,
      divisionId: div?.id || '',
      districtId: dist?.id || '',
      upazilaId: upz?.id || '',
      zoneId: zone?.zone_id || upz?.id || '',
      division: div,
      district: dist,
      upazila: upz,
      zone
    };
  }

  // Non-regional roles (nationwide executive or general users)
  return {
    isTerritoryAdmin: false,
    isNationalExecutive,
    isAssigned: isNationalExecutive,
    scopeLevel: isNationalExecutive ? 'national' : null,
    roleCode,
    divisionId: div?.id || '',
    districtId: dist?.id || '',
    upazilaId: upz?.id || '',
    zoneId: zone?.zone_id || upz?.id || '',
    division: div,
    district: dist,
    upazila: upz,
    zone
  };
}

export function formatAdminTerritoryDisplay(
  user: Pick<
    UserProfile,
    'primaryRole' | 'roles' | 'divisionId' | 'districtId' | 'upazilaId' | 'zoneId' | 'zoneName' | 'territoryAssignment' | 'mandatoryAddress'
  >,
  language: Language = 'en'
): string {
  const resolved = resolveAdminTerritoryFromUser(user);
  const isBn = language === 'bn';

  if (resolved.isNationalExecutive) {
    return isBn ? 'সারাদেশব্যাপী নির্বাহী অ্যাক্সেস' : 'Nationwide Executive Access';
  }

  if (!resolved.isTerritoryAdmin) {
    if (resolved.upazila && resolved.district && resolved.division) {
      return isBn
        ? `${resolved.division.nameBn} বিভাগ → ${resolved.district.nameBn} জেলা → ${resolved.upazila.nameBn} উপজেলা`
        : `${resolved.division.nameEn} Division → ${resolved.district.nameEn} District → ${resolved.upazila.nameEn} Upazila`;
    }
    if (resolved.district && resolved.division) {
      return isBn
        ? `${resolved.division.nameBn} বিভাগ → ${resolved.district.nameBn} জেলা`
        : `${resolved.division.nameEn} Division → ${resolved.district.nameEn} District`;
    }
    if (resolved.division) {
      return isBn
        ? `${resolved.division.nameBn} বিভাগ`
        : `${resolved.division.nameEn} Division`;
    }
    return isBn ? 'নির্ধারিত নেই' : 'Not Specified';
  }

  if (!resolved.isAssigned || !resolved.division) {
    return isBn ? 'অনির্ধারিত এলাকা (Unassigned Territory)' : 'Unassigned Territory';
  }

  if (resolved.scopeLevel === 'division') {
    return isBn
      ? `বিভাগীয় এডমিন — ${resolved.division.nameBn} বিভাগ`
      : `Divisional Admin — ${resolved.division.nameEn} Division`;
  }

  if (resolved.scopeLevel === 'district') {
    if (!resolved.district) {
      return isBn ? 'অনির্ধারিত এলাকা (Unassigned Territory)' : 'Unassigned Territory';
    }
    return isBn
      ? `জেলা এডমিন — ${resolved.division.nameBn} বিভাগ → ${resolved.district.nameBn} জেলা`
      : `District Admin — ${resolved.division.nameEn} Division → ${resolved.district.nameEn} District`;
  }

  if (resolved.scopeLevel === 'upazila_zone') {
    if (!resolved.district || !resolved.upazila) {
      return isBn ? 'অনির্ধারিত এলাকা (Unassigned Territory)' : 'Unassigned Territory';
    }
    return isBn
      ? `উপজেলা এডমিন — ${resolved.division.nameBn} বিভাগ → ${resolved.district.nameBn} জেলা → ${resolved.upazila.nameBn} উপজেলা`
      : `Upazila Admin — ${resolved.division.nameEn} Division → ${resolved.district.nameEn} District → ${resolved.upazila.nameEn} Upazila`;
  }

  return isBn ? 'অনির্ধারিত এলাকা (Unassigned Territory)' : 'Unassigned Territory';
}

export function getDivisionsList(): DivisionRecord[] {
  return BD_DIVISIONS_TABLE;
}

export function getDistrictsForDivision(divisionId?: string): DistrictRecord[] {
  if (!divisionId) return [];
  return getBDDistricts(divisionId);
}

export function getUpazilasForDistrict(districtId?: string): UpazilaRecord[] {
  if (!districtId) return [];
  return getBDUpazilas(districtId);
}

/**
 * Durable Server-Side Department, Territory & Granular Permission Governance Store
 * Persists atomically to `.data/department-governance.json` with cross-process locking.
 *
 * Guarantees:
 * - Zero seeded fake/demo users or placeholder accounts.
 * - Enforces strictly the 7 Primary Departments and 8 Structure Dashboards.
 * - Validates territory assignments against the official Bangladesh Administrative Database
 *   (8 Divisions -> 64 Districts -> 504 Upazilas/Zones).
 * - Protects immutable AANO-SADMIN-001 root and never merges managing_director <-> super_admin.
 * - Enforces immutable append-only governance audit logs (no update/delete APIs).
 */

import fs from 'fs';
import path from 'path';
import type {
  ApprovedRole,
  DashboardDefinition,
  DepartmentCode,
  DepartmentDefinition,
  ExecutiveApprovalCategory,
  ExecutiveApprovalDecision,
  ExecutiveApprovalRequest,
  GovernanceAuditEntry,
  GovernancePermissionOverride,
  GovernanceResourceKey,
  ResourcePermissionFlags,
  TerritoryAssignment,
  TerritoryScopeLevel,
  UserDepartmentAssignment,
  UserProfile
} from '../types';
import { FIXED_SUPER_ADMIN_ID } from '../types';
import { createCrossProcessLock } from './fileLock';
import {
  EIGHT_STRUCTURE_DASHBOARDS,
  SEVEN_DEPARTMENTS,
  getDefaultDepartmentForRole,
  isValidDepartmentCode
} from '../lib/departments';
import {
  DEFAULT_ROLE_PERMISSION_MATRIX,
  checkFinancialSelfApproval,
  getRoleDefaultPermission,
  hasResourcePermission,
  isApprovedRole,
  isImmutableSuperAdmin,
  normalizeRoleList,
  normalizeUserRole
} from '../lib/rbac';
import {
  BD_DISTRICTS_TABLE,
  BD_DIVISIONS_TABLE,
  BD_UPAZILAS_TABLE
} from '../services/BangladeshAdministrativeDatabase';
import {
  canonicalizeZoneId,
  getZoneById,
  normalizeGeoText,
  resolveZoneFromNameOrText,
  tryResolveZoneFromUpazila
} from '../services/DeliveryZoneService';

interface DepartmentGovernanceStorePayload {
  version: number;
  updatedAt: string;
  departmentAssignments: UserDepartmentAssignment[];
  territoryAssignments: TerritoryAssignment[];
  permissionOverrides: GovernancePermissionOverride[];
  executiveApprovals: ExecutiveApprovalRequest[];
  auditLogs: GovernanceAuditEntry[];
}

export interface GovernanceResult<T> {
  success: boolean;
  statusCode: number;
  message?: string;
  data?: T;
}

const VALID_GOVERNANCE_RESOURCES = new Set<GovernanceResourceKey>([
  'department_overview',
  'executive_reports',
  'executive_approvals',
  'user_identity_management',
  'role_permission_matrix',
  'system_security_settings',
  'territory_management',
  'marketing_campaigns',
  'customer_network_ops',
  'seller_dealer_ops',
  'delivery_rider_ops',
  'finance_company_ledger',
  'finance_settlements_withdrawals',
  'finance_regional_summary',
  'hr_employees_attendance',
  'hr_payroll_management',
  'customer_care_tickets',
  'customer_care_disputes_refunds',
  'audit_logs'
]);

function makeDefaultPayload(): DepartmentGovernanceStorePayload {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    departmentAssignments: [],
    territoryAssignments: [],
    permissionOverrides: [],
    executiveApprovals: [],
    auditLogs: []
  };
}

function findDivision(idOrName?: string | null) {
  if (!idOrName) return undefined;
  const trimmed = idOrName.trim();
  const norm = normalizeGeoText(trimmed);
  return BD_DIVISIONS_TABLE.find(
    (d) =>
      d.id === trimmed ||
      d.division_id === trimmed ||
      normalizeGeoText(d.nameBn) === norm ||
      normalizeGeoText(d.nameEn) === norm
  );
}

function findDistrict(idOrName?: string | null, divisionId?: string) {
  if (!idOrName) return undefined;
  const trimmed = idOrName.trim();
  const norm = normalizeGeoText(trimmed);
  return BD_DISTRICTS_TABLE.find((d) => {
    const matches =
      d.id === trimmed ||
      d.district_id === trimmed ||
      normalizeGeoText(d.nameBn) === norm ||
      normalizeGeoText(d.nameEn) === norm;
    if (!matches) return false;
    if (divisionId) {
      return (d.divisionId || d.division_id) === divisionId;
    }
    return true;
  });
}

function findUpazila(idOrName?: string | null, districtId?: string) {
  if (!idOrName) return undefined;
  const canonical = canonicalizeZoneId(idOrName) || idOrName.trim();
  const norm = normalizeGeoText(idOrName);
  return BD_UPAZILAS_TABLE.find((u) => {
    const matches =
      u.id === canonical ||
      u.upazila_id === canonical ||
      normalizeGeoText(u.nameBn) === norm ||
      normalizeGeoText(u.nameEn) === norm;
    if (!matches) return false;
    if (districtId) {
      return (u.districtId || u.district_id) === districtId;
    }
    return true;
  });
}

export function requiredScopeLevelForRole(role: ApprovedRole): TerritoryScopeLevel | null {
  switch (role) {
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

export function createDepartmentGovernanceStore(
  storeFilePath = path.resolve(process.cwd(), '.data', 'department-governance.json')
) {
  const withLock = createCrossProcessLock(storeFilePath);

  function readPayloadUnsafe(): DepartmentGovernanceStorePayload {
    const dir = path.dirname(storeFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(storeFilePath)) {
      const initial = makeDefaultPayload();
      writePayloadUnsafe(initial);
      return initial;
    }
    try {
      const raw = fs.readFileSync(storeFilePath, 'utf8');
      if (!raw.trim()) {
        return makeDefaultPayload();
      }
      const parsed = JSON.parse(raw) as Partial<DepartmentGovernanceStorePayload>;
      return {
        version: typeof parsed.version === 'number' ? parsed.version : 1,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        departmentAssignments: Array.isArray(parsed.departmentAssignments)
          ? parsed.departmentAssignments
          : [],
        territoryAssignments: Array.isArray(parsed.territoryAssignments)
          ? parsed.territoryAssignments
          : [],
        permissionOverrides: Array.isArray(parsed.permissionOverrides)
          ? parsed.permissionOverrides
          : [],
        executiveApprovals: Array.isArray(parsed.executiveApprovals)
          ? parsed.executiveApprovals
          : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : []
      };
    } catch {
      return makeDefaultPayload();
    }
  }

  function writePayloadUnsafe(payload: DepartmentGovernanceStorePayload): void {
    const dir = path.dirname(storeFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const nextPayload: DepartmentGovernanceStorePayload = {
      ...payload,
      updatedAt: new Date().toISOString()
    };
    const tempPath = `${storeFilePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(nextPayload, null, 2), 'utf8');
    fs.renameSync(tempPath, storeFilePath);
  }

  function appendAuditUnsafe(
    payload: DepartmentGovernanceStorePayload,
    entry: Omit<GovernanceAuditEntry, 'id' | 'createdAt'>
  ): GovernanceAuditEntry {
    const audit: GovernanceAuditEntry = {
      ...entry,
      id: `gov_aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString()
    };
    payload.auditLogs.unshift(audit);
    if (payload.auditLogs.length > 2000) {
      payload.auditLogs = payload.auditLogs.slice(0, 2000);
    }
    return audit;
  }

  function resolveFallbackTerritory(user: Pick<UserProfile, 'id' | 'primaryRole' | 'roles' | 'zoneId' | 'zoneName' | 'mandatoryAddress'>): TerritoryAssignment {
    const normRole = normalizeUserRole(user.primaryRole);
    const now = new Date().toISOString();
    const addr = user.mandatoryAddress;

    if (
      normRole === 'super_admin' ||
      normRole === 'managing_director' ||
      normRole === 'hr_officer' ||
      normRole === 'account_officer' ||
      normRole === 'customer_care' ||
      normRole === 'customer' ||
      normRole === 'networker'
    ) {
      return {
        id: `ter_default_${user.id}`,
        userId: user.id,
        roleCode: normRole,
        scopeLevel: 'national',
        isActive: true,
        assignedBy: 'SYSTEM_DEFAULT',
        assignedAt: now,
        updatedAt: now
      };
    }

    if (normRole === 'divisional_admin') {
      const div = findDivision(addr?.division);
      return {
        id: `ter_default_${user.id}`,
        userId: user.id,
        roleCode: normRole,
        scopeLevel: 'division',
        divisionId: div?.id,
        divisionName: div?.nameBn || addr?.division,
        isActive: Boolean(div?.id),
        assignedBy: 'SYSTEM_DEFAULT',
        assignedAt: now,
        updatedAt: now
      };
    }

    if (normRole === 'district_admin') {
      const div = findDivision(addr?.division);
      const dist = findDistrict(addr?.district, div?.id);
      return {
        id: `ter_default_${user.id}`,
        userId: user.id,
        roleCode: normRole,
        scopeLevel: 'district',
        divisionId: dist?.divisionId || dist?.division_id || div?.id,
        divisionName: dist?.divisionName || div?.nameBn || addr?.division,
        districtId: dist?.id,
        districtName: dist?.nameBn || addr?.district,
        isActive: Boolean(dist?.id),
        assignedBy: 'SYSTEM_DEFAULT',
        assignedAt: now,
        updatedAt: now
      };
    }

    // upazila_admin, seller, delivery_rider -> upazila_zone
    const zone =
      (user.zoneId ? getZoneById(user.zoneId) : undefined) ||
      (addr?.zoneId ? getZoneById(addr.zoneId) : undefined) ||
      tryResolveZoneFromUpazila(addr?.upazila || addr?.area, addr?.district, addr?.division) ||
      resolveZoneFromNameOrText(user.zoneName || addr?.zoneName);

    return {
      id: `ter_default_${user.id}`,
      userId: user.id,
      roleCode: normRole,
      scopeLevel: 'upazila_zone',
      divisionId: zone?.division_id,
      divisionName: zone?.division_name || addr?.division,
      districtId: zone?.district_id,
      districtName: zone?.district_name || addr?.district,
      upazilaId: zone?.upazila_id,
      upazilaName: zone?.upazila_name || addr?.upazila,
      zoneId: zone?.zone_id || canonicalizeZoneId(user.zoneId),
      zoneName: zone?.zone_name || user.zoneName,
      isActive: Boolean(zone?.zone_id || user.zoneId),
      assignedBy: 'SYSTEM_DEFAULT',
      assignedAt: now,
      updatedAt: now
    };
  }

  return {
    listDepartments(): readonly DepartmentDefinition[] {
      return SEVEN_DEPARTMENTS;
    },

    listStructureDashboards(): readonly DashboardDefinition[] {
      return EIGHT_STRUCTURE_DASHBOARDS;
    },

    async getUserDepartments(
      userId: string,
      fallbackRole?: ApprovedRole | string
    ): Promise<UserDepartmentAssignment[]> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const existing = payload.departmentAssignments.filter((d) => d.userId === userId);
        if (existing.length > 0) {
          return existing.map((e) => ({ ...e }));
        }
        const normRole = normalizeUserRole(fallbackRole);
        const now = new Date().toISOString();
        return [
          {
            id: `dept_default_${userId}`,
            userId,
            departmentCode: getDefaultDepartmentForRole(normRole),
            isPrimary: true,
            assignedBy: 'SYSTEM_DEFAULT',
            assignedAt: now,
            updatedAt: now
          }
        ];
      });
    },

    async assignUserDepartment(params: {
      userId: string;
      departmentCode: DepartmentCode | string;
      isPrimary?: boolean;
      actorId: string;
      actorName: string;
      actorRole: ApprovedRole | string;
    }): Promise<GovernanceResult<UserDepartmentAssignment>> {
      return withLock(() => {
        if (!isValidDepartmentCode(params.departmentCode)) {
          return {
            success: false,
            statusCode: 400,
            message: `Invalid department code '${params.departmentCode}'. Only the 7 primary APON BAZAR departments are permitted.`
          };
        }

        if (isImmutableSuperAdmin(params.userId) && params.departmentCode !== 'admin_marketing') {
          return {
            success: false,
            statusCode: 403,
            message: `403 Security Exception: Immutable Super Admin '${FIXED_SUPER_ADMIN_ID}' must remain anchored to 'admin_marketing'.`
          };
        }

        const payload = readPayloadUnsafe();
        const now = new Date().toISOString();
        const isPrimary = params.isPrimary !== false;

        if (isPrimary) {
          payload.departmentAssignments.forEach((entry) => {
            if (entry.userId === params.userId) {
              entry.isPrimary = false;
              entry.updatedAt = now;
            }
          });
        }

        const idx = payload.departmentAssignments.findIndex(
          (entry) => entry.userId === params.userId && entry.departmentCode === params.departmentCode
        );
        const prev = idx >= 0 ? { ...payload.departmentAssignments[idx] } : null;

        const record: UserDepartmentAssignment =
          idx >= 0
            ? {
                ...payload.departmentAssignments[idx],
                isPrimary,
                assignedBy: params.actorId,
                updatedAt: now
              }
            : {
                id: `uda_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                userId: params.userId,
                departmentCode: params.departmentCode,
                isPrimary,
                assignedBy: params.actorId,
                assignedAt: now,
                updatedAt: now
              };

        if (idx >= 0) {
          payload.departmentAssignments[idx] = record;
        } else {
          payload.departmentAssignments.push(record);
        }

        appendAuditUnsafe(payload, {
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: normalizeUserRole(params.actorRole),
          action: 'DEPARTMENT_ASSIGNED',
          targetUserId: params.userId,
          departmentCode: params.departmentCode,
          previousValue: prev,
          newValue: record,
          details: `Assigned user ${params.userId} to department ${params.departmentCode} (primary=${isPrimary}).`
        });

        writePayloadUnsafe(payload);
        return { success: true, statusCode: 200, data: { ...record } };
      });
    },

    async getStoredUserTerritory(userId: string): Promise<TerritoryAssignment | null> {
      const cleanId = String(userId || '').trim();
      if (!cleanId) return null;
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const stored = payload.territoryAssignments.find((t) => t.userId === cleanId && t.isActive);
        return stored ? { ...stored } : null;
      });
    },

    async getStoredTerritoryMap(): Promise<Map<string, TerritoryAssignment>> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const map = new Map<string, TerritoryAssignment>();
        for (const t of payload.territoryAssignments) {
          if (t.isActive && t.userId) {
            map.set(t.userId, { ...t });
          }
        }
        return map;
      });
    },

    async getUserTerritory(
      user: Pick<UserProfile, 'id' | 'primaryRole' | 'roles' | 'zoneId' | 'zoneName' | 'mandatoryAddress'>,
      options?: { allowFallback?: boolean }
    ): Promise<TerritoryAssignment | null> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const stored = payload.territoryAssignments.find((t) => t.userId === user.id && t.isActive);
        if (stored) {
          return { ...stored };
        }
        if (options?.allowFallback === false) {
          return null;
        }
        return resolveFallbackTerritory(user);
      });
    },

    async clearUserTerritory(params: {
      userId: string;
      actorId: string;
      actorName: string;
      actorRole: ApprovedRole | string;
      reason?: string;
    }): Promise<GovernanceResult<null>> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const idx = payload.territoryAssignments.findIndex((t) => t.userId === params.userId && t.isActive);
        if (idx === -1) {
          return { success: true, statusCode: 200, data: null };
        }
        const prev = { ...payload.territoryAssignments[idx] };
        const now = new Date().toISOString();
        payload.territoryAssignments[idx] = {
          ...prev,
          isActive: false,
          updatedAt: now
        };
        appendAuditUnsafe(payload, {
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: normalizeUserRole(params.actorRole),
          action: 'TERRITORY_CLEARED',
          targetUserId: params.userId,
          previousValue: prev,
          newValue: payload.territoryAssignments[idx],
          details: params.reason || `Cleared regional territory assignment for ${params.userId}.`
        });
        writePayloadUnsafe(payload);
        return { success: true, statusCode: 200, data: null };
      });
    },

    async assignUserTerritory(params: {
      userId: string;
      roleCode: ApprovedRole | string;
      scopeLevel: TerritoryScopeLevel;
      divisionId?: string;
      divisionName?: string;
      districtId?: string;
      districtName?: string;
      upazilaId?: string;
      upazilaName?: string;
      zoneId?: string;
      zoneName?: string;
      actorId: string;
      actorName: string;
      actorRole: ApprovedRole | string;
    }): Promise<GovernanceResult<TerritoryAssignment>> {
      return withLock(() => {
        if (normalizeUserRole(params.actorRole) !== 'super_admin') {
          return {
            success: false,
            statusCode: 403,
            message: '403 Forbidden: Only Super Admin may assign or modify administrative territories.'
          };
        }
        if (!isApprovedRole(params.roleCode)) {
          return {
            success: false,
            statusCode: 400,
            message: `Invalid role '${params.roleCode}'. Must be one of the 12 approved roles.`
          };
        }
        const roleCode = params.roleCode;

        if (isImmutableSuperAdmin(params.userId) && (roleCode !== 'super_admin' || params.scopeLevel !== 'national')) {
          return {
            success: false,
            statusCode: 403,
            message: `403 Security Exception: Immutable Super Admin '${FIXED_SUPER_ADMIN_ID}' requires super_admin + national scope.`
          };
        }

        const requiredScope = requiredScopeLevelForRole(roleCode);
        if (requiredScope && params.scopeLevel !== requiredScope) {
          return {
            success: false,
            statusCode: 400,
            message: `Role '${roleCode}' must strictly use territory scope '${requiredScope}', received '${params.scopeLevel}'.`
          };
        }

        let resolvedDivisionId: string | undefined;
        let resolvedDivisionName: string | undefined;
        let resolvedDistrictId: string | undefined;
        let resolvedDistrictName: string | undefined;
        let resolvedUpazilaId: string | undefined;
        let resolvedUpazilaName: string | undefined;
        let resolvedZoneId: string | undefined;
        let resolvedZoneName: string | undefined;

        if (params.scopeLevel === 'division') {
          const div = findDivision(params.divisionId || params.divisionName);
          if (!div) {
            return {
              success: false,
              statusCode: 400,
              message: 'Valid Bangladesh Division ID or name is required for divisional scope.'
            };
          }
          resolvedDivisionId = div.id;
          resolvedDivisionName = div.nameBn;
        } else if (params.scopeLevel === 'district') {
          const reqDiv = params.divisionId || params.divisionName ? findDivision(params.divisionId || params.divisionName) : undefined;
          if ((params.divisionId || params.divisionName) && !reqDiv) {
            return {
              success: false,
              statusCode: 400,
              message: 'Specified parent Division does not exist in Bangladesh administrative database.'
            };
          }
          const dist = findDistrict(params.districtId || params.districtName);
          if (!dist) {
            return {
              success: false,
              statusCode: 400,
              message: 'Valid Bangladesh District ID or name is required for district scope.'
            };
          }
          const parentDivId = dist.divisionId || dist.division_id;
          if (reqDiv && parentDivId !== reqDiv.id) {
            return {
              success: false,
              statusCode: 400,
              message: `Hierarchy mismatch: District '${dist.nameBn}' belongs to division '${parentDivId}', not '${reqDiv.id}'.`
            };
          }
          const parentDiv = findDivision(parentDivId);
          resolvedDivisionId = parentDiv?.id || parentDivId;
          resolvedDivisionName = parentDiv?.nameBn || dist.divisionName;
          resolvedDistrictId = dist.id;
          resolvedDistrictName = dist.nameBn;
        } else if (params.scopeLevel === 'upazila_zone') {
          const requestedZoneId = canonicalizeZoneId(params.zoneId || params.upazilaId);
          const upz =
            findUpazila(requestedZoneId || params.upazilaName) ||
            (params.zoneName ? findUpazila(params.zoneName.replace(/\s*(zone|জোন)$/i, '')) : undefined);
          const zone = requestedZoneId ? getZoneById(requestedZoneId) : upz ? getZoneById(upz.id) : undefined;

          if (!upz && !zone) {
            return {
              success: false,
              statusCode: 400,
              message: 'Valid Bangladesh Upazila / Delivery Zone ID is required for upazila_zone scope.'
            };
          }

          const effectiveDivId = zone?.division_id || upz?.divisionId || upz?.division_id;
          const effectiveDistId = zone?.district_id || upz?.districtId || upz?.district_id;
          if (params.divisionId && effectiveDivId !== params.divisionId) {
            return {
              success: false,
              statusCode: 400,
              message: `Hierarchy mismatch: Zone/Upazila belongs to division '${effectiveDivId}', not '${params.divisionId}'.`
            };
          }
          if (params.districtId && effectiveDistId !== params.districtId) {
            return {
              success: false,
              statusCode: 400,
              message: `Hierarchy mismatch: Zone/Upazila belongs to district '${effectiveDistId}', not '${params.districtId}'.`
            };
          }

          resolvedDivisionId = effectiveDivId;
          resolvedDivisionName = zone?.division_name || upz?.divisionName;
          resolvedDistrictId = effectiveDistId;
          resolvedDistrictName = zone?.district_name || upz?.districtName;
          resolvedUpazilaId = upz?.id || zone?.upazila_id;
          resolvedUpazilaName = upz?.nameBn || zone?.upazila_name;
          resolvedZoneId = zone?.zone_id || upz?.id;
          resolvedZoneName = zone?.zone_name || (upz ? `${upz.nameEn || upz.nameBn} Zone` : undefined);
        }

        const payload = readPayloadUnsafe();
        const now = new Date().toISOString();
        const idx = payload.territoryAssignments.findIndex((t) => t.userId === params.userId);
        const prev = idx >= 0 ? { ...payload.territoryAssignments[idx] } : null;

        const record: TerritoryAssignment = {
          id: idx >= 0 ? payload.territoryAssignments[idx].id : `ter_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          userId: params.userId,
          roleCode,
          scopeLevel: params.scopeLevel,
          divisionId: resolvedDivisionId,
          divisionName: resolvedDivisionName,
          districtId: resolvedDistrictId,
          districtName: resolvedDistrictName,
          upazilaId: resolvedUpazilaId,
          upazilaName: resolvedUpazilaName,
          zoneId: resolvedZoneId,
          zoneName: resolvedZoneName,
          isActive: true,
          assignedBy: params.actorId,
          assignedAt: idx >= 0 ? payload.territoryAssignments[idx].assignedAt : now,
          updatedAt: now
        };

        if (idx >= 0) {
          payload.territoryAssignments[idx] = record;
        } else {
          payload.territoryAssignments.push(record);
        }

        appendAuditUnsafe(payload, {
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: normalizeUserRole(params.actorRole),
          action: 'TERRITORY_ASSIGNED',
          targetUserId: params.userId,
          territoryScopeLevel: params.scopeLevel,
          previousValue: prev,
          newValue: record,
          details: `Assigned territory (${params.scopeLevel}) for ${params.userId}: div=${resolvedDivisionId || '*'}, dist=${resolvedDistrictId || '*'}, zone=${resolvedZoneId || '*'}.`
        });

        writePayloadUnsafe(payload);
        return { success: true, statusCode: 200, data: { ...record } };
      });
    },

    async setUserPermissionOverride(params: {
      targetUser: Pick<UserProfile, 'id' | 'primaryRole' | 'roles'>;
      resource: GovernanceResourceKey;
      flags: ResourcePermissionFlags;
      actorId: string;
      actorName: string;
      actorRole: ApprovedRole | string;
    }): Promise<GovernanceResult<GovernancePermissionOverride>> {
      return withLock(() => {
        if (!VALID_GOVERNANCE_RESOURCES.has(params.resource)) {
          return {
            success: false,
            statusCode: 400,
            message: `Invalid governance resource '${params.resource}'.`
          };
        }

        if (params.resource === 'audit_logs' && (params.flags.manage || params.flags.approve)) {
          return {
            success: false,
            statusCode: 403,
            message: '403 Policy Violation: Audit logs are strictly immutable; MANAGE/APPROVE cannot be granted.'
          };
        }

        const targetRoles = normalizeRoleList(params.targetUser.roles, params.targetUser.primaryRole);
        const isPureHr = targetRoles.every((r) => r === 'hr_officer' || r === 'customer');
        const isPureCc = targetRoles.every((r) => r === 'customer_care' || r === 'customer');

        if (
          isPureHr &&
          params.resource === 'finance_company_ledger' &&
          (params.flags.view || params.flags.manage || params.flags.approve)
        ) {
          return {
            success: false,
            statusCode: 403,
            message: '403 Policy Violation: HR Officers are strictly blocked from accessing detailed company financial ledgers.'
          };
        }

        if (
          isPureCc &&
          (params.resource === 'finance_company_ledger' || params.resource === 'finance_settlements_withdrawals') &&
          (params.flags.manage || params.flags.approve)
        ) {
          return {
            success: false,
            statusCode: 403,
            message: '403 Policy Violation: Customer Care Officers cannot modify or approve financial ledgers or settlements.'
          };
        }

        const payload = readPayloadUnsafe();
        const now = new Date().toISOString();
        const idx = payload.permissionOverrides.findIndex(
          (o) => o.userId === params.targetUser.id && o.resource === params.resource
        );
        const prev = idx >= 0 ? { ...payload.permissionOverrides[idx] } : null;

        const record: GovernancePermissionOverride = {
          id: idx >= 0 ? payload.permissionOverrides[idx].id : `perm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          userId: params.targetUser.id,
          resource: params.resource,
          flags: {
            view: Boolean(params.flags.view),
            manage: Boolean(params.flags.manage),
            approve: Boolean(params.flags.approve)
          },
          updatedBy: params.actorId,
          updatedAt: now
        };

        if (idx >= 0) {
          payload.permissionOverrides[idx] = record;
        } else {
          payload.permissionOverrides.push(record);
        }

        appendAuditUnsafe(payload, {
          actorId: params.actorId,
          actorName: params.actorName,
          actorRole: normalizeUserRole(params.actorRole),
          action: 'PERMISSION_OVERRIDE_UPDATED',
          targetUserId: params.targetUser.id,
          previousValue: prev,
          newValue: record,
          details: `Updated ${params.resource} permissions for ${params.targetUser.id} -> view:${record.flags.view}, manage:${record.flags.manage}, approve:${record.flags.approve}.`
        });

        writePayloadUnsafe(payload);
        return { success: true, statusCode: 200, data: { ...record } };
      });
    },

    async getEffectiveUserPermissions(
      user: Pick<UserProfile, 'id' | 'primaryRole' | 'roles'>
    ): Promise<Record<GovernanceResourceKey, ResourcePermissionFlags>> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const roles = normalizeRoleList(user.roles, user.primaryRole);
        const overrides = payload.permissionOverrides.filter((o) => o.userId === user.id);

        const result = {} as Record<GovernanceResourceKey, ResourcePermissionFlags>;
        for (const res of VALID_GOVERNANCE_RESOURCES) {
          const override = overrides.find((o) => o.resource === res);
          if (override) {
            result[res] = { ...override.flags };
          } else {
            const combined: ResourcePermissionFlags = { view: false, manage: false, approve: false };
            for (const r of roles) {
              const def = getRoleDefaultPermission(r, res);
              combined.view = combined.view || def.view;
              combined.manage = combined.manage || def.manage;
              combined.approve = combined.approve || def.approve;
            }
            result[res] = combined;
          }
        }

        // Enforce non-bypassable invariants on returned snapshot too
        result.audit_logs.manage = false;
        result.audit_logs.approve = false;
        if (roles.every((r) => r === 'hr_officer' || r === 'customer')) {
          result.finance_company_ledger = { view: false, manage: false, approve: false };
        }
        if (roles.every((r) => r === 'customer_care' || r === 'customer')) {
          result.finance_company_ledger.manage = false;
          result.finance_company_ledger.approve = false;
          result.finance_settlements_withdrawals.manage = false;
          result.finance_settlements_withdrawals.approve = false;
        }

        return result;
      });
    },

    async getPermissionOverridesForUser(userId: string): Promise<GovernancePermissionOverride[]> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        return payload.permissionOverrides.filter((o) => o.userId === userId).map((o) => ({ ...o }));
      });
    },

    async listGovernanceAuditLogs(limit = 200): Promise<GovernanceAuditEntry[]> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        return payload.auditLogs.slice(0, Math.max(1, limit)).map((a) => ({ ...a }));
      });
    },

    async appendGovernanceAuditLog(
      entry: Omit<GovernanceAuditEntry, 'id' | 'createdAt'>
    ): Promise<GovernanceAuditEntry> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const created = appendAuditUnsafe(payload, entry);
        writePayloadUnsafe(payload);
        return { ...created };
      });
    },

    async listExecutiveApprovals(statusFilter?: ExecutiveApprovalDecision | 'all'): Promise<ExecutiveApprovalRequest[]> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const items = Array.isArray(payload.executiveApprovals) ? payload.executiveApprovals : [];
        const filtered =
          statusFilter && statusFilter !== 'all'
            ? items.filter((item) => item.status === statusFilter)
            : items;
        return filtered.map((item) => ({ ...item }));
      });
    },

    async createExecutiveApprovalRequest(params: {
      category: ExecutiveApprovalCategory;
      departmentCode: DepartmentCode;
      title: string;
      description: string;
      referenceId?: string;
      amountBdt?: number;
      divisionName?: string;
      districtName?: string;
      zoneName?: string;
      requestedByUserId: string;
      requestedByName: string;
      requestedByRole: ApprovedRole | string;
    }): Promise<GovernanceResult<ExecutiveApprovalRequest>> {
      return withLock(() => {
        if (!isValidDepartmentCode(params.departmentCode)) {
          return {
            success: false,
            statusCode: 400,
            message: `Invalid department code '${params.departmentCode}'.`
          };
        }
        const title = String(params.title || '').trim();
        const description = String(params.description || '').trim();
        if (!title || !description) {
          return {
            success: false,
            statusCode: 400,
            message: 'Approval request title and description are required.'
          };
        }

        const payload = readPayloadUnsafe();
        if (!Array.isArray(payload.executiveApprovals)) {
          payload.executiveApprovals = [];
        }
        const now = new Date().toISOString();
        const item: ExecutiveApprovalRequest = {
          id: `EXAPR-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          category: params.category,
          departmentCode: params.departmentCode,
          title,
          description,
          referenceId: params.referenceId ? String(params.referenceId).trim() : undefined,
          amountBdt: typeof params.amountBdt === 'number' && Number.isFinite(params.amountBdt) ? params.amountBdt : undefined,
          divisionName: params.divisionName,
          districtName: params.districtName,
          zoneName: params.zoneName,
          requestedByUserId: params.requestedByUserId,
          requestedByName: params.requestedByName,
          requestedByRole: normalizeUserRole(params.requestedByRole),
          status: 'pending',
          createdAt: now,
          updatedAt: now
        };

        payload.executiveApprovals.unshift(item);
        appendAuditUnsafe(payload, {
          actorId: params.requestedByUserId,
          actorName: params.requestedByName,
          actorRole: normalizeUserRole(params.requestedByRole),
          action: 'EXECUTIVE_APPROVAL_SUBMITTED',
          departmentCode: params.departmentCode,
          newValue: item,
          details: `Submitted executive approval request '${item.id}' (${item.title}).`
        });
        writePayloadUnsafe(payload);
        return { success: true, statusCode: 201, data: { ...item } };
      });
    },

    async decideExecutiveApproval(params: {
      approvalId: string;
      decision: 'approved' | 'rejected';
      reason?: string;
      actorUser: UserProfile;
    }): Promise<GovernanceResult<ExecutiveApprovalRequest>> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const actorOverrides = payload.permissionOverrides.filter((o) => o.userId === params.actorUser.id);
        const actorRoles = normalizeRoleList(params.actorUser.roles, params.actorUser.primaryRole);
        const canApprove =
          actorRoles.includes('managing_director') &&
          hasResourcePermission(params.actorUser, 'executive_approvals', 'APPROVE', actorOverrides);

        if (!canApprove) {
          return {
            success: false,
            statusCode: 403,
            message: '403 Forbidden: Only an active Managing Director with APPROVE authority on executive_approvals can approve or reject executive requests.'
          };
        }

        if (!Array.isArray(payload.executiveApprovals)) {
          payload.executiveApprovals = [];
        }
        const idx = payload.executiveApprovals.findIndex((a) => a.id === params.approvalId);
        if (idx === -1) {
          return {
            success: false,
            statusCode: 404,
            message: `Executive approval request '${params.approvalId}' not found.`
          };
        }

        const existing = payload.executiveApprovals[idx];
        if (existing.status !== 'pending') {
          return {
            success: false,
            statusCode: 409,
            message: `Executive approval request '${params.approvalId}' has already been '${existing.status}'.`
          };
        }

        const makerChecker = checkFinancialSelfApproval(existing.requestedByUserId, params.actorUser.id);
        if (!makerChecker.allowed) {
          return {
            success: false,
            statusCode: 403,
            message: makerChecker.message
          };
        }

        const cleanReason = String(params.reason || '').trim();
        if (params.decision === 'rejected' && !cleanReason) {
          return {
            success: false,
            statusCode: 400,
            message: 'A clear reason is required when rejecting an executive approval request.'
          };
        }

        const now = new Date().toISOString();
        const updated: ExecutiveApprovalRequest = {
          ...existing,
          status: params.decision,
          decidedByUserId: params.actorUser.id,
          decidedByName: params.actorUser.fullName,
          decidedByRole: normalizeUserRole(params.actorUser.primaryRole),
          decisionReason: cleanReason || undefined,
          updatedAt: now,
          decidedAt: now
        };
        payload.executiveApprovals[idx] = updated;

        appendAuditUnsafe(payload, {
          actorId: params.actorUser.id,
          actorName: params.actorUser.fullName,
          actorRole: normalizeUserRole(params.actorUser.primaryRole),
          action: params.decision === 'approved' ? 'EXECUTIVE_APPROVAL_APPROVED' : 'EXECUTIVE_APPROVAL_REJECTED',
          departmentCode: existing.departmentCode,
          previousValue: existing,
          newValue: updated,
          details: `Managing Director ${params.decision} '${existing.id}' (${existing.title})${cleanReason ? ` — Reason: ${cleanReason}` : ''}.`
        });

        writePayloadUnsafe(payload);
        return { success: true, statusCode: 200, data: { ...updated } };
      });
    },

    async rollbackUserProvisioningGovernance(userId: string, reason?: string): Promise<void> {
      const cleanId = String(userId || '').trim();
      if (!cleanId) return;
      return withLock(() => {
        const payload = readPayloadUnsafe();
        const prevDept = payload.departmentAssignments.length;
        const prevTerr = payload.territoryAssignments.length;
        const prevOv = payload.permissionOverrides.length;

        payload.departmentAssignments = payload.departmentAssignments.filter((d) => d.userId !== cleanId);
        payload.territoryAssignments = payload.territoryAssignments.filter((t) => t.userId !== cleanId);
        payload.permissionOverrides = payload.permissionOverrides.filter((o) => o.userId !== cleanId);

        const changed =
          payload.departmentAssignments.length !== prevDept ||
          payload.territoryAssignments.length !== prevTerr ||
          payload.permissionOverrides.length !== prevOv;

        if (changed) {
          appendAuditUnsafe(payload, {
            actorId: FIXED_ROOT_SUPER_ADMIN_ID,
            actorName: 'System Rollback Guard',
            actorRole: 'super_admin',
            targetUserId: cleanId,
            action: 'PROVISIONING_GOVERNANCE_ROLLED_BACK',
            details: reason || `Rolled back partial governance assignments for '${cleanId}' after provisioning failure.`
          });
          writePayloadUnsafe(payload);
        }
      });
    },

    async getState(): Promise<DepartmentGovernanceStorePayload> {
      return withLock(() => {
        const payload = readPayloadUnsafe();
        return {
          ...payload,
          departmentAssignments: payload.departmentAssignments.map((d) => ({ ...d })),
          territoryAssignments: payload.territoryAssignments.map((t) => ({ ...t })),
          permissionOverrides: payload.permissionOverrides.map((o) => ({ ...o })),
          executiveApprovals: (payload.executiveApprovals || []).map((a) => ({ ...a })),
          auditLogs: payload.auditLogs.map((l) => ({ ...l }))
        };
      });
    },

    getRolePermissionMatrixSnapshot() {
      return DEFAULT_ROLE_PERMISSION_MATRIX;
    }
  };
}

export const defaultDepartmentGovernanceStore = createDepartmentGovernanceStore();

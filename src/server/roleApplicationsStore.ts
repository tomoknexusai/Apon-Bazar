/**
 * Durable Server-Side Role Applications & Approval Store
 * Persists all 7-role applications, immutable audit logs, Super Admin notifications,
 * and SHA-256 hashed single-use credential setup tokens atomically to
 * `.data/role-applications.json` with cross-process locking.
 *
 * Strictly enforces:
 * - 12 Approved RBAC Roles (no 13th RBAC role).
 * - Delivery Admin maps to `upazila_admin` with strict delivery_zone quota & permission boundaries.
 * - Super Admin (`AANO-SADMIN-001`) is the sole final approver.
 * - Zero plaintext passwords, password hashes, or unhashed setup tokens are persisted or returned.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  ApplicationAuditLog,
  ApplicationRoleType,
  ApplicationStatus,
  ApprovedRole,
  DepartmentCode,
  FINAL_ROLE_DEFINITIONS as _FINAL_ROLE_DEFS_TYPE,
  Gender,
  RoleApplication,
  UserProfile
} from '../types';
import { FINAL_ROLE_DEFINITIONS, FIXED_SUPER_ADMIN_ID } from '../types';
import { createCrossProcessLock } from './fileLock';
import { isValidEmailAddress } from './companySettingsStore';
import {
  APPLICATION_ROLE_CONFIGS,
  isScopedDeliveryAdmin,
  normalizeApplicationRoleType,
  normalizeUserRole
} from '../lib/rbac';
import {
  BD_DISTRICTS_TABLE,
  BD_DIVISIONS_TABLE,
  BD_UPAZILAS_TABLE
} from '../services/BangladeshAdministrativeDatabase';
import {
  findBDDistrictByIdOrName,
  findBDDivisionByIdOrName,
  findBDUpazilaByIdOrName
} from '../lib/adminTerritory';
import { getZoneById, getZoneByUpazila, isSameZone } from '../services/DeliveryZoneService';

export interface SuperAdminAppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  applicationId?: string;
  roleType?: ApplicationRoleType;
  createdAt: string;
  isRead: boolean;
}

interface StoredSetupTokenRecord {
  id: string;
  tokenHash: string;
  applicationId: string;
  userId: string;
  mobileNumber: string;
  expiresAt: string;
  usedAt?: string;
  createdAt: string;
}

interface RoleApplicationsStorePayload {
  version: number;
  updatedAt: string;
  sequence: number;
  applications: RoleApplication[];
  auditLogs: ApplicationAuditLog[];
  notifications: SuperAdminAppNotification[];
  setupTokens: StoredSetupTokenRecord[];
}

export interface PublicApplicationTrackingView {
  id: string;
  applicationId: string;
  trackingNumber: string;
  roleType: ApplicationRoleType;
  approvedRole: ApprovedRole;
  departmentCode: DepartmentCode;
  appliedPosition: string;
  fullName: string;
  division: string;
  district: string;
  upazila?: string;
  zoneName?: string;
  status: ApplicationStatus;
  assignedRoleUniqueId?: string;
  passwordSetupRequired?: boolean;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoleQuotaVacancyCheck {
  isVacant: boolean;
  occupant?: UserProfile;
  pendingCount: number;
  message: string;
}

const DEFAULT_STORE_PATH = path.resolve(process.cwd(), '.data', 'role-applications.json');

function normalizePhoneDigits(raw?: string | null): string {
  const digits = String(raw || '').trim().replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880') && digits.length >= 13) return '0' + digits.slice(3, 13);
  if (digits.startsWith('880') && digits.length === 12) return '0' + digits.slice(3);
  if (digits.startsWith('1') && digits.length === 10) return '0' + digits;
  return digits;
}

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function safeHashEqual(hexA: string, hexB: string): boolean {
  const bufA = Buffer.from(hexA, 'utf8');
  const bufB = Buffer.from(hexB, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isPendingLikeStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase();
  return s === 'pending' || s === 'under_review' || s === 'under review';
}

function isApprovedLikeStatus(status?: string | null): boolean {
  return String(status || '').trim().toLowerCase() === 'approved';
}

function matchesUserTerritoryDistrict(u: UserProfile, districtId: string, districtNameEn: string, districtNameBn: string): boolean {
  if (u.accountStatus !== 'active') return false;
  if (u.districtId && u.districtId === districtId) return true;
  if (u.territoryAssignment?.isActive && u.territoryAssignment.districtId === districtId) return true;
  const addrDist = (u.mandatoryAddress?.district || '').trim().toLowerCase();
  const addrDistId = (u.mandatoryAddress?.districtId || '').trim();
  if (addrDistId && addrDistId === districtId) return true;
  if (addrDist && (addrDist === districtNameEn.toLowerCase() || addrDist === districtNameBn.toLowerCase())) {
    return true;
  }
  return false;
}

function matchesUserTerritoryZoneOrUpazila(
  u: UserProfile,
  zoneId: string,
  upazilaId: string,
  upazilaNameEn: string,
  upazilaNameBn: string
): boolean {
  if (u.accountStatus !== 'active') return false;
  const candidates = [
    u.territoryAssignment?.isActive ? u.territoryAssignment.zoneId : undefined,
    u.territoryAssignment?.isActive ? u.territoryAssignment.upazilaId : undefined,
    u.zoneId,
    u.upazilaId,
    u.mandatoryAddress?.zoneId,
    u.mandatoryAddress?.upazilaId
  ].filter(Boolean) as string[];
  if (candidates.some((c) => isSameZone(c, zoneId) || isSameZone(c, upazilaId))) {
    return true;
  }
  const addrUpz = (u.mandatoryAddress?.upazila || '').trim().toLowerCase();
  return Boolean(addrUpz && (addrUpz === upazilaNameEn.toLowerCase() || addrUpz === upazilaNameBn.toLowerCase()));
}

export function sanitizeRoleApplication(app: RoleApplication): RoleApplication {
  const normType = normalizeApplicationRoleType(app.roleType) || 'delivery_rider';
  const cfg = APPLICATION_ROLE_CONFIGS[normType];
  const anyApp = app as unknown as Record<string, unknown>;
  const {
    password: _pw,
    temporaryPassword: _tpw,
    passwordHash: _ph,
    setupToken: _st,
    setupTokenHash: _sth,
    ...safeRest
  } = anyApp;
  return {
    ...(safeRest as unknown as RoleApplication),
    roleType: cfg.roleType,
    approvedRole: app.approvedRole || cfg.approvedRole,
    departmentCode: app.departmentCode || cfg.departmentCode,
    appliedPosition: (app.appliedPosition || cfg.appliedPosition) as RoleApplication['appliedPosition']
  };
}

export function toPublicTrackingView(app: RoleApplication): PublicApplicationTrackingView {
  const safe = sanitizeRoleApplication(app);
  return {
    id: safe.id,
    applicationId: safe.applicationId || safe.id,
    trackingNumber: safe.trackingNumber,
    roleType: safe.roleType,
    approvedRole: safe.approvedRole || APPLICATION_ROLE_CONFIGS[safe.roleType].approvedRole,
    departmentCode: safe.departmentCode || APPLICATION_ROLE_CONFIGS[safe.roleType].departmentCode,
    appliedPosition: safe.appliedPosition,
    fullName: safe.fullName,
    division: safe.division,
    district: safe.district,
    upazila: safe.upazila,
    zoneName: safe.zoneName,
    status: safe.status,
    assignedRoleUniqueId: safe.assignedRoleUniqueId,
    passwordSetupRequired: safe.passwordSetupRequired,
    rejectionReason: safe.rejectionReason,
    createdAt: safe.createdAt,
    updatedAt: safe.updatedAt
  };
}

export function createRoleApplicationsStore(storeFilePath: string = DEFAULT_STORE_PATH) {
  const resolvedPath = path.resolve(storeFilePath);
  const runWithLock = createCrossProcessLock(`${resolvedPath}.lock`);

  const ensureDir = () => {
    const dir = path.dirname(resolvedPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  };

  const writeAtomicSync = (payload: RoleApplicationsStorePayload) => {
    ensureDir();
    const tmpPath = `${resolvedPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, resolvedPath);
  };

  const loadStore = (): RoleApplicationsStorePayload => {
    try {
      if (fs.existsSync(resolvedPath)) {
        const raw = fs.readFileSync(resolvedPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.applications)) {
          return {
            version: Number(parsed.version) || 1,
            updatedAt: String(parsed.updatedAt || new Date().toISOString()),
            sequence: Math.max(100, Number(parsed.sequence) || 100),
            applications: parsed.applications.map((a: RoleApplication) => sanitizeRoleApplication(a)),
            auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
            notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
            setupTokens: Array.isArray(parsed.setupTokens) ? parsed.setupTokens : []
          };
        }
      }
    } catch (err) {
      console.error('[roleApplicationsStore] Failed to read store, initializing clean store:', err);
    }

    const fresh: RoleApplicationsStorePayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      sequence: 100,
      applications: [],
      auditLogs: [],
      notifications: [],
      setupTokens: []
    };
    writeAtomicSync(fresh);
    return fresh;
  };

  const computeQuotaVacancy = (
    payload: RoleApplicationsStorePayload,
    params: {
      roleType: ApplicationRoleType;
      divisionId?: string;
      districtId?: string;
      upazilaId?: string;
      zoneId?: string;
      existingUsers: UserProfile[];
      excludeApplicationId?: string;
    }
  ): RoleQuotaVacancyCheck => {
    const rt = normalizeApplicationRoleType(params.roleType);
    if (rt === 'district_admin' && params.districtId) {
      const distRec = findBDDistrictByIdOrName(params.districtId);
      const distId = distRec?.id || params.districtId;
      const distBn = distRec?.nameBn || '';
      const distEn = distRec?.nameEn || '';
      const occupant = params.existingUsers.find((u) => {
        if (u.accountStatus !== 'active') return false;
        const hasRole =
          normalizeUserRole(u.primaryRole) === 'district_admin' ||
          (u.roles || []).some((r) => normalizeUserRole(r) === 'district_admin');
        if (!hasRole) return false;
        return matchesUserTerritoryDistrict(u, distId, distEn, distBn);
      });
      const pendingCount = payload.applications.filter(
        (a) =>
          a.id !== params.excludeApplicationId &&
          normalizeApplicationRoleType(a.roleType) === 'district_admin' &&
          isPendingLikeStatus(a.status) &&
          (a.districtId === distId ||
            (distBn && a.district.trim().toLowerCase() === distBn.toLowerCase()) ||
            (distEn && a.district.trim().toLowerCase() === distEn.toLowerCase()))
      ).length;

      if (occupant) {
        return {
          isVacant: false,
          occupant,
          pendingCount,
          message: `${distBn || distEn} জেলায় ইতোমধ্যে একজন সক্রিয় জেলা অ্যাডমিন (${occupant.fullName} - ${occupant.permanentMemberId || occupant.id}) নিযুক্ত আছেন। প্রতি জেলায় সর্বোচ্চ ১ জন জেলা অ্যাডমিন অনুমোদনযোগ্য।`
        };
      }
      return {
        isVacant: true,
        pendingCount,
        message: `${distBn || distEn} জেলার জেলা অ্যাডমিন আসনটি খালি রয়েছে।`
      };
    }

    if (rt === 'upazila_admin' && (params.zoneId || params.upazilaId)) {
      const upzRec = findBDUpazilaByIdOrName(params.upazilaId || params.zoneId);
      const zId = params.zoneId || upzRec?.id || '';
      const uId = upzRec?.id || params.upazilaId || '';
      const upzBn = upzRec?.nameBn || '';
      const upzEn = upzRec?.nameEn || '';

      const occupant = params.existingUsers.find((u) => {
        if (u.accountStatus !== 'active') return false;
        const hasRole =
          normalizeUserRole(u.primaryRole) === 'upazila_admin' ||
          (u.roles || []).some((r) => normalizeUserRole(r) === 'upazila_admin');
        if (!hasRole) return false;
        if (isScopedDeliveryAdmin(u)) return false;
        return matchesUserTerritoryZoneOrUpazila(u, zId, uId, upzEn, upzBn);
      });

      const pendingCount = payload.applications.filter(
        (a) =>
          a.id !== params.excludeApplicationId &&
          normalizeApplicationRoleType(a.roleType) === 'upazila_admin' &&
          isPendingLikeStatus(a.status) &&
          (isSameZone(a.zoneId || a.upazilaId, zId || uId) ||
            (upzBn && (a.upazila || '').trim().toLowerCase() === upzBn.toLowerCase()))
      ).length;

      if (occupant) {
        return {
          isVacant: false,
          occupant,
          pendingCount,
          message: `${upzBn || upzEn} উপজেলায় ইতোমধ্যে একজন সক্রিয় উপজেলা অ্যাডমিন / অপারেশনাল অফিসার (${occupant.fullName}) নিযুক্ত আছেন।`
        };
      }
      return {
        isVacant: true,
        pendingCount,
        message: `${upzBn || upzEn} উপজেলার অপারেশনাল অফিসার আসনটি খালি রয়েছে।`
      };
    }

    if (rt === 'delivery_admin' && (params.zoneId || params.upazilaId)) {
      const upzRec = findBDUpazilaByIdOrName(params.upazilaId || params.zoneId);
      const zId = params.zoneId || upzRec?.id || '';
      const uId = upzRec?.id || params.upazilaId || '';
      const upzBn = upzRec?.nameBn || '';
      const upzEn = upzRec?.nameEn || '';

      const occupant = params.existingUsers.find((u) => {
        if (u.accountStatus !== 'active') return false;
        if (!isScopedDeliveryAdmin(u)) return false;
        return matchesUserTerritoryZoneOrUpazila(u, zId, uId, upzEn, upzBn);
      });

      const pendingCount = payload.applications.filter(
        (a) =>
          a.id !== params.excludeApplicationId &&
          normalizeApplicationRoleType(a.roleType) === 'delivery_admin' &&
          isPendingLikeStatus(a.status) &&
          (isSameZone(a.zoneId || a.upazilaId, zId || uId) ||
            (upzBn && (a.upazila || '').trim().toLowerCase() === upzBn.toLowerCase()))
      ).length;

      if (occupant) {
        return {
          isVacant: false,
          occupant,
          pendingCount,
          message: `${upzBn || upzEn} ডেলিভারি জোনে ইতোমধ্যে একজন সক্রিয় ডেলিভারি অ্যাডমিন (${occupant.fullName}) নিযুক্ত আছেন। প্রতি ডেলিভারি জোনে সর্বোচ্চ ১ জন ডেলিভারি অ্যাডমিন অনুমোদনযোগ্য।`
        };
      }
      return {
        isVacant: true,
        pendingCount,
        message: `${upzBn || upzEn} ডেলিভারি জোনের ডেলিভারি অ্যাডমিন আসনটি খালি রয়েছে।`
      };
    }

    return {
      isVacant: true,
      pendingCount: 0,
      message: 'আসন উন্মুক্ত রয়েছে।'
    };
  };

  const generateCanonicalRoleUniqueId = (
    payload: RoleApplicationsStorePayload,
    approvedRole: ApprovedRole,
    existingUsers: UserProfile[]
  ): string => {
    const prefix = FINAL_ROLE_DEFINITIONS[approvedRole].prefix;
    const prefixLower = prefix.toLowerCase();
    const usedIds = new Set<string>();
    let maxNum = 0;

    for (const u of existingUsers) {
      for (const candidate of [u.aponUniqueId, u.permanentMemberId, u.customerId, u.username, u.id]) {
        const clean = (candidate || '').trim();
        if (!clean) continue;
        usedIds.add(clean.toLowerCase());
        if (clean.toLowerCase().startsWith(prefixLower)) {
          const parsed = parseInt(clean.slice(prefix.length), 10);
          if (!Number.isNaN(parsed) && parsed > maxNum) maxNum = parsed;
        }
      }
    }

    for (const app of payload.applications) {
      for (const candidate of [app.assignedRoleUniqueId, app.assignedUserId]) {
        const clean = (candidate || '').trim();
        if (!clean) continue;
        usedIds.add(clean.toLowerCase());
        if (clean.toLowerCase().startsWith(prefixLower)) {
          const parsed = parseInt(clean.slice(prefix.length), 10);
          if (!Number.isNaN(parsed) && parsed > maxNum) maxNum = parsed;
        }
      }
    }

    let nextNum = maxNum + 1;
    let candidate = `${prefix}${String(nextNum).padStart(6, '0')}`;
    while (usedIds.has(candidate.toLowerCase())) {
      nextNum += 1;
      candidate = `${prefix}${String(nextNum).padStart(6, '0')}`;
    }
    return candidate;
  };

  return {
    listApplications: async (filters?: {
      role?: string;
      status?: string;
      division?: string;
      search?: string;
    }): Promise<RoleApplication[]> => {
      return runWithLock(() => {
        const payload = loadStore();
        let list = [...payload.applications];

        if (filters?.role && filters.role !== 'all') {
          const rawR = filters.role.trim().toLowerCase();
          list = list.filter((a) => {
            const normAppRole = normalizeApplicationRoleType(a.roleType);
            return (
              normAppRole === rawR ||
              a.roleType.toLowerCase() === rawR ||
              a.appliedPosition.toLowerCase().includes(rawR)
            );
          });
        }

        if (filters?.status && filters.status !== 'all') {
          const s = filters.status.trim().toLowerCase().replace(/\s+/g, '_');
          list = list.filter((a) => a.status.trim().toLowerCase().replace(/\s+/g, '_') === s);
        }

        if (filters?.division && filters.division !== 'all') {
          const divRec = findBDDivisionByIdOrName(filters.division);
          list = list.filter(
            (a) =>
              a.division === filters.division ||
              (divRec &&
                (a.divisionId === divRec.id ||
                  a.division === divRec.nameBn ||
                  a.division === divRec.nameEn))
          );
        }

        if (filters?.search && filters.search.trim()) {
          const q = filters.search.trim().toLowerCase();
          list = list.filter(
            (a) =>
              (a.applicationId || a.id).toLowerCase().includes(q) ||
              a.trackingNumber.toLowerCase().includes(q) ||
              a.fullName.toLowerCase().includes(q) ||
              a.mobileNumber.includes(q) ||
              (a.email && a.email.toLowerCase().includes(q)) ||
              a.division.toLowerCase().includes(q) ||
              a.district.toLowerCase().includes(q) ||
              (a.upazila && a.upazila.toLowerCase().includes(q)) ||
              (a.zoneName && a.zoneName.toLowerCase().includes(q))
          );
        }

        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        return list.map(sanitizeRoleApplication);
      });
    },

    findApplicationById: async (idOrTracking: string): Promise<RoleApplication | null> => {
      return runWithLock(() => {
        const clean = String(idOrTracking || '').trim().toLowerCase();
        if (!clean) return null;
        const payload = loadStore();
        const found = payload.applications.find(
          (a) =>
            a.id.toLowerCase() === clean ||
            (a.applicationId || '').toLowerCase() === clean ||
            a.trackingNumber.toLowerCase() === clean
        );
        return found ? sanitizeRoleApplication(found) : null;
      });
    },

    trackApplicationPublic: async (query: string): Promise<PublicApplicationTrackingView | null> => {
      return runWithLock(() => {
        const clean = String(query || '').trim().toLowerCase();
        if (!clean) return null;
        const digits = normalizePhoneDigits(query);
        const payload = loadStore();
        const sorted = [...payload.applications].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        const found = sorted.find(
          (a) =>
            a.id.toLowerCase() === clean ||
            (a.applicationId || '').toLowerCase() === clean ||
            a.trackingNumber.toLowerCase() === clean ||
            (digits.length >= 10 && normalizePhoneDigits(a.mobileNumber) === digits)
        );
        return found ? toPublicTrackingView(found) : null;
      });
    },

    listAuditLogs: async (): Promise<ApplicationAuditLog[]> => {
      return runWithLock(() => {
        const payload = loadStore();
        return [...payload.auditLogs];
      });
    },

    listNotifications: async (): Promise<SuperAdminAppNotification[]> => {
      return runWithLock(() => {
        const payload = loadStore();
        return [...payload.notifications];
      });
    },

    recordApplicationViewedAudit: async (params: {
      applicationId: string;
      applicantName: string;
      appliedPosition: string;
      actorId: string;
      actorName: string;
    }) => {
      return runWithLock(() => {
        const payload = loadStore();
        const now = new Date();
        payload.auditLogs.unshift({
          id: `AUD-APP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          superAdminId: params.actorId,
          superAdminName: params.actorName,
          applicationId: params.applicationId,
          applicantName: params.applicantName,
          appliedPosition: params.appliedPosition,
          action: 'Application Viewed',
          date: now.toISOString().slice(0, 10),
          time: now.toTimeString().slice(0, 8),
          reasonOrNote: `Super Admin inspected application details for ${params.applicantName}`,
          createdAt: now.toISOString()
        });
        payload.updatedAt = now.toISOString();
        writeAtomicSync(payload);
      });
    },

    getVacanciesSummary: async (existingUsers: UserProfile[]) => {
      return runWithLock(() => {
        const payload = loadStore();
        const districtQuotas = BD_DISTRICTS_TABLE.map((dist) => {
          const div = BD_DIVISIONS_TABLE.find((d) => d.id === dist.divisionId || d.id === dist.division_id);
          const v = computeQuotaVacancy(payload, {
            roleType: 'district_admin',
            districtId: dist.id,
            existingUsers
          });
          return {
            districtId: dist.id,
            districtName: dist.nameBn,
            districtNameEn: dist.nameEn,
            divisionId: div?.id || dist.divisionId,
            divisionName: div?.nameBn || '',
            hasActiveAdmin: !v.isVacant,
            activeAdminId: v.occupant?.id,
            activeAdminName: v.occupant?.fullName,
            activeAdminMobile: v.occupant?.mobileNumber,
            activeAdminMemberId: v.occupant?.permanentMemberId,
            pendingApplicationsCount: v.pendingCount
          };
        });

        const upazilaQuotas = BD_UPAZILAS_TABLE.map((upz) => {
          const dist = BD_DISTRICTS_TABLE.find((d) => d.id === upz.districtId || d.id === upz.district_id);
          const div = BD_DIVISIONS_TABLE.find((d) => d.id === upz.divisionId || d.id === upz.division_id);
          const zone = getZoneById(upz.id);
          const opsV = computeQuotaVacancy(payload, {
            roleType: 'upazila_admin',
            upazilaId: upz.id,
            zoneId: zone?.zone_id || upz.id,
            existingUsers
          });
          const delV = computeQuotaVacancy(payload, {
            roleType: 'delivery_admin',
            upazilaId: upz.id,
            zoneId: zone?.zone_id || upz.id,
            existingUsers
          });
          return {
            upazilaId: upz.id,
            zoneId: zone?.zone_id || upz.id,
            zoneName: zone ? `${zone.zone_name_bn} (${zone.zone_name})` : upz.nameBn,
            upazilaName: upz.nameBn,
            upazilaNameEn: upz.nameEn,
            districtId: dist?.id || upz.districtId,
            districtName: dist?.nameBn || '',
            divisionName: div?.nameBn || '',
            hasActiveOfficer: !opsV.isVacant,
            activeOfficerId: opsV.occupant?.id,
            activeOfficerName: opsV.occupant?.fullName,
            activeOfficerMobile: opsV.occupant?.mobileNumber,
            activeOfficerMemberId: opsV.occupant?.permanentMemberId,
            pendingApplicationsCount: opsV.pendingCount,
            hasActiveDeliveryAdmin: !delV.isVacant,
            activeDeliveryAdminId: delV.occupant?.id,
            activeDeliveryAdminName: delV.occupant?.fullName,
            activeDeliveryAdminMobile: delV.occupant?.mobileNumber,
            activeDeliveryAdminMemberId: delV.occupant?.permanentMemberId,
            pendingDeliveryAdminCount: delV.pendingCount
          };
        });

        const activeDeliveryRiders = existingUsers.filter(
          (u) =>
            u.accountStatus === 'active' &&
            (normalizeUserRole(u.primaryRole) === 'delivery_rider' ||
              (u.roles || []).some((r) => normalizeUserRole(r) === 'delivery_rider'))
        ).length;

        const pendingApplications = payload.applications.filter((a) => isPendingLikeStatus(a.status)).length;
        const activeDivisionalAdmins = existingUsers.filter(
          (u) =>
            u.accountStatus === 'active' &&
            normalizeUserRole(u.primaryRole) === 'divisional_admin'
        ).length;
        const activeDeliveryAdmins = upazilaQuotas.filter((z) => z.hasActiveDeliveryAdmin).length;
        const activeHrOfficers = existingUsers.filter(
          (u) => u.accountStatus === 'active' && normalizeUserRole(u.primaryRole) === 'hr_officer'
        ).length;
        const activeAccountOfficers = existingUsers.filter(
          (u) => u.accountStatus === 'active' && normalizeUserRole(u.primaryRole) === 'account_officer'
        ).length;

        return {
          totalApplications: payload.applications.length,
          pendingApplications,
          totalDivisions: BD_DIVISIONS_TABLE.length,
          activeDivisionalAdmins,
          totalDistricts: districtQuotas.length,
          districtsOccupied: districtQuotas.filter((d) => d.hasActiveAdmin).length,
          districtsVacant: districtQuotas.filter((d) => !d.hasActiveAdmin).length,
          totalUpazilas: upazilaQuotas.length,
          upazilasOccupied: upazilaQuotas.filter((u) => u.hasActiveOfficer).length,
          upazilasVacant: upazilaQuotas.filter((u) => !u.hasActiveOfficer).length,
          totalDeliveryZones: upazilaQuotas.length,
          deliveryZonesOccupied: activeDeliveryAdmins,
          deliveryZonesVacant: upazilaQuotas.length - activeDeliveryAdmins,
          totalDeliveryMen: activeDeliveryRiders,
          activeHrOfficers,
          activeAccountOfficers,
          districtQuotas,
          upazilaQuotas
        };
      });
    },

    submitApplication: async (params: {
      body: Record<string, unknown>;
      existingUsers: UserProfile[];
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      application?: RoleApplication;
      trackingNumber?: string;
      applicationId?: string;
    }> => {
      return runWithLock(() => {
        const data = params.body || {};
        const rawRoleInput = String(data.roleType || '').trim();
        if (!rawRoleInput) {
          return {
            success: false,
            statusCode: 400,
            message: 'আবেদনকৃত পদ (roleType) নির্বাচন করা আবশ্যক।'
          };
        }

        const roleType = normalizeApplicationRoleType(rawRoleInput);
        if (!roleType) {
          return {
            success: false,
            statusCode: 400,
            message: `অবৈধ পদ '${rawRoleInput}'। অনুমোদিত ৭টি পদের যেকোনো একটি নির্বাচন করুন।`
          };
        }
        const roleConfig = APPLICATION_ROLE_CONFIGS[roleType];

        const fullName = String(data.fullName || '').trim();
        const mobileNumber = normalizePhoneDigits(String(data.mobileNumber || ''));
        const nationalId = String(data.nationalId || '').trim();
        const email = String(data.email || '').trim().toLowerCase();

        if (!fullName) {
          return { success: false, statusCode: 400, message: 'আবেদনকারীর পূর্ণ নাম প্রদান করা আবশ্যক।' };
        }
        if (!mobileNumber || mobileNumber.length < 11) {
          return {
            success: false,
            statusCode: 400,
            message: 'সঠিক ১১ ডিজিটের বাংলাদেশ মোবাইল নম্বর প্রদান করুন (যেমন: 017XXXXXXXX)।'
          };
        }
        if (!nationalId || nationalId.replace(/\D/g, '').length < 10) {
          return {
            success: false,
            statusCode: 400,
            message: 'বৈধ জাতীয় পরিচয়পত্র (NID) নম্বর প্রদান করা আবশ্যক (কমপক্ষে ১০ ডিজিট)।'
          };
        }
        if (email && !isValidEmailAddress(email)) {
          return {
            success: false,
            statusCode: 400,
            message: 'প্রদত্ত ইমেইল ঠিকানাটি সঠিক নয়।'
          };
        }

        // Territory Validation per role rules
        const rawDiv = String(data.divisionId || data.division || '').trim();
        const rawDist = String(data.districtId || data.district || '').trim();
        const rawUpz = String(data.zoneId || data.upazilaId || data.upazila || '').trim();

        let divRec = rawDiv ? findBDDivisionByIdOrName(rawDiv) : undefined;
        let distRec = rawDist ? findBDDistrictByIdOrName(rawDist, divRec?.id) : undefined;
        let upzRec = rawUpz ? findBDUpazilaByIdOrName(rawUpz, distRec?.id) : undefined;

        if (roleConfig.requiresDivision) {
          if (!rawDiv || !divRec) {
            return {
              success: false,
              statusCode: 400,
              message: `${roleConfig.labelBn} পদের জন্য বাংলাদেশের একটি বৈধ বিভাগ (Division) নির্বাচন করা আবশ্যক।`
            };
          }
        }

        if (roleConfig.requiresDistrict) {
          if (!rawDist) {
            return {
              success: false,
              statusCode: 400,
              message: `${roleConfig.labelBn} পদের জন্য একটি বৈধ জেলা (District) নির্বাচন করা আবশ্যক।`
            };
          }
          const anyDist = findBDDistrictByIdOrName(rawDist);
          if (!anyDist) {
            return {
              success: false,
              statusCode: 400,
              message: `অবৈধ জেলা '${rawDist}'। বাংলাদেশের তালিকা থেকে সঠিক জেলা নির্বাচন করুন।`
            };
          }
          const parentDivId = anyDist.divisionId || anyDist.division_id;
          if (divRec && parentDivId !== divRec.id) {
            return {
              success: false,
              statusCode: 400,
              message: `ভৌগোলিক হায়ারার্কি অসামঞ্জস্য: জেলা '${anyDist.nameBn}' বিভাগ '${divRec.nameBn}' এর অধীনে নয়।`
            };
          }
          distRec = anyDist;
        }

        if (roleConfig.requiresUpazilaOrZone) {
          if (!rawUpz) {
            return {
              success: false,
              statusCode: 400,
              message: `${roleConfig.labelBn} পদের জন্য বৈধ উপজেলা / ডেলিভারি জোন নির্বাচন করা আবশ্যক।`
            };
          }
          const anyUpz =
            findBDUpazilaByIdOrName(rawUpz) ||
            (distRec ? getZoneByUpazila(rawUpz, distRec.nameBn, divRec?.nameBn) && findBDUpazilaByIdOrName(getZoneByUpazila(rawUpz, distRec.nameBn, divRec?.nameBn)?.upazila_id || '') : undefined);
          if (!anyUpz) {
            return {
              success: false,
              statusCode: 400,
              message: `অবৈধ উপজেলা / ডেলিভারি জোন '${rawUpz}'। তালিকা থেকে সঠিক এলাকা নির্বাচন করুন।`
            };
          }
          const upzDistId = anyUpz.districtId || anyUpz.district_id;
          if (distRec && upzDistId !== distRec.id) {
            return {
              success: false,
              statusCode: 400,
              message: `ভৌগোলিক হায়ারার্কি অসামঞ্জস্য: '${anyUpz.nameBn}' নির্বাচিত জেলা '${distRec.nameBn}' এর অধীনে নয়।`
            };
          }
          upzRec = anyUpz;
        }

        // Also validate partial optional division/district for HR & Accounting if supplied
        if (!roleConfig.requiresDistrict && rawDist) {
          const anyDist = findBDDistrictByIdOrName(rawDist);
          if (!anyDist || (divRec && (anyDist.divisionId || anyDist.division_id) !== divRec.id)) {
            return {
              success: false,
              statusCode: 400,
              message: 'নির্বাচিত জেলা ও বিভাগের মধ্যে ভৌগোলিক সামঞ্জস্য নেই।'
            };
          }
          distRec = anyDist;
        }

        const resolvedZone = upzRec ? getZoneById(upzRec.id) : undefined;
        const divisionName = divRec?.nameBn || (roleConfig.requiresDivision ? '' : 'কেন্দ্রীয় / সদর দপ্তর');
        const districtName =
          roleConfig.requiresDistrict || distRec
            ? distRec?.nameBn || ''
            : divRec
            ? divRec.nameBn
            : 'ঢাকা (Head Office)';
        const upazilaName = upzRec?.nameBn;
        const zoneId = roleConfig.requiresUpazilaOrZone ? (resolvedZone?.zone_id || upzRec?.id) : undefined;
        const zoneName =
          roleConfig.requiresUpazilaOrZone && resolvedZone
            ? `${resolvedZone.zone_name_bn} (${resolvedZone.zone_name})`
            : undefined;

        const payload = loadStore();

        // Check Quota before accepting new District / Upazila / Delivery Zone Admin application
        if (roleType === 'district_admin' && distRec) {
          const v = computeQuotaVacancy(payload, {
            roleType: 'district_admin',
            districtId: distRec.id,
            existingUsers: params.existingUsers
          });
          if (!v.isVacant) {
            return { success: false, statusCode: 409, message: v.message };
          }
        } else if ((roleType === 'upazila_admin' || roleType === 'delivery_admin') && upzRec) {
          const v = computeQuotaVacancy(payload, {
            roleType,
            upazilaId: upzRec.id,
            zoneId: zoneId || upzRec.id,
            existingUsers: params.existingUsers
          });
          if (!v.isVacant) {
            return { success: false, statusCode: 409, message: v.message };
          }
        }

        // Prevent duplicate active Pending / Under Review / Approved application for same mobile + roleType + territory
        const dup = payload.applications.find((a) => {
          if (!isPendingLikeStatus(a.status) && !isApprovedLikeStatus(a.status)) return false;
          if (normalizeApplicationRoleType(a.roleType) !== roleType) return false;
          if (normalizePhoneDigits(a.mobileNumber) !== mobileNumber) return false;
          if (isApprovedLikeStatus(a.status)) return true;
          if (roleType === 'divisional_admin') return a.divisionId === divRec?.id || a.division === divisionName;
          if (roleType === 'district_admin') return a.districtId === distRec?.id || a.district === districtName;
          if (roleType === 'upazila_admin' || roleType === 'delivery_admin' || roleType === 'delivery_rider') {
            return isSameZone(a.zoneId || a.upazilaId, zoneId || upzRec?.id) || a.upazila === upazilaName;
          }
          return true;
        });

        if (dup) {
          return {
            success: false,
            statusCode: 409,
            message: isApprovedLikeStatus(dup.status)
              ? `আপনার মোবাইল নম্বর (${mobileNumber}) দিয়ে '${roleConfig.labelBn}' পদের একটি অনুমোদিত আবেদন (${dup.trackingNumber}) ও অ্যাকাউন্ট (${dup.assignedRoleUniqueId || dup.assignedUserId}) ইতোমধ্যেই রয়েছে।`
              : `আপনার মোবাইল নম্বর (${mobileNumber}) দিয়ে '${roleConfig.labelBn}' পদের জন্য ইতোমধ্যে একটি আবেদন (${dup.trackingNumber}) অপেক্ষমাণ রয়েছে।`
          };
        }

        // Prevent cross-user email conflicts and duplicate active accounts holding the exact same role
        const cleanAppEmail = email.trim().toLowerCase();
        const existingMobileUser = params.existingUsers.find(
          (u) => normalizePhoneDigits(u.mobileNumber) === mobileNumber
        );
        if (cleanAppEmail) {
          const existingEmailUser = params.existingUsers.find(
            (u) => (u.email || '').trim().toLowerCase() === cleanAppEmail
          );
          if (existingEmailUser && existingEmailUser.id !== existingMobileUser?.id) {
            return {
              success: false,
              statusCode: 409,
              message: `ইমেইল '${cleanAppEmail}' ইতোমধ্যেই অন্য একটি সক্রিয় অ্যাকাউন্টে (${existingEmailUser.fullName}) ব্যবহৃত হচ্ছে।`
            };
          }
        }
        if (existingMobileUser) {
          const targetPrimary = normalizeUserRole(existingMobileUser.primaryRole);
          const alreadyHoldsRole =
            roleType === 'delivery_admin'
              ? isScopedDeliveryAdmin(existingMobileUser)
              : roleType === 'upazila_admin'
              ? targetPrimary === 'upazila_admin' && !isScopedDeliveryAdmin(existingMobileUser)
              : targetPrimary === roleConfig.approvedRole ||
                (existingMobileUser.roles || []).some((r) => normalizeUserRole(r) === roleConfig.approvedRole);
          if (alreadyHoldsRole) {
            return {
              success: false,
              statusCode: 409,
              message: `এই মোবাইল নম্বরে (${mobileNumber}) ইতোমধ্যেই '${roleConfig.labelBn}' রোলসহ একটি সক্রিয় অ্যাকাউন্ট (${existingMobileUser.aponUniqueId || existingMobileUser.permanentMemberId || existingMobileUser.id}) বিদ্যমান রয়েছে।`
            };
          }
        }

        payload.sequence += 1;
        const now = new Date();
        const nowIso = now.toISOString();
        const paddedSeq = String(payload.sequence).padStart(6, '0');
        const applicationId = `APP-${paddedSeq}`;
        const trackingNumber = `APP-${roleConfig.trackingPrefix}-${paddedSeq}-${String(now.getTime()).slice(-4)}`;

        const fullAddress =
          String(data.fullAddress || data.address || '').trim() ||
          [upazilaName, districtName, divisionName].filter(Boolean).join(', ');

        const newApp: RoleApplication = {
          id: applicationId,
          applicationId,
          trackingNumber,
          roleType,
          approvedRole: roleConfig.approvedRole,
          departmentCode: roleConfig.departmentCode,
          appliedPosition: roleConfig.appliedPosition,
          fullName,
          applicantName: fullName,
          mobileNumber,
          email: email || undefined,
          nationalId,
          dateOfBirth: data.dateOfBirth ? String(data.dateOfBirth).trim() : undefined,
          gender: (data.gender as Gender) || 'male',
          division: divisionName,
          divisionId: divRec?.id,
          district: districtName,
          districtId: distRec?.id,
          upazila: upazilaName,
          upazilaId: upzRec?.id,
          zoneId,
          zoneName,
          unionName: data.unionName ? String(data.unionName).trim() : undefined,
          villagePara: data.villagePara ? String(data.villagePara).trim() : undefined,
          serviceAreaName: data.serviceAreaName ? String(data.serviceAreaName).trim() : undefined,
          address: fullAddress,
          fullAddress,
          educationalQualification: data.educationalQualification ? String(data.educationalQualification).trim() : undefined,
          experienceYears: data.experienceYears ? String(data.experienceYears).trim() : undefined,
          previousExperience: data.previousExperience ? String(data.previousExperience).trim() : undefined,
          relevantSkillOrSoftware: data.relevantSkillOrSoftware ? String(data.relevantSkillOrSoftware).trim() : undefined,
          statementOfPurpose: data.statementOfPurpose ? String(data.statementOfPurpose).trim() : undefined,
          vehicleType: data.vehicleType ? (String(data.vehicleType).trim() as RoleApplication['vehicleType']) : undefined,
          vehicleRegNumber: data.vehicleRegNumber ? String(data.vehicleRegNumber).trim() : undefined,
          drivingLicenseNumber: data.drivingLicenseNumber ? String(data.drivingLicenseNumber).trim() : undefined,
          emergencyContact: data.emergencyContact ? String(data.emergencyContact).trim() : undefined,
          emergencyContactRelation: data.emergencyContactRelation ? String(data.emergencyContactRelation).trim() : undefined,
          documents: Array.isArray(data.documents)
            ? (data.documents as RoleApplication['documents'])
            : data.nidFrontPhotoUrl
            ? [{ title: 'National ID Front', url: String(data.nidFrontPhotoUrl), type: 'image/jpeg' }]
            : [],
          profilePhotoUrl: data.profilePhotoUrl ? String(data.profilePhotoUrl).trim() : '',
          nidFrontPhotoUrl: data.nidFrontPhotoUrl ? String(data.nidFrontPhotoUrl).trim() : undefined,
          nidBackPhotoUrl: data.nidBackPhotoUrl ? String(data.nidBackPhotoUrl).trim() : undefined,
          drivingLicensePhotoUrl: data.drivingLicensePhotoUrl ? String(data.drivingLicensePhotoUrl).trim() : undefined,
          // Always initialize strictly as Pending (ignore any client status)
          status: 'Pending',
          adminNotes: '',
          internalNotes: [],
          history: [
            {
              id: `HIST-${Date.now()}`,
              action: 'Application Submitted',
              actorId: 'public_portal',
              actorName: fullName,
              timestamp: nowIso,
              note: `Submitted for ${roleConfig.appliedPosition} (Status: Pending, awaiting Super Admin approval).`
            }
          ],
          applicationDate: nowIso.slice(0, 10),
          createdAt: nowIso,
          updatedAt: nowIso
        };

        payload.applications.unshift(newApp);
        payload.notifications.unshift({
          id: `NOTIF-APP-${Date.now()}`,
          userId: FIXED_SUPER_ADMIN_ID,
          title: `New ${roleConfig.appliedPosition} Application Received`,
          message: `Application ID: ${applicationId}. Applicant: ${fullName}, Position: ${roleConfig.appliedPosition}, Area: ${[upazilaName, districtName, divisionName].filter(Boolean).join(', ')}.`,
          applicationId,
          roleType,
          createdAt: nowIso,
          isRead: false
        });
        payload.auditLogs.unshift({
          id: `AUD-APP-${Date.now()}`,
          superAdminId: 'SYSTEM',
          superAdminName: 'Portal Engine',
          applicationId,
          applicantName: fullName,
          appliedPosition: roleConfig.appliedPosition,
          action: 'Application Submitted',
          date: nowIso.slice(0, 10),
          time: now.toTimeString().slice(0, 8),
          reasonOrNote: `New ${roleConfig.appliedPosition} application submitted by ${fullName}.`,
          createdAt: nowIso
        });
        payload.updatedAt = nowIso;
        writeAtomicSync(payload);

        return {
          success: true,
          statusCode: 201,
          application: sanitizeRoleApplication(newApp),
          trackingNumber,
          applicationId,
          message: `আবেদন সফলভাবে জমা হয়েছে! ট্র্যাকিং আইডি: ${trackingNumber} (বর্তমান অবস্থা: Pending — সুপার অ্যাডমিন অনুমোদনের অপেক্ষায়)।`
        };
      });
    },

    processSuperAdminNonApprovalAction: async (params: {
      idOrTracking: string;
      action: 'reject' | 'review' | 'under_review' | 'request_info' | 'add_internal_note' | 'cancel';
      reason?: string;
      note?: string;
      requestedInfoText?: string;
      actorId: string;
      actorName: string;
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      application?: RoleApplication;
    }> => {
      return runWithLock(() => {
        const clean = String(params.idOrTracking || '').trim().toLowerCase();
        const payload = loadStore();
        const idx = payload.applications.findIndex(
          (a) =>
            a.id.toLowerCase() === clean ||
            (a.applicationId || '').toLowerCase() === clean ||
            a.trackingNumber.toLowerCase() === clean
        );
        if (idx === -1) {
          return { success: false, statusCode: 404, message: 'আবেদনটি ডাটাবেসে খুঁজে পাওয়া যায়নি।' };
        }

        const target = payload.applications[idx];
        const now = new Date();
        const nowIso = now.toISOString();
        const nowDate = nowIso.slice(0, 10);
        const nowTime = now.toTimeString().slice(0, 8);

        let auditAction = 'Status Changed';
        let auditNote = params.note || params.reason || `Action '${params.action}' executed by Super Admin.`;

        if (params.action === 'reject') {
          if (isApprovedLikeStatus(target.status)) {
            return {
              success: false,
              statusCode: 409,
              message: 'ইতোমধ্যেই অনুমোদিত আবেদন সরাসরি বাতিল করা যাবে না।'
            };
          }
          target.status = 'Rejected';
          target.rejectionReason =
            (params.reason || '').trim() || 'নীতিমালা বা কোটা অনুযায়ী আবেদনটি অনুমোদিত হয়নি।';
          target.reviewedBy = `${params.actorName} (Super Admin)`;
          target.reviewedByUserId = params.actorId;
          target.reviewedByUserName = params.actorName;
          target.reviewDate = nowDate;
          target.reviewedAt = nowIso;
          auditAction = 'Application Rejected';
          auditNote = `Rejected by Super Admin. Reason: ${target.rejectionReason}`;
        } else if (params.action === 'review' || params.action === 'under_review') {
          if (isApprovedLikeStatus(target.status)) {
            return { success: false, statusCode: 409, message: 'আবেদনটি ইতোমধ্যে অনুমোদিত হয়েছে।' };
          }
          target.status = 'Under Review';
          target.reviewedBy = `${params.actorName} (Super Admin)`;
          target.reviewedByUserId = params.actorId;
          target.reviewedByUserName = params.actorName;
          target.reviewDate = nowDate;
          target.reviewedAt = nowIso;
          auditAction = 'Application Reviewed';
          auditNote = params.note || 'Put under active background review by Super Admin.';
        } else if (params.action === 'request_info') {
          if (!isApprovedLikeStatus(target.status)) {
            target.status = 'Under Review';
          }
          const infoMsg =
            (params.requestedInfoText || params.note || '').trim() ||
            'Additional documents or details required.';
          target.internalNotes = target.internalNotes || [];
          target.internalNotes.push({
            id: `NOTE-${Date.now()}`,
            authorId: params.actorId,
            authorName: params.actorName,
            text: `[Information Requested from Applicant]: ${infoMsg}`,
            createdAt: nowIso,
            isInfoRequest: true
          });
          auditAction = 'Information Requested';
          auditNote = `Information requested: ${infoMsg}`;
        } else if (params.action === 'add_internal_note') {
          target.internalNotes = target.internalNotes || [];
          target.internalNotes.push({
            id: `NOTE-${Date.now()}`,
            authorId: params.actorId,
            authorName: params.actorName,
            text: String(params.note || ''),
            createdAt: nowIso
          });
          auditAction = 'Internal Note Added';
          auditNote = `Internal admin note added by ${params.actorName}`;
        } else if (params.action === 'cancel') {
          if (isApprovedLikeStatus(target.status)) {
            return { success: false, statusCode: 409, message: 'ইতোমধ্যেই অনুমোদিত আবেদন বাতিল করা যাবে না।' };
          }
          target.status = 'Cancelled';
          target.rejectionReason = params.reason || 'Cancelled by Super Admin';
          auditAction = 'Application Cancelled';
          auditNote = params.reason || 'Application marked as cancelled.';
        }

        if (params.note && params.action !== 'add_internal_note') {
          target.adminNotes = target.adminNotes ? `${target.adminNotes}\n${params.note}` : params.note;
        }
        target.updatedAt = nowIso;
        target.history = target.history || [];
        target.history.push({
          id: `HIST-${Date.now()}`,
          action: auditAction,
          actorId: params.actorId,
          actorName: params.actorName,
          timestamp: nowIso,
          note: auditNote
        });

        payload.applications[idx] = target;
        payload.auditLogs.unshift({
          id: `AUD-APP-${Date.now()}`,
          superAdminId: params.actorId,
          superAdminName: params.actorName,
          applicationId: target.applicationId || target.id,
          applicantName: target.fullName,
          appliedPosition: target.appliedPosition,
          action: auditAction,
          date: nowDate,
          time: nowTime,
          reasonOrNote: auditNote,
          createdAt: nowIso
        });
        payload.updatedAt = nowIso;
        writeAtomicSync(payload);

        return {
          success: true,
          statusCode: 200,
          message: `Action '${auditAction}' processed for ${target.applicationId || target.id}.`,
          application: sanitizeRoleApplication(target)
        };
      });
    },

    prepareAndCommitApproval: async (params: {
      idOrTracking: string;
      existingUsers: UserProfile[];
      actorId: string;
      actorName: string;
      provisionAccount: (ctx: {
        application: RoleApplication;
        canonicalRoleUniqueId: string;
        approvedRole: ApprovedRole;
        departmentCode: DepartmentCode;
        existingMatchedUser?: UserProfile;
      }) => Promise<{
        success: boolean;
        statusCode: number;
        message: string;
        userId?: string;
        passwordSetupRequired?: boolean;
        issuedCredentials?: {
          userId: string;
          loginId: string;
          roleUniqueId: string;
          temporaryPassword: string;
          issuedAt: string;
        };
      }>;
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      application?: RoleApplication;
      assignedUserId?: string;
      assignedRoleUniqueId?: string;
      issuedCredentials?: {
        userId: string;
        loginId: string;
        roleUniqueId: string;
        temporaryPassword: string;
        issuedAt: string;
      };
    }> => {
      return runWithLock(async () => {
        const clean = String(params.idOrTracking || '').trim().toLowerCase();
        const payload = loadStore();
        const idx = payload.applications.findIndex(
          (a) =>
            a.id.toLowerCase() === clean ||
            (a.applicationId || '').toLowerCase() === clean ||
            a.trackingNumber.toLowerCase() === clean
        );
        if (idx === -1) {
          return { success: false, statusCode: 404, message: 'আবেদনটি খুঁজে পাওয়া যায়নি।' };
        }

        const target = payload.applications[idx];
        if (isApprovedLikeStatus(target.status)) {
          return {
            success: false,
            statusCode: 409,
            message: `আবেদনটি (${target.trackingNumber}) ইতোমধ্যেই অনুমোদিত হয়েছে (রোল আইডি: ${target.assignedRoleUniqueId || target.assignedUserId})।`
          };
        }

        const roleType = normalizeApplicationRoleType(target.roleType);
        const roleConfig = APPLICATION_ROLE_CONFIGS[roleType];

        // Re-verify territory quotas atomically at approval time
        if (roleType === 'district_admin' && target.districtId) {
          const v = computeQuotaVacancy(payload, {
            roleType: 'district_admin',
            districtId: target.districtId,
            existingUsers: params.existingUsers,
            excludeApplicationId: target.id
          });
          if (!v.isVacant && v.occupant?.id !== target.assignedUserId) {
            return { success: false, statusCode: 409, message: v.message };
          }
        } else if ((roleType === 'upazila_admin' || roleType === 'delivery_admin') && (target.zoneId || target.upazilaId)) {
          const v = computeQuotaVacancy(payload, {
            roleType,
            upazilaId: target.upazilaId,
            zoneId: target.zoneId || target.upazilaId,
            existingUsers: params.existingUsers,
            excludeApplicationId: target.id
          });
          if (!v.isVacant && v.occupant?.id !== target.assignedUserId) {
            return { success: false, statusCode: 409, message: v.message };
          }
        }

        // Check existing user match by normalized mobile & email separately to avoid cross-user collision
        const targetMobile = normalizePhoneDigits(target.mobileNumber);
        const targetEmail = (target.email || '').trim().toLowerCase();
        const mobileMatch = targetMobile
          ? params.existingUsers.find((u) => normalizePhoneDigits(u.mobileNumber) === targetMobile)
          : undefined;
        const emailMatch = targetEmail
          ? params.existingUsers.find((u) => (u.email || '').trim().toLowerCase() === targetEmail)
          : undefined;

        if (mobileMatch && emailMatch && mobileMatch.id !== emailMatch.id) {
          return {
            success: false,
            statusCode: 409,
            message: `ডুপ্লিকেট দ্বন্দ্ব: মোবাইল নম্বর (${target.mobileNumber}) এবং ইমেইল (${targetEmail}) দুটি ভিন্ন বিদ্যমান অ্যাকাউন্টের সাথে যুক্ত রয়েছে।`
          };
        }

        const existingMatch = mobileMatch || emailMatch;

        // Strict protection: Never convert or overwrite Super Admin or Managing Director via application
        if (
          existingMatch &&
          (existingMatch.id === FIXED_SUPER_ADMIN_ID ||
            normalizeUserRole(existingMatch.primaryRole) === 'super_admin' ||
            normalizeUserRole(existingMatch.primaryRole) === 'managing_director')
        ) {
          return {
            success: false,
            statusCode: 403,
            message: 'সুরক্ষা নীতি: বিদ্যমান সুপার অ্যাডমিন বা ম্যানেজিং ডিরেক্টর অ্যাকাউন্টকে এই আবেদন দ্বারা পরিবর্তন করা যাবে না।'
          };
        }

        if (existingMatch) {
          const existingPrimary = normalizeUserRole(existingMatch.primaryRole);
          const alreadyHoldsRole =
            roleType === 'delivery_admin'
              ? isScopedDeliveryAdmin(existingMatch)
              : roleType === 'upazila_admin'
              ? existingPrimary === 'upazila_admin' && !isScopedDeliveryAdmin(existingMatch)
              : existingPrimary === roleConfig.approvedRole ||
                (existingMatch.roles || []).some((r) => normalizeUserRole(r) === roleConfig.approvedRole);
          if (alreadyHoldsRole) {
            return {
              success: false,
              statusCode: 409,
              message: `ডুপ্লিকেট অ্যাকাউন্ট প্রতিরোধ: এই আবেদনকারীর সাথে যুক্ত অ্যাকাউন্ট (${existingMatch.aponUniqueId || existingMatch.permanentMemberId || existingMatch.id}) ইতোমধ্যেই '${roleConfig.appliedPosition}' ভূমিকায় সক্রিয় রয়েছে।`
            };
          }
        }

        const canonicalRoleUniqueId = generateCanonicalRoleUniqueId(
          payload,
          roleConfig.approvedRole,
          params.existingUsers
        );

        const provRes = await params.provisionAccount({
          application: target,
          canonicalRoleUniqueId,
          approvedRole: roleConfig.approvedRole,
          departmentCode: roleConfig.departmentCode,
          existingMatchedUser: existingMatch
        });

        if (!provRes.success || !provRes.userId) {
          return {
            success: false,
            statusCode: provRes.statusCode || 400,
            message: provRes.message || 'অ্যাকাউন্ট সক্রিয় করতে ব্যর্থ হয়েছে।'
          };
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const nowDate = nowIso.slice(0, 10);
        const nowTime = now.toTimeString().slice(0, 8);

        target.status = 'Approved';
        target.approvedRole = roleConfig.approvedRole;
        target.departmentCode = roleConfig.departmentCode;
        target.assignedUserId = provRes.userId;
        target.assignedRoleUniqueId = canonicalRoleUniqueId;
        target.passwordSetupRequired = Boolean(provRes.passwordSetupRequired);
        target.reviewedBy = `${params.actorName} (Super Admin)`;
        target.reviewedByUserId = params.actorId;
        target.reviewedByUserName = params.actorName;
        target.reviewDate = nowDate;
        target.reviewedAt = nowIso;
        target.approvedAt = nowIso;
        target.updatedAt = nowIso;
        target.history = target.history || [];
        target.history.push({
          id: `HIST-${Date.now()}`,
          action: 'Application Approved',
          actorId: params.actorId,
          actorName: params.actorName,
          timestamp: nowIso,
          note: `Approved as ${roleConfig.appliedPosition} (RBAC Role: ${roleConfig.approvedRole}, Dept: ${roleConfig.departmentCode}, Unique ID: ${canonicalRoleUniqueId}).`
        });

        payload.applications[idx] = target;
        payload.auditLogs.unshift({
          id: `AUD-APP-${Date.now()}`,
          superAdminId: params.actorId,
          superAdminName: params.actorName,
          applicationId: target.applicationId || target.id,
          applicantName: target.fullName,
          appliedPosition: target.appliedPosition,
          action: 'Application Approved',
          date: nowDate,
          time: nowTime,
          reasonOrNote: `Approved by Super Admin. Role: ${roleConfig.approvedRole} (${roleConfig.appliedPosition}), Unique ID: ${canonicalRoleUniqueId}, User ID: ${provRes.userId}.`,
          createdAt: nowIso
        });
        payload.updatedAt = nowIso;
        writeAtomicSync(payload);

        return {
          success: true,
          statusCode: 200,
          message: `আবেদন সফলভাবে অনুমোদিত হয়েছে এবং '${roleConfig.appliedPosition}' অ্যাকাউন্ট (${canonicalRoleUniqueId}) সক্রিয় করা হয়েছে!`,
          application: sanitizeRoleApplication(target),
          assignedUserId: provRes.userId,
          assignedRoleUniqueId: canonicalRoleUniqueId,
          issuedCredentials: provRes.issuedCredentials
        };
      });
    },

    issueCredentialSetupToken: async (params: {
      trackingNumberOrApplicationId: string;
      mobileNumber: string;
      otp?: string;
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      setupToken?: string;
      expiresAt?: string;
      userId?: string;
      assignedRoleUniqueId?: string;
      fullName?: string;
    }> => {
      return runWithLock(() => {
        const cleanQuery = String(params.trackingNumberOrApplicationId || '').trim().toLowerCase();
        const normMobile = normalizePhoneDigits(params.mobileNumber);
        const cleanOtp = String(params.otp || '').trim();

        if (!cleanQuery || !normMobile || normMobile.length < 10) {
          return {
            success: false,
            statusCode: 400,
            message: 'বৈধ ট্র্যাকিং আইডি / অ্যাপ্লিকেশন আইডি এবং নিবন্ধিত মোবাইল নম্বর প্রদান করুন।'
          };
        }
        if (cleanOtp !== '1234' && cleanOtp.length !== 4) {
          return {
            success: false,
            statusCode: 401,
            message: 'সঠিক ৪ ডিজিটের ওটিপি (OTP) প্রদান করুন।'
          };
        }

        const payload = loadStore();
        const appItem = payload.applications.find(
          (a) =>
            a.id.toLowerCase() === cleanQuery ||
            (a.applicationId || '').toLowerCase() === cleanQuery ||
            a.trackingNumber.toLowerCase() === cleanQuery
        );

        if (!appItem || normalizePhoneDigits(appItem.mobileNumber) !== normMobile) {
          return {
            success: false,
            statusCode: 404,
            message: 'প্রদত্ত ট্র্যাকিং আইডি ও মোবাইল নম্বরের সাথে মিলে এমন অনুমোদিত আবেদন খুঁজে পাওয়া যায়নি।'
          };
        }

        if (!isApprovedLikeStatus(appItem.status) || !appItem.assignedUserId) {
          return {
            success: false,
            statusCode: 403,
            message: 'এই আবেদনটি এখনো সুপার অ্যাডমিন কর্তৃক অনুমোদিত হয়নি।'
          };
        }

        const rawToken = crypto.randomBytes(24).toString('hex');
        const tokenHash = sha256Hex(rawToken);
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

        // Invalidate previous unused setup tokens for this application
        payload.setupTokens = [
          {
            id: `STOK-${Date.now()}`,
            tokenHash,
            applicationId: appItem.applicationId || appItem.id,
            userId: appItem.assignedUserId,
            mobileNumber: normMobile,
            expiresAt,
            createdAt: now.toISOString()
          },
          ...payload.setupTokens.filter(
            (t) =>
              t.applicationId !== (appItem.applicationId || appItem.id) || Boolean(t.usedAt)
          )
        ];
        payload.updatedAt = now.toISOString();
        writeAtomicSync(payload);

        return {
          success: true,
          statusCode: 200,
          message: 'এককালীন পাসওয়ার্ড সেটআপ টোকেন তৈরি হয়েছে (৩০ মিনিটের জন্য বৈধ)।',
          setupToken: rawToken,
          expiresAt,
          userId: appItem.assignedUserId,
          assignedRoleUniqueId: appItem.assignedRoleUniqueId,
          fullName: appItem.fullName
        };
      });
    },

    verifyAndConsumeSetupToken: async (params: {
      setupToken: string;
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      userId?: string;
      applicationId?: string;
    }> => {
      return runWithLock(() => {
        const raw = String(params.setupToken || '').trim();
        if (!raw || raw.length < 16) {
          return { success: false, statusCode: 400, message: 'অবৈধ পাসওয়ার্ড সেটআপ টোকেন।' };
        }
        const incomingHash = sha256Hex(raw);
        const payload = loadStore();
        const idx = payload.setupTokens.findIndex((t) => safeHashEqual(t.tokenHash, incomingHash));
        if (idx === -1) {
          return { success: false, statusCode: 401, message: 'পাসওয়ার্ড সেটআপ টোকেনটি সঠিক নয়।' };
        }
        const tok = payload.setupTokens[idx];
        if (tok.usedAt) {
          return { success: false, statusCode: 409, message: 'এই সেটআপ টোকেনটি ইতোমধ্যেই ব্যবহৃত হয়েছে।' };
        }
        if (new Date(tok.expiresAt).getTime() < Date.now()) {
          return { success: false, statusCode: 401, message: 'পাসওয়ার্ড সেটআপ টোকেনের মেয়াদ শেষ হয়ে গেছে।' };
        }

        const nowIso = new Date().toISOString();
        payload.setupTokens[idx] = { ...tok, usedAt: nowIso };
        const appIdx = payload.applications.findIndex(
          (a) => (a.applicationId || a.id) === tok.applicationId
        );
        if (appIdx !== -1) {
          payload.applications[appIdx] = {
            ...payload.applications[appIdx],
            passwordSetupRequired: false,
            updatedAt: nowIso
          };
        }
        payload.updatedAt = nowIso;
        writeAtomicSync(payload);

        return {
          success: true,
          statusCode: 200,
          message: 'সেটআপ টোকেন যাচাই সফল।',
          userId: tok.userId,
          applicationId: tok.applicationId
        };
      });
    },

    deleteApplication: async (params: {
      idOrTracking: string;
      actorId: string;
      actorName: string;
    }): Promise<{ success: boolean; statusCode: number; message: string }> => {
      return runWithLock(() => {
        const clean = String(params.idOrTracking || '').trim().toLowerCase();
        const payload = loadStore();
        const idx = payload.applications.findIndex(
          (a) =>
            a.id.toLowerCase() === clean ||
            (a.applicationId || '').toLowerCase() === clean ||
            a.trackingNumber.toLowerCase() === clean
        );
        if (idx === -1) {
          return { success: false, statusCode: 404, message: 'আবেদনটি খুঁজে পাওয়া যায়নি।' };
        }
        const target = payload.applications[idx];
        payload.applications.splice(idx, 1);
        const now = new Date();
        payload.auditLogs.unshift({
          id: `AUD-APP-${Date.now()}`,
          superAdminId: params.actorId,
          superAdminName: params.actorName,
          applicationId: target.applicationId || target.id,
          applicantName: target.fullName,
          appliedPosition: target.appliedPosition,
          action: 'Application Deleted',
          date: now.toISOString().slice(0, 10),
          time: now.toTimeString().slice(0, 8),
          reasonOrNote: 'Application record deleted by Super Admin.',
          createdAt: now.toISOString()
        });
        payload.updatedAt = now.toISOString();
        writeAtomicSync(payload);
        return { success: true, statusCode: 200, message: 'আবেদনটি তালিকা থেকে মুছে ফেলা হয়েছে।' };
      });
    },

    purgeDemoApplications: async (demoAppIds: Set<string>, dryRun: boolean): Promise<number> => {
      return runWithLock(() => {
        const payload = loadStore();
        const matched = payload.applications.filter((a) => demoAppIds.has(a.id) || (a.applicationId && demoAppIds.has(a.applicationId)));
        if (!dryRun && matched.length > 0) {
          payload.applications = payload.applications.filter(
            (a) => !demoAppIds.has(a.id) && !(a.applicationId && demoAppIds.has(a.applicationId))
          );
          payload.updatedAt = new Date().toISOString();
          writeAtomicSync(payload);
        }
        return matched.length;
      });
    }
  };
}

export const defaultRoleApplicationsStore = createRoleApplicationsStore();

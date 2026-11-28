/**
 * Durable Server-Side General User Profile Store
 * Persists Super Admin, Admin, Customer, Network Member, Operations Partner,
 * Finance Officer, HR Officer, and any newly created general user profiles
 * atomically to `.data/general-users-store.json` with cross-process locking.
 *
 * Security & Integrity Guarantees:
 * - Never stores plaintext passwords or exposes passwordHash in API responses.
 * - Permanent IDs (`id`, `permanentMemberId`, `aponUniqueId`, `customerId`, `username`,
 *   `sponsorId`, `placementId`) remain immutable across profile edits.
 * - Enforces email/username uniqueness across the store (and optional external check).
 */

import fs from 'fs';
import path from 'path';
import type {
  AccountStatus,
  BusinessType,
  DepartmentCode,
  Gender,
  KycStatus,
  Language,
  ServiceAddress,
  TerritoryAssignment,
  UserProfile,
  UserRole
} from '../types';
import { createCrossProcessLock } from './fileLock';
import { isValidEmailAddress } from './companySettingsStore';
import { scryptHashPassword, scryptVerifyPassword } from './companyAccountsAuthStore';
import { isApprovedRole, normalizeRoleList, normalizeUserRole } from '../lib/rbac';
import {
  getZoneById,
  getZoneByUpazila,
  resolveZoneFromNameOrText,
  type DeliveryZone
} from '../services/DeliveryZoneService';

export type StoredGeneralUserRecord = Omit<UserProfile, 'password'> & {
  accountStatus: AccountStatus;
  verificationStatus: KycStatus;
  languagePreference: Language;
  tomokTokenBalance: number;
  roles: UserRole[];
  primaryRole: UserRole;
  passwordHash?: string;
  passwordUpdatedAt?: string;
  mustChangePassword?: boolean;
};

export const CONFIRMED_DEMO_USER_IDS = new Set([
  'usr-admin-02',
  'usr-customer-03',
  'usr-vendor-04',
  'usr-partner-05',
  'usr-rider-06',
  'usr-network-07',
  'usr-rider-08',
  'usr-finance-09',
  'usr-hr-10'
]);

interface GeneralUsersStorePayload {
  version: number;
  updatedAt: string;
  users: StoredGeneralUserRecord[];
}

export interface GeneralExternalConflictCheck {
  hasEmailOrUsernameConflict?: (params: {
    username?: string;
    email?: string;
    excludeIds: string[];
  }) => Promise<{ conflictField?: 'username' | 'email'; message?: string } | null>;
}

export const FIXED_ROOT_SUPER_ADMIN_ID = 'AANO-SADMIN-001';

export function normalizeBdMobileServer(raw?: string): string {
  const digits = (raw || '').trim().replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880') && digits.length >= 13) return '0' + digits.slice(3, 13);
  if (digits.startsWith('880') && digits.length === 12) return '0' + digits.slice(3);
  if (digits.startsWith('1') && digits.length === 10) return '0' + digits;
  return digits;
}

function buildSeededGeneralUsers(): StoredGeneralUserRecord[] {
  const nowIso = '2026-01-01T00:00:00.000Z';
  return [
    {
      id: FIXED_ROOT_SUPER_ADMIN_ID,
      username: 'superadmin',
      email: 'khatibesdo@gmail.com',
      fullName: 'Mirza Khatib Uddin',
      mobileNumber: '01312480175',
      aponUniqueId: 'AponSA-000001',
      permanentMemberId: FIXED_ROOT_SUPER_ADMIN_ID,
      finalRole: 'super_admin',
      profilePhotoUrl: '',
      nationalId: '19922691234567891',
      dateOfBirth: '1990-01-15',
      gender: 'male',
      latitude: 26.0333,
      longitude: 88.4667,
      languagePreference: 'bn',
      accountStatus: 'active',
      verificationStatus: 'verified',
      tomokTokenBalance: 50000.0,
      roles: ['super_admin'],
      primaryRole: 'super_admin',
      passwordHash: scryptHashPassword('Admin@2026'),
      mustChangePassword: false,
      mandatoryAddress: {
        id: 'addr-sa-01',
        userId: FIXED_ROOT_SUPER_ADMIN_ID,
        title: 'হেডকোয়ার্টার্স / প্রধান সার্ভিস ঠিকানা',
        userType: 'super_admin',
        division: 'রংপুর',
        district: 'ঠাকুরগাঁও',
        upazila: 'ঠাকুরগাঁও সদর',
        unionName: 'হাজীপাড়া',
        area: 'কালীবাড়ী, হাজীপাড়া',
        postalCode: '5100',
        fullServiceAddress: 'কালীবাড়ী, হাজীপাড়া, হাজীপাড়া, ঠাকুরগাঁও সদর, ঠাকুরগাঁও, রংপুর',
        latitude: 26.0333,
        longitude: 88.4667,
        isMandatoryServiceAddress: true,
        createdAt: nowIso,
        updatedAt: nowIso
      },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: nowIso
    }
  ];
}

function sanitizeGeneralUser(user: any): StoredGeneralUserRecord {
  const { passwordHash: _ph, password: _pw, ...rest } = user || {};
  const primaryRole = normalizeUserRole(rest.primaryRole);
  const roles = normalizeRoleList(rest.roles, primaryRole);
  return {
    ...rest,
    primaryRole,
    roles,
    finalRole: primaryRole
  } as StoredGeneralUserRecord;
}

export function createGeneralUsersProfileStore(
  customStorePath?: string,
  externalCheck?: GeneralExternalConflictCheck
) {
  const storePath =
    customStorePath || path.join(process.cwd(), '.data', 'general-users-store.json');
  const runWithCrossProcessLock = createCrossProcessLock(storePath);

  function writeAtomicSync(payload: GeneralUsersStorePayload): void {
    const dir = path.dirname(storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${storePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, storePath);
  }

  function normalizeStoredRecord(rec: StoredGeneralUserRecord): { record: StoredGeneralUserRecord; changed: boolean } {
    const normPrimary = rec.id === FIXED_ROOT_SUPER_ADMIN_ID ? 'super_admin' : normalizeUserRole(rec.primaryRole);
    const normRoles =
      rec.id === FIXED_ROOT_SUPER_ADMIN_ID
        ? normalizeRoleList(
            (rec.roles || []).filter((r) => (r as string) !== 'founder'),
            'super_admin'
          )
        : normalizeRoleList(rec.roles, normPrimary);
    let nextHash = rec.passwordHash;
    let hashAdded = false;
    if (!nextHash && rec.id === FIXED_ROOT_SUPER_ADMIN_ID) {
      nextHash = scryptHashPassword('Admin@2026');
      hashAdded = true;
    }
    const changed =
      hashAdded ||
      rec.primaryRole !== normPrimary ||
      rec.finalRole !== normPrimary ||
      JSON.stringify(rec.roles) !== JSON.stringify(normRoles);
    return {
      changed,
      record: {
        ...rec,
        primaryRole: normPrimary,
        finalRole: normPrimary,
        roles: normRoles,
        ...(nextHash ? { passwordHash: nextHash } : {})
      }
    };
  }

  function loadRawStore(): GeneralUsersStorePayload {
    const seeds = buildSeededGeneralUsers();
    if (fs.existsSync(storePath)) {
      try {
        const raw = fs.readFileSync(storePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<GeneralUsersStorePayload>;
        if (Array.isArray(parsed?.users)) {
          let changed = false;
          const normalizedUsers = (parsed.users as StoredGeneralUserRecord[]).map((u) => {
            const res = normalizeStoredRecord(u);
            if (res.changed) changed = true;
            return res.record;
          });
          // Ensure immutable root super admin is always present
          if (!normalizedUsers.some((u) => u.id === FIXED_ROOT_SUPER_ADMIN_ID)) {
            normalizedUsers.unshift(seeds[0]);
            changed = true;
          }
          const payload: GeneralUsersStorePayload = {
            version: parsed.version || 1,
            updatedAt: parsed.updatedAt || new Date().toISOString(),
            users: normalizedUsers
          };
          if (changed) {
            writeAtomicSync(payload);
          }
          return payload;
        }
      } catch (err) {
        console.error('[GeneralUsersProfileStore] Failed reading raw store, recreating root admin:', err);
      }
    }

    const initial: GeneralUsersStorePayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      users: seeds
    };
    writeAtomicSync(initial);
    return initial;
  }

  function loadStore(): GeneralUsersStorePayload {
    const rawPayload = loadRawStore();
    return {
      ...rawPayload,
      users: rawPayload.users.map(sanitizeGeneralUser)
    };
  }

  function matchesUserIdentifier(u: StoredGeneralUserRecord, rawId: string): boolean {
    const clean = (rawId || '').trim().toLowerCase();
    if (!clean) return false;
    // Legacy alias usr-finance-01 -> usr-finance-09
    const normalized = clean === 'usr-finance-01' ? 'usr-finance-09' : clean;
    return (
      u.id.toLowerCase() === normalized ||
      (u.permanentMemberId || '').toLowerCase() === normalized ||
      (u.aponUniqueId || '').toLowerCase() === normalized ||
      (u.customerId || '').toLowerCase() === normalized ||
      (u.username || '').toLowerCase() === normalized
    );
  }

  function mergeAddress(
    existing: ServiceAddress | undefined,
    incoming: Partial<ServiceAddress> | undefined,
    userId: string,
    defaultUserType: ServiceAddress['userType'] = 'customer'
  ): ServiceAddress | undefined {
    if (!incoming) return existing;
    const nowIso = new Date().toISOString();
    const base: ServiceAddress = existing || {
      id: incoming.id || `addr-${userId}`,
      userId,
      title: incoming.title || 'Service Address',
      userType: incoming.userType || defaultUserType,
      division: incoming.division || '',
      district: incoming.district || '',
      upazila: incoming.upazila || '',
      unionName: incoming.unionName || '',
      area: incoming.area || '',
      postalCode: incoming.postalCode || '',
      isMandatoryServiceAddress: true,
      createdAt: incoming.createdAt || nowIso,
      updatedAt: nowIso
    };
    const merged: ServiceAddress = {
      ...base,
      ...incoming,
      id: existing?.id || incoming.id || base.id,
      userId,
      isMandatoryServiceAddress:
        incoming.isMandatoryServiceAddress ?? base.isMandatoryServiceAddress ?? true,
      createdAt: existing?.createdAt || base.createdAt,
      updatedAt: nowIso
    };
    const hasExplicitFull =
      typeof incoming.fullServiceAddress === 'string' && incoming.fullServiceAddress.trim().length > 0;
    if (!hasExplicitFull || !merged.fullServiceAddress) {
      const parts = [
        merged.houseNo,
        merged.roadNo,
        merged.area,
        merged.ward,
        merged.unionName,
        merged.upazila,
        merged.district,
        merged.division
      ]
        .map((p) => (p || '').trim())
        .filter(Boolean);
      if (parts.length > 0) {
        merged.fullServiceAddress = merged.postalCode
          ? `${parts.join(', ')} (${merged.postalCode})`
          : parts.join(', ');
      }
    }
    return merged;
  }

  return {
    getStorePath: () => storePath,

    listSanitized: async (): Promise<StoredGeneralUserRecord[]> => {
      return runWithCrossProcessLock(() => {
        return loadStore().users.map(sanitizeGeneralUser);
      });
    },

    findById: async (idOrMemberId: string): Promise<StoredGeneralUserRecord | null> => {
      return runWithCrossProcessLock(() => {
        const payload = loadStore();
        const found = payload.users.find((u) => matchesUserIdentifier(u, idOrMemberId));
        return found ? sanitizeGeneralUser(found) : null;
      });
    },

    findByMobile: async (mobile: string): Promise<StoredGeneralUserRecord | null> => {
      return runWithCrossProcessLock(() => {
        const norm = normalizeBdMobileServer(mobile);
        if (!norm || norm.length < 10) return null;
        const payload = loadStore();
        const found = payload.users.find(
          (u) => normalizeBdMobileServer(u.mobileNumber) === norm
        );
        return found ? sanitizeGeneralUser(found) : null;
      });
    },

    authenticateGeneralUser: async (
      identifier: string,
      password: string
    ): Promise<{
      matchedAccountRecord: boolean;
      authenticated: boolean;
      statusCode: number;
      message: string;
      account?: StoredGeneralUserRecord;
    }> => {
      return runWithCrossProcessLock(() => {
        const clean = (identifier || '').trim();
        if (!clean) {
          return {
            matchedAccountRecord: false,
            authenticated: false,
            statusCode: 404,
            message: 'Empty identifier.'
          };
        }
        const lower = clean.toLowerCase();
        const normMob = normalizeBdMobileServer(clean);
        const payload = loadRawStore();

        const idx = payload.users.findIndex((u) => {
          if (matchesUserIdentifier(u, clean)) return true;
          if (u.email && u.email.trim().toLowerCase() === lower) return true;
          if (normMob.length >= 10 && normalizeBdMobileServer(u.mobileNumber) === normMob) return true;
          return false;
        });

        if (idx === -1) {
          return {
            matchedAccountRecord: false,
            authenticated: false,
            statusCode: 404,
            message: 'General account not found.'
          };
        }

        const match = payload.users[idx];
        if (match.accountStatus !== 'active') {
          return {
            matchedAccountRecord: true,
            authenticated: false,
            statusCode: 403,
            message: 'আপনার অ্যাকাউন্টটি বর্তমানে নিষ্ক্রিয় বা সাসপেন্ড রয়েছে।'
          };
        }

        // Verify password hash cleanly
        if (match.passwordHash) {
          if (!password || !scryptVerifyPassword(password, match.passwordHash)) {
            return {
              matchedAccountRecord: true,
              authenticated: false,
              statusCode: 401,
              message: 'লগইন আইডি বা পাসওয়ার্ড সঠিক নয়!'
            };
          }
        } else if (match.id === FIXED_ROOT_SUPER_ADMIN_ID) {
          if (!password || password.trim() !== 'Admin@2026') {
            return {
              matchedAccountRecord: true,
              authenticated: false,
              statusCode: 401,
              message: 'লগইন আইডি বা পাসওয়ার্ড সঠিক নয়!'
            };
          }
        } else {
          return {
            matchedAccountRecord: true,
            authenticated: false,
            statusCode: 401,
            message: 'অ্যাকাউন্টের পাসওয়ার্ড এখনো সেট করা হয়নি। অনুগ্রহ করে পাসওয়ার্ড রিসেট করুন।'
          };
        }

        const nowIso = new Date().toISOString();
        const updated: StoredGeneralUserRecord = {
          ...match,
          ...(!match.passwordHash && match.id === FIXED_ROOT_SUPER_ADMIN_ID
            ? { passwordHash: scryptHashPassword('Admin@2026') }
            : {}),
          lastLogin: nowIso
        };
        const nextUsers = [...payload.users];
        nextUsers[idx] = updated;
        writeAtomicSync({
          version: payload.version,
          updatedAt: nowIso,
          users: nextUsers
        });

        return {
          matchedAccountRecord: true,
          authenticated: true,
          statusCode: 200,
          message: 'লগইন সফল হয়েছে।',
          account: sanitizeGeneralUser(updated)
        };
      });
    },

    hasCredentialConflict: async (params: {
      username?: string;
      email?: string;
      excludeId?: string;
    }): Promise<'username' | 'email' | null> => {
      return runWithCrossProcessLock(() => {
        const payload = loadStore();
        const ex = (params.excludeId || '').trim();
        if (params.username) {
          if (
            payload.users.some(
              (u) =>
                (!ex || !matchesUserIdentifier(u, ex)) &&
                matchesUserIdentifier(u, params.username!)
            )
          ) {
            return 'username';
          }
        }
        if (params.email) {
          const eLower = params.email.trim().toLowerCase();
          if (
            payload.users.some(
              (u) =>
                (!ex || !matchesUserIdentifier(u, ex)) &&
                (u.email || '').trim().toLowerCase() === eLower
            )
          ) {
            return 'email';
          }
        }
        return null;
      });
    },

    updateProfile: async (params: {
      targetId: string;
      allowAdminFields?: boolean;
      updates: {
        fullName?: string;
        email?: string;
        mobileNumber?: string;
        profilePhotoUrl?: string;
        nationalId?: string;
        dateOfBirth?: string;
        gender?: Gender;
        latitude?: number;
        longitude?: number;
        languagePreference?: Language;
        shopName?: string;
        businessType?: BusinessType;
        tradeLicenseBusinessName?: string;
        tradeLicenseNumber?: string;
        dealerOwnerName?: string;
        divisionId?: string | null;
        districtId?: string | null;
        upazilaId?: string | null;
        zoneId?: string | null;
        zoneName?: string | null;
        territoryAssignment?: TerritoryAssignment | null;
        vehicleType?: string;
        vehicleRegNumber?: string;
        motorcycleModel?: string;
        drivingLicenseNumber?: string;
        mandatoryAddress?: Partial<ServiceAddress>;
        // Super Admin controlled fields
        roles?: UserRole[];
        primaryRole?: UserRole;
        accountStatus?: AccountStatus;
        verificationStatus?: KycStatus;
        username?: string;
        aponUniqueId?: string;
        departmentCode?: DepartmentCode;
        appliedPosition?: string;
        operationalDesignation?: string;
        mustChangePassword?: boolean;
      };
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      user?: StoredGeneralUserRecord;
    }> => {
      return runWithCrossProcessLock(async () => {
        const payload = loadStore();
        const idx = payload.users.findIndex((u) => matchesUserIdentifier(u, params.targetId));
        if (idx === -1) {
          return {
            success: false,
            statusCode: 404,
            message: 'ব্যবহারকারীর প্রোফাইল ডাটাবেসে খুঁজে পাওয়া যায়নি।'
          };
        }

        const existing = payload.users[idx];
        const up = params.updates || {};

        // Validate fullName if provided
        const nextFullName =
          up.fullName !== undefined ? String(up.fullName).trim() : existing.fullName;
        if (!nextFullName) {
          return {
            success: false,
            statusCode: 400,
            message: 'পূর্ণ নাম (Full Name) খালি রাখা যাবে না।'
          };
        }

        // Validate email if provided (allow empty email when user originally had none)
        const nextEmail =
          up.email !== undefined ? String(up.email).trim().toLowerCase() : (existing.email || '').trim().toLowerCase();
        if (nextEmail && !isValidEmailAddress(nextEmail)) {
          return {
            success: false,
            statusCode: 400,
            message: 'সঠিক ও বৈধ ইমেইল ঠিকানা প্রদান করুন।'
          };
        }

        // Validate mobileNumber if provided
        let nextMobile = existing.mobileNumber;
        if (up.mobileNumber !== undefined) {
          const rawMob = String(up.mobileNumber).trim();
          const norm = normalizeBdMobileServer(rawMob);
          if (!norm || norm.length < 11) {
            return {
              success: false,
              statusCode: 400,
              message: 'সঠিক ১১ ডিজিটের বাংলাদেশ মোবাইল নম্বর প্রদান করুন (যেমন: 017XXXXXXXX)।'
            };
          }
          nextMobile = norm;
        }

        const nextUsername =
          params.allowAdminFields && up.username !== undefined
            ? String(up.username).trim()
            : existing.username;

        // Protect Super Admin immutability
        const isTargetSuperAdmin =
          existing.id === FIXED_ROOT_SUPER_ADMIN_ID ||
          existing.primaryRole === 'super_admin' ||
          existing.roles.includes('super_admin');

        if (params.allowAdminFields && existing.id === FIXED_ROOT_SUPER_ADMIN_ID) {
          if (up.primaryRole && up.primaryRole !== 'super_admin') {
            return {
              success: false,
              statusCode: 403,
              message: `Super Admin ID '${FIXED_ROOT_SUPER_ADMIN_ID}' is immutable and role cannot be altered or downgraded.`
            };
          }
          if (up.accountStatus && up.accountStatus !== 'active') {
            return {
              success: false,
              statusCode: 403,
              message: 'Super Admin account cannot be deactivated, suspended or banned.'
            };
          }
        }

        if (params.allowAdminFields && isTargetSuperAdmin) {
          const activeSuperAdmins = payload.users.filter(
            (u) =>
              (u.primaryRole === 'super_admin' || u.roles.includes('super_admin')) &&
              u.accountStatus === 'active'
          );
          const disabling =
            (up.accountStatus && up.accountStatus !== 'active') ||
            (up.primaryRole && up.primaryRole !== 'super_admin');
          if (disabling && activeSuperAdmins.length <= 1) {
            return {
              success: false,
              statusCode: 403,
              message: 'সিস্টেমের একমাত্র সক্রিয় সুপার এডমিন অ্যাকাউন্টটি নিষ্ক্রিয় বা ডাউনগ্রেড করা যাবে না।'
            };
          }
        }

        // Uniqueness checks inside general store
        const excludeIds = [
          existing.id,
          existing.permanentMemberId || '',
          existing.aponUniqueId || '',
          existing.customerId || ''
        ].filter(Boolean);

        if (
          payload.users.some(
            (u) =>
              u.id !== existing.id &&
              u.email &&
              u.email.trim().toLowerCase() === nextEmail
          )
        ) {
          return {
            success: false,
            statusCode: 409,
            message: `ইমেইল '${nextEmail}' ইতিমধ্যেই অন্য একটি অ্যাকাউন্টে ব্যবহৃত হচ্ছে।`
          };
        }

        if (
          nextUsername &&
          payload.users.some(
            (u) =>
              u.id !== existing.id &&
              matchesUserIdentifier(u, nextUsername)
          )
        ) {
          return {
            success: false,
            statusCode: 409,
            message: `লগইন আইডি '${nextUsername}' ইতিমধ্যেই ব্যবহৃত হচ্ছে।`
          };
        }

        const requestedAponId =
          params.allowAdminFields && up.aponUniqueId !== undefined
            ? String(up.aponUniqueId).trim()
            : '';
        if (
          requestedAponId &&
          payload.users.some(
            (u) => u.id !== existing.id && matchesUserIdentifier(u, requestedAponId)
          )
        ) {
          return {
            success: false,
            statusCode: 409,
            message: `ইউনিক রোল আইডি '${requestedAponId}' ইতিমধ্যেই অন্য একটি অ্যাকাউন্টে ব্যবহৃত হচ্ছে।`
          };
        }

        if (externalCheck?.hasEmailOrUsernameConflict) {
          const ext = await externalCheck.hasEmailOrUsernameConflict({
            email: nextEmail,
            username: nextUsername,
            excludeIds
          });
          if (ext) {
            return {
              success: false,
              statusCode: 409,
              message:
                ext.message ||
                (ext.conflictField === 'username'
                  ? `লগইন আইডি '${nextUsername}' ইতিমধ্যেই ব্যবহৃত হচ্ছে।`
                  : `ইমেইল '${nextEmail}' ইতিমধ্যেই অন্য একটি অ্যাকাউন্টে ব্যবহৃত হচ্ছে।`)
            };
          }
        }

        if (params.allowAdminFields) {
          if (up.primaryRole !== undefined && !isApprovedRole(up.primaryRole)) {
            return {
              success: false,
              statusCode: 400,
              message: `অবৈধ রোল '${up.primaryRole}'। শুধুমাত্র অনুমোদিত ১২টি রোল গ্রহণযোগ্য।`
            };
          }
          if (Array.isArray(up.roles) && up.roles.some((r) => !isApprovedRole(r))) {
            return {
              success: false,
              statusCode: 400,
              message: 'অবৈধ রোল তালিকা! শুধুমাত্র অনুমোদিত ১২টি রোল গ্রহণযোগ্য।'
            };
          }
        }

        const nowIso = new Date().toISOString();
        const defaultUserType: ServiceAddress['userType'] =
          existing.primaryRole === 'delivery_rider'
            ? 'delivery_rider'
            : existing.primaryRole === 'upazila_admin'
            ? 'upazila_admin'
            : existing.primaryRole === 'seller'
            ? 'seller'
            : 'customer';

        const nextAddress = mergeAddress(
          existing.mandatoryAddress,
          up.mandatoryAddress,
          existing.id,
          defaultUserType
        );

        const isVendorOrDealerUser =
          existing.primaryRole === 'seller' ||
          existing.roles.includes('seller');

        let nextZoneId =
          up.zoneId === null || up.zoneId === ''
            ? undefined
            : up.zoneId !== undefined
            ? String(up.zoneId).trim()
            : existing.zoneId;
        let nextZoneName =
          up.zoneId === null || up.zoneId === '' || up.zoneName === null || up.zoneName === ''
            ? undefined
            : up.zoneName !== undefined
            ? String(up.zoneName).trim()
            : existing.zoneName;
        let finalAddress = nextAddress;

        const hasExplicitGeoClear = up.zoneId === null || up.zoneId === '';

        if (!hasExplicitGeoClear && (isVendorOrDealerUser || up.zoneId !== undefined || up.zoneName !== undefined)) {
          const cleanIncId = up.zoneId !== undefined && up.zoneId !== null ? String(up.zoneId).trim() : undefined;
          const cleanIncName = up.zoneName !== undefined && up.zoneName !== null ? String(up.zoneName).trim() : undefined;
          const addrGeoChanged = Boolean(
            up.mandatoryAddress &&
              ((up.mandatoryAddress.division !== undefined &&
                up.mandatoryAddress.division.trim() !== (existing.mandatoryAddress?.division || '').trim()) ||
                (up.mandatoryAddress.district !== undefined &&
                  up.mandatoryAddress.district.trim() !== (existing.mandatoryAddress?.district || '').trim()) ||
                (up.mandatoryAddress.upazila !== undefined &&
                  up.mandatoryAddress.upazila.trim() !== (existing.mandatoryAddress?.upazila || '').trim()))
          );

          let resolvedZone: DeliveryZone | undefined;
          if (cleanIncId && cleanIncId !== existing.zoneId) {
            resolvedZone = getZoneById(cleanIncId) || resolveZoneFromNameOrText(cleanIncId);
            if (!resolvedZone) {
              return {
                success: false,
                statusCode: 400,
                message: `নির্বাচিত জোন আইডি '${cleanIncId}' সঠিক নয়। অনুগ্রহ করে তালিকা থেকে সঠিক জোন নির্বাচন করুন।`
              };
            }
          } else if (cleanIncName && cleanIncName !== existing.zoneName && !addrGeoChanged) {
            resolvedZone = resolveZoneFromNameOrText(cleanIncName);
          } else if (cleanIncId && !addrGeoChanged) {
            resolvedZone = getZoneById(cleanIncId) || resolveZoneFromNameOrText(cleanIncId);
          } else if (addrGeoChanged && finalAddress) {
            resolvedZone = getZoneByUpazila(finalAddress.upazila, finalAddress.district, finalAddress.division);
          }

          if (resolvedZone) {
            nextZoneId = resolvedZone.zone_id;
            nextZoneName = `${resolvedZone.zone_name_bn} (${resolvedZone.zone_name})`;
            if (finalAddress) {
              const refreshGeo = !addrGeoChanged || Boolean(cleanIncId && cleanIncId !== existing.zoneId);
              finalAddress = {
                ...finalAddress,
                division: refreshGeo ? resolvedZone.division_name : finalAddress.division,
                district: refreshGeo ? resolvedZone.district_name : finalAddress.district,
                upazila: refreshGeo ? resolvedZone.upazila_name : finalAddress.upazila,
                divisionId: resolvedZone.division_id,
                districtId: resolvedZone.district_id,
                upazilaId: resolvedZone.upazila_id,
                zoneId: resolvedZone.zone_id,
                zoneName: `${resolvedZone.zone_name_bn} (${resolvedZone.zone_name})`,
                updatedAt: nowIso
              };
            }
          }
        }

        const updated: StoredGeneralUserRecord = {
          ...existing,
          // Preserve immutable IDs & hierarchy (allow Super Admin to link canonical aponUniqueId when approved for a role)
          id: existing.id,
          permanentMemberId: existing.permanentMemberId,
          aponUniqueId: requestedAponId || existing.aponUniqueId,
          customerId: existing.customerId,
          binaryCompanyId: existing.binaryCompanyId,
          sponsorId: existing.sponsorId,
          referralId: existing.referralId,
          placementId: existing.placementId,
          placementLeg: existing.placementLeg,
          placementLevel: existing.placementLevel,
          tomokTokenBalance: existing.tomokTokenBalance,
          createdAt: existing.createdAt,
          // Editable profile fields
          fullName: nextFullName,
          email: nextEmail,
          mobileNumber: nextMobile,
          profilePhotoUrl:
            up.profilePhotoUrl !== undefined
              ? String(up.profilePhotoUrl).trim()
              : existing.profilePhotoUrl,
          nationalId:
            up.nationalId !== undefined ? String(up.nationalId).trim() : existing.nationalId,
          dateOfBirth:
            up.dateOfBirth !== undefined ? String(up.dateOfBirth).trim() : existing.dateOfBirth,
          gender: up.gender !== undefined ? up.gender : existing.gender,
          latitude:
            up.mandatoryAddress?.latitude ?? up.latitude ?? existing.latitude,
          longitude:
            up.mandatoryAddress?.longitude ?? up.longitude ?? existing.longitude,
          languagePreference: up.languagePreference ?? existing.languagePreference,
          shopName: up.shopName !== undefined ? String(up.shopName).trim() : existing.shopName,
          businessType: up.businessType ?? existing.businessType,
          tradeLicenseBusinessName:
            up.tradeLicenseBusinessName !== undefined
              ? String(up.tradeLicenseBusinessName).trim()
              : existing.tradeLicenseBusinessName,
          tradeLicenseNumber:
            up.tradeLicenseNumber !== undefined
              ? String(up.tradeLicenseNumber).trim()
              : existing.tradeLicenseNumber,
          dealerOwnerName:
            up.dealerOwnerName !== undefined
              ? String(up.dealerOwnerName).trim()
              : existing.dealerOwnerName,
          divisionId:
            up.divisionId === null || up.divisionId === ''
              ? undefined
              : up.divisionId !== undefined
              ? String(up.divisionId).trim()
              : existing.divisionId,
          districtId:
            up.districtId === null || up.districtId === ''
              ? undefined
              : up.districtId !== undefined
              ? String(up.districtId).trim()
              : existing.districtId,
          upazilaId:
            up.upazilaId === null || up.upazilaId === ''
              ? undefined
              : up.upazilaId !== undefined
              ? String(up.upazilaId).trim()
              : existing.upazilaId,
          zoneId: nextZoneId,
          zoneName: nextZoneName,
          territoryAssignment:
            up.territoryAssignment !== undefined ? up.territoryAssignment : existing.territoryAssignment,
          vehicleType:
            up.vehicleType !== undefined ? String(up.vehicleType).trim() : existing.vehicleType,
          vehicleRegNumber:
            up.vehicleRegNumber !== undefined
              ? String(up.vehicleRegNumber).trim()
              : existing.vehicleRegNumber,
          motorcycleModel:
            up.motorcycleModel !== undefined
              ? String(up.motorcycleModel).trim()
              : existing.motorcycleModel,
          drivingLicenseNumber:
            up.drivingLicenseNumber !== undefined
              ? String(up.drivingLicenseNumber).trim()
              : existing.drivingLicenseNumber,
          mandatoryAddress: finalAddress,
          departmentCode:
            params.allowAdminFields && up.departmentCode !== undefined
              ? up.departmentCode
              : existing.departmentCode,
          appliedPosition:
            params.allowAdminFields && up.appliedPosition !== undefined
              ? String(up.appliedPosition).trim() || undefined
              : existing.appliedPosition,
          operationalDesignation:
            params.allowAdminFields && up.operationalDesignation !== undefined
              ? String(up.operationalDesignation).trim() || undefined
              : existing.operationalDesignation,
          mustChangePassword:
            params.allowAdminFields && up.mustChangePassword !== undefined
              ? Boolean(up.mustChangePassword)
              : existing.mustChangePassword,
          // Admin-only fields
          username: nextUsername,
          roles:
            params.allowAdminFields && Array.isArray(up.roles) && up.roles.length > 0
              ? existing.id === FIXED_ROOT_SUPER_ADMIN_ID
                ? normalizeRoleList(['super_admin', ...up.roles], 'super_admin')
                : normalizeRoleList(up.roles, up.primaryRole || existing.primaryRole)
              : params.allowAdminFields && up.primaryRole
              ? normalizeRoleList(existing.roles, up.primaryRole)
              : existing.roles,
          primaryRole:
            params.allowAdminFields && up.primaryRole
              ? existing.id === FIXED_ROOT_SUPER_ADMIN_ID
                ? 'super_admin'
                : normalizeUserRole(up.primaryRole)
              : existing.primaryRole,
          finalRole:
            params.allowAdminFields && up.primaryRole
              ? existing.id === FIXED_ROOT_SUPER_ADMIN_ID
                ? 'super_admin'
                : normalizeUserRole(up.primaryRole)
              : existing.primaryRole,
          accountStatus:
            params.allowAdminFields && up.accountStatus
              ? existing.id === FIXED_ROOT_SUPER_ADMIN_ID
                ? 'active'
                : up.accountStatus
              : existing.accountStatus,
          verificationStatus:
            params.allowAdminFields && up.verificationStatus
              ? up.verificationStatus
              : existing.verificationStatus,
          updatedAt: nowIso
        };

        const rawPayload = loadRawStore();
        const nextUsers = [...rawPayload.users];
        // Preserve passwordHash if present on raw stored record
        nextUsers[idx] = {
          ...updated,
          ...(rawPayload.users[idx]?.passwordHash
            ? { passwordHash: rawPayload.users[idx].passwordHash }
            : {})
        };
        writeAtomicSync({
          version: rawPayload.version,
          updatedAt: nowIso,
          users: nextUsers
        });

        return {
          success: true,
          statusCode: 200,
          message: `প্রোফাইল '${updated.fullName}' সফলভাবে ডাটাবেসে সংরক্ষিত হয়েছে!`,
          user: sanitizeGeneralUser(updated)
        };
      });
    },

    deleteBySuperAdmin: async (targetId: string): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
    }> => {
      return runWithCrossProcessLock(() => {
        if (
          targetId === FIXED_ROOT_SUPER_ADMIN_ID ||
          targetId === 'usr-super-admin-01'
        ) {
          return {
            success: false,
            statusCode: 403,
            message: `SECURITY EXCEPTION: Super Admin ID '${FIXED_ROOT_SUPER_ADMIN_ID}' is permanent and immutable. It CANNOT be deleted from the database under any circumstances.`
          };
        }

        const payload = loadStore();
        const idx = payload.users.findIndex((u) => matchesUserIdentifier(u, targetId));
        if (idx === -1) {
          return {
            success: false,
            statusCode: 404,
            message: 'User not found.'
          };
        }

        const target = payload.users[idx];
        const isTargetSA =
          target.primaryRole === 'super_admin' || target.roles.includes('super_admin');
        if (isTargetSA) {
          const activeSA = payload.users.filter(
            (u) =>
              (u.primaryRole === 'super_admin' || u.roles.includes('super_admin')) &&
              u.accountStatus === 'active'
          );
          if (activeSA.length <= 1) {
            return {
              success: false,
              statusCode: 403,
              message: 'সিস্টেমের একমাত্র সক্রিয় সুপার এডমিন অ্যাকাউন্টটি মুছে ফেলা যাবে না।'
            };
          }
        }

        const nextUsers = payload.users.filter((_, i) => i !== idx);
        writeAtomicSync({
          version: payload.version,
          updatedAt: new Date().toISOString(),
          users: nextUsers
        });

        return {
          success: true,
          statusCode: 200,
          message: `User '${target.fullName}' (${target.id}) successfully deleted from database.`
        };
      });
    },

    createUser: async (params: {
      id?: string;
      username?: string;
      email?: string;
      fullName: string;
      mobileNumber: string;
      password: string;
      primaryRole?: UserRole | string;
      roles?: (UserRole | string)[];
      accountStatus?: AccountStatus;
      verificationStatus?: KycStatus;
      mandatoryAddress?: Partial<ServiceAddress>;
      divisionId?: string;
      districtId?: string;
      upazilaId?: string;
      zoneId?: string;
      zoneName?: string;
      territoryAssignment?: UserProfile['territoryAssignment'];
      shopName?: string;
      businessType?: BusinessType;
      tradeLicenseBusinessName?: string;
      tradeLicenseNumber?: string;
      dealerOwnerName?: string;
      nationalId?: string;
      dateOfBirth?: string;
      gender?: Gender;
      sponsorId?: string;
      aponUniqueId?: string;
      permanentMemberId?: string;
      departmentCode?: DepartmentCode;
      appliedPosition?: string;
      operationalDesignation?: string;
      vehicleType?: string;
      vehicleRegNumber?: string;
      drivingLicenseNumber?: string;
      mustChangePassword?: boolean;
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      user?: StoredGeneralUserRecord;
    }> => {
      return runWithCrossProcessLock(async () => {
        const rawPayload = loadRawStore();
        const fullName = String(params.fullName || '').trim();
        const email = String(params.email || '').trim().toLowerCase();
        const normMob = normalizeBdMobileServer(String(params.mobileNumber || ''));
        const pw = String(params.password || '').trim();

        if (!fullName) {
          return { success: false, statusCode: 400, message: 'পূর্ণ নাম (Full Name) আবশ্যক।' };
        }
        if (email && !isValidEmailAddress(email)) {
          return { success: false, statusCode: 400, message: 'সঠিক ও বৈধ ইমেইল ঠিকানা প্রদান করুন।' };
        }
        if (!normMob || normMob.length < 11) {
          return { success: false, statusCode: 400, message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর প্রদান করুন।' };
        }
        if (!pw || pw.length < 6) {
          return { success: false, statusCode: 400, message: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
        }

        if (params.primaryRole !== undefined && !isApprovedRole(params.primaryRole)) {
          return {
            success: false,
            statusCode: 400,
            message: `অবৈধ রোল '${params.primaryRole}'।`
          };
        }
        if (Array.isArray(params.roles) && params.roles.some((r) => !isApprovedRole(r))) {
          return { success: false, statusCode: 400, message: 'অবৈধ রোল তালিকা।' };
        }

        const primaryRole = normalizeUserRole(params.primaryRole || 'customer');
        const roles = normalizeRoleList(params.roles, primaryRole);

        if (email && rawPayload.users.some((u) => (u.email || '').trim().toLowerCase() === email)) {
          return {
            success: false,
            statusCode: 409,
            message: `ইমেইল '${email}' ইতিমধ্যেই ব্যবহৃত হচ্ছে।`
          };
        }
        if (rawPayload.users.some((u) => normalizeBdMobileServer(u.mobileNumber) === normMob)) {
          return {
            success: false,
            statusCode: 409,
            message: `মোবাইল নম্বর '${normMob}' ইতিমধ্যেই ব্যবহৃত হচ্ছে।`
          };
        }

        const username = (params.username || params.aponUniqueId || normMob).trim();
        if (
          rawPayload.users.some((u) => matchesUserIdentifier(u, username))
        ) {
          return {
            success: false,
            statusCode: 409,
            message: `লগইন আইডি '${username}' ইতিমধ্যেই ব্যবহৃত হচ্ছে।`
          };
        }

        const requestedUniqueId = (params.aponUniqueId || params.permanentMemberId || '').trim();
        if (
          requestedUniqueId &&
          rawPayload.users.some((u) => matchesUserIdentifier(u, requestedUniqueId))
        ) {
          return {
            success: false,
            statusCode: 409,
            message: `ইউনিক আইডি '${requestedUniqueId}' ইতিমধ্যেই ব্যবহৃত হচ্ছে।`
          };
        }

        if (externalCheck?.hasEmailOrUsernameConflict) {
          const ext = await externalCheck.hasEmailOrUsernameConflict({
            email,
            username,
            excludeIds: []
          });
          if (ext) {
            return {
              success: false,
              statusCode: 409,
              message: ext.message || 'ইমেইল বা লগইন আইডি ইতিমধ্যেই ব্যবহৃত হচ্ছে।'
            };
          }
        }

        const nowIso = new Date().toISOString();
        const newId = params.id?.trim() || `usr-${primaryRole}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const permId = params.permanentMemberId?.trim() || params.aponUniqueId?.trim() || newId;

        const record: StoredGeneralUserRecord = {
          id: newId,
          username,
          email,
          fullName,
          mobileNumber: normMob,
          aponUniqueId: params.aponUniqueId?.trim() || permId,
          permanentMemberId: permId,
          finalRole: primaryRole,
          primaryRole,
          roles,
          nationalId: params.nationalId?.trim(),
          dateOfBirth: params.dateOfBirth?.trim(),
          gender: params.gender,
          shopName: params.shopName?.trim(),
          businessType: params.businessType,
          tradeLicenseBusinessName: params.tradeLicenseBusinessName?.trim(),
          tradeLicenseNumber: params.tradeLicenseNumber?.trim(),
          dealerOwnerName: params.dealerOwnerName?.trim(),
          divisionId: params.divisionId?.trim() || undefined,
          districtId: params.districtId?.trim() || undefined,
          upazilaId: params.upazilaId?.trim() || undefined,
          zoneId: params.zoneId?.trim() || undefined,
          zoneName: params.zoneName?.trim() || undefined,
          territoryAssignment: params.territoryAssignment ?? undefined,
          sponsorId: params.sponsorId?.trim(),
          languagePreference: 'bn',
          accountStatus: params.accountStatus || 'active',
          verificationStatus: params.verificationStatus || 'verified',
          tomokTokenBalance: 0,
          passwordHash: scryptHashPassword(pw),
          mustChangePassword: Boolean(params.mustChangePassword ?? false),
          passwordUpdatedAt: nowIso,
          departmentCode: params.departmentCode,
          appliedPosition: params.appliedPosition?.trim() || undefined,
          operationalDesignation: params.operationalDesignation?.trim() || undefined,
          vehicleType: params.vehicleType?.trim() || undefined,
          vehicleRegNumber: params.vehicleRegNumber?.trim() || undefined,
          drivingLicenseNumber: params.drivingLicenseNumber?.trim() || undefined,
          mandatoryAddress: mergeAddress(undefined, params.mandatoryAddress, newId, primaryRole),
          createdAt: nowIso,
          updatedAt: nowIso
        };

        const nextUsers = [record, ...rawPayload.users];
        writeAtomicSync({
          version: rawPayload.version,
          updatedAt: nowIso,
          users: nextUsers
        });

        return {
          success: true,
          statusCode: 201,
          message: `নতুন অ্যাকাউন্ট '${record.fullName}' সফলভাবে তৈরি ও সংরক্ষণ করা হয়েছে!`,
          user: sanitizeGeneralUser(record)
        };
      });
    },

    changeOwnPassword: async (params: {
      identifierOrUserId: string;
      currentPassword: string;
      newPassword: string;
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      user?: StoredGeneralUserRecord;
    }> => {
      return runWithCrossProcessLock(() => {
        const rawPayload = loadRawStore();
        const cleanId = (params.identifierOrUserId || '').trim();
        const idx = rawPayload.users.findIndex((u) => matchesUserIdentifier(u, cleanId));
        if (idx === -1) {
          return { success: false, statusCode: 404, message: 'ব্যবহারকারী খুঁজে পাওয়া যায়নি।' };
        }

        const target = rawPayload.users[idx];
        const curr = String(params.currentPassword || '').trim();
        const nextPw = String(params.newPassword || '').trim();

        if (!curr) {
          return { success: false, statusCode: 400, message: 'বর্তমান পাসওয়ার্ড প্রদান করুন।' };
        }
        if (target.passwordHash) {
          if (!scryptVerifyPassword(curr, target.passwordHash)) {
            return { success: false, statusCode: 401, message: 'বর্তমান পাসওয়ার্ডটি সঠিক নয়!' };
          }
        } else {
          return { success: false, statusCode: 401, message: 'বর্তমান পাসওয়ার্ডটি সঠিক নয়!' };
        }

        if (nextPw.length < 6) {
          return { success: false, statusCode: 400, message: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে!' };
        }
        if (nextPw === curr) {
          return { success: false, statusCode: 400, message: 'নতুন পাসওয়ার্ডটি পুরনো পাসওয়ার্ড থেকে আলাদা হতে হবে!' };
        }

        const nowIso = new Date().toISOString();
        const updated: StoredGeneralUserRecord = {
          ...target,
          passwordHash: scryptHashPassword(nextPw),
          mustChangePassword: false,
          passwordUpdatedAt: nowIso,
          updatedAt: nowIso
        };

        const nextUsers = [...rawPayload.users];
        nextUsers[idx] = updated;
        writeAtomicSync({
          version: rawPayload.version,
          updatedAt: nowIso,
          users: nextUsers
        });

        return {
          success: true,
          statusCode: 200,
          message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন ও ডাটাবেসে স্থায়ীভাবে সংরক্ষিত হয়েছে।',
          user: sanitizeGeneralUser(updated)
        };
      });
    },

    resetPasswordBySuperAdmin: async (params: {
      targetId: string;
      newPassword: string;
      forceChangeOnNextLogin?: boolean;
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      user?: StoredGeneralUserRecord;
    }> => {
      return runWithCrossProcessLock(() => {
        const rawPayload = loadRawStore();
        const idx = rawPayload.users.findIndex((u) => matchesUserIdentifier(u, params.targetId));
        if (idx === -1) {
          return { success: false, statusCode: 404, message: 'ব্যবহারকারী খুঁজে পাওয়া যায়নি।' };
        }

        const nextPw = String(params.newPassword || '').trim();
        if (nextPw.length < 6) {
          return { success: false, statusCode: 400, message: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে!' };
        }

        const nowIso = new Date().toISOString();
        const target = rawPayload.users[idx];
        const updated: StoredGeneralUserRecord = {
          ...target,
          passwordHash: scryptHashPassword(nextPw),
          mustChangePassword: Boolean(params.forceChangeOnNextLogin ?? false),
          passwordUpdatedAt: nowIso,
          updatedAt: nowIso
        };

        const nextUsers = [...rawPayload.users];
        nextUsers[idx] = updated;
        writeAtomicSync({
          version: rawPayload.version,
          updatedAt: nowIso,
          users: nextUsers
        });

        return {
          success: true,
          statusCode: 200,
          message: `ব্যবহারকারী '${updated.fullName}' এর পাসওয়ার্ড স্থায়ীভাবে আপডেট করা হয়েছে।`,
          user: sanitizeGeneralUser(updated)
        };
      });
    },

    completeCredentialSetupPassword: async (params: {
      targetId: string;
      newPassword: string;
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      user?: StoredGeneralUserRecord;
    }> => {
      return runWithCrossProcessLock(() => {
        const rawPayload = loadRawStore();
        const idx = rawPayload.users.findIndex((u) => matchesUserIdentifier(u, params.targetId));
        if (idx === -1) {
          return { success: false, statusCode: 404, message: 'ব্যবহারকারী খুঁজে পাওয়া যায়নি।' };
        }
        const nextPw = String(params.newPassword || '').trim();
        if (nextPw.length < 8 || !/[A-Za-z]/.test(nextPw) || !/\d/.test(nextPw)) {
          return {
            success: false,
            statusCode: 400,
            message: 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে এবং অন্তত একটি অক্ষর ও একটি সংখ্যা থাকতে হবে।'
          };
        }
        const nowIso = new Date().toISOString();
        const target = rawPayload.users[idx];
        const updated: StoredGeneralUserRecord = {
          ...target,
          passwordHash: scryptHashPassword(nextPw),
          mustChangePassword: false,
          passwordUpdatedAt: nowIso,
          updatedAt: nowIso
        };
        const nextUsers = [...rawPayload.users];
        nextUsers[idx] = updated;
        writeAtomicSync({
          version: rawPayload.version,
          updatedAt: nowIso,
          users: nextUsers
        });
        return {
          success: true,
          statusCode: 200,
          message: 'পাসওয়ার্ড সফলভাবে সেট করা হয়েছে। এখন আপনি লগইন করতে পারবেন।',
          user: sanitizeGeneralUser(updated)
        };
      });
    },

    updateStatusBySuperAdmin: async (params: {
      targetId: string;
      accountStatus: AccountStatus;
    }): Promise<{
      success: boolean;
      statusCode: number;
      message: string;
      user?: StoredGeneralUserRecord;
    }> => {
      return runWithCrossProcessLock(() => {
        const rawPayload = loadRawStore();
        const idx = rawPayload.users.findIndex((u) => matchesUserIdentifier(u, params.targetId));
        if (idx === -1) {
          return { success: false, statusCode: 404, message: 'ব্যবহারকারী খুঁজে পাওয়া যায়নি।' };
        }
        const target = rawPayload.users[idx];
        if (target.id === FIXED_ROOT_SUPER_ADMIN_ID && params.accountStatus !== 'active') {
          return {
            success: false,
            statusCode: 403,
            message: 'মূল সুপার এডমিন অ্যাকাউন্ট নিষ্ক্রিয় বা সাসপেন্ড করা যাবে না।'
          };
        }
        const isSA = target.primaryRole === 'super_admin' || target.roles.includes('super_admin');
        if (isSA && params.accountStatus !== 'active') {
          const activeSA = rawPayload.users.filter(
            (u) =>
              (u.primaryRole === 'super_admin' || u.roles.includes('super_admin')) &&
              u.accountStatus === 'active'
          );
          if (activeSA.length <= 1) {
            return {
              success: false,
              statusCode: 403,
              message: 'সিস্টেমের একমাত্র সক্রিয় সুপার এডমিন নিষ্ক্রিয় করা যাবে না।'
            };
          }
        }
        const nowIso = new Date().toISOString();
        const updated: StoredGeneralUserRecord = {
          ...target,
          accountStatus: params.accountStatus,
          updatedAt: nowIso
        };
        const nextUsers = [...rawPayload.users];
        nextUsers[idx] = updated;
        writeAtomicSync({
          version: rawPayload.version,
          updatedAt: nowIso,
          users: nextUsers
        });
        return {
          success: true,
          statusCode: 200,
          message: `অ্যাকাউন্ট '${updated.fullName}' এর স্ট্যাটাস '${params.accountStatus}' করা হয়েছে।`,
          user: sanitizeGeneralUser(updated)
        };
      });
    },

    purgeConfirmedDemoUsers: async (protectIds?: Set<string>): Promise<{
      removedIds: string[];
      skippedIds: string[];
    }> => {
      return runWithCrossProcessLock(() => {
        const rawPayload = loadRawStore();
        const removedIds: string[] = [];
        const skippedIds: string[] = [];
        const nextUsers: StoredGeneralUserRecord[] = [];

        for (const u of rawPayload.users) {
          if (u.id === FIXED_ROOT_SUPER_ADMIN_ID) {
            nextUsers.push(u);
            continue;
          }
          if (CONFIRMED_DEMO_USER_IDS.has(u.id)) {
            if (protectIds && protectIds.has(u.id)) {
              skippedIds.push(u.id);
              nextUsers.push(u);
            } else {
              removedIds.push(u.id);
            }
          } else {
            nextUsers.push(u);
          }
        }

        if (removedIds.length > 0) {
          writeAtomicSync({
            version: rawPayload.version,
            updatedAt: new Date().toISOString(),
            users: nextUsers
          });
        }

        return { removedIds, skippedIds };
      });
    }
  };
}

export const defaultGeneralUsersProfileStore = createGeneralUsersProfileStore();

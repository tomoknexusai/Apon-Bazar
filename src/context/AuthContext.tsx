/**
 * Authentication, RBAC & Enterprise Profile Context Engine
 * Project: APON BAZAR (আপন বাজার)
 */

import React, { createContext, useContext, useState } from 'react';
import {
  UserProfile,
  UserRole,
  AccountStatus,
  ServiceAddress,
  KycVerification,
  SystemSettings,
  AuditLog,
  ManagedStaffAccount,
  KycStatus,
  FIXED_SUPER_ADMIN_ID,
  BusinessType,
  FinalRole,
  TerritoryAssignment
} from '../types';
import { UniqueIdService } from '../services/UniqueIdService';
import { initialSeedUsers, initialSystemSettings, initialAuditLogs, CONFIRMED_DEMO_USER_IDS, supabase, isSupabaseConfigured } from '../lib/supabase';
import { getZoneByUpazila } from '../services/DeliveryZoneService';
import {
  isRoleAuthorized,
  getAllowedDashboardRoles,
  validateBackendRoleAccess,
  canAccessActiveUserList,
  isImmutableSuperAdmin,
  validateSuperAdminImmutability,
  resolveUserHighestRole,
  getDashboardPathForRole,
  normalizeUserRole,
  normalizeRoleList,
  isApprovedRole
} from '../lib/rbac';
import {
  resolveSessionActiveRole,
  reconcileRoleAfterProfileSync
} from '../lib/routing';
import {
  hashPassword,
  hashPasswordSync,
  verifyPassword,
  verifyPasswordSync,
  getRoleBanglaName,
  normalizeRoleTier
} from '../lib/security';
import { findBDDivisionByIdOrName } from '../lib/adminTerritory';

export interface ActiveUserFilterParams {
  search?: string;
  role?: string;
  status?: AccountStatus | 'all';
  kycStatus?: KycStatus | 'all';
  startDate?: string;
  endDate?: string;
  division?: string;
  district?: string;
  sortBy?: 'newest' | 'oldest' | 'name' | 'balance';
}

/**
 * Normalizes all Bangladesh mobile numbers to standard 11-digit local format: 01XXXXXXXXX
 * Examples:
 *  - +88017XXXXXXXX -> 017XXXXXXXX
 *  - 88017XXXXXXXX  -> 017XXXXXXXX
 *  - 017XXXXXXXX   -> 017XXXXXXXX
 *  - 17XXXXXXXX    -> 017XXXXXXXX
 */
export function normalizeBDMobileNumber(mobile: string): string {
  if (!mobile) return '';
  let digits = mobile.trim().replace(/\D/g, '');

  // Strip Bangladesh country code 880
  if (digits.startsWith('880') && digits.length >= 12) {
    digits = '0' + digits.slice(3);
  } else if (digits.startsWith('1') && digits.length === 10) {
    digits = '0' + digits;
  }

  return digits;
}

interface AuthContextType {
  currentUser: UserProfile;
  activeRole: UserRole;
  isLoggedIn: boolean;
  allowedRoles: UserRole[];
  allUsers: UserProfile[];
  users: UserProfile[];
  systemSettings: SystemSettings;
  auditLogs: AuditLog[];
  switchUserById: (userId: string) => void;
  setActiveRole: (role: UserRole) => boolean;
  loginWithEmailPassword: (email: string, pass?: string) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  loginWithPhoneOtp: (phone: string, otp: string) => Promise<boolean>;
  verifyUserByMobile: (
    input: string,
    confirmMobile?: string
  ) => {
    exists: boolean;
    user?: UserProfile;
    maskedMobile?: string;
    registeredMobile?: string;
    memberId?: string;
    message?: string;
  };
  resetPasswordByMobile: (
    input: string,
    newPass: string,
    confirmMobile?: string
  ) => Promise<{ success: boolean; message: string }>;
  changeSuperAdminPassword: (
    currentPass: string,
    newPass: string
  ) => Promise<{ success: boolean; message: string }>;
  changeOwnPassword: (
    currentPass: string,
    newPass: string
  ) => Promise<{ success: boolean; message: string }>;
  deleteUserByAdmin: (userId: string) => Promise<{ success: boolean; message: string }>;
  createUserBySuperAdmin: (userData: {
    fullName: string;
    email?: string;
    mobileNumber: string;
    password?: string;
    primaryRole: UserRole;
    roles?: UserRole[];
    mandatoryAddress?: Partial<ServiceAddress>;
    divisionId?: string;
    districtId?: string;
    upazilaId?: string;
    zoneId?: string;
    zoneName?: string;
    territoryAssignment?: TerritoryAssignment | null;
    shopName?: string;
    businessType?: BusinessType;
    nationalId?: string;
    dateOfBirth?: string;
    gender?: string;
  }) => Promise<{ success: boolean; message: string; user?: UserProfile }>;
  cleanupConfirmedDemoUsers: (
    dryRun?: boolean
  ) => Promise<{ success: boolean; removedUserIds: string[]; removedCount: number; message: string }>;
  rollbackUserRegistration: (userId: string) => void;
  adjustUserWalletByAdmin: (
    userId: string,
    amount: number,
    type: 'credit' | 'debit',
    reason: string
  ) => { success: boolean; message: string };
  registerUser: (userData: {
    fullName: string;
    username?: string;
    email?: string;
    mobileNumber: string;
    password?: string;
    role: UserRole;
    nationalId?: string;
    division?: string;
    district?: string;
    upazila?: string;
    unionName?: string;
    ward?: string;
    village?: string;
    para?: string;
    houseNo?: string;
    area?: string;
    roadNo?: string;
    landmark?: string;
    shopName?: string;
    shopNo?: string;
    marketName?: string;
    marketBazar?: string;
    businessOfficeName?: string;
    shopOfficeName?: string;
    motorcycleModel?: string;
    postalCode?: string;
    fullServiceAddress?: string;
    latitude?: number;
    longitude?: number;
    vehicleType?: string;
    vehicleRegNumber?: string;
    drivingLicenseNumber?: string;
    sponsorId?: string;
    referralId?: string;
    placementId?: string;
    placementLeg?: 'left' | 'right';
    businessType?: string;
    tradeLicenseNumber?: string;
    registrationSource?: string;
    preserveCurrentSession?: boolean;
    preAssignedCustomerId?: string;
    internalId?: string;
    registrationStatus?: 'pending' | 'completed';
    emailStatus?: 'sent' | 'pending' | 'failed' | 'retry_queued';
  }) => UserProfile;
  linkBinaryCompanyId: (userId: string, binaryCompanyId: string) => void;
  setUserTokenBalance: (userId: string, balance: number) => void;
  logout: () => Promise<{ success: boolean; message: string }>;
  refreshCurrentUserProfile: (userIdOverride?: string) => Promise<UserProfile | null>;
  refreshAllUsersForSuperAdmin: () => Promise<UserProfile[] | null>;
  updateProfile: (data: Partial<UserProfile>) => Promise<{ success: boolean; message: string; user?: UserProfile }>;
  updateServiceAddress: (address: Partial<ServiceAddress>) => Promise<{ success: boolean; message: string; user?: UserProfile }>;
  updateMandatoryAddress: (address: Partial<ServiceAddress>) => Promise<{ success: boolean; message: string; user?: UserProfile }>;
  submitKyc: (nid: string, dob: string, frontUrl?: string, backUrl?: string) => Promise<{ success: boolean; message: string; user?: UserProfile }>;
  approveKyc: (userId: string) => void;
  rejectKyc: (userId: string, reason: string) => void;
  updateSystemSettings: (settings: Partial<SystemSettings>) => Promise<{ success: boolean; message: string; settings?: SystemSettings }>;
  refreshCompanySettings: () => Promise<SystemSettings | null>;
  upsertStaffUserLocal: (account: ManagedStaffAccount) => void;
  addAuditLog: (action: string, resource: string, details: string) => void;
  updateUserByAdmin: (
    userId: string,
    updatedData: Partial<UserProfile>,
    addressData?: Partial<ServiceAddress>
  ) => Promise<{ success: boolean; message: string; user?: UserProfile }>;
  updateUserStatusByAdmin: (
    userId: string,
    newStatus: AccountStatus,
    reason?: string
  ) => Promise<{ success: boolean; message: string }>;
  resetUserPasswordBySuperAdmin: (
    userId: string,
    newPass: string,
    forceChangeOnNextLogin?: boolean
  ) => Promise<{ success: boolean; message: string }>;
  resetUserAccountBySuperAdmin: (
    userId: string,
    options?: {
      resetWallet?: boolean;
      resetStatus?: boolean;
      resetKyc?: boolean;
      reason?: string;
    }
  ) => { success: boolean; message: string };
  addDeliveryRiderByAdmin: (riderData: {
    fullName: string;
    mobileNumber: string;
    email?: string;
    division: string;
    district: string;
    upazila: string;
    unionName?: string;
    ward?: string;
    area?: string;
    postalCode?: string;
    vehicleType?: string;
    vehicleRegNumber?: string;
    drivingLicenseNumber?: string;
    latitude?: number;
    longitude?: number;
  }) => { success: boolean; message: string; user?: UserProfile };
  getActiveUsersForSuperAdmin: (filters?: ActiveUserFilterParams) => {
    users: UserProfile[];
    totalCount: number;
    authorized: boolean;
    message?: string;
  };
  impersonatedUser: UserProfile | null;
  enterUserDashboard: (userId: string) => { success: boolean; message: string };
  exitImpersonation: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const STORAGE_USERS_KEY = 'gb_bd_users';
const STORAGE_CURRENT_USER_ID_KEY = 'gb_bd_current_user_id';
const STORAGE_IS_LOGGED_IN_KEY = 'gb_bd_is_logged_in';
const STORAGE_ACTIVE_ROLE_KEY = 'gb_bd_active_role';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const confirmedDemoIdSet = React.useMemo(
    () => new Set<string>(CONFIRMED_DEMO_USER_IDS as readonly string[]),
    []
  );

  const [users, setUsers] = useState<UserProfile[]>(() => {
    const demoSet = new Set<string>(CONFIRMED_DEMO_USER_IDS as readonly string[]);
    try {
      const saved = localStorage.getItem(STORAGE_USERS_KEY);
      if (saved) {
        let parsed: UserProfile[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Strip confirmed demo/seed accounts and normalize strictly to the 10 approved roles
          parsed = parsed
            .filter((u) => u && u.id && !demoSet.has(u.id))
            .map((u) => {
              if (
                u.id === 'usr-super-admin-01' ||
                u.id === FIXED_SUPER_ADMIN_ID ||
                u.permanentMemberId === 'GBBD-001000' ||
                u.permanentMemberId === FIXED_SUPER_ADMIN_ID ||
                u.email === 'khatibesdo@gmail.com'
              ) {
                return {
                  ...u,
                  id: FIXED_SUPER_ADMIN_ID,
                  permanentMemberId: FIXED_SUPER_ADMIN_ID,
                  primaryRole: 'super_admin' as UserRole,
                  roles: ['super_admin' as UserRole],
                  finalRole: 'super_admin'
                };
              }
              const normPrimary = normalizeUserRole(u.primaryRole || u.roles?.[0]);
              const normRoles = normalizeRoleList(u.roles, normPrimary);
              return {
                ...u,
                primaryRole: normPrimary,
                roles: normRoles,
                finalRole: normalizeUserRole(u.finalRole || normPrimary),
                sponsorId: u.sponsorId === 'usr-super-admin-01' ? FIXED_SUPER_ADMIN_ID : u.sponsorId
              };
            });

          // Merge with initialSeedUsers cleanly without creating duplicate company accounts
          const seedMap = new Map<string, UserProfile>();
          parsed.forEach((u) => seedMap.set(u.id, u));
          initialSeedUsers.forEach((seed) => {
            const existing = seedMap.get(seed.id);
            if (!existing) {
              seedMap.set(seed.id, seed);
            } else if (seed.binaryCompanyId && /^AB-100000000[1-7]$/.test(seed.binaryCompanyId)) {
              seedMap.set(seed.id, {
                ...existing,
                username: existing.username || seed.username,
                binaryCompanyId: seed.binaryCompanyId,
                aponUniqueId: seed.aponUniqueId,
                permanentMemberId: seed.permanentMemberId,
                customerId: seed.customerId,
                primaryRole: normalizeUserRole(seed.primaryRole),
                roles: normalizeRoleList(seed.roles, seed.primaryRole),
                password: existing.password || seed.password,
                mustChangePassword:
                  typeof existing.mustChangePassword === 'boolean'
                    ? existing.mustChangePassword
                    : seed.mustChangePassword
              });
            }
          });
          const combined = Array.from(seedMap.values());
          const { updatedUsers } = UniqueIdService.migrateUsers(combined);
          return updatedUsers;
        }
      }
    } catch (e) {
      console.error('Failed to load users from localStorage', e);
    }
    const { updatedUsers } = UniqueIdService.migrateUsers(initialSeedUsers);
    return updatedUsers;
  });

  const [currentUserId, setCurrentUserId] = useState<string>(() => {
    try {
      const demoSet = new Set<string>(CONFIRMED_DEMO_USER_IDS as readonly string[]);
      const savedId = localStorage.getItem(STORAGE_CURRENT_USER_ID_KEY);
      if (savedId) {
        if (demoSet.has(savedId)) {
          localStorage.removeItem(STORAGE_CURRENT_USER_ID_KEY);
          localStorage.removeItem(STORAGE_IS_LOGGED_IN_KEY);
          localStorage.removeItem(STORAGE_ACTIVE_ROLE_KEY);
          return '';
        }
        if (savedId === 'usr-super-admin-01') return FIXED_SUPER_ADMIN_ID;
        return savedId;
      }
    } catch (e) {}
    return '';
  });

  const [activeRole, setActiveRoleState] = useState<UserRole>(() => {
    try {
      const demoSet = new Set<string>(CONFIRMED_DEMO_USER_IDS as readonly string[]);
      const savedRole = localStorage.getItem(STORAGE_ACTIVE_ROLE_KEY) as UserRole | null;
      const savedId = localStorage.getItem(STORAGE_CURRENT_USER_ID_KEY);
      const savedLoggedIn = localStorage.getItem(STORAGE_IS_LOGGED_IN_KEY) === 'true';

      if (savedId && demoSet.has(savedId)) {
        return 'customer';
      }
      if (savedLoggedIn && (savedId === FIXED_SUPER_ADMIN_ID || savedId === 'usr-super-admin-01')) {
        return 'super_admin';
      }
      const hydratedUser = savedId
        ? users.find((u) => u.id === savedId)
        : undefined;
      if (savedLoggedIn && hydratedUser) {
        const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
        return resolveSessionActiveRole({
          user: hydratedUser,
          isLoggedIn: true,
          storedActiveRole: savedRole,
          pathname
        });
      }
      if (savedRole) return normalizeUserRole(savedRole);
    } catch (e) {}
    return 'customer';
  });

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      const demoSet = new Set<string>(CONFIRMED_DEMO_USER_IDS as readonly string[]);
      const savedId = localStorage.getItem(STORAGE_CURRENT_USER_ID_KEY);
      if (savedId && demoSet.has(savedId)) return false;
      const savedLoggedIn = localStorage.getItem(STORAGE_IS_LOGGED_IN_KEY);
      if (savedLoggedIn !== null) return savedLoggedIn === 'true';
    } catch (e) {}
    return false;
  });

  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => {
    try {
      const saved = localStorage.getItem('tomshopbd_system_settings');
      if (saved) {
        return { ...initialSystemSettings, ...JSON.parse(saved) };
      }
    } catch (e) {}
    return initialSystemSettings;
  });
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(initialAuditLogs);
  const [impersonatedUserId, setImpersonatedUserId] = useState<string | null>(null);

  const refreshCompanySettings = async (): Promise<SystemSettings | null> => {
    try {
      const res = await fetch('/api/company-settings');
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.success && data?.settings) {
        const merged: SystemSettings = {
          ...initialSystemSettings,
          ...data.settings
        };
        setSystemSettings(merged);
        try {
          localStorage.setItem('tomshopbd_system_settings', JSON.stringify(merged));
        } catch {}
        return merged;
      }
    } catch {
      // non-fatal
    }
    return null;
  };

  React.useEffect(() => {
    void refreshCompanySettings();
  }, []);

  // Sync users to localStorage whenever updated
  React.useEffect(() => {
    try {
      localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));
    } catch (e) {
      console.error('Failed to save users to localStorage', e);
    }
  }, [users]);

  // Sync auth session to localStorage
  React.useEffect(() => {
    try {
      if (currentUserId) {
        localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, currentUserId);
      } else {
        localStorage.removeItem(STORAGE_CURRENT_USER_ID_KEY);
      }
      localStorage.setItem(STORAGE_IS_LOGGED_IN_KEY, String(isLoggedIn));
    } catch (e) {
      console.error('Failed to save session state to localStorage', e);
    }
  }, [currentUserId, isLoggedIn]);

  const impersonatedUser = impersonatedUserId
    ? users.find((u) => u.id === impersonatedUserId) || null
    : null;

  const guestUser: UserProfile = {
    id: 'guest',
    email: 'guest@aponbazar.com',
    fullName: 'গেস্ট ব্যবহারকারী (Guest)',
    mobileNumber: '01000000000',
    permanentMemberId: 'GUEST-000000',
    languagePreference: 'bn',
    accountStatus: 'suspended',
    verificationStatus: 'unverified',
    tomokTokenBalance: 0,
    roles: ['customer'],
    primaryRole: 'customer',
    mandatoryAddress: {
      id: 'addr-guest',
      userId: 'guest',
      title: 'গেস্ট এলাকা',
      division: 'ঢাকা',
      district: 'ঢাকা',
      upazila: 'ধানমন্ডি',
      unionName: 'ধানমন্ডি',
      area: 'ঢাকা',
      postalCode: '1209',
      isMandatoryServiceAddress: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const currentUser = React.useMemo(() => {
    return isLoggedIn ? (users.find((u) => u.id === currentUserId) || users[0]) : guestUser;
  }, [isLoggedIn, users, currentUserId]);

  const usersRef = React.useRef(users);
  usersRef.current = users;
  const currentUserRef = React.useRef(currentUser);
  currentUserRef.current = currentUser;
  const activeRoleRef = React.useRef(activeRole);
  activeRoleRef.current = activeRole;
  const currentUserIdRef = React.useRef(currentUserId);
  currentUserIdRef.current = currentUserId;
  const isLoggedInRef = React.useRef(isLoggedIn);
  isLoggedInRef.current = isLoggedIn;

  const profileRefreshInFlightRef = React.useRef<Map<string, Promise<UserProfile | null>>>(new Map());
  const allUsersRefreshInFlightRef = React.useRef<Promise<UserProfile[] | null> | null>(null);

  const mergeServerUserIntoList = React.useCallback((confirmedUser: UserProfile) => {
    const normPrimary = normalizeUserRole(confirmedUser.primaryRole || confirmedUser.roles?.[0]);
    const normRoles = normalizeRoleList(confirmedUser.roles, normPrimary);
    const normalizedUser: UserProfile = {
      ...confirmedUser,
      primaryRole: normPrimary,
      roles: normRoles,
      finalRole: normalizeUserRole(confirmedUser.finalRole || normPrimary)
    };
    setUsers((prev) => {
      const targetIdLower = (normalizedUser.id || '').trim().toLowerCase();
      const targetPermLower = (normalizedUser.permanentMemberId || '').trim().toLowerCase();
      const idx = prev.findIndex(
        (u) =>
          u.id.trim().toLowerCase() === targetIdLower ||
          (targetPermLower && (u.permanentMemberId || '').trim().toLowerCase() === targetPermLower)
      );
      if (idx === -1) {
        return [normalizedUser, ...prev];
      }
      const existing = prev[idx];
      const merged: UserProfile = {
        ...existing,
        ...normalizedUser,
        password: existing.password
      };
      const next = [...prev];
      next[idx] = merged;
      return next;
    });
  }, []);

  const refreshCurrentUserProfile = React.useCallback(async (userIdOverride?: string): Promise<UserProfile | null> => {
    const targetId = (userIdOverride || currentUserIdRef.current || '').trim();
    if (!targetId || targetId === 'guest') return null;
    const existingFlight = profileRefreshInFlightRef.current.get(targetId);
    if (existingFlight) return existingFlight;

    const reqPromise = (async () => {
      try {
        const targetLocal = usersRef.current.find((u) => u.id === targetId);
        const roleHeader = targetLocal?.primaryRole || activeRoleRef.current || '';
        const res = await fetch(`/api/profile/${encodeURIComponent(targetId)}`, {
          headers: {
            'x-user-id': targetId,
            'x-user-role': roleHeader
          }
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data?.success && data?.user) {
          const refreshedUser = data.user as UserProfile;
          mergeServerUserIntoList(refreshedUser);
          if (currentUserIdRef.current === refreshedUser.id && isLoggedInRef.current) {
            const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
            const reconciled = reconcileRoleAfterProfileSync({
              user: refreshedUser,
              currentActiveRole: activeRoleRef.current,
              pathname
            });
            if (reconciled.nextRole !== activeRoleRef.current) {
              setActiveRoleState(reconciled.nextRole);
              try {
                localStorage.setItem(STORAGE_ACTIVE_ROLE_KEY, reconciled.nextRole);
              } catch {}
            }
            if (reconciled.targetPath && typeof window !== 'undefined' && window.location.pathname !== reconciled.targetPath) {
              window.history.replaceState({}, document.title, reconciled.targetPath);
              window.dispatchEvent(new Event('popstate'));
            }
          }
          return refreshedUser;
        }
      } catch {
        // Non-fatal if server offline
      } finally {
        profileRefreshInFlightRef.current.delete(targetId);
      }
      return null;
    })();

    profileRefreshInFlightRef.current.set(targetId, reqPromise);
    return reqPromise;
  }, [mergeServerUserIntoList]);

  const refreshAllUsersForSuperAdmin = React.useCallback(async (): Promise<UserProfile[] | null> => {
    const cu = currentUserRef.current;
    if (!isLoggedInRef.current || !canAccessActiveUserList(cu)) return null;
    if (allUsersRefreshInFlightRef.current) return allUsersRefreshInFlightRef.current;

    const reqPromise = (async () => {
      try {
        const res = await fetch('/api/admin/active-users', {
          headers: {
            'x-user-id': cu.id,
            'x-user-role': normalizeUserRole(cu.primaryRole || activeRoleRef.current || 'super_admin')
          }
        });
        if (!res.ok) return null;
        const payload = await res.json();
        if (payload?.success && Array.isArray(payload.data)) {
          const serverUsers = (payload.data as UserProfile[]).map((su) => {
            const normPrimary = normalizeUserRole(su.primaryRole || su.roles?.[0]);
            const normRoles = normalizeRoleList(su.roles, normPrimary);
            return {
              ...su,
              primaryRole: normPrimary,
              roles: normRoles,
              finalRole: normalizeUserRole(su.finalRole || normPrimary)
            };
          });
          setUsers((prev) => {
            const prevById = new Map(prev.map((u) => [u.id.toLowerCase(), u]));
            const next: UserProfile[] = [];
            for (const su of serverUsers) {
              if (confirmedDemoIdSet.has(su.id)) continue;
              const existing = prevById.get(su.id.toLowerCase());
              next.push({
                ...(existing || ({} as UserProfile)),
                ...su,
                password: existing?.password
              });
            }
            return next;
          });
          return serverUsers;
        }
      } catch {
        // Non-fatal if offline
      } finally {
        allUsersRefreshInFlightRef.current = null;
      }
      return null;
    })();

    allUsersRefreshInFlightRef.current = reqPromise;
    return reqPromise;
  }, [confirmedDemoIdSet]);

  React.useEffect(() => {
    if (isLoggedIn && currentUserId && currentUserId !== 'guest') {
      void refreshCurrentUserProfile(currentUserId);
      if (canAccessActiveUserList(currentUserRef.current)) {
        void refreshAllUsersForSuperAdmin();
      }
    }
  }, [isLoggedIn, currentUserId, refreshCurrentUserProfile, refreshAllUsersForSuperAdmin]);

  const allowedRoles = React.useMemo(() => {
    return getAllowedDashboardRoles(currentUser);
  }, [currentUser]);

  const addAuditLog = (action: string, resource: string, details: string) => {
    const newLog: AuditLog = {
      id: `log-${Date.now()}`,
      actorId: currentUser ? currentUser.id : 'guest',
      actorName: currentUser ? currentUser.fullName : 'Guest',
      actorRole: currentUser ? currentUser.primaryRole : 'customer',
      action,
      resource,
      details,
      ipAddress: '103.102.14.88',
      createdAt: new Date().toISOString()
    };
    setAuditLogs((prev) => [newLog, ...prev]);
  };

  const switchUserById = (userId: string) => {
    const targetUser = users.find((u) => u.id === userId);
    if (targetUser) {
      setCurrentUserId(targetUser.id);
      setIsLoggedIn(true);
      const targetRole = resolveUserHighestRole(targetUser.roles, targetUser.primaryRole, targetUser.id);
      setActiveRoleState(targetRole);
      try {
        localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, targetUser.id);
        localStorage.setItem(STORAGE_IS_LOGGED_IN_KEY, 'true');
        localStorage.setItem(STORAGE_ACTIVE_ROLE_KEY, targetRole);
      } catch (e) {}
      addAuditLog('ROLE_SWITCH', 'AuthContext', `Switched active user to ${targetUser.fullName} (Role: ${targetRole})`);
    }
  };

  const setActiveRole = (role: UserRole): boolean => {
    // If role is already active, return immediately without re-triggering state updates or audit logs
    if (role === activeRole) return true;

    // Both frontend and backend validation rule: Check user permission
    const validation = validateBackendRoleAccess(currentUser, role);
    if (!validation.authorized) {
      addAuditLog('UNAUTHORIZED_ACCESS_BLOCKED', 'RBAC_Guard', `Blocked unauthorized role view switch to '${role}' for user '${currentUser?.fullName || 'Guest'}' (${currentUser?.primaryRole || 'customer'})`);
      // Force user back to their allowed role if needed
      const fallbackRole = resolveUserHighestRole(currentUser?.roles, currentUser?.primaryRole, currentUser?.id);
      if (activeRole !== fallbackRole) {
        setActiveRoleState(fallbackRole);
        try {
          localStorage.setItem(STORAGE_ACTIVE_ROLE_KEY, fallbackRole);
        } catch (e) {}
      }
      return false;
    }

    setActiveRoleState(role);
    try {
      localStorage.setItem(STORAGE_ACTIVE_ROLE_KEY, role);
    } catch (e) {}
    addAuditLog('DASHBOARD_VIEW_CHANGE', 'Dashboard', `Switched active dashboard view to ${role}`);
    return true;
  };

  const loginWithEmailPassword = async (identifier: string, pass?: string): Promise<boolean> => {
    if (!identifier || !identifier.trim()) return false;
    const cleanId = identifier.trim();
    const cleanIdLower = cleanId.toLowerCase();
    const normPhone = normalizeBDMobileNumber(cleanId);

    // 0. Server-authoritative authentication for Company Accounts, Riders, Dealers & Customers
    try {
      const authRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: cleanId, password: pass || '' })
      });
      if (authRes.status !== 404) {
        const authData = await authRes.json();
        if (authData?.matchedAccountRecord) {
          if (!authData.authenticated || !authData.account) {
            addAuditLog(
              'LOGIN_FAILED',
              'Auth',
              `Server rejected login for '${cleanId}': ${authData?.message || 'Unauthorized'}`
            );
            return false;
          }
          const srvAcc = authData.account;
          const srvSummary = authData.summary;
          const mustChange = Boolean(authData.mustChangePassword ?? srvAcc.mustChangePassword);
          const resolvedUserId = srvAcc.userId || srvAcc.id;
          const normSrvPrimary = normalizeUserRole(srvAcc.primaryRole || srvAcc.roles?.[0]);
          const normSrvRoles = normalizeRoleList(srvAcc.roles, normSrvPrimary);
          const isAdminOrGovernanceRole =
            normSrvPrimary === 'managing_director' ||
            normSrvPrimary === 'super_admin' ||
            normSrvPrimary === 'divisional_admin' ||
            normSrvPrimary === 'district_admin' ||
            normSrvPrimary === 'upazila_admin' ||
            normSrvPrimary === 'hr_officer' ||
            normSrvPrimary === 'account_officer' ||
            normSrvPrimary === 'customer_care';
          const isStaffAccount =
            srvAcc.roleGroup === 'rider' ||
            srvAcc.roleGroup === 'dealer' ||
            normSrvPrimary === 'delivery_rider' ||
            normSrvPrimary === 'seller';
          const resolvedCompanyId = !isStaffAccount ? (srvAcc.companyId || srvAcc.customerId) : undefined;
          const resolvedBinaryCompanyId =
            srvAcc.binaryCompanyId ||
            (/^AB-/i.test(resolvedCompanyId || '') ? resolvedCompanyId : undefined);
          const resolvedPermanentId =
            srvAcc.permanentMemberId || resolvedCompanyId || srvAcc.username;
          const resolvedTokenBal =
            typeof srvSummary?.tokenSummary?.balance === 'number'
              ? srvSummary.tokenSummary.balance
              : Number(srvAcc.tomokTokenBalance) || 0;
          const resolvedNetworkActive =
            !isStaffAccount &&
            !isAdminOrGovernanceRole &&
            (srvSummary?.networkStatus
              ? srvSummary.networkStatus === 'active'
              : normSrvPrimary === 'networker');

          let matchedServerUser = users.find(
            (u) =>
              u.id === resolvedUserId ||
              (srvAcc.username && u.username?.toLowerCase() === String(srvAcc.username).toLowerCase()) ||
              (srvAcc.permanentMemberId &&
                u.permanentMemberId?.toLowerCase() === String(srvAcc.permanentMemberId).toLowerCase()) ||
              (resolvedCompanyId &&
                (u.username?.toUpperCase() === resolvedCompanyId.toUpperCase() ||
                  u.customerId?.toUpperCase() === resolvedCompanyId.toUpperCase() ||
                  u.binaryCompanyId?.toUpperCase() === resolvedCompanyId.toUpperCase()))
          );

          const nowIso = new Date().toISOString();

          if (matchedServerUser) {
            const patchedUser: UserProfile = {
              ...matchedServerUser,
              username: srvAcc.username || matchedServerUser.username,
              email: srvAcc.email || matchedServerUser.email,
              fullName: srvAcc.fullName || matchedServerUser.fullName,
              mobileNumber: srvAcc.mobileNumber || matchedServerUser.mobileNumber,
              profilePhotoUrl: srvAcc.profilePhotoUrl ?? matchedServerUser.profilePhotoUrl,
              nationalId: srvAcc.nationalId ?? srvAcc.nidNumber ?? matchedServerUser.nationalId,
              dateOfBirth: srvAcc.dateOfBirth ?? matchedServerUser.dateOfBirth,
              gender: srvAcc.gender ?? matchedServerUser.gender,
              latitude:
                srvAcc.latitude ?? srvAcc.mandatoryAddress?.latitude ?? matchedServerUser.latitude,
              longitude:
                srvAcc.longitude ?? srvAcc.mandatoryAddress?.longitude ?? matchedServerUser.longitude,
              accountStatus: srvAcc.accountStatus || matchedServerUser.accountStatus,
              primaryRole: normSrvPrimary,
              roles: normSrvRoles,
              finalRole: normalizeUserRole(srvAcc.finalRole || normSrvPrimary),
              mustChangePassword: mustChange,
              lastPasswordResetAt: srvAcc.lastPasswordResetAt || matchedServerUser.lastPasswordResetAt,
              customerId: resolvedCompanyId || matchedServerUser.customerId,
              permanentMemberId: resolvedPermanentId || matchedServerUser.permanentMemberId,
              binaryCompanyId: isStaffAccount
                ? matchedServerUser.binaryCompanyId
                : (resolvedBinaryCompanyId ?? matchedServerUser.binaryCompanyId),
              sponsorId: srvAcc.sponsorId || matchedServerUser.sponsorId,
              referralId: srvAcc.sponsorId || matchedServerUser.referralId,
              placementId: srvAcc.placementParentId || matchedServerUser.placementId,
              placementLeg:
                srvAcc.placementPosition === 'RIGHT'
                  ? 'right'
                  : srvAcc.placementPosition === 'LEFT'
                  ? 'left'
                  : matchedServerUser.placementLeg,
              placementLevel: srvAcc.placementLevel || matchedServerUser.placementLevel,
              registeredAt: srvAcc.registeredAt || matchedServerUser.registeredAt,
              tomokTokenBalance: isStaffAccount ? matchedServerUser.tomokTokenBalance : resolvedTokenBal,
              isNetworkActive: isStaffAccount
                ? matchedServerUser.isNetworkActive
                : isAdminOrGovernanceRole
                ? Boolean(srvSummary?.networkStatus === 'active')
                : resolvedNetworkActive,
              vehicleType: srvAcc.vehicleType ?? matchedServerUser.vehicleType,
              vehicleRegNumber: srvAcc.vehicleRegNumber ?? matchedServerUser.vehicleRegNumber,
              drivingLicenseNumber: srvAcc.drivingLicenseNumber ?? matchedServerUser.drivingLicenseNumber,
              shopName: srvAcc.shopName ?? matchedServerUser.shopName,
              businessType: srvAcc.businessType ?? matchedServerUser.businessType,
              tradeLicenseBusinessName:
                srvAcc.tradeLicenseBusinessName ?? matchedServerUser.tradeLicenseBusinessName,
              tradeLicenseNumber: srvAcc.tradeLicenseNumber ?? matchedServerUser.tradeLicenseNumber,
              dealerOwnerName: srvAcc.dealerOwnerName ?? matchedServerUser.dealerOwnerName,
              zoneId: srvAcc.zoneId ?? matchedServerUser.zoneId,
              zoneName: srvAcc.zoneName ?? matchedServerUser.zoneName,
              divisionId: srvAcc.divisionId ?? matchedServerUser.divisionId,
              districtId: srvAcc.districtId ?? matchedServerUser.districtId,
              upazilaId: srvAcc.upazilaId ?? matchedServerUser.upazilaId,
              departmentCode: srvAcc.departmentCode ?? matchedServerUser.departmentCode,
              appliedPosition: srvAcc.appliedPosition ?? matchedServerUser.appliedPosition,
              operationalDesignation:
                srvAcc.operationalDesignation ?? matchedServerUser.operationalDesignation,
              permissionOverrides: srvAcc.permissionOverrides ?? matchedServerUser.permissionOverrides,
              territoryAssignment: srvAcc.territoryAssignment ?? matchedServerUser.territoryAssignment,
              mandatoryAddress: srvAcc.mandatoryAddress ?? matchedServerUser.mandatoryAddress,
              lastLogin: srvAcc.lastLogin || nowIso,
              updatedAt: nowIso
            };
            setUsers((prev) =>
              prev.map((u) => (u.id === matchedServerUser!.id ? patchedUser : u))
            );
            matchedServerUser = patchedUser;
          } else {
            const fallbackSeed = initialSeedUsers.find((s) => s.id === resolvedUserId);
            matchedServerUser = fallbackSeed
              ? {
                  ...fallbackSeed,
                  username: srvAcc.username || fallbackSeed.username,
                  email: srvAcc.email || fallbackSeed.email,
                  fullName: srvAcc.fullName || fallbackSeed.fullName,
                  mobileNumber: srvAcc.mobileNumber || fallbackSeed.mobileNumber,
                  profilePhotoUrl: srvAcc.profilePhotoUrl ?? fallbackSeed.profilePhotoUrl,
                  nationalId: srvAcc.nationalId ?? srvAcc.nidNumber ?? fallbackSeed.nationalId,
                  dateOfBirth: srvAcc.dateOfBirth ?? fallbackSeed.dateOfBirth,
                  gender: srvAcc.gender ?? fallbackSeed.gender,
                  latitude:
                    srvAcc.latitude ?? srvAcc.mandatoryAddress?.latitude ?? fallbackSeed.latitude,
                  longitude:
                    srvAcc.longitude ?? srvAcc.mandatoryAddress?.longitude ?? fallbackSeed.longitude,
                  mandatoryAddress: srvAcc.mandatoryAddress ?? fallbackSeed.mandatoryAddress,
                  shopName: srvAcc.shopName ?? fallbackSeed.shopName,
                  businessType: srvAcc.businessType ?? fallbackSeed.businessType,
                  tradeLicenseBusinessName:
                    srvAcc.tradeLicenseBusinessName ?? fallbackSeed.tradeLicenseBusinessName,
                  tradeLicenseNumber: srvAcc.tradeLicenseNumber ?? fallbackSeed.tradeLicenseNumber,
                  dealerOwnerName: srvAcc.dealerOwnerName ?? fallbackSeed.dealerOwnerName,
                  zoneId: srvAcc.zoneId ?? fallbackSeed.zoneId,
                  zoneName: srvAcc.zoneName ?? fallbackSeed.zoneName,
                  divisionId: srvAcc.divisionId ?? fallbackSeed.divisionId,
                  districtId: srvAcc.districtId ?? fallbackSeed.districtId,
                  upazilaId: srvAcc.upazilaId ?? fallbackSeed.upazilaId,
                  departmentCode: srvAcc.departmentCode ?? fallbackSeed.departmentCode,
                  appliedPosition: srvAcc.appliedPosition ?? fallbackSeed.appliedPosition,
                  operationalDesignation:
                    srvAcc.operationalDesignation ?? fallbackSeed.operationalDesignation,
                  permissionOverrides: srvAcc.permissionOverrides ?? fallbackSeed.permissionOverrides,
                  territoryAssignment: srvAcc.territoryAssignment ?? fallbackSeed.territoryAssignment,
                  vehicleType: srvAcc.vehicleType ?? fallbackSeed.vehicleType,
                  vehicleRegNumber: srvAcc.vehicleRegNumber ?? fallbackSeed.vehicleRegNumber,
                  drivingLicenseNumber: srvAcc.drivingLicenseNumber ?? fallbackSeed.drivingLicenseNumber,
                  accountStatus: srvAcc.accountStatus || fallbackSeed.accountStatus,
                  primaryRole: normSrvPrimary,
                  roles: normSrvRoles,
                  finalRole: normalizeUserRole(srvAcc.finalRole || normSrvPrimary),
                  isNetworkActive: isAdminOrGovernanceRole
                    ? Boolean(srvSummary?.networkStatus === 'active')
                    : resolvedNetworkActive,
                  mustChangePassword: mustChange,
                  lastLogin: srvAcc.lastLogin || nowIso
                }
              : ({
                  id: resolvedUserId,
                  username: srvAcc.username || resolvedPermanentId,
                  email: srvAcc.email,
                  fullName: srvAcc.fullName,
                  mobileNumber: srvAcc.mobileNumber,
                  profilePhotoUrl: srvAcc.profilePhotoUrl,
                  nationalId: srvAcc.nationalId || srvAcc.nidNumber,
                  dateOfBirth: srvAcc.dateOfBirth,
                  gender: srvAcc.gender,
                  latitude: srvAcc.latitude ?? srvAcc.mandatoryAddress?.latitude,
                  longitude: srvAcc.longitude ?? srvAcc.mandatoryAddress?.longitude,
                  aponUniqueId: srvAcc.aponUniqueId || resolvedPermanentId,
                  permanentMemberId: resolvedPermanentId,
                  customerId: resolvedCompanyId,
                  binaryCompanyId: resolvedBinaryCompanyId,
                  sponsorId: srvAcc.sponsorId,
                  referralId: srvAcc.sponsorId,
                  placementId: srvAcc.placementParentId,
                  placementLeg: srvAcc.placementPosition === 'RIGHT' ? 'right' : 'left',
                  placementLevel: srvAcc.placementLevel,
                  registeredAt: srvAcc.registeredAt,
                  languagePreference: 'bn',
                  accountStatus: srvAcc.accountStatus || 'active',
                  verificationStatus: 'verified',
                  tomokTokenBalance: resolvedTokenBal,
                  roles: normSrvRoles,
                  primaryRole: normSrvPrimary,
                  finalRole: normSrvPrimary,
                  isNetworkActive: resolvedNetworkActive,
                  mustChangePassword: mustChange,
                  vehicleType: srvAcc.vehicleType,
                  vehicleRegNumber: srvAcc.vehicleRegNumber,
                  drivingLicenseNumber: srvAcc.drivingLicenseNumber,
                  shopName: srvAcc.shopName,
                  businessType: srvAcc.businessType,
                  tradeLicenseBusinessName: srvAcc.tradeLicenseBusinessName,
                  tradeLicenseNumber: srvAcc.tradeLicenseNumber,
                  dealerOwnerName: srvAcc.dealerOwnerName,
                  zoneId: srvAcc.zoneId,
                  zoneName: srvAcc.zoneName,
                  divisionId: srvAcc.divisionId,
                  districtId: srvAcc.districtId,
                  upazilaId: srvAcc.upazilaId,
                  departmentCode: srvAcc.departmentCode,
                  appliedPosition: srvAcc.appliedPosition,
                  operationalDesignation: srvAcc.operationalDesignation,
                  permissionOverrides: srvAcc.permissionOverrides,
                  territoryAssignment: srvAcc.territoryAssignment,
                  mandatoryAddress: srvAcc.mandatoryAddress,
                  lastLogin: srvAcc.lastLogin || nowIso,
                  createdAt: srvAcc.registeredAt || srvAcc.createdAt || nowIso,
                  updatedAt: nowIso
                } as UserProfile);
            setUsers((prev) => [matchedServerUser!, ...prev]);
          }

          setCurrentUserId(matchedServerUser.id);
          setIsLoggedIn(true);
          const targetRole = resolveUserHighestRole(
            matchedServerUser.roles,
            matchedServerUser.primaryRole,
            matchedServerUser.id
          );
          setActiveRoleState(targetRole);
          try {
            localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, matchedServerUser.id);
            localStorage.setItem(STORAGE_IS_LOGGED_IN_KEY, 'true');
            localStorage.setItem(STORAGE_ACTIVE_ROLE_KEY, targetRole);
          } catch (e) {
            console.error('Failed to persist auth session', e);
          }
          if (!mustChange && typeof window !== 'undefined') {
            const targetPath = getDashboardPathForRole(targetRole);
            window.history.pushState({}, '', targetPath);
            window.dispatchEvent(new Event('popstate'));
          }
          addAuditLog(
            'LOGIN_CREDENTIALS',
            'Auth',
            `Server-verified login for '${matchedServerUser.fullName}' (${resolvedPermanentId}) [mustChangePassword=${mustChange}]`
          );
          return true;
        }
      }
    } catch {
      // Fall back cleanly to local verification when server API is unreachable
    }

    // 1. Find all candidate accounts matching the identifier
    const potentialMatches = users.filter((u) => {
      // 1. Chosen User ID match (Primary Login ID)
      if (u.username && u.username.trim().toLowerCase() === cleanIdLower) return true;

      // 2. Unique Member ID / Customer ID / Role ID match
      if (u.permanentMemberId && u.permanentMemberId.toLowerCase() === cleanIdLower) return true;
      if (u.customerId && u.customerId.toLowerCase() === cleanIdLower) return true;
      if (u.binaryCompanyId && u.binaryCompanyId.toLowerCase() === cleanIdLower) return true;
      if (u.id && u.id.toLowerCase() === cleanIdLower) return true;

      // 3. Mobile Number match
      if (u.mobileNumber) {
        const uNorm = normalizeBDMobileNumber(u.mobileNumber);
        if (normPhone && normPhone.length >= 10 && uNorm === normPhone) return true;
        if (u.mobileNumber.replaceAll(/\s/g, '').toLowerCase() === cleanIdLower) return true;
      }

      // 4. Email match
      if (u.email && u.email.toLowerCase() === cleanIdLower) return true;

      // 5. Full name match
      if (u.fullName && u.fullName.toLowerCase() === cleanIdLower) return true;

      return false;
    });

    if (potentialMatches.length === 0) {
      addAuditLog('LOGIN_FAILED', 'Auth', `No matching account found for identifier: ${identifier}`);
      return false;
    }

    // 2. Find account whose password verifies
    let matchedUser: UserProfile | undefined;

    if (pass && pass.trim()) {
      for (const candidate of potentialMatches) {
        const isPasswordCorrect = await verifyPassword(pass, candidate.password);
        if (isPasswordCorrect) {
          matchedUser = candidate;
          break;
        }
      }
    } else {
      const candidate = potentialMatches[0];
      if (!candidate.password && !candidate.mustChangePassword) {
        matchedUser = candidate;
      }
    }

    if (!matchedUser) {
      addAuditLog('LOGIN_FAILED', 'Auth', `Failed password verification for account: ${identifier}`);
      return false;
    }

    if (matchedUser.accountStatus && matchedUser.accountStatus !== 'active') {
      addAuditLog('LOGIN_FAILED_INACTIVE', 'Auth', `Blocked deactivated account login: ${identifier}`);
      return false;
    }

    // 3. Establish user session and role dashboard access
    setCurrentUserId(matchedUser.id);
    setIsLoggedIn(true);

    const targetRole = resolveUserHighestRole(matchedUser.roles, matchedUser.primaryRole, matchedUser.id);
    setActiveRoleState(targetRole);

    try {
      localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, matchedUser.id);
      localStorage.setItem(STORAGE_IS_LOGGED_IN_KEY, 'true');
      localStorage.setItem(STORAGE_ACTIVE_ROLE_KEY, targetRole);
    } catch (e) {
      console.error('Failed to persist auth session to localStorage', e);
    }

    // Re-hydrate persisted server DB profile edits immediately on login
    await refreshCurrentUserProfile(matchedUser.id);

    if (!matchedUser.mustChangePassword && typeof window !== 'undefined') {
      const targetPath = getDashboardPathForRole(targetRole);
      window.history.pushState({}, '', targetPath);
      window.dispatchEvent(new Event('popstate'));
    }

    addAuditLog(
      'LOGIN_CREDENTIALS',
      'Auth',
      `Logged in as '${matchedUser.fullName}' (ID: ${matchedUser.permanentMemberId || matchedUser.id}) into ${targetRole} dashboard`
    );
    return true;
  };

  const loginWithGoogle = async (): Promise<boolean> => {
    setIsLoggedIn(true);
    setActiveRoleState('customer');
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new Event('popstate'));
    }
    addAuditLog('LOGIN_GOOGLE', 'Auth', `Logged in via Google OAuth`);
    return true;
  };

  const loginWithPhoneOtp = async (phone: string, otp: string): Promise<boolean> => {
    const cleanOtp = otp.trim();
    if (cleanOtp !== '1234' && cleanOtp.length !== 4) {
      return false;
    }

    const normPhone = normalizeBDMobileNumber(phone);
    if (!normPhone || normPhone.length < 10) {
      return false;
    }

    // 1. Verify against durable server stores first so updated mobile numbers & fresh profiles resolve reliably
    try {
      const otpRes = await fetch('/api/auth/phone-otp-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normPhone, otp: cleanOtp })
      });
      if (otpRes.status === 401 || otpRes.status === 403) {
        return false;
      }
      if (otpRes.ok) {
        const otpData = await otpRes.json();
        if (otpData?.authenticated && otpData?.account) {
          const srvAcc = otpData.account as UserProfile;
          const normPrimary = normalizeUserRole(srvAcc.primaryRole || srvAcc.roles?.[0]);
          const normRoles = normalizeRoleList(srvAcc.roles, normPrimary);
          const nowIso = new Date().toISOString();
          const confirmedUser: UserProfile = {
            ...srvAcc,
            primaryRole: normPrimary,
            roles: normRoles,
            finalRole: normalizeUserRole(srvAcc.finalRole || normPrimary),
            lastLogin: nowIso,
            updatedAt: srvAcc.updatedAt || nowIso
          };
          mergeServerUserIntoList(confirmedUser);
          setCurrentUserId(confirmedUser.id);
          setIsLoggedIn(true);
          const targetRole = resolveUserHighestRole(
            confirmedUser.roles,
            confirmedUser.primaryRole,
            confirmedUser.id
          );
          setActiveRoleState(targetRole);
          try {
            localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, confirmedUser.id);
            localStorage.setItem(STORAGE_IS_LOGGED_IN_KEY, 'true');
            localStorage.setItem(STORAGE_ACTIVE_ROLE_KEY, targetRole);
          } catch (e) {
            console.error('Failed to persist OTP auth session', e);
          }
          if (typeof window !== 'undefined') {
            const targetPath = getDashboardPathForRole(targetRole);
            window.history.pushState({}, '', targetPath);
            window.dispatchEvent(new Event('popstate'));
          }
          addAuditLog(
            'LOGIN_PHONE_OTP',
            'Auth',
            `Server-verified Mobile OTP login (${normPhone}) as ${confirmedUser.fullName}`
          );
          return true;
        }
      }
    } catch {
      // Fall back to local state lookup if API offline
    }

    // 2. Local fallback for ad-hoc client-registered accounts
    const match = users.find((u) => normalizeBDMobileNumber(u.mobileNumber) === normPhone);
    if (match) {
      if (match.accountStatus && match.accountStatus !== 'active') {
        return false;
      }
      setCurrentUserId(match.id);
      setIsLoggedIn(true);
      const targetRole = resolveUserHighestRole(match.roles, match.primaryRole, match.id);
      setActiveRoleState(targetRole);
      try {
        localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, match.id);
        localStorage.setItem(STORAGE_IS_LOGGED_IN_KEY, 'true');
        localStorage.setItem(STORAGE_ACTIVE_ROLE_KEY, targetRole);
      } catch (e) {}
      await refreshCurrentUserProfile(match.id);
      if (typeof window !== 'undefined') {
        const targetPath = getDashboardPathForRole(targetRole);
        window.history.pushState({}, '', targetPath);
        window.dispatchEvent(new Event('popstate'));
      }
      addAuditLog('LOGIN_PHONE_OTP', 'Auth', `Logged in via Mobile OTP (${phone}) as ${match.fullName}`);
      return true;
    }

    return false;
  };

  const maskPhoneNumber = (phone?: string): string => {
    if (!phone) return 'N/A';
    const clean = phone.replaceAll(/\D/g, '');
    if (clean.length < 6) return phone;
    const start = clean.slice(0, 3);
    const end = clean.slice(-4);
    return `${start}****${end}`;
  };

  const verifyUserByMobile = (
    input: string,
    confirmMobile?: string
  ): {
    exists: boolean;
    user?: UserProfile;
    maskedMobile?: string;
    registeredMobile?: string;
    memberId?: string;
    message?: string;
  } => {
    if (!input || !input.trim()) {
      return { exists: false, message: 'মেম্বার আইডি বা নিবন্ধিত মোবাইল নম্বর প্রদান করুন।' };
    }
    const cleanInput = input.trim().toLowerCase();
    const normPhone = normalizeBDMobileNumber(cleanInput);

    // 1. Search user by Member ID, registered mobile, email, or user ID
    const match = users.find((u) => {
      if (u.permanentMemberId && u.permanentMemberId.toLowerCase() === cleanInput) return true;
      if (u.mobileNumber && (normalizeBDMobileNumber(u.mobileNumber) === normPhone || u.mobileNumber.replaceAll(/\s/g, '').includes(cleanInput))) return true;
      if (u.email && u.email.toLowerCase() === cleanInput) return true;
      if (u.id && u.id.toLowerCase() === cleanInput) return true;
      return false;
    });

    if (!match) {
      return {
        exists: false,
        message: 'প্রদত্ত মেম্বার আইডি বা মোবাইল নম্বরের কোনো অ্যাকাউন্ট পাওয়া যায়নি।'
      };
    }

    // 2. Ensure user has a registered mobile number associated
    if (!match.mobileNumber) {
      return {
        exists: false,
        user: match,
        memberId: match.permanentMemberId || match.id,
        message: `মেম্বার আইডি (${match.permanentMemberId || match.id})-এর সাথে কোনো নিবন্ধিত মোবাইল নম্বর যুক্ত নেই। সাহায্য পেতে অ্যাডমিনের সাথে যোগাযোগ করুন।`
      };
    }

    const regMobileNorm = normalizeBDMobileNumber(match.mobileNumber);
    const masked = maskPhoneNumber(match.mobileNumber);

    // 3. If explicit mobile confirmation input is provided, strictly validate that it matches the registered mobile number
    if (confirmMobile && confirmMobile.trim()) {
      const confirmNorm = normalizeBDMobileNumber(confirmMobile.trim());
      if (confirmNorm !== regMobileNorm && !match.mobileNumber.replaceAll(/\s/g, '').includes(confirmMobile.trim())) {
        return {
          exists: false,
          user: match,
          maskedMobile: masked,
          registeredMobile: match.mobileNumber,
          memberId: match.permanentMemberId || match.id,
          message: `প্রদত্ত মেম্বার আইডি (${match.permanentMemberId || match.id})-এর সাথে আপনার প্রদত্ত মোবাইল নম্বরটির মিল নেই। নিরাপত্তা সুরক্ষায় ওটিপি কেবল নিবন্ধিত নম্বরেই (${masked}) পাঠানো হবে।`
        };
      }
    }

    return {
      exists: true,
      user: match,
      maskedMobile: masked,
      registeredMobile: match.mobileNumber,
      memberId: match.permanentMemberId || match.id,
      message: `মেম্বার আইডি (${match.permanentMemberId || match.id}) সফলভাবে নিশ্চিত করা হয়েছে। ওটিপি ভেরিফিকেশন কোড কেবল নিবন্ধিত নম্বর (${masked})-এ পাঠানো হয়েছে।`
    };
  };

  const resetPasswordByMobile = async (
    input: string,
    newPass: string,
    confirmMobile?: string
  ): Promise<{ success: boolean; message: string }> => {
    const { exists, user, registeredMobile, memberId } = verifyUserByMobile(input, confirmMobile);
    if (!exists || !user) {
      return {
        success: false,
        message: 'নিবন্ধিত মেম্বার আইডি বা মোবাইল নম্বরের কোনো বৈধ অ্যাকাউন্ট পাওয়া যায়নি।'
      };
    }

    if (!newPass || newPass.length < 4) {
      return {
        success: false,
        message: 'পাসওয়ার্ড সর্বনিম্ন ৪ অক্ষরের হতে হবে।'
      };
    }

    const hashedNewPassword = hashPasswordSync(newPass);

    setUsers((prev) => {
      const updated = prev.map((u) =>
        u.id === user.id
          ? {
              ...u,
              password: hashedNewPassword,
              updatedAt: new Date().toISOString()
            }
          : u
      );
      try {
        localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    addAuditLog(
      'PASSWORD_RESET',
      'Auth',
      `Password reset verified and completed for Member ID '${memberId || user.permanentMemberId || user.id}' (${user.fullName}). OTP code dispatched strictly to registered mobile ${registeredMobile || user.mobileNumber}`
    );

    return {
      success: true,
      message: `মেম্বার আইডি (${memberId || user.permanentMemberId || user.id})-এর পাসওয়ার্ড সফলভাবে আপডেট করা হয়েছে! আপনার নতুন পাসওয়ার্ড দিয়ে প্রবেশ করুন।`
    };
  };

  const logout = async (): Promise<{ success: boolean; message: string }> => {
    let logoutSuccess = true;
    let errorMessage = '';

    try {
      if (isSupabaseConfigured() && supabase && supabase.auth) {
        const { error } = await supabase.auth.signOut();
        if (error) {
          console.error('[Supabase Auth SignOut Error]:', error.message);
          logoutSuccess = false;
          errorMessage = error.message;
        }
      }
    } catch (err: any) {
      console.error('[Auth Exception during logout]:', err);
      logoutSuccess = false;
      errorMessage = err?.message || 'Error occurred during sign-out';
    } finally {
      // Clear all authentication sessions, tokens, and local/session data
      try {
        localStorage.removeItem(STORAGE_CURRENT_USER_ID_KEY);
        localStorage.removeItem(STORAGE_IS_LOGGED_IN_KEY);
        localStorage.removeItem(STORAGE_ACTIVE_ROLE_KEY);
        localStorage.removeItem('sb-access-token');
        localStorage.removeItem('sb-refresh-token');
        localStorage.removeItem('supabase.auth.token');
        localStorage.removeItem('user_session');
        localStorage.removeItem('auth_token');
        localStorage.removeItem('current_user_id');
        localStorage.removeItem('active_role');
        sessionStorage.clear();
      } catch (storageErr) {
        console.error('[Storage Clear Error]:', storageErr);
      }

      // Record Audit Log before clearing current user context
      if (currentUser) {
        addAuditLog('LOGOUT', 'Auth', `User '${currentUser.fullName}' (${currentUser.primaryRole}) signed out successfully`);
      }

      // Clear user state & context
      setIsLoggedIn(false);
      setCurrentUserId('');
      setActiveRoleState('customer');

      // Clear URL query parameters & hash fragment, replacing history with '/' so user is redirected to public storefront
      if (typeof window !== 'undefined') {
        try {
          window.history.pushState({ loggedOut: true }, document.title, '/');
          window.dispatchEvent(new Event('popstate'));
        } catch (histErr) {
          console.error('[History Replace Error]:', histErr);
        }
      }
    }

    return {
      success: logoutSuccess,
      message: logoutSuccess
        ? 'সফলভাবে সাইন আউট সম্পন্ন হয়েছে।'
        : `সাইন আউট করার সময় সতর্কবার্তা: ${errorMessage || 'অধিবেশন লোকালভাবে মুছে ফেলা হয়েছে।'}`
    };
  };

  const registerUser = (userData: {
    fullName: string;
    username?: string;
    email?: string;
    mobileNumber: string;
    password?: string;
    role: UserRole;
    nationalId?: string;
    division?: string;
    district?: string;
    upazila?: string;
    unionName?: string;
    ward?: string;
    village?: string;
    para?: string;
    houseNo?: string;
    area?: string;
    roadNo?: string;
    landmark?: string;
    shopName?: string;
    shopNo?: string;
    marketName?: string;
    marketBazar?: string;
    businessOfficeName?: string;
    shopOfficeName?: string;
    motorcycleModel?: string;
    postalCode?: string;
    fullServiceAddress?: string;
    latitude?: number;
    longitude?: number;
    vehicleType?: string;
    vehicleRegNumber?: string;
    drivingLicenseNumber?: string;
    sponsorId?: string;
    referralId?: string;
    placementId?: string;
    placementLeg?: 'left' | 'right';
    businessType?: string;
    tradeLicenseNumber?: string;
    registrationSource?: string;
    preserveCurrentSession?: boolean;
    preAssignedCustomerId?: string;
    internalId?: string;
    registrationStatus?: 'pending' | 'completed';
    emailStatus?: 'sent' | 'pending' | 'failed' | 'retry_queued';
  }): UserProfile => {
    // 1. Mandatory Name Validation
    const trimmedName = (userData.fullName || '').trim();
    if (!trimmedName) {
      throw new Error('অনুগ্রহ করে আপনার সম্পূর্ণ নাম প্রদান করুন।');
    }

    // 2. User ID Validation (Mandatory for customer, user-chosen, must be unique across system)
    const chosenUsername = (userData.username || '').trim();
    if (userData.role === 'customer') {
      if (!chosenUsername) {
        throw new Error('অনুগ্রহ করে একটি ইউনিক ইউজার আইডি (User ID) নির্বাচন করুন।');
      }
      if (chosenUsername.length < 3) {
        throw new Error('ইউজার আইডি সর্বনিম্ন ৩ অক্ষরের হতে হবে।');
      }
      const cleanUsernameLower = chosenUsername.toLowerCase();
      const duplicateUsername = users.find((u) => {
        const uUname = (u.username || '').trim().toLowerCase();
        const uId = (u.id || '').trim().toLowerCase();
        return uUname === cleanUsernameLower || uId === cleanUsernameLower;
      });
      if (duplicateUsername) {
        throw new Error('এই User ID ইতিমধ্যে ব্যবহৃত হয়েছে');
      }
    } else if (chosenUsername) {
      const cleanUsernameLower = chosenUsername.toLowerCase();
      const duplicateUsername = users.find((u) => {
        const uUname = (u.username || '').trim().toLowerCase();
        const uId = (u.id || '').trim().toLowerCase();
        return uUname === cleanUsernameLower || uId === cleanUsernameLower;
      });
      if (duplicateUsername) {
        throw new Error('এই User ID ইতিমধ্যে ব্যবহৃত হয়েছে');
      }
    }

    // 3. Mandatory Mobile Number Normalization & Validation
    const normalizedMobile = normalizeBDMobileNumber(userData.mobileNumber);
    if (!normalizedMobile || normalizedMobile.length < 11) {
      throw new Error('অনুগ্রহ করে সঠিক ১১ ডিজিটের মোবাইল নম্বর প্রদান করুন (যেমন: 017XXXXXXXX)।');
    }

    // 4. Email Validation (Automated fallback for customer)
    let trimmedEmail = (userData.email || '').trim().toLowerCase();
    if (!trimmedEmail) {
      if (userData.role === 'customer') {
        trimmedEmail = `${chosenUsername || normalizedMobile}@customer.aponbazar.com`;
      } else {
        throw new Error('অনুগ্রহ করে আপনার ইমেইল ঠিকানা প্রদান করুন।');
      }
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      throw new Error('অনুগ্রহ করে সঠিক ইমেইল ঠিকানা প্রদান করুন (যেমন: name@example.com)।');
    }

    // 5. Mandatory Address Check
    const effectiveAddress = (
      userData.fullServiceAddress ||
      [
        userData.houseNo ? `বাড়ি/হোল্ডিং: ${userData.houseNo}` : '',
        userData.para ? `পাড়া: ${userData.para}` : '',
        userData.village ? `গ্রাম: ${userData.village}` : '',
        userData.area ? `এলাকা: ${userData.area}` : '',
        userData.unionName ? `ইউনিয়ন/পৌরসভা: ${userData.unionName}` : '',
        userData.upazila ? `উপজেলা: ${userData.upazila}` : '',
        userData.district ? `জেলা: ${userData.district}` : '',
        userData.division ? `বিভাগ: ${userData.division}` : ''
      ].filter(Boolean).join(', ') ||
      userData.area ||
      `${userData.area || 'সোবহানবাগ'}, ${userData.unionName || 'ধানমন্ডি'}, ${userData.district || 'ঢাকা'}`
    ).trim();

    if (!effectiveAddress) {
      throw new Error('অনুগ্রহ করে আপনার সেবা ও ডেলিভারি ঠিকানা প্রদান করুন।');
    }

    // 6. Role-specific Uniqueness Check:
    // Rule: Allow duplicate Mobile/Email for Customer accounts, but enforce unique Customer IDs and User IDs.
    // For non-customer roles, enforce single active account per mobile/email.
    if (userData.role !== 'customer') {
      const targetRoleTier = normalizeRoleTier(userData.role);
      const duplicateSameRoleUser = users.find((u) => {
        const isStatusValid = u.accountStatus === 'active' || u.accountStatus === 'pending';
        if (!isStatusValid) return false;

        const uRoleTier = normalizeRoleTier(u.primaryRole || (u.roles && u.roles[0]) || 'customer');
        if (uRoleTier !== targetRoleTier) return false;

        const uMobileNorm = normalizeBDMobileNumber(u.mobileNumber);
        const isMobileMatch = Boolean(uMobileNorm && uMobileNorm === normalizedMobile);

        const uEmailNorm = (u.email || '').trim().toLowerCase();
        const isEmailMatch = Boolean(
          trimmedEmail &&
          !trimmedEmail.endsWith('@aponbazar.com') &&
          !trimmedEmail.endsWith('@customer.aponbazar.com') &&
          uEmailNorm === trimmedEmail
        );

        return isMobileMatch || isEmailMatch;
      });

      if (duplicateSameRoleUser) {
        const banglaRole = getRoleBanglaName(userData.role);
        const userUniqueId = duplicateSameRoleUser.permanentMemberId || duplicateSameRoleUser.id;
        const uEmailNorm = (duplicateSameRoleUser.email || '').trim().toLowerCase();
        if (trimmedEmail && uEmailNorm === trimmedEmail) {
          throw new Error(
            `ইমেইল ঠিকানা '${trimmedEmail}' দিয়ে ইতোমধ্যে একজন ${banglaRole} একাউন্ট নিবন্ধিত রয়েছে (ইউনিক আইডি: ${userUniqueId})। অনুগ্রহ করে অন্য ইমেইল ঠিকানা ব্যবহার করুন বা লগইন করুন।`
          );
        }
        throw new Error(
          `মোবাইল নম্বর '${normalizedMobile}' দিয়ে ইতোমধ্যে একজন ${banglaRole} একাউন্ট নিবন্ধিত রয়েছে (ইউনিক আইডি: ${userUniqueId})। অনুগ্রহ করে আপনার আইডি ও পাসওয়ার্ড দিয়ে লগইন করুন।`
        );
      }
    }

    // 7. Enforce strictly the 10 approved roles & generate Role-specific Unique ID Number
    const normalizedRegRole = normalizeUserRole(userData.role);
    const finalRole = UniqueIdService.normalizeToFinalRole(normalizedRegRole);
    let resolvedBusinessType: BusinessType | undefined = undefined;
    if (finalRole === 'seller') {
      const bInput = (userData.businessType || '').toLowerCase();
      resolvedBusinessType = bInput === 'vendor' ? 'Vendor' : bInput === 'shop' ? 'Shop' : 'Dealer';
    }

    const newUserId = `usr-${normalizedRegRole.replace('_', '-')}-${Date.now().toString().slice(-4)}`;
    const preAssignedAbId = (userData.preAssignedCustomerId || '').trim().toUpperCase();
    const permanentMemberId =
      preAssignedAbId ||
      UniqueIdService.generateNextUniqueId(finalRole, newUserId, users, resolvedBusinessType);

    // 8. Secure Password Hashing
    const rawPassword = (userData.password || '').trim() || normalizedMobile;
    const secureHashedPassword = hashPasswordSync(rawPassword);

    // 9. Construct Mandatory Service Address
    const mandatoryAddress: ServiceAddress = {
      id: `addr-${Date.now()}`,
      userId: newUserId,
      title: 'বিলিং ও ডেলিভারি ঠিকানা',
      division: userData.division || 'ঢাকা',
      district: userData.district || 'ঢাকা',
      upazila: userData.upazila || 'ধানমন্ডি',
      unionName: userData.unionName || 'ধানমন্ডি আ/এ',
      ward: userData.ward || 'ওয়ার্ড ০১',
      village: userData.village,
      para: userData.para,
      houseNo: userData.houseNo,
      area: userData.area || userData.para || userData.village || 'সোবহানবাগ রোড',
      roadNo: userData.roadNo,
      landmark: userData.landmark,
      shopName: userData.shopName,
      shopNo: userData.shopNo,
      marketName: userData.marketName || userData.marketBazar,
      marketBazar: userData.marketBazar || userData.marketName || 'রাপা প্লাজা',
      businessOfficeName: userData.businessOfficeName,
      shopOfficeName: userData.shopOfficeName,
      motorcycleModel: userData.motorcycleModel || userData.vehicleType,
      vehicleRegNumber: userData.vehicleRegNumber,
      drivingLicenseNumber: userData.drivingLicenseNumber,
      postalCode: userData.postalCode || '১২০৯',
      fullServiceAddress: effectiveAddress,
      latitude: userData.latitude || 23.8103,
      longitude: userData.longitude || 90.4125,
      isMandatoryServiceAddress: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const assignedRoles: UserRole[] = [normalizedRegRole];

    const newUser: UserProfile = {
      id: newUserId,
      internalId: userData.internalId,
      username: chosenUsername || preAssignedAbId || undefined,
      aponUniqueId: permanentMemberId,
      customerId: permanentMemberId,
      email: trimmedEmail,
      fullName: trimmedName,
      mobileNumber: normalizedMobile,
      password: secureHashedPassword,
      nationalId: userData.nationalId || '',
      registrationStatus: userData.registrationStatus || 'completed',
      emailStatus: userData.emailStatus,
      languagePreference: 'bn',
      accountStatus: 'active',
      verificationStatus: 'verified',
      tomokTokenBalance: 0, // Ledger-derived initial token balance = 0
      roles: assignedRoles,
      primaryRole: normalizedRegRole,
      finalRole,
      businessType: resolvedBusinessType,
      permanentMemberId: permanentMemberId,
      binaryCompanyId: preAssignedAbId || undefined,
      sponsorId: userData.referralId || userData.sponsorId || 'AB-1000000001',
      referralId: userData.referralId || userData.sponsorId || 'AB-1000000001',
      placementId: userData.placementId || 'AB-1000000001',
      placementLeg: userData.placementLeg || 'left',
      isNetworkActive: Boolean(preAssignedAbId),
      latitude: userData.latitude || 23.8103,
      longitude: userData.longitude || 90.4125,
      mandatoryAddress,
      shopName: userData.shopName,
      vehicleType: userData.vehicleType,
      vehicleRegNumber: userData.vehicleRegNumber,
      drivingLicenseNumber: userData.drivingLicenseNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    setUsers((prev) => {
      const nextUsers = [newUser, ...prev];
      try {
        localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(nextUsers));
      } catch (e) {
        console.error('Failed to save users to localStorage during registration', e);
      }
      return nextUsers;
    });

    if (!userData.preserveCurrentSession) {
      setCurrentUserId(newUser.id);
      setIsLoggedIn(true);
      setActiveRoleState(newUser.primaryRole);

      try {
        localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, newUser.id);
        localStorage.setItem(STORAGE_IS_LOGGED_IN_KEY, 'true');
        localStorage.setItem(STORAGE_ACTIVE_ROLE_KEY, newUser.primaryRole);
      } catch (e) {
        console.error('Failed to save auth keys during registration', e);
      }
    }

    // Persist newly registered user to backend store (background sync keeping immediate UI responsiveness)
    void (async () => {
      try {
        const useAdminCreate = Boolean(
          userData.preserveCurrentSession && canAccessActiveUserList(currentUserRef.current)
        );
        const endpoint = useAdminCreate ? '/api/admin/active-users' : '/api/auth/register';
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (useAdminCreate && currentUserRef.current) {
          headers['x-user-id'] = currentUserRef.current.id;
          headers['x-user-role'] = normalizeUserRole(currentUserRef.current.primaryRole);
          headers['x-user-name'] = encodeURIComponent(currentUserRef.current.fullName || 'Super Admin');
        }
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            fullName: trimmedName,
            mobileNumber: normalizedMobile,
            email: trimmedEmail,
            password: rawPassword,
            primaryRole: normalizedRegRole,
            roles: assignedRoles,
            mandatoryAddress,
            shopName: userData.shopName,
            businessType: resolvedBusinessType,
            tradeLicenseNumber: userData.tradeLicenseNumber,
            nationalId: userData.nationalId
          })
        });
        const data = await resp.json().catch(() => null);
        const serverUser = (data?.user || data?.data) as UserProfile | undefined;
        if (resp.ok && data?.success && serverUser) {
          const reconciled: UserProfile = {
            ...newUser,
            ...serverUser,
            primaryRole: normalizeUserRole(serverUser.primaryRole || normalizedRegRole),
            roles: normalizeRoleList(serverUser.roles, normalizedRegRole),
            password: newUser.password
          };
          setUsers((prev) => [
            reconciled,
            ...prev.filter((u) => u.id !== newUser.id && u.id !== reconciled.id)
          ]);
          if (!userData.preserveCurrentSession && currentUserIdRef.current === newUser.id) {
            setCurrentUserId(reconciled.id);
            try {
              localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, reconciled.id);
            } catch {}
          }
        }
      } catch {
        // Non-fatal if server temporarily offline
      }
    })();

    addAuditLog(
      'REGISTER_USER',
      'AuthContext',
      `New registration: ${newUser.fullName} as ${newUser.primaryRole} (ID: ${permanentMemberId})${userData.preserveCurrentSession ? ' [Admin/Tree Session Preserved]' : ''}`
    );

    return newUser;
  };

  const linkBinaryCompanyId = (userId: string, binaryCompanyId: string) => {
    setUsers((prev) => {
      const updated = prev.map((u) =>
        u.id === userId
          ? {
              ...u,
              binaryCompanyId,
              isNetworkActive: true,
              updatedAt: new Date().toISOString()
            }
          : u
      );
      try {
        localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to persist linked binaryCompanyId', e);
      }
      return updated;
    });
  };

  const setUserTokenBalance = (userId: string, balance: number) => {
    const cleanBalance = Math.max(0, Number(balance) || 0);
    setUsers((prev) => {
      let changed = false;
      const updated = prev.map((u) => {
        if (u.id === userId && (u.tomokTokenBalance || 0) !== cleanBalance) {
          changed = true;
          return {
            ...u,
            tomokTokenBalance: cleanBalance,
            updatedAt: new Date().toISOString()
          };
        }
        return u;
      });
      if (changed) {
        try {
          localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(updated));
        } catch (e) {
          console.error('Failed persisting ledger token balance', e);
        }
      }
      return changed ? updated : prev;
    });
  };

  const updateProfile = async (
    data: Partial<UserProfile>
  ): Promise<{ success: boolean; message: string; user?: UserProfile }> => {
    if (!currentUser || !isLoggedIn || currentUser.id === 'guest') {
      return { success: false, message: 'প্রোফাইল আপডেট করার জন্য অনুগ্রহ করে লগইন করুন।' };
    }
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
          'x-user-role': currentUser.primaryRole || activeRole || '',
          'x-user-name': encodeURIComponent(currentUser.fullName || '')
        },
        body: JSON.stringify({
          ...data,
          targetUserId: currentUser.id
        })
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success || !payload?.user) {
        return {
          success: false,
          message: payload?.message || `সার্ভার ত্রুটি (${res.status}): প্রোফাইল সংরক্ষণ করা যায়নি।`
        };
      }
      const savedUser = payload.user as UserProfile;
      mergeServerUserIntoList(savedUser);
      if (savedUser.id && savedUser.id !== currentUser.id) {
        setCurrentUserId(savedUser.id);
        try {
          localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, savedUser.id);
        } catch {}
      }
      addAuditLog('UPDATE_PROFILE', 'UserProfile', `Updated personal profile details in database`);
      return {
        success: true,
        message: payload.message || 'প্রোফাইল তথ্য সফলভাবে ডাটাবেসে সংরক্ষিত হয়েছে!',
        user: savedUser
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'নেটওয়ার্ক ত্রুটির কারণে প্রোফাইল সংরক্ষণ ব্যর্থ হয়েছে।'
      };
    }
  };

  const updateServiceAddress = async (
    addressData: Partial<ServiceAddress>
  ): Promise<{ success: boolean; message: string; user?: UserProfile }> => {
    if (!currentUser || !isLoggedIn || currentUser.id === 'guest') {
      return { success: false, message: 'ঠিকানা আপডেট করার জন্য অনুগ্রহ করে লগইন করুন।' };
    }
    const currentAddr = currentUser.mandatoryAddress || {
      id: `addr-${currentUser.id}`,
      userId: currentUser.id,
      title: 'Service Address',
      division: 'ঢাকা',
      district: 'ঢাকা',
      upazila: 'ধানমন্ডি',
      unionName: 'ধানমন্ডি আ/এ',
      area: '',
      postalCode: '1209',
      isMandatoryServiceAddress: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const mergedAddr: ServiceAddress = {
      ...currentAddr,
      ...addressData,
      userId: currentUser.id,
      isMandatoryServiceAddress: true,
      updatedAt: new Date().toISOString()
    };

    try {
      const isSellerRole =
        normalizeUserRole(currentUser.primaryRole) === 'seller' ||
        (currentUser.roles || []).some((r) => normalizeUserRole(r) === 'seller');
      const derivedSellerZone =
        isSellerRole && (mergedAddr.upazila || mergedAddr.district)
          ? getZoneByUpazila(mergedAddr.upazila, mergedAddr.district, mergedAddr.division)
          : null;

      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
          'x-user-role': currentUser.primaryRole || activeRole || '',
          'x-user-name': encodeURIComponent(currentUser.fullName || '')
        },
        body: JSON.stringify({
          targetUserId: currentUser.id,
          mandatoryAddress: mergedAddr,
          ...(derivedSellerZone
            ? {
                zoneId: derivedSellerZone.zone_id,
                zoneName: `${derivedSellerZone.zone_name_bn} (${derivedSellerZone.zone_name})`
              }
            : {}),
          latitude: mergedAddr.latitude ?? currentUser.latitude,
          longitude: mergedAddr.longitude ?? currentUser.longitude
        })
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success || !payload?.user) {
        return {
          success: false,
          message: payload?.message || `সার্ভার ত্রুটি (${res.status}): ঠিকানা সংরক্ষণ করা যায়নি।`
        };
      }
      const savedUser = payload.user as UserProfile;
      mergeServerUserIntoList(savedUser);
      if (savedUser.id && savedUser.id !== currentUser.id) {
        setCurrentUserId(savedUser.id);
        try {
          localStorage.setItem(STORAGE_CURRENT_USER_ID_KEY, savedUser.id);
        } catch {}
      }
      addAuditLog('UPDATE_ADDRESS', 'ServiceAddress', `Updated mandatory Bangladesh service address in database`);
      return {
        success: true,
        message: payload.message || 'সার্ভিস ঠিকানা সফলভাবে ডাটাবেসে সংরক্ষিত হয়েছে!',
        user: savedUser
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'নেটওয়ার্ক ত্রুটির কারণে ঠিকানা সংরক্ষণ ব্যর্থ হয়েছে।'
      };
    }
  };

  const submitKyc = async (nid: string, dob: string, _frontUrl?: string, _backUrl?: string) => {
    const res = await updateProfile({
      nationalId: nid,
      dateOfBirth: dob
    });
    if (res.success) {
      setUsers((prev) =>
        prev.map((u) => (u.id === currentUser.id ? { ...u, verificationStatus: 'pending' } : u))
      );
      addAuditLog('SUBMIT_KYC', 'KycVerification', `Submitted NID (${nid}) for verification`);
    }
    return res;
  };

  const approveKyc = (userId: string) => {
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, verificationStatus: 'verified' as KycStatus } : u))
    );
    addAuditLog('APPROVE_KYC', 'KycVerification', `Approved KYC for user ID ${userId}`);
  };

  const rejectKyc = (userId: string, reason: string) => {
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, verificationStatus: 'rejected' as KycStatus } : u))
    );
    addAuditLog('REJECT_KYC', 'KycVerification', `Rejected KYC for user ID ${userId}: ${reason}`);
  };

  const updateSystemSettings = async (
    newSettings: Partial<SystemSettings>
  ): Promise<{ success: boolean; message: string; settings?: SystemSettings }> => {
    try {
      const res = await fetch('/api/super-admin/company-settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': currentUser?.primaryRole || activeRole || '',
          'x-user-id': currentUser?.id || '',
          'x-user-name': encodeURIComponent(currentUser?.fullName || '')
        },
        body: JSON.stringify(newSettings)
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        return {
          success: false,
          message: data?.message || 'কোম্পানি সেটিংস সংরক্ষণ করা যায়নি।'
        };
      }

      const persisted: SystemSettings = {
        ...initialSystemSettings,
        ...(data.settings || {})
      };
      setSystemSettings(persisted);
      try {
        localStorage.setItem('tomshopbd_system_settings', JSON.stringify(persisted));
      } catch (e) {}
      addAuditLog('UPDATE_SYSTEM_SETTINGS', 'SystemSettings', `Updated company & branding settings`);
      return {
        success: true,
        message: data.message || 'কোম্পানি ও ব্র্যান্ডিং সেটিংস সফলভাবে সংরক্ষিত হয়েছে!',
        settings: persisted
      };
    } catch (err: any) {
      // Local fallback only if network error occurs
      const updated = {
        ...systemSettings,
        ...newSettings,
        updatedAt: new Date().toISOString()
      };
      setSystemSettings(updated);
      try {
        localStorage.setItem('tomshopbd_system_settings', JSON.stringify(updated));
      } catch (e) {}
      addAuditLog('UPDATE_SYSTEM_SETTINGS', 'SystemSettings', `Updated global platform settings (local cache)`);
      return {
        success: true,
        message: err?.message || 'Settings updated locally.',
        settings: updated
      };
    }
  };

  const upsertStaffUserLocal = (account: ManagedStaffAccount) => {
    setUsers((prev) => {
      const idx = prev.findIndex(
        (u) => u.id === account.id || u.permanentMemberId === account.permanentMemberId
      );
      const mapped: UserProfile = {
        ...(idx !== -1 ? prev[idx] : ({} as UserProfile)),
        id: account.id,
        username: account.username,
        permanentMemberId: account.permanentMemberId,
        aponUniqueId: account.aponUniqueId,
        fullName: account.fullName,
        email: account.email,
        mobileNumber: account.mobileNumber,
        primaryRole: normalizeUserRole(account.primaryRole),
        roles: normalizeRoleList(account.roles, account.primaryRole),
        accountStatus: account.accountStatus,
        verificationStatus: (idx !== -1 ? prev[idx].verificationStatus : 'verified') || 'verified',
        languagePreference: 'bn',
        tomokTokenBalance: idx !== -1 ? prev[idx].tomokTokenBalance || 0 : 0,
        mustChangePassword: account.mustChangePassword,
        lastLogin: account.lastLogin,
        lastPasswordResetAt: account.lastPasswordResetAt,
        vehicleType: account.vehicleType,
        vehicleRegNumber: account.vehicleRegNumber,
        drivingLicenseNumber: account.drivingLicenseNumber,
        shopName: account.shopName,
        businessType: (account.businessType as BusinessType) || undefined,
        tradeLicenseBusinessName: account.tradeLicenseBusinessName,
        tradeLicenseNumber: account.tradeLicenseNumber,
        dealerOwnerName: account.dealerOwnerName,
        zoneId: account.zoneId ?? (idx !== -1 ? prev[idx].zoneId : undefined),
        zoneName: account.zoneName ?? (idx !== -1 ? prev[idx].zoneName : undefined),
        mandatoryAddress: account.mandatoryAddress || (idx !== -1 ? prev[idx].mandatoryAddress : undefined),
        createdAt: account.createdAt,
        updatedAt: account.updatedAt
      };
      if (idx === -1) {
        return [mapped, ...prev];
      }
      const next = [...prev];
      next[idx] = mapped;
      return next;
    });
  };

  const updateUserByAdmin = async (
    userId: string,
    updatedData: Partial<UserProfile>,
    addressData?: Partial<ServiceAddress>
  ): Promise<{ success: boolean; message: string; user?: UserProfile }> => {
    // API/Context level security verification: Only Super Admin allowed
    if (!canAccessActiveUserList(currentUser)) {
      addAuditLog(
        'UNAUTHORIZED_ADMIN_USER_EDIT_ATTEMPT',
        'RBAC_Guard',
        `BLOCKED: User '${currentUser?.fullName}' (${currentUser?.primaryRole}) attempted to edit user ID ${userId}.`
      );
      return {
        success: false,
        message: '403 Forbidden: Only Super Admin can perform user profile modifications.'
      };
    }

    const target = users.find((u) => u.id === userId || u.permanentMemberId === userId);
    // Protect permanent IDs and immutable root Super Admin constraints
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, permanentMemberId, aponUniqueId, ...safeData } = updatedData;

    if (isImmutableSuperAdmin(userId) || userId === FIXED_SUPER_ADMIN_ID) {
      safeData.roles = ['super_admin'];
      safeData.primaryRole = 'super_admin';
      safeData.accountStatus = 'active';
    } else if (safeData.primaryRole || safeData.roles) {
      const normPrimary = normalizeUserRole(
        safeData.primaryRole || (safeData.roles && safeData.roles[0]) || target?.primaryRole
      );
      safeData.primaryRole = normPrimary;
      safeData.roles = normalizeRoleList(safeData.roles, normPrimary);
      safeData.finalRole = normPrimary;
    }

    const currentAddr = target?.mandatoryAddress || {
      id: `addr-${userId}`,
      userId,
      title: 'Service Address',
      division: '',
      district: '',
      upazila: '',
      unionName: '',
      area: '',
      postalCode: '',
      isMandatoryServiceAddress: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const mergedAddress = addressData
      ? {
          ...currentAddr,
          ...addressData,
          userId: target?.id || userId,
          isMandatoryServiceAddress: true,
          updatedAt: new Date().toISOString()
        }
      : undefined;

    try {
      const res = await fetch(`/api/admin/active-users/${encodeURIComponent(userId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
          'x-user-role': currentUser.primaryRole || activeRole || 'super_admin',
          'x-user-name': encodeURIComponent(currentUser.fullName || 'Super Admin')
        },
        body: JSON.stringify({
          ...safeData,
          ...(mergedAddress ? { mandatoryAddress: mergedAddress } : {})
        })
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        return {
          success: false,
          message: payload?.message || `সার্ভার ত্রুটি (${res.status}): প্রোফাইল আপডেট করা যায়নি!`
        };
      }

      const savedUser = (payload.data || payload.user) as UserProfile | undefined;
      if (savedUser) {
        mergeServerUserIntoList(savedUser);
      }

      const changedKeys = Object.keys(safeData);
      addAuditLog(
        'SUPER_ADMIN_EDIT_USER_PROFILE',
        'Users',
        `Super Admin updated user profile: '${savedUser?.fullName || target?.fullName || userId}' (ID: ${savedUser?.permanentMemberId || userId}). Modified fields: ${changedKeys.join(', ')}`
      );

      return {
        success: true,
        message: `ইউজার '${savedUser?.fullName || target?.fullName || userId}' এর প্রোফাইল তথ্য সফলভাবে ডাটাবেসে আপডেট ও সংরক্ষিত হয়েছে!`,
        user: savedUser
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'নেটওয়ার্ক ত্রুটির কারণে প্রোফাইল আপডেট ব্যর্থ হয়েছে।'
      };
    }
  };

  const resetUserPasswordBySuperAdmin = async (
    userId: string,
    newPass: string,
    forceChangeOnNextLogin?: boolean
  ): Promise<{ success: boolean; message: string }> => {
    if (!canAccessActiveUserList(currentUser)) {
      addAuditLog(
        'UNAUTHORIZED_PASSWORD_RESET_ATTEMPT',
        'RBAC_Guard',
        `BLOCKED: User '${currentUser?.fullName}' attempted unauthorized password reset on user ID ${userId}.`
      );
      return {
        success: false,
        message: '403 Forbidden: Only Super Admin can reset user passwords.'
      };
    }

    const target = users.find((u) => u.id === userId || u.permanentMemberId === userId);
    if (!target) {
      return { success: false, message: 'ইউজার রেকর্ড খুঁজে পাওয়া যায়নি!' };
    }

    if (!newPass || newPass.trim().length < 6) {
      return { success: false, message: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে!' };
    }

    const cleanPass = newPass.trim();

    try {
      const res = await fetch(`/api/admin/active-users/${encodeURIComponent(target.id)}/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
          'x-user-role': normalizeUserRole(currentUser.primaryRole || activeRole || 'super_admin'),
          'x-user-name': encodeURIComponent(currentUser.fullName || 'Super Admin')
        },
        body: JSON.stringify({
          newPassword: cleanPass,
          mustChangePassword: Boolean(forceChangeOnNextLogin)
        })
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        return {
          success: false,
          message: payload?.message || `সার্ভার ত্রুটি (${res.status}): পাসওয়ার্ড রিসেট করা যায়নি।`
        };
      }

      const hashedPassword = hashPasswordSync(cleanPass);
      const nowIso = payload.passwordUpdatedAt || new Date().toISOString();
      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id
            ? {
                ...u,
                password: hashedPassword,
                mustChangePassword: forceChangeOnNextLogin ?? false,
                lastPasswordResetAt: nowIso,
                updatedAt: nowIso
              }
            : u
        )
      );

      addAuditLog(
        'SUPER_ADMIN_PASSWORD_RESET',
        'Security_Credentials',
        `Super Admin '${currentUser.fullName}' (${currentUser.permanentMemberId || currentUser.id}) permanently reset password for user '${target.fullName}' (ID: ${target.permanentMemberId || target.id}, Role: ${target.primaryRole}).`
      );

      return {
        success: true,
        message:
          payload.message ||
          `ইউজার '${target.fullName}' (${target.permanentMemberId || target.id}) এর পাসওয়ার্ড স্থায়ীভাবে আপডেট করা হয়েছে!`
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'নেটওয়ার্ক ত্রুটির কারণে পাসওয়ার্ড রিসেট ব্যর্থ হয়েছে।'
      };
    }
  };

  const resetUserAccountBySuperAdmin = (
    userId: string,
    options?: {
      resetWallet?: boolean;
      resetStatus?: boolean;
      resetKyc?: boolean;
      reason?: string;
    }
  ): { success: boolean; message: string } => {
    if (!canAccessActiveUserList(currentUser)) {
      return {
        success: false,
        message: '403 Forbidden: Only Super Admin can reset user accounts.'
      };
    }

    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { success: false, message: 'ইউজার রেকর্ড খুঁজে পাওয়া যায়নি!' };
    }

    if (isImmutableSuperAdmin(userId) || userId === FIXED_SUPER_ADMIN_ID) {
      return {
        success: false,
        message: 'সুপার এডমিন আইডি রিসেট করা নিষিদ্ধ!'
      };
    }

    const nowIso = new Date().toISOString();

    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === userId) {
          const updated: UserProfile = {
            ...u,
            updatedAt: nowIso
          };
          if (options?.resetStatus) {
            updated.accountStatus = 'active';
          }
          if (options?.resetWallet) {
            updated.tomokTokenBalance = 0;
          }
          if (options?.resetKyc) {
            updated.verificationStatus = 'unverified';
          }
          return updated;
        }
        return u;
      })
    );

    addAuditLog(
      'SUPER_ADMIN_ACCOUNT_RESET',
      'Users',
      `Super Admin reset account parameters for user '${target.fullName}' (${target.permanentMemberId || userId}). Reset wallet: ${options?.resetWallet ? 'Yes' : 'No'}, Reset status: ${options?.resetStatus ? 'Yes' : 'No'}, Reset KYC: ${options?.resetKyc ? 'Yes' : 'No'}. Reason: ${options?.reason || 'Administrative maintenance'}`
    );

    return {
      success: true,
      message: `ইউজার '${target.fullName}' এর অ্যাকাউন্ট প্যারামিটার সফলভাবে রিসেট করা হয়েছে!`
    };
  };

  const updateUserStatusByAdmin = async (
    userId: string,
    newStatus: AccountStatus,
    reason?: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!canAccessActiveUserList(currentUser)) {
      addAuditLog(
        'UNAUTHORIZED_ADMIN_STATUS_CHANGE_ATTEMPT',
        'RBAC_Guard',
        `BLOCKED: User '${currentUser?.fullName}' (${currentUser?.primaryRole}) attempted status change on user ID ${userId}.`
      );
      return {
        success: false,
        message: '403 Forbidden: Only Super Admin can change account status.'
      };
    }

    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { success: false, message: 'ইউজার রেকর্ড খুঁজে পাওয়া যায়নি!' };
    }

    const prevStatus = target.accountStatus;

    try {
      const res = await fetch(`/api/admin/active-users/${encodeURIComponent(userId)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
          'x-user-role': normalizeUserRole(currentUser.primaryRole || activeRole || 'super_admin'),
          'x-user-name': encodeURIComponent(currentUser.fullName || 'Super Admin')
        },
        body: JSON.stringify({ accountStatus: newStatus, reason })
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        return {
          success: false,
          message: payload?.message || `সার্ভার ত্রুটি (${res.status}): স্ট্যাটাস পরিবর্তন করা যায়নি।`
        };
      }

      if (payload.user) {
        mergeServerUserIntoList(payload.user as UserProfile);
      } else {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === userId ? { ...u, accountStatus: newStatus, updatedAt: new Date().toISOString() } : u
          )
        );
      }

      addAuditLog(
        'SUPER_ADMIN_STATUS_CHANGE',
        'Users',
        `Super Admin changed status for ${target.fullName} (${userId}) from '${prevStatus}' to '${newStatus}'. Reason: ${reason || 'N/A'}`
      );

      return {
        success: true,
        message:
          payload.message ||
          `ইউজার '${target.fullName}' এর অ্যাকাউন্ট স্ট্যাটাস '${prevStatus}' থেকে '${newStatus}' এ পরিবর্তন করা হয়েছে!`
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'নেটওয়ার্ক ত্রুটির কারণে স্ট্যাটাস আপডেট ব্যর্থ হয়েছে।'
      };
    }
  };

  const deleteUserByAdmin = async (userId: string): Promise<{ success: boolean; message: string }> => {
    if (!canAccessActiveUserList(currentUser)) {
      return {
        success: false,
        message: '403 Forbidden: Only Super Admin can delete user accounts.'
      };
    }

    if (isImmutableSuperAdmin(userId) || userId === FIXED_SUPER_ADMIN_ID) {
      return {
        success: false,
        message: `সুপার এডমিন আইডি '${FIXED_SUPER_ADMIN_ID}' অপরিবর্তনীয় (Immutable) ও ডেটাবেজ ট্রিগার দ্বারা সুরক্ষিত। এটি ডিলিট বা মুছে ফেলা অসম্ভব!`
      };
    }

    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { success: false, message: 'ইউজার রেকর্ড পাওয়া যায়নি!' };
    }

    try {
      const res = await fetch(`/api/admin/active-users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: {
          'x-user-id': currentUser.id,
          'x-user-role': normalizeUserRole(currentUser.primaryRole || activeRole || 'super_admin'),
          'x-user-name': encodeURIComponent(currentUser.fullName || 'Super Admin')
        }
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        return {
          success: false,
          message: payload?.message || `সার্ভার ত্রুটি (${res.status}): অ্যাকাউন্ট ডিলিট করা যায়নি।`
        };
      }

      const deletedUniqueId = target.aponUniqueId || target.permanentMemberId;
      if (deletedUniqueId) {
        UniqueIdService.recordAccountDeletion(deletedUniqueId, target.id);
      }

      setUsers((prev) => {
        const nextUsers = prev.filter((u) => u.id !== userId);
        try {
          localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(nextUsers));
        } catch (e) {
          console.error('Failed to update users storage on delete', e);
        }
        return nextUsers;
      });

      addAuditLog(
        'SUPER_ADMIN_DELETE_USER',
        'Users',
        `Super Admin deleted user: ${target.fullName} (ID: ${userId}, Permanent ID: ${target.permanentMemberId || 'N/A'}, Role: ${target.primaryRole})`
      );

      return {
        success: true,
        message: payload.message || `ইউজার '${target.fullName}' এর অ্যাকাউন্ট ও রেকর্ড স্থায়ীভাবে মুছে ফেলা হয়েছে!`
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'নেটওয়ার্ক ত্রুটির কারণে অ্যাকাউন্ট ডিলিট ব্যর্থ হয়েছে।'
      };
    }
  };

  const createUserBySuperAdmin = async (userData: {
    fullName: string;
    email?: string;
    mobileNumber: string;
    password?: string;
    primaryRole: UserRole;
    roles?: UserRole[];
    mandatoryAddress?: Partial<ServiceAddress>;
    divisionId?: string;
    districtId?: string;
    upazilaId?: string;
    zoneId?: string;
    zoneName?: string;
    territoryAssignment?: TerritoryAssignment | null;
    shopName?: string;
    businessType?: BusinessType;
    nationalId?: string;
    dateOfBirth?: string;
    gender?: string;
  }): Promise<{ success: boolean; message: string; user?: UserProfile }> => {
    if (!canAccessActiveUserList(currentUser)) {
      return { success: false, message: '403 Forbidden: Only Super Admin can create users.' };
    }
    if (!isApprovedRole(userData.primaryRole)) {
      return { success: false, message: 'অনুমোদিত ১২টি রোলের মধ্যে একটি সঠিক রোল নির্বাচন করুন।' };
    }

    try {
      const res = await fetch('/api/admin/active-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
          'x-user-role': normalizeUserRole(currentUser.primaryRole || activeRole || 'super_admin'),
          'x-user-name': encodeURIComponent(currentUser.fullName || 'Super Admin')
        },
        body: JSON.stringify({
          ...userData,
          roles:
            Array.isArray(userData.roles) && userData.roles.length > 0
              ? normalizeRoleList(userData.roles, userData.primaryRole)
              : [userData.primaryRole]
        })
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        return {
          success: false,
          message: payload?.message || `সার্ভার ত্রুটি (${res.status}): নতুন ইউজার তৈরি করা যায়নি।`
        };
      }
      const createdUser = (payload.data || payload.user) as UserProfile;
      if (createdUser) {
        mergeServerUserIntoList(createdUser);
      }
      addAuditLog(
        'SUPER_ADMIN_CREATE_USER',
        'Users',
        `Super Admin created registered user '${createdUser?.fullName || userData.fullName}' as ${userData.primaryRole}`
      );
      return {
        success: true,
        message: payload.message || 'নতুন ইউজার সফলভাবে তৈরি ও ডাটাবেজে সংরক্ষিত হয়েছে!',
        user: createdUser
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'নেটওয়ার্ক ত্রুটির কারণে ইউজার তৈরি করা যায়নি।'
      };
    }
  };

  const cleanupConfirmedDemoUsers = async (
    dryRun = false
  ): Promise<{ success: boolean; removedUserIds: string[]; removedCount: number; message: string }> => {
    if (!canAccessActiveUserList(currentUser)) {
      return {
        success: false,
        removedUserIds: [],
        removedCount: 0,
        message: '403 Forbidden: Only Super Admin can audit and clean demo accounts.'
      };
    }
    try {
      const res = await fetch('/api/admin/cleanup-fake-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
          'x-user-role': normalizeUserRole(currentUser.primaryRole || activeRole || 'super_admin'),
          'x-user-name': encodeURIComponent(currentUser.fullName || 'Super Admin')
        },
        body: JSON.stringify({ dryRun })
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        return {
          success: false,
          removedUserIds: [],
          removedCount: 0,
          message: payload?.message || 'ডেমো অ্যাকাউন্ট অডিট/অপসারণ ব্যর্থ হয়েছে।'
        };
      }

      if (!dryRun) {
        const removedSet = new Set<string>([
          ...(payload.removedUserIds || []),
          ...(CONFIRMED_DEMO_USER_IDS as readonly string[])
        ]);
        setUsers((prev) => {
          const filtered = prev.filter((u) => !removedSet.has(u.id));
          try {
            localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(filtered));
          } catch {}
          return filtered;
        });
        await refreshAllUsersForSuperAdmin();
        addAuditLog(
          'SUPER_ADMIN_DEMO_CLEANUP',
          'Users',
          `Cleaned ${payload.removedCount || 0} confirmed demo/seed accounts safely.`
        );
      }

      return {
        success: true,
        removedUserIds: payload.removedUserIds || [],
        removedCount: Number(payload.removedCount || 0),
        message: payload.message || 'ডেমো অ্যাকাউন্ট যাচাই ও পরিষ্কার সম্পন্ন হয়েছে।'
      };
    } catch (err: any) {
      return {
        success: false,
        removedUserIds: [],
        removedCount: 0,
        message: err?.message || 'নেটওয়ার্ক ত্রুটির কারণে ডেমো ক্লিনআপ ব্যর্থ হয়েছে।'
      };
    }
  };

  const rollbackUserRegistration = (userId: string): void => {
    setUsers((prev) => {
      const target = prev.find((u) => u.id === userId) || users.find((u) => u.id === userId);
      if (target?.aponUniqueId || target?.permanentMemberId) {
        UniqueIdService.recordAccountDeletion(target.aponUniqueId || target.permanentMemberId || '', userId);
      }
      const next = prev.filter((u) => u.id !== userId);
      try {
        localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(next));
      } catch (e) {
        console.error('Failed to persist rollback to localStorage', e);
      }
      return next;
    });
  };

  const changeSuperAdminPassword = async (
    currentPass: string,
    newPass: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!canAccessActiveUserList(currentUser)) {
      return {
        success: false,
        message: '403 Forbidden: Only Super Admin can change root administrator credentials.'
      };
    }

    if (!currentPass || !currentPass.trim()) {
      return { success: false, message: 'বর্তমান পাসওয়ার্ডটি লিখুন।' };
    }
    if (!newPass || newPass.trim().length < 6) {
      return { success: false, message: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে!' };
    }

    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id || FIXED_SUPER_ADMIN_ID,
          'x-user-role': normalizeUserRole(currentUser.primaryRole || activeRole || 'super_admin'),
          'x-user-name': encodeURIComponent(currentUser.fullName || 'Super Admin')
        },
        body: JSON.stringify({
          currentPassword: currentPass.trim(),
          newPassword: newPass.trim(),
          targetUserId: FIXED_SUPER_ADMIN_ID
        })
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        return {
          success: false,
          message: payload?.message || 'সুপার এডমিন পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।'
        };
      }

      const newHashed = hashPasswordSync(newPass.trim());
      const nowIso = new Date().toISOString();
      setUsers((prev) =>
        prev.map((u) =>
          isImmutableSuperAdmin(u.id) || u.id === FIXED_SUPER_ADMIN_ID
            ? {
                ...u,
                password: newHashed,
                lastPasswordResetAt: nowIso,
                updatedAt: nowIso
              }
            : u
        )
      );

      addAuditLog(
        'SUPER_ADMIN_PASSWORD_CHANGED',
        'Security_Credentials',
        `Super Admin (${FIXED_SUPER_ADMIN_ID}) credentials updated permanently with salted scrypt hash on server.`
      );

      return {
        success: true,
        message:
          payload.message ||
          `সুপার এডমিন আইডি '${FIXED_SUPER_ADMIN_ID}' এর পাসওয়ার্ড স্থায়ীভাবে পরিবর্তন করা হয়েছে!`
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'নেটওয়ার্ক ত্রুটির কারণে পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।'
      };
    }
  };

  const changeOwnPassword = async (
    currentPass: string,
    newPass: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!isLoggedIn || !currentUser || currentUser.id === 'guest') {
      return { success: false, message: 'পাসওয়ার্ড পরিবর্তন করতে অনুগ্রহ করে লগইন করুন।' };
    }

    const cleanCurrent = (currentPass || '').trim();
    const cleanNew = (newPass || '').trim();
    const defaultInitial = ['12', '34', '56', '78'].join('');

    if (!cleanCurrent) {
      return { success: false, message: 'বর্তমান পাসওয়ার্ডটি লিখুন।' };
    }
    if (cleanNew.length < 6) {
      return { success: false, message: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে!' };
    }
    if (cleanNew === defaultInitial && currentUser.mustChangePassword) {
      return {
        success: false,
        message: 'নিরাপত্তার স্বার্থে ডিফল্ট পাসওয়ার্ড পুনরায় ব্যবহার করা যাবে না! নতুন একটি শক্তিশালী পাসওয়ার্ড দিন।'
      };
    }
    if (cleanNew === cleanCurrent) {
      return {
        success: false,
        message: 'নতুন পাসওয়ার্ডটি পুরনো পাসওয়ার্ড থেকে আলাদা হতে হবে!'
      };
    }

    // Verify & persist permanently across ALL 4 stores (company, staff, customer, general)
    const identifierOrUserId =
      currentUser.binaryCompanyId ||
      currentUser.customerId ||
      currentUser.id ||
      currentUser.username ||
      currentUser.permanentMemberId;

    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
          'x-user-role': normalizeUserRole(currentUser.primaryRole || activeRole || 'customer')
        },
        body: JSON.stringify({
          identifierOrUserId,
          currentPassword: cleanCurrent,
          newPassword: cleanNew
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        return {
          success: false,
          message: data?.message || 'বর্তমান পাসওয়ার্ড সঠিক নয় অথবা পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।'
        };
      }
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'সার্ভারের সাথে সংযোগ করতে সমস্যা হয়েছে।'
      };
    }

    const newHashed = hashPasswordSync(cleanNew);
    const nowIso = new Date().toISOString();

    setUsers((prev) => {
      const updated = prev.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              password: newHashed,
              mustChangePassword: false,
              lastPasswordResetAt: nowIso,
              updatedAt: nowIso
            }
          : u
      );
      try {
        localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    addAuditLog(
      'USER_PASSWORD_CHANGED',
      'Security_Credentials',
      `User '${currentUser.fullName}' (${currentUser.binaryCompanyId || currentUser.permanentMemberId || currentUser.id}) completed permanent password update.`
    );

    if (currentUser.mustChangePassword && typeof window !== 'undefined') {
      const targetRole = resolveUserHighestRole(currentUser.roles, currentUser.primaryRole, currentUser.id);
      const targetPath = getDashboardPathForRole(targetRole);
      window.history.pushState({}, '', targetPath);
      window.dispatchEvent(new Event('popstate'));
    }

    return {
      success: true,
      message: 'পাসওয়ার্ড সফলভাবে স্থায়ীভাবে পরিবর্তন ও সংরক্ষণ করা হয়েছে!'
    };
  };

  const adjustUserWalletByAdmin = (
    userId: string,
    amount: number,
    type: 'credit' | 'debit',
    reason: string
  ): { success: boolean; message: string } => {
    if (!canAccessActiveUserList(currentUser)) {
      return {
        success: false,
        message: '403 Forbidden: Only Super Admin can perform manual wallet balance adjustments.'
      };
    }

    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { success: false, message: 'ইউজার অ্যাকাউন্ট পাওয়া যায়নি!' };
    }

    const currentBal = target.tomokTokenBalance || 0;
    const delta = type === 'credit' ? Math.abs(amount) : -Math.abs(amount);
    const newBal = Math.max(0, currentBal + delta);

    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId
          ? {
              ...u,
              tomokTokenBalance: newBal,
              updatedAt: new Date().toISOString()
            }
          : u
      )
    );

    addAuditLog(
      'SUPER_ADMIN_WALLET_ADJUSTMENT',
      'Wallets',
      `Super Admin ${type === 'credit' ? 'Credited' : 'Debited'} ${Math.abs(amount)} tokens for '${target.fullName}' (${userId}). Balance: ${currentBal} -> ${newBal}. Reason: ${reason}`
    );

    return {
      success: true,
      message: `ইউজার '${target.fullName}' এর ওয়ালেটে ${Math.abs(amount).toLocaleString()} পয়েন্ট ${type === 'credit' ? 'যোগ' : 'কর্তন'} করা হয়েছে। নতুন ব্যালেন্স: ${newBal.toLocaleString()} পয়েন্ট।`
    };
  };

  const addDeliveryRiderByAdmin = (riderData: {
    fullName: string;
    mobileNumber: string;
    email?: string;
    division: string;
    district: string;
    upazila: string;
    unionName?: string;
    ward?: string;
    area?: string;
    postalCode?: string;
    vehicleType?: string;
    vehicleRegNumber?: string;
    drivingLicenseNumber?: string;
    latitude?: number;
    longitude?: number;
  }) => {
    // API/Context level security verification: Only Super Admin allowed
    if (!canAccessActiveUserList(currentUser)) {
      addAuditLog(
        'UNAUTHORIZED_ADD_DELIVERY_RIDER_ATTEMPT',
        'RBAC_Guard',
        `BLOCKED: User '${currentUser?.fullName}' (${currentUser?.primaryRole}) attempted to create delivery rider.`
      );
      return {
        success: false,
        message: '403 Forbidden: Only Super Admin can create delivery riders.'
      };
    }

    const normPhone = normalizeBDMobileNumber(riderData.mobileNumber);
    const existing = users.find((u) => normalizeBDMobileNumber(u.mobileNumber) === normPhone);
    if (existing) {
      return {
        success: false,
        message: `মোবাইল নম্বর ${riderData.mobileNumber} ইতোমধ্যে зарегистрирован (` + existing.fullName + `)!`
      };
    }

    const permanentMemberId = `DEL-${Math.floor(100000 + Math.random() * 900000)}`;
    const newRiderId = `rider-${Date.now()}`;

    const mandatoryAddr: ServiceAddress = {
      id: `addr-${Date.now()}`,
      userId: newRiderId,
      title: 'ডেলিভারি ম্যান সার্ভিস এরিয়া',
      userType: 'delivery_rider',
      division: riderData.division,
      district: riderData.district,
      upazila: riderData.upazila,
      unionName: riderData.unionName || '',
      ward: riderData.ward || '',
      area: riderData.area || '',
      motorcycleModel: riderData.vehicleType || 'মোটরসাইকেল (125cc)',
      vehicleRegNumber: riderData.vehicleRegNumber || '',
      drivingLicenseNumber: riderData.drivingLicenseNumber || '',
      postalCode: riderData.postalCode || '1000',
      isMandatoryServiceAddress: true,
      latitude: riderData.latitude || 23.8103,
      longitude: riderData.longitude || 90.4125,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const newRider: UserProfile = {
      id: newRiderId,
      fullName: riderData.fullName,
      email: riderData.email || `rider-${Date.now()}@aponbazar.com`,
      mobileNumber: riderData.mobileNumber,
      profilePhotoUrl: '',
      accountStatus: 'active',
      verificationStatus: 'verified',
      tomokTokenBalance: 0,
      roles: ['delivery_rider'],
      primaryRole: 'delivery_rider',
      permanentMemberId,
      sponsorId: 'mem-root',
      languagePreference: 'bn',
      mandatoryAddress: mandatoryAddr,
      vehicleType: riderData.vehicleType || 'মোটরসাইকেল (125cc)',
      vehicleRegNumber: riderData.vehicleRegNumber || '',
      drivingLicenseNumber: riderData.drivingLicenseNumber || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    setUsers((prev) => [newRider, ...prev]);

    addAuditLog(
      'SUPER_ADMIN_ADD_DELIVERY_MAN',
      'Users',
      `Super Admin added new Delivery Rider: ${newRider.fullName} (${permanentMemberId})`
    );

    return {
      success: true,
      message: `নতুন ডেলিভারি ম্যান ${newRider.fullName} (ID: ${permanentMemberId}) সফলভাবে যুক্ত হয়েছে!`,
      user: newRider
    };
  };

  /**
   * Strictly guarded method: Only Super Admin can query the complete Active User list.
   * Enforces RBAC verification and creates an audit log on execution.
   */
  const getActiveUsersForSuperAdmin = (filters?: ActiveUserFilterParams) => {
    // Strict RBAC Enforcement
    if (!canAccessActiveUserList(currentUser)) {
      addAuditLog(
        'UNAUTHORIZED_ACTIVE_USER_LIST_ATTEMPT',
        'RBAC_Guard',
        `BLOCKED: User '${currentUser?.fullName || 'Guest'}' (${currentUser?.primaryRole || 'customer'}) attempted to query complete Active User list.`
      );

      return {
        users: [],
        totalCount: 0,
        authorized: false,
        message: `403 Forbidden: User role '${currentUser?.primaryRole || 'customer'}' is NOT authorized to view the complete Active User list. Access restricted to Super Admin only.`
      };
    }

    const {
      search = '',
      role = 'all',
      status = 'all',
      kycStatus = 'all',
      startDate = '',
      endDate = '',
      division = 'all',
      district = 'all',
      sortBy = 'newest'
    } = filters || {};

    let result = users.filter((u) => {
      // Role Filter
      if (role !== 'all' && u.primaryRole !== role && !u.roles.includes(role as UserRole)) {
        return false;
      }

      // Account Status Filter
      if (status !== 'all' && u.accountStatus !== status) {
        return false;
      }

      // KYC Status Filter
      if (kycStatus !== 'all' && u.verificationStatus !== kycStatus) {
        return false;
      }

      // Division Filter
      if (division !== 'all') {
        const divRec = findBDDivisionByIdOrName(division);
        const targetDivId = divRec?.id || division;
        const matchesDivision =
          u.divisionId === targetDivId ||
          u.territoryAssignment?.divisionId === targetDivId ||
          u.mandatoryAddress?.divisionId === targetDivId ||
          u.mandatoryAddress?.division === division ||
          (divRec &&
            (u.mandatoryAddress?.division === divRec.nameBn ||
              u.mandatoryAddress?.division === divRec.nameEn ||
              u.territoryAssignment?.divisionName === divRec.nameBn));
        if (!matchesDivision) {
          return false;
        }
      }

      // District Filter
      if (district !== 'all' && u.mandatoryAddress?.district !== district && u.districtId !== district && u.territoryAssignment?.districtId !== district) {
        return false;
      }

      // Registration Start Date Filter
      if (startDate) {
        const regDate = u.createdAt ? u.createdAt.slice(0, 10) : '';
        if (regDate && regDate < startDate) return false;
      }

      // Registration End Date Filter
      if (endDate) {
        const regDate = u.createdAt ? u.createdAt.slice(0, 10) : '';
        if (regDate && regDate > endDate) return false;
      }

      // Search Query
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const normQ = normalizeBDMobileNumber(q);

        const matchId =
          (u.id || '').toLowerCase().includes(q) ||
          (u.permanentMemberId && u.permanentMemberId.toLowerCase().includes(q)) ||
          (u.aponUniqueId && u.aponUniqueId.toLowerCase().includes(q)) ||
          (u.customerId && u.customerId.toLowerCase().includes(q)) ||
          (u.businessType && u.businessType.toLowerCase().includes(q));
        const matchName = (u.fullName || '').toLowerCase().includes(q);
        const matchMobile = (u.mobileNumber || '').includes(q) || (normQ && normalizeBDMobileNumber(u.mobileNumber || '').includes(normQ));
        const matchEmail = Boolean(u.email && u.email.toLowerCase().includes(q));
        const matchShop = Boolean(u.shopName && u.shopName.toLowerCase().includes(q));
        const matchAddr = Boolean(
          (u.mandatoryAddress &&
            `${u.mandatoryAddress.division || ''} ${u.mandatoryAddress.district || ''} ${u.mandatoryAddress.upazila || ''} ${u.mandatoryAddress.unionName || ''} ${u.mandatoryAddress.area || ''}`
              .toLowerCase()
              .includes(q)) ||
          (u.territoryAssignment &&
            `${u.territoryAssignment.divisionName || ''} ${u.territoryAssignment.districtName || ''} ${u.territoryAssignment.upazilaName || ''} ${u.territoryAssignment.zoneName || ''}`
              .toLowerCase()
              .includes(q))
        );

        return matchId || matchName || matchMobile || matchEmail || matchShop || matchAddr;
      }

      return true;
    });

    // Sorting
    if (sortBy === 'newest') {
      result.sort((a, b) => (new Date(b?.createdAt || 0).getTime()) - (new Date(a?.createdAt || 0).getTime()));
    } else if (sortBy === 'oldest') {
      result.sort((a, b) => (new Date(a?.createdAt || 0).getTime()) - (new Date(b?.createdAt || 0).getTime()));
    } else if (sortBy === 'name') {
      result.sort((a, b) => (a?.fullName || '').localeCompare(b?.fullName || ''));
    } else if (sortBy === 'balance') {
      result.sort((a, b) => (b?.tomokTokenBalance || 0) - (a?.tomokTokenBalance || 0));
    }

    return {
      users: result,
      totalCount: result.length,
      authorized: true
    };
  };

  const enterUserDashboard = (userId: string) => {
    // Security Guard: Only Super Admin can enter another user's dashboard
    if (!canAccessActiveUserList(currentUser)) {
      addAuditLog(
        'UNAUTHORIZED_ENTER_USER_DASHBOARD_ATTEMPT',
        'RBAC_Guard',
        `BLOCKED: User '${currentUser?.fullName}' attempted to enter dashboard of user ID ${userId}`
      );
      return {
        success: false,
        message: '403 Forbidden: Only Super Admin can enter user dashboards.'
      };
    }

    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { success: false, message: 'ইউজার রেকর্ড পাওয়া যায়নি!' };
    }

    setImpersonatedUserId(target.id);
    setActiveRoleState(target.primaryRole || 'customer');

    addAuditLog(
      'SUPER_ADMIN_ENTERED_USER_DASHBOARD',
      'ActiveUsersDirectory',
      `Super Admin '${currentUser?.fullName || 'SuperAdmin'}' (${currentUser?.id || 'admin'}) entered user dashboard of '${target.fullName}' (ID: ${target.id}, Permanent ID: ${target.permanentMemberId || target.id}, Role: ${target.primaryRole})`
    );

    return {
      success: true,
      message: `সুপার এডমিন হিসেবে ইউজার '${target.fullName}' এর ড্যাশবোর্ডে প্রবেশ করা হয়েছে।`
    };
  };

  const exitImpersonation = () => {
    if (impersonatedUserId) {
      const target = users.find((u) => u.id === impersonatedUserId);
      setImpersonatedUserId(null);
      setActiveRoleState('super_admin');

      addAuditLog(
        'SUPER_ADMIN_EXITED_USER_DASHBOARD',
        'ActiveUsersDirectory',
        `Super Admin exited user dashboard view for '${target?.fullName || impersonatedUserId}' and returned to Super Admin Control Center.`
      );
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        activeRole,
        isLoggedIn,
        allowedRoles,
        allUsers: users,
        users,
        systemSettings,
        auditLogs,
        switchUserById,
        setActiveRole,
        loginWithEmailPassword,
        loginWithGoogle,
        loginWithPhoneOtp,
        verifyUserByMobile,
        resetPasswordByMobile,
        changeSuperAdminPassword,
        changeOwnPassword,
        deleteUserByAdmin,
        createUserBySuperAdmin,
        cleanupConfirmedDemoUsers,
        rollbackUserRegistration,
        adjustUserWalletByAdmin,
        registerUser,
        linkBinaryCompanyId,
        setUserTokenBalance,
        logout,
        refreshCurrentUserProfile,
        refreshAllUsersForSuperAdmin,
        updateProfile,
        updateServiceAddress,
        updateMandatoryAddress: updateServiceAddress,
        submitKyc,
        approveKyc,
        rejectKyc,
        updateSystemSettings,
        refreshCompanySettings,
        upsertStaffUserLocal,
        addAuditLog,
        updateUserByAdmin,
        updateUserStatusByAdmin,
        resetUserPasswordBySuperAdmin,
        resetUserAccountBySuperAdmin,
        addDeliveryRiderByAdmin,
        getActiveUsersForSuperAdmin,
        impersonatedUser,
        enterUserDashboard,
        exitImpersonation
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

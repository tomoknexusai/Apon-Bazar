/**
 * Role-Based Access Control (RBAC) Validation & Granular Permission Engine
 * Project: APON BAZAR (আপন বাজার)
 *
 * Strictly enforces ONLY the 12 Approved Roles:
 * 1. managing_director (Separate executive role)
 * 2. super_admin (Immutable technical/security governance root)
 * 3. divisional_admin
 * 4. district_admin
 * 5. upazila_admin (Upazila Admin / Operational Officer)
 * 6. hr_officer
 * 7. account_officer
 * 8. customer_care
 * 9. delivery_rider
 * 10. seller
 * 11. customer
 * 12. networker
 */

import {
  APPROVED_ROLES,
  ApprovedRole,
  ApplicationRoleType,
  DepartmentCode,
  UserRole,
  UserProfile,
  FIXED_SUPER_ADMIN_ID,
  FIXED_FOUNDER_ID,
  GovernanceResourceKey,
  PermissionAction,
  ResourcePermissionFlags,
  GovernancePermissionOverride,
  FinancialAccessLevel
} from '../types';

export { APPROVED_ROLES, FIXED_SUPER_ADMIN_ID, FIXED_FOUNDER_ID };

/**
 * Checks whether a value is strictly one of the 12 approved roles
 */
export function isApprovedRole(role: unknown): role is UserRole {
  return typeof role === 'string' && (APPROVED_ROLES as string[]).includes(role);
}

/**
 * Checks if a given ID or profile is the fixed immutable Super Admin.
 * Managing Director is NEVER equated to the immutable Super Admin root.
 */
export function isImmutableSuperAdmin(userOrId: string | UserProfile | undefined | null): boolean {
  if (!userOrId) return false;
  if (typeof userOrId === 'string') {
    const clean = userOrId.trim().toUpperCase();
    return (
      clean === FIXED_SUPER_ADMIN_ID ||
      clean === FIXED_FOUNDER_ID ||
      clean === 'USR-SUPER-ADMIN-01' ||
      clean === 'USR-FOUNDER-01'
    );
  }
  const idMatch = (userOrId.id || '').toUpperCase();
  const permMatch = (userOrId.permanentMemberId || '').toUpperCase();
  return (
    idMatch === FIXED_SUPER_ADMIN_ID ||
    idMatch === FIXED_FOUNDER_ID ||
    idMatch === 'USR-SUPER-ADMIN-01' ||
    idMatch === 'USR-FOUNDER-01' ||
    permMatch === FIXED_SUPER_ADMIN_ID ||
    permMatch === FIXED_FOUNDER_ID ||
    normalizeUserRole(userOrId.primaryRole) === 'super_admin'
  );
}

/**
 * Validates that an operation cannot mutate, delete, or convert the immutable Super Admin
 */
export function validateSuperAdminImmutability(
  targetId: string,
  action: 'DELETE' | 'CHANGE_ROLE' | 'CHANGE_ID' | 'SUSPEND' | 'DEACTIVATE'
): { allowed: boolean; errorCode?: number; message?: string } {
  if (isImmutableSuperAdmin(targetId)) {
    return {
      allowed: false,
      errorCode: 403,
      message: `403 Security Exception: Executive ID '${targetId}' is immutable and protected by server-side RLS and security rules. Action '${action}' is strictly prohibited.`
    };
  }
  return { allowed: true };
}

/**
 * Dashboard navigation role map for the 12 approved roles.
 * Note: Super Admin and Managing Director have separate dashboards and responsibilities.
 */
export const ROLE_PERMISSIONS: Record<UserRole, UserRole[]> = {
  super_admin: APPROVED_ROLES.filter((r) => r !== 'managing_director'),
  managing_director: [
    'managing_director',
    'divisional_admin',
    'district_admin',
    'upazila_admin',
    'hr_officer',
    'account_officer',
    'customer_care',
    'delivery_rider',
    'seller',
    'networker',
    'customer'
  ],
  divisional_admin: ['divisional_admin', 'customer'],
  district_admin: ['district_admin', 'customer'],
  upazila_admin: ['upazila_admin', 'customer'],
  hr_officer: ['hr_officer', 'customer'],
  account_officer: ['account_officer', 'customer'],
  customer_care: ['customer_care', 'customer'],
  delivery_rider: ['delivery_rider', 'customer'],
  seller: ['seller', 'customer'],
  networker: ['networker', 'customer'],
  customer: ['customer']
};

/**
 * Normalizes any raw/legacy role string to one of strictly the 12 approved UserRoles.
 * CRITICAL: managing_director and super_admin are NEVER merged or cross-converted.
 */
export function normalizeUserRole(role: string | UserRole | undefined | null): UserRole {
  if (!role) return 'customer';
  const clean = String(role).toLowerCase().trim();

  if (
    clean === 'managing_director' ||
    clean === 'managing-director' ||
    clean === 'managing director' ||
    clean === 'md'
  ) {
    return 'managing_director';
  }

  if (
    clean === 'super_admin' ||
    clean === 'super-admin' ||
    clean === 'superadmin' ||
    clean === 'super admin' ||
    clean === 'sadmin' ||
    clean === 'founder' ||
    clean === 'owner'
  ) {
    return 'super_admin';
  }

  if (
    clean === 'divisional_admin' ||
    clean === 'divisional-admin' ||
    clean === 'divisional admin' ||
    clean === 'division_admin'
  ) {
    return 'divisional_admin';
  }

  if (
    clean === 'district_admin' ||
    clean === 'district-admin' ||
    clean === 'district admin' ||
    clean === 'admin' ||
    clean === 'administrator' ||
    clean === 'system_admin' ||
    clean === 'sysadmin' ||
    clean === 'sub_admin'
  ) {
    return 'district_admin';
  }

  if (
    clean === 'upazila_admin' ||
    clean === 'upazila-admin' ||
    clean === 'upazila admin' ||
    clean === 'upazila admin / operational officer' ||
    clean === 'operations_partner' ||
    clean === 'operations-partner' ||
    clean === 'operations_officer' ||
    clean === 'operations-officer' ||
    clean === 'operations officer' ||
    clean === 'operation_officer' ||
    clean === 'operation officer' ||
    clean === 'operational_officer' ||
    clean === 'operational officer' ||
    clean === 'partner' ||
    clean === 'operations' ||
    clean === 'ops'
  ) {
    return 'upazila_admin';
  }

  if (
    clean === 'hr_officer' ||
    clean === 'hr-officer' ||
    clean === 'hr officer' ||
    clean === 'hr' ||
    clean === 'hr_manager' ||
    clean === 'human_resources' ||
    clean === 'human-resources'
  ) {
    return 'hr_officer';
  }

  if (
    clean === 'account_officer' ||
    clean === 'account-officer' ||
    clean === 'account officer' ||
    clean === 'accounts_officer' ||
    clean === 'finance' ||
    clean === 'finance_officer' ||
    clean === 'finance-officer' ||
    clean === 'accounts' ||
    clean === 'finance_manager' ||
    clean === 'accountant' ||
    clean === 'cfo' ||
    clean === 'finance & accounts officer'
  ) {
    return 'account_officer';
  }

  if (
    clean === 'customer_care' ||
    clean === 'customer-care' ||
    clean === 'customer care' ||
    clean === 'customer_care_officer' ||
    clean === 'customer-care-officer' ||
    clean === 'customer care officer' ||
    clean === 'support' ||
    clean === 'support_agent' ||
    clean === 'customer_support' ||
    clean === 'call_center'
  ) {
    return 'customer_care';
  }

  if (
    clean === 'delivery_rider' ||
    clean === 'delivery-rider' ||
    clean === 'delivery rider' ||
    clean === 'rider' ||
    clean === 'delivery_man' ||
    clean === 'delivery-man' ||
    clean === 'delivery man' ||
    clean === 'deliveryman' ||
    clean === 'courier'
  ) {
    return 'delivery_rider';
  }

  if (
    clean === 'seller' ||
    clean === 'vendor_dealer_shop' ||
    clean === 'vendor-dealer-shop' ||
    clean === 'vds' ||
    clean === 'shop' ||
    clean === 'dealer' ||
    clean === 'distributor' ||
    clean === 'wholesaler' ||
    clean === 'vendor' ||
    clean === 'merchant' ||
    clean === 'shopkeeper' ||
    clean === 'store_owner'
  ) {
    return 'seller';
  }

  if (
    clean === 'networker' ||
    clean === 'network_member' ||
    clean === 'network-member' ||
    clean === 'network' ||
    clean === 'member' ||
    clean === 'affiliate'
  ) {
    return 'networker';
  }

  return 'customer';
}

/**
 * Deduplicates and normalizes a list of role inputs strictly into approved UserRole[].
 */
export function normalizeRoleList(
  roles?: (UserRole | string)[] | null,
  fallbackPrimary?: UserRole | string | null
): UserRole[] {
  const set = new Set<UserRole>();
  if (fallbackPrimary) {
    set.add(normalizeUserRole(fallbackPrimary));
  }
  if (Array.isArray(roles)) {
    roles.forEach((r) => {
      if (r) set.add(normalizeUserRole(r));
    });
  }
  if (set.size === 0) {
    set.add('customer');
  }
  return Array.from(set);
}

/**
 * Strict Role Priority Order across the 12 Approved Roles
 */
export const ROLE_PRIORITY_ORDER: UserRole[] = [
  'super_admin',
  'managing_director',
  'divisional_admin',
  'district_admin',
  'upazila_admin',
  'hr_officer',
  'account_officer',
  'customer_care',
  'delivery_rider',
  'seller',
  'networker',
  'customer'
];

/**
 * Resolves the highest authority role for a user account without ever merging
 * super_admin and managing_director.
 */
export function resolveUserHighestRole(
  roles?: (UserRole | string)[] | null,
  primaryRole?: UserRole | string | null,
  userId?: string | null
): UserRole {
  if (userId && (userId === FIXED_SUPER_ADMIN_ID || isImmutableSuperAdmin(userId))) {
    return 'super_admin';
  }

  const allRoles: string[] = [];
  if (primaryRole) allRoles.push(primaryRole);
  if (Array.isArray(roles)) allRoles.push(...roles);

  const normalized = allRoles.map((r) => normalizeUserRole(r));

  if (primaryRole && normalized.includes(normalizeUserRole(primaryRole))) {
    const cleanPrimary = normalizeUserRole(primaryRole);
    if (cleanPrimary === 'managing_director' && !normalized.includes('super_admin')) {
      return 'managing_director';
    }
  }

  for (const prioritizedRole of ROLE_PRIORITY_ORDER) {
    if (normalized.includes(prioritizedRole)) {
      return prioritizedRole;
    }
  }

  return 'customer';
}

/**
 * Checks whether the user holds Upazila Admin / Operational Officer or Admin authority for zone/order routing
 */
export function canApproveOperationalRouting(user: UserProfile | undefined | null): boolean {
  if (!user) return false;
  const check = (r: UserRole | string) => {
    const nr = normalizeUserRole(r);
    return (
      nr === 'managing_director' ||
      nr === 'super_admin' ||
      nr === 'divisional_admin' ||
      nr === 'district_admin' ||
      nr === 'upazila_admin'
    );
  };
  if (check(user.primaryRole)) return true;
  return Boolean(user.roles?.some(check));
}

/**
 * Determines specific Financial Access Level for RBAC
 */
export function getFinancialAccessLevel(role: UserRole | string | undefined | null): {
  level: FinancialAccessLevel;
  canAccessAllTabs: boolean;
  canApproveDisbursements: boolean;
  canMakeAdjustments: boolean;
  canViewCompanyTreasury: boolean;
  scopeDescriptionBn: string;
  scopeDescriptionEn: string;
} {
  const norm = normalizeUserRole(role);
  switch (norm) {
    case 'managing_director':
      return {
        level: 'managing_director_executive',
        canAccessAllTabs: true,
        canApproveDisbursements: true,
        canMakeAdjustments: false,
        canViewCompanyTreasury: true,
        scopeDescriptionBn:
          'ম্যানেজিং ডিরেক্টর: দেশব্যাপী পূর্ণ আর্থিক প্রতিবেদন দর্শন ও নির্বাহী অনুমোদন (সরাসরি লেজার এডিট ব্যতীত)।',
        scopeDescriptionEn:
          'Managing Director: Nationwide financial reports visibility & executive approval authority (no raw ledger mutation).'
      };
    case 'super_admin':
      return {
        level: 'super_admin_full',
        canAccessAllTabs: true,
        canApproveDisbursements: true,
        canMakeAdjustments: true,
        canViewCompanyTreasury: true,
        scopeDescriptionBn: 'সুপার এডমিন: পূর্ণ সিস্টেম ও আর্থিক তদারকি নিয়ন্ত্রণ।',
        scopeDescriptionEn: 'Super Admin: Full technical administration & financial governance oversight.'
      };
    case 'account_officer':
      return {
        level: 'account_officer_full',
        canAccessAllTabs: true,
        canApproveDisbursements: true,
        canMakeAdjustments: true,
        canViewCompanyTreasury: true,
        scopeDescriptionBn: 'অ্যাকাউন্ট অফিসার: অর্পিত দায়িত্ব অনুযায়ী পূর্ণ আর্থিক ও হিসাবরক্ষণ এক্সেস (স্ব-অনুমোদন নিষিদ্ধ)।',
        scopeDescriptionEn:
          'Account Officer: Full financial ledger and treasury operations (maker-checker self-approval blocked).'
      };
    case 'divisional_admin':
      return {
        level: 'divisional_admin_scoped',
        canAccessAllTabs: false,
        canApproveDisbursements: false,
        canMakeAdjustments: false,
        canViewCompanyTreasury: false,
        scopeDescriptionBn: 'বিভাগীয় এডমিন: শুধুমাত্র নিজ বিভাগের বিক্রয়, কমিশন ও সেটেলমেন্ট তথ্য প্রদর্শিত।',
        scopeDescriptionEn: 'Divisional Admin: Scoped strictly to assigned division sales, commissions & settlements.'
      };
    case 'district_admin':
      return {
        level: 'district_admin_scoped',
        canAccessAllTabs: false,
        canApproveDisbursements: false,
        canMakeAdjustments: false,
        canViewCompanyTreasury: false,
        scopeDescriptionBn: 'জেলা এডমিন: শুধুমাত্র নিজ জেলার বিক্রয়, কমিশন ও হাব সেটেলমেন্ট তথ্য প্রদর্শিত।',
        scopeDescriptionEn: 'District Admin: Scoped strictly to assigned district sales, commissions & hub settlements.'
      };
    case 'upazila_admin':
      return {
        level: 'upazila_admin_scoped',
        canAccessAllTabs: false,
        canApproveDisbursements: false,
        canMakeAdjustments: false,
        canViewCompanyTreasury: false,
        scopeDescriptionBn: 'উপজেলা এডমিন / অপারেশনাল অফিসার: শুধুমাত্র নিজ উপজেলার অপারেশনাল ডেলিভারি ও সেটেলমেন্ট তথ্য প্রদর্শিত।',
        scopeDescriptionEn: 'Upazila Admin / Operational Officer: Scoped strictly to own Upazila/Zone operational settlements.'
      };
    case 'hr_officer':
      return {
        level: 'hr_officer_scoped',
        canAccessAllTabs: false,
        canApproveDisbursements: false,
        canMakeAdjustments: false,
        canViewCompanyTreasury: false,
        scopeDescriptionBn: 'এইচআর অফিসার: স্টাফ পে-রোল সারসংক্ষেপ অনুমোদিত; কোম্পানির পূর্ণ আর্থিক লেজার প্রবেশাধিকার নেই।',
        scopeDescriptionEn: 'HR Officer: Scoped to HR & staff payroll summaries; blocked from company financial ledger.'
      };
    case 'customer_care':
      return {
        level: 'customer_care_readonly',
        canAccessAllTabs: false,
        canApproveDisbursements: false,
        canMakeAdjustments: false,
        canViewCompanyTreasury: false,
        scopeDescriptionBn: 'কাস্টমার কেয়ার: টিকেট ও রিফান্ড সমন্বয়ের জন্য পেমেন্ট স্ট্যাটাস পঠনযোগ্য; আর্থিক লেজার পরিবর্তন নিষিদ্ধ।',
        scopeDescriptionEn: 'Customer Care: Read-only order payment status for support; ledger modifications strictly blocked.'
      };
    case 'delivery_rider':
      return {
        level: 'delivery_rider_scoped',
        canAccessAllTabs: false,
        canApproveDisbursements: false,
        canMakeAdjustments: false,
        canViewCompanyTreasury: false,
        scopeDescriptionBn: 'ডেলিভারি রাইডার: শুধুমাত্র নিজস্ব ক্যাশ কালেকশন, কমিশন ও সেটেলমেন্ট পে-আউট প্রদর্শিত।',
        scopeDescriptionEn: 'Delivery Rider: Scoped to own COD collections and settlement payout history.'
      };
    case 'seller':
      return {
        level: 'seller_scoped',
        canAccessAllTabs: false,
        canApproveDisbursements: false,
        canMakeAdjustments: false,
        canViewCompanyTreasury: false,
        scopeDescriptionBn: 'সেলার: শুধুমাত্র নিজস্ব পণ্য বিক্রয়, সেলার কমিশন ও পে-আউট সেটেলমেন্ট প্রদর্শিত।',
        scopeDescriptionEn: 'Seller: Scoped to own store sales, commissions and seller settlements.'
      };
    case 'networker':
      return {
        level: 'networker_scoped',
        canAccessAllTabs: false,
        canApproveDisbursements: false,
        canMakeAdjustments: false,
        canViewCompanyTreasury: false,
        scopeDescriptionBn: 'নেটওয়ার্কার: শুধুমাত্র নিজস্ব নেটওয়ার্ক কমিশন ও ওয়ালেট ইতিহাস প্রদর্শিত।',
        scopeDescriptionEn: 'Networker: Scoped to personal network commissions and wallet history.'
      };
    case 'customer':
    default:
      return {
        level: 'customer_scoped',
        canAccessAllTabs: false,
        canApproveDisbursements: false,
        canMakeAdjustments: false,
        canViewCompanyTreasury: false,
        scopeDescriptionBn: 'কাস্টমার: শুধুমাত্র নিজস্ব অর্ডার পেমেন্ট, ইনভয়েস এবং রিফান্ড তথ্য প্রদর্শিত।',
        scopeDescriptionEn: 'Customer: Scoped to personal order payments and refund transactions.'
      };
  }
}

/**
 * Returns canonical browser URL path for each of the 12 approved roles
 */
export function getDashboardPathForRole(role: UserRole | string | undefined | null): string {
  if (!role) return '/';
  const norm = normalizeUserRole(role);
  switch (norm) {
    case 'managing_director':
      return '/md/dashboard';
    case 'super_admin':
      return '/super-admin/dashboard';
    case 'divisional_admin':
      return '/divisional-admin/dashboard';
    case 'district_admin':
      return '/district-admin/dashboard';
    case 'upazila_admin':
      return '/upazila-admin/dashboard';
    case 'hr_officer':
      return '/hr/dashboard';
    case 'account_officer':
      return '/account-officer/dashboard';
    case 'customer_care':
      return '/customer-care/dashboard';
    case 'delivery_rider':
      return '/delivery-rider/dashboard';
    case 'seller':
      return '/seller/dashboard';
    case 'networker':
      return '/networker/dashboard';
    case 'customer':
    default:
      return '/';
  }
}

/**
 * Returns formatted visible display name strictly for the 12 approved roles
 */
export function getRoleVisibleName(role: UserRole | string | undefined | null, lang: 'bn' | 'en' = 'en'): string {
  if (!role) return lang === 'bn' ? 'কাস্টমার' : 'Customer';
  const norm = normalizeUserRole(role);
  switch (norm) {
    case 'managing_director':
      return lang === 'bn' ? 'ম্যানেজিং ডিরেক্টর (MD)' : 'Managing Director';
    case 'super_admin':
      return lang === 'bn' ? 'সুপার এডমিন' : 'Super Admin';
    case 'divisional_admin':
      return lang === 'bn' ? 'বিভাগীয় এডমিন' : 'Divisional Admin';
    case 'district_admin':
      return lang === 'bn' ? 'জেলা এডমিন' : 'District Admin';
    case 'upazila_admin':
      return lang === 'bn' ? 'উপজেলা এডমিন / অপারেশনাল অফিসার' : 'Upazila Admin / Operational Officer';
    case 'hr_officer':
      return lang === 'bn' ? 'এইচআর অফিসার' : 'HR Officer';
    case 'account_officer':
      return lang === 'bn' ? 'অ্যাকাউন্ট অফিসার' : 'Account Officer';
    case 'customer_care':
      return lang === 'bn' ? 'কাস্টমার কেয়ার অফিসার' : 'Customer Care Officer';
    case 'delivery_rider':
      return lang === 'bn' ? 'ডেলিভারি রাইডার' : 'Delivery Rider';
    case 'seller':
      return lang === 'bn' ? 'সেলার' : 'Seller';
    case 'networker':
      return lang === 'bn' ? 'নেটওয়ার্কার' : 'Networker';
    case 'customer':
    default:
      return lang === 'bn' ? 'কাস্টমার' : 'Customer';
  }
}

/**
 * Validates whether a user with given roles is authorized to access a target dashboard role.
 * Note: Super Admin cannot impersonate Managing Director without explicit MD role, and vice versa.
 */
export function isRoleAuthorized(
  userRoles: (UserRole | string)[] | undefined,
  targetRole: UserRole | string
): boolean {
  if (!targetRole) return false;
  const normTarget = normalizeUserRole(targetRole);
  if (normTarget === 'customer') return true;
  if (!userRoles || !Array.isArray(userRoles) || userRoles.length === 0) {
    return false;
  }

  const normalizedUserRoles = userRoles.map((r) => normalizeUserRole(r));
  if (normalizedUserRoles.includes(normTarget)) {
    return true;
  }

  return normalizedUserRoles.some((normRole) => {
    const allowed = ROLE_PERMISSIONS[normRole] || [];
    return allowed.includes(normTarget);
  });
}

/**
 * Returns all dashboard roles that a given user profile is permitted to view.
 */
export function getAllowedDashboardRoles(user: UserProfile | undefined | null): UserRole[] {
  if (!user || !user.roles || !Array.isArray(user.roles) || user.roles.length === 0) {
    return ['customer'];
  }

  const normalizedRoles = user.roles.map((r) => normalizeUserRole(r));
  const allowedSet = new Set<UserRole>();

  normalizedRoles.forEach((norm) => {
    allowedSet.add(norm);
    const allowed = ROLE_PERMISSIONS[norm] || ['customer'];
    allowed.forEach((r) => allowedSet.add(r));
  });

  return Array.from(allowedSet);
}

/**
 * Backend API & Context Operation Guard
 */
export function validateBackendRoleAccess(
  user: UserProfile | undefined | null,
  requiredRole: UserRole | string
): { authorized: boolean; errorCode?: number; message?: string } {
  if (!user) {
    return {
      authorized: false,
      errorCode: 401,
      message: '401 Unauthorized: User session is required.'
    };
  }

  const normReq = normalizeUserRole(requiredRole);
  const authorized = isRoleAuthorized(user.roles, normReq);
  if (!authorized) {
    return {
      authorized: false,
      errorCode: 403,
      message: `403 Forbidden: User role '${normalizeUserRole(user.primaryRole)}' is not authorized to access '${normReq}' resource.`
    };
  }

  return { authorized: true };
}

/**
 * Strict RBAC Rule: Only Super Admin can manage the complete Active User / ID Management list.
 */
export function canAccessActiveUserList(user: UserProfile | undefined | null): boolean {
  if (!user) return false;
  if (user.id === FIXED_SUPER_ADMIN_ID || user.permanentMemberId === FIXED_SUPER_ADMIN_ID) {
    return true;
  }
  if (normalizeUserRole(user.primaryRole) === 'super_admin') {
    return true;
  }
  return Array.isArray(user.roles) && user.roles.some((r) => normalizeUserRole(r) === 'super_admin');
}

/**
 * API & Context Level Enforcement Guard for Active User List.
 */
export function validateActiveUsersAccess(
  user: UserProfile | undefined | null
): { authorized: boolean; errorCode?: number; message?: string } {
  if (!user) {
    return {
      authorized: false,
      errorCode: 401,
      message: '401 Unauthorized: User session is required to access user records.'
    };
  }

  if (!canAccessActiveUserList(user)) {
    return {
      authorized: false,
      errorCode: 403,
      message: `403 Forbidden: User role '${normalizeUserRole(user.primaryRole)}' is NOT authorized to view the complete User ID Management list. Access restricted to Super Admin only.`
    };
  }

  return { authorized: true };
}

/**
 * Strict RBAC Rule: Only Super Admin can view, process, and manage Role Applications.
 */
export const PERMISSION_VIEW_ROLE_APPLICATIONS = 'SUPER_ADMIN_ONLY';

export function canAccessRoleApplications(user: UserProfile | undefined | null): boolean {
  return canAccessActiveUserList(user);
}

/**
 * API & Context Level Enforcement Guard for Role Applications.
 */
export function validateRoleApplicationsAccess(
  user: UserProfile | undefined | null
): { authorized: boolean; errorCode?: number; message?: string } {
  if (!user) {
    return {
      authorized: false,
      errorCode: 401,
      message: '401 Unauthorized: Super Admin session is required to access Role Applications.'
    };
  }

  if (!canAccessRoleApplications(user)) {
    return {
      authorized: false,
      errorCode: 403,
      message: `403 Forbidden: Access Denied. User role '${normalizeUserRole(user.primaryRole)}' is NOT authorized to access the Role Application Management module. All applications are restricted to Super Admin only (VIEW_ROLE_APPLICATIONS = SUPER_ADMIN_ONLY).`
    };
  }

  return { authorized: true };
}

// =========================================================================
// GRANULAR THREE-TIER PERMISSIONS (VIEW / MANAGE / APPROVE) & SAFEGUARDS
// =========================================================================

const DENY_ALL: ResourcePermissionFlags = { view: false, manage: false, approve: false };
const VIEW_ONLY: ResourcePermissionFlags = { view: true, manage: false, approve: false };
const VIEW_MANAGE: ResourcePermissionFlags = { view: true, manage: true, approve: false };
const VIEW_APPROVE: ResourcePermissionFlags = { view: true, manage: false, approve: true };
const FULL_ACCESS: ResourcePermissionFlags = { view: true, manage: true, approve: true };

/**
 * Default granular permission matrix for all 12 roles.
 * Enforces:
 * 1. Managing Director != Super Admin (MD holds executive oversight & strategic approvals;
 *    Super Admin holds technical/system config, user IDs, roles/permissions, & security governance).
 * 2. Audit logs are immutable (manage = false for every role).
 * 3. HR Officer is blocked from company financial ledger details & treasury adjustments.
 * 4. Customer Care is blocked from modifying financial ledgers & payouts.
 * 5. Regional admins are scoped via geographic territory checks and cannot alter system security/roles.
 */
export const DEFAULT_ROLE_PERMISSION_MATRIX: Record<
  UserRole,
  Partial<Record<GovernanceResourceKey, ResourcePermissionFlags>>
> = {
  managing_director: {
    department_overview: VIEW_APPROVE,
    executive_reports: VIEW_APPROVE,
    executive_approvals: VIEW_APPROVE,
    user_identity_management: VIEW_ONLY,
    role_permission_matrix: VIEW_ONLY,
    system_security_settings: VIEW_ONLY,
    territory_management: VIEW_APPROVE,
    marketing_campaigns: FULL_ACCESS,
    customer_network_ops: VIEW_APPROVE,
    seller_dealer_ops: VIEW_APPROVE,
    delivery_rider_ops: VIEW_APPROVE,
    finance_company_ledger: VIEW_APPROVE,
    finance_settlements_withdrawals: VIEW_APPROVE,
    finance_regional_summary: VIEW_APPROVE,
    hr_employees_attendance: VIEW_APPROVE,
    hr_payroll_management: VIEW_APPROVE,
    customer_care_tickets: VIEW_APPROVE,
    customer_care_disputes_refunds: VIEW_APPROVE,
    audit_logs: VIEW_ONLY
  },
  super_admin: {
    department_overview: VIEW_MANAGE,
    executive_reports: VIEW_ONLY,
    executive_approvals: VIEW_ONLY,
    user_identity_management: FULL_ACCESS,
    role_permission_matrix: FULL_ACCESS,
    system_security_settings: FULL_ACCESS,
    territory_management: FULL_ACCESS,
    marketing_campaigns: VIEW_MANAGE,
    customer_network_ops: FULL_ACCESS,
    seller_dealer_ops: FULL_ACCESS,
    delivery_rider_ops: FULL_ACCESS,
    finance_company_ledger: VIEW_ONLY,
    finance_settlements_withdrawals: VIEW_APPROVE,
    finance_regional_summary: VIEW_ONLY,
    hr_employees_attendance: VIEW_MANAGE,
    hr_payroll_management: VIEW_ONLY,
    customer_care_tickets: VIEW_MANAGE,
    customer_care_disputes_refunds: VIEW_MANAGE,
    audit_logs: VIEW_ONLY
  },
  divisional_admin: {
    department_overview: VIEW_ONLY,
    territory_management: VIEW_ONLY,
    marketing_campaigns: VIEW_MANAGE,
    customer_network_ops: VIEW_ONLY,
    seller_dealer_ops: VIEW_MANAGE,
    delivery_rider_ops: VIEW_MANAGE,
    finance_regional_summary: VIEW_ONLY,
    customer_care_tickets: VIEW_ONLY
  },
  district_admin: {
    department_overview: VIEW_ONLY,
    territory_management: VIEW_ONLY,
    marketing_campaigns: VIEW_MANAGE,
    customer_network_ops: VIEW_ONLY,
    seller_dealer_ops: VIEW_MANAGE,
    delivery_rider_ops: VIEW_MANAGE,
    finance_regional_summary: VIEW_ONLY,
    customer_care_tickets: VIEW_ONLY
  },
  upazila_admin: {
    department_overview: VIEW_ONLY,
    customer_network_ops: VIEW_ONLY,
    seller_dealer_ops: FULL_ACCESS,
    delivery_rider_ops: FULL_ACCESS,
    finance_regional_summary: VIEW_ONLY,
    customer_care_tickets: VIEW_MANAGE
  },
  hr_officer: {
    hr_employees_attendance: FULL_ACCESS,
    hr_payroll_management: VIEW_MANAGE,
    finance_company_ledger: DENY_ALL,
    finance_settlements_withdrawals: DENY_ALL,
    finance_regional_summary: DENY_ALL
  },
  account_officer: {
    finance_company_ledger: VIEW_MANAGE,
    finance_settlements_withdrawals: FULL_ACCESS,
    finance_regional_summary: FULL_ACCESS,
    hr_payroll_management: VIEW_APPROVE,
    customer_care_disputes_refunds: VIEW_APPROVE,
    audit_logs: VIEW_ONLY
  },
  customer_care: {
    customer_care_tickets: FULL_ACCESS,
    customer_care_disputes_refunds: VIEW_MANAGE,
    customer_network_ops: VIEW_ONLY,
    seller_dealer_ops: VIEW_ONLY,
    delivery_rider_ops: VIEW_ONLY,
    finance_company_ledger: DENY_ALL,
    finance_settlements_withdrawals: DENY_ALL
  },
  delivery_rider: {
    delivery_rider_ops: VIEW_MANAGE
  },
  seller: {
    seller_dealer_ops: VIEW_MANAGE
  },
  networker: {
    customer_network_ops: VIEW_ONLY
  },
  customer: {}
};

export function getRoleDefaultPermission(
  role: UserRole | string,
  resource: GovernanceResourceKey
): ResourcePermissionFlags {
  const norm = normalizeUserRole(role);
  const entry = DEFAULT_ROLE_PERMISSION_MATRIX[norm]?.[resource];
  return entry ? { ...entry } : { ...DENY_ALL };
}

/**
 * Evaluates a user's granular permission (`VIEW`, `MANAGE`, `APPROVE`) for a specific resource.
 * Combines default role permissions with optional explicit user overrides while enforcing
 * hard non-bypassable security invariants (e.g., HR blocked from full financial ledgers,
 * Customer Care blocked from financial ledger mutations, Audit logs immutable).
 */
export function hasResourcePermission(
  user: UserProfile | undefined | null,
  resource: GovernanceResourceKey,
  action: PermissionAction,
  overrides: GovernancePermissionOverride[] = []
): boolean {
  if (!user || user.accountStatus !== 'active') return false;

  // Hard invariant: Audit logs are immutable across ALL roles (including Super Admin & MD)
  if (resource === 'audit_logs' && action !== 'VIEW') {
    return false;
  }

  const userRoles = normalizeRoleList(user.roles, user.primaryRole);
  const actionKey: keyof ResourcePermissionFlags =
    action === 'VIEW' ? 'view' : action === 'MANAGE' ? 'manage' : 'approve';

  // Hard invariant: Customer Care cannot mutate or approve financial ledger/settlements
  if (
    (resource === 'finance_company_ledger' || resource === 'finance_settlements_withdrawals') &&
    action !== 'VIEW' &&
    userRoles.every((r) => r === 'customer_care' || r === 'customer' || r === 'hr_officer')
  ) {
    return false;
  }

  // Hard invariant: Pure HR Officers cannot view detailed company financial ledgers
  if (
    resource === 'finance_company_ledger' &&
    userRoles.every((r) => r === 'hr_officer' || r === 'customer')
  ) {
    return false;
  }

  const override = overrides.find((o) => o.userId === user.id && o.resource === resource) ||
    (Array.isArray(user.permissionOverrides)
      ? user.permissionOverrides.find((o) => o.resource === resource)
      : undefined);
  if (override) {
    return Boolean(override.flags[actionKey]);
  }

  // Hard guard for Delivery Admin (mapped to upazila_admin without inheriting unrelated upazila_admin permissions)
  if (isScopedDeliveryAdmin(user, overrides)) {
    const allowedFlag = DELIVERY_ADMIN_EXPLICIT_PERMISSIONS[resource];
    return allowedFlag ? Boolean(allowedFlag[actionKey]) : false;
  }

  return userRoles.some((r) => Boolean(getRoleDefaultPermission(r, resource)[actionKey]));
}

export function validateResourcePermission(
  user: UserProfile | undefined | null,
  resource: GovernanceResourceKey,
  action: PermissionAction,
  overrides: GovernancePermissionOverride[] = []
): { authorized: boolean; errorCode?: number; message?: string } {
  if (!user) {
    return {
      authorized: false,
      errorCode: 401,
      message: '401 Unauthorized: Valid authenticated session required.'
    };
  }
  if (!hasResourcePermission(user, resource, action, overrides)) {
    return {
      authorized: false,
      errorCode: 403,
      message: `403 Forbidden: Role '${normalizeUserRole(user.primaryRole)}' lacks '${action}' permission on '${resource}'.`
    };
  }
  return { authorized: true };
}

/**
 * Maker-checker safeguard: prevents a user from self-approving sensitive financial transactions.
 */
export function checkFinancialSelfApproval(
  createdByUserId: string | undefined | null,
  approverUserId: string | undefined | null
): { allowed: boolean; message?: string } {
  const creator = (createdByUserId || '').trim().toLowerCase();
  const approver = (approverUserId || '').trim().toLowerCase();
  if (!approver) {
    return { allowed: false, message: 'Approver user ID is required.' };
  }
  if (creator && creator === approver) {
    return {
      allowed: false,
      message: '403 Policy Violation: Self-approval of financial transactions is strictly prohibited (maker-checker separation).'
    };
  }
  return { allowed: true };
}

export function canAccessExecutiveOverview(user: UserProfile | undefined | null): boolean {
  if (!user) return false;
  const roles = normalizeRoleList(user.roles, user.primaryRole);
  return roles.includes('managing_director') || roles.includes('super_admin');
}

// =========================================================================
// 7-ROLE APPLICATION CONFIGS & DELIVERY ADMIN STRICT PERMISSION ISOLATION
// =========================================================================

export interface ApplicationRoleConfig {
  roleType: ApplicationRoleType;
  approvedRole: ApprovedRole;
  departmentCode: DepartmentCode;
  idPrefix: string;
  prefix: string;
  trackingPrefix: string;
  appliedPosition: string;
  appliedPositionEn: string;
  appliedPositionBn: string;
  labelEn: string;
  labelBn: string;
  territoryScope: 'none' | 'division' | 'district' | 'upazila_zone' | 'rider_area';
  requiresDivision: boolean;
  requiresDistrict: boolean;
  requiresUpazila: boolean;
  requiresUpazilaOrZone: boolean;
  strictSingleActiveQuota: 'none' | 'district' | 'upazila' | 'delivery_zone';
}

export const APPLICATION_ROLE_TYPES: readonly ApplicationRoleType[] = [
  'delivery_rider',
  'divisional_admin',
  'district_admin',
  'upazila_admin',
  'delivery_admin',
  'hr',
  'accounting'
] as const;

export const APPLICATION_ROLE_CONFIGS: Record<ApplicationRoleType, ApplicationRoleConfig> = {
  delivery_rider: {
    roleType: 'delivery_rider',
    approvedRole: 'delivery_rider',
    departmentCode: 'delivery_rider',
    idPrefix: 'AponR-',
    prefix: 'AponR-',
    trackingPrefix: 'RDR',
    appliedPosition: 'Delivery Rider',
    appliedPositionEn: 'Delivery Rider',
    appliedPositionBn: 'ডেলিভারি রাইডার',
    labelEn: 'Delivery Rider',
    labelBn: 'ডেলিভারি রাইডার',
    territoryScope: 'rider_area',
    requiresDivision: true,
    requiresDistrict: true,
    requiresUpazila: true,
    requiresUpazilaOrZone: true,
    strictSingleActiveQuota: 'none'
  },
  divisional_admin: {
    roleType: 'divisional_admin',
    approvedRole: 'divisional_admin',
    departmentCode: 'admin_marketing',
    idPrefix: 'AponDA-',
    prefix: 'AponDA-',
    trackingPrefix: 'DIV',
    appliedPosition: 'Divisional Admin',
    appliedPositionEn: 'Divisional Admin',
    appliedPositionBn: 'বিভাগীয় এডমিন',
    labelEn: 'Divisional Admin',
    labelBn: 'বিভাগীয় অ্যাডমিন',
    territoryScope: 'division',
    requiresDivision: true,
    requiresDistrict: false,
    requiresUpazila: false,
    requiresUpazilaOrZone: false,
    strictSingleActiveQuota: 'none'
  },
  district_admin: {
    roleType: 'district_admin',
    approvedRole: 'district_admin',
    departmentCode: 'admin_marketing',
    idPrefix: 'AponDTA-',
    prefix: 'AponDTA-',
    trackingPrefix: 'DST',
    appliedPosition: 'District Admin',
    appliedPositionEn: 'District Admin',
    appliedPositionBn: 'জেলা এডমিন',
    labelEn: 'District Admin',
    labelBn: 'জেলা অ্যাডমিন',
    territoryScope: 'district',
    requiresDivision: true,
    requiresDistrict: true,
    requiresUpazila: false,
    requiresUpazilaOrZone: false,
    strictSingleActiveQuota: 'district'
  },
  upazila_admin: {
    roleType: 'upazila_admin',
    approvedRole: 'upazila_admin',
    departmentCode: 'admin_marketing',
    idPrefix: 'AponOO-',
    prefix: 'AponOO-',
    trackingPrefix: 'UPZ',
    appliedPosition: 'Upazila Admin / Operational Officer',
    appliedPositionEn: 'Upazila Admin / Operational Officer',
    appliedPositionBn: 'উপজেলা এডমিন / অপারেশনাল অফিসার',
    labelEn: 'Upazila Admin / Operational Officer',
    labelBn: 'উপজেলা অ্যাডমিন / অফিসার',
    territoryScope: 'upazila_zone',
    requiresDivision: true,
    requiresDistrict: true,
    requiresUpazila: true,
    requiresUpazilaOrZone: true,
    strictSingleActiveQuota: 'upazila'
  },
  delivery_admin: {
    roleType: 'delivery_admin',
    approvedRole: 'upazila_admin',
    departmentCode: 'delivery_rider',
    idPrefix: 'AponOO-',
    prefix: 'AponOO-',
    trackingPrefix: 'DEL',
    appliedPosition: 'Delivery Admin',
    appliedPositionEn: 'Delivery Admin',
    appliedPositionBn: 'ডেলিভারি এডমিন',
    labelEn: 'Delivery Admin',
    labelBn: 'ডেলিভারি অ্যাডমিন',
    territoryScope: 'upazila_zone',
    requiresDivision: true,
    requiresDistrict: true,
    requiresUpazila: true,
    requiresUpazilaOrZone: true,
    strictSingleActiveQuota: 'delivery_zone'
  },
  hr: {
    roleType: 'hr',
    approvedRole: 'hr_officer',
    departmentCode: 'hr',
    idPrefix: 'AponHR-',
    prefix: 'AponHR-',
    trackingPrefix: 'HR',
    appliedPosition: 'HR Officer',
    appliedPositionEn: 'HR Officer',
    appliedPositionBn: 'এইচআর অফিসার',
    labelEn: 'HR Officer',
    labelBn: 'এইচআর (HR) অফিসার',
    territoryScope: 'none',
    requiresDivision: false,
    requiresDistrict: false,
    requiresUpazila: false,
    requiresUpazilaOrZone: false,
    strictSingleActiveQuota: 'none'
  },
  accounting: {
    roleType: 'accounting',
    approvedRole: 'account_officer',
    departmentCode: 'accounts_finance',
    idPrefix: 'AponAO-',
    prefix: 'AponAO-',
    trackingPrefix: 'ACC',
    appliedPosition: 'Account Officer',
    appliedPositionEn: 'Account Officer',
    appliedPositionBn: 'অ্যাকাউন্ট অফিসার',
    labelEn: 'Account Officer',
    labelBn: 'অ্যাকাউন্টিং ও ফিন্যান্স অফিসার',
    territoryScope: 'none',
    requiresDivision: false,
    requiresDistrict: false,
    requiresUpazila: false,
    requiresUpazilaOrZone: false,
    strictSingleActiveQuota: 'none'
  }
};

export function normalizeApplicationRoleType(raw: unknown): ApplicationRoleType | null {
  if (!raw) return null;
  const clean = String(raw).toLowerCase().trim();
  switch (clean) {
    case 'delivery_rider':
    case 'delivery-rider':
    case 'delivery rider':
    case 'delivery_man':
    case 'delivery man':
    case 'rider':
      return 'delivery_rider';
    case 'divisional_admin':
    case 'divisional-admin':
    case 'divisional admin':
    case 'division_admin':
      return 'divisional_admin';
    case 'district_admin':
    case 'district-admin':
    case 'district admin':
    case 'admin':
      return 'district_admin';
    case 'upazila_admin':
    case 'upazila-admin':
    case 'upazila admin':
    case 'operational_officer':
    case 'operations_officer':
    case 'operation_officer':
    case 'upazila admin / operational officer':
      return 'upazila_admin';
    case 'delivery_admin':
    case 'delivery-admin':
    case 'delivery admin':
      return 'delivery_admin';
    case 'hr':
    case 'hr_officer':
    case 'hr-officer':
    case 'hr officer':
    case 'human_resources':
      return 'hr';
    case 'accounting':
    case 'account_officer':
    case 'account-officer':
    case 'account officer':
    case 'accounts':
    case 'finance':
    case 'finance_officer':
      return 'accounting';
    default:
      return null;
  }
}

/**
 * Explicit Delivery Admin permission map (mapped to upazila_admin WITHOUT inheriting unrelated permissions).
 * Grants ONLY delivery_rider_ops; explicitly denies department_overview, customer_network_ops,
 * seller_dealer_ops, finance_regional_summary, and customer_care_tickets.
 */
export const DELIVERY_ADMIN_EXPLICIT_PERMISSIONS: Partial<
  Record<GovernanceResourceKey, ResourcePermissionFlags>
> = {
  delivery_rider_ops: { ...FULL_ACCESS },
  department_overview: { ...DENY_ALL },
  customer_network_ops: { ...DENY_ALL },
  seller_dealer_ops: { ...DENY_ALL },
  finance_regional_summary: { ...DENY_ALL },
  customer_care_tickets: { ...DENY_ALL },
  executive_reports: { ...DENY_ALL },
  executive_approvals: { ...DENY_ALL },
  user_identity_management: { ...DENY_ALL },
  role_permission_matrix: { ...DENY_ALL },
  system_security_settings: { ...DENY_ALL },
  territory_management: { ...DENY_ALL },
  marketing_campaigns: { ...DENY_ALL },
  finance_company_ledger: { ...DENY_ALL },
  finance_settlements_withdrawals: { ...DENY_ALL },
  hr_employees_attendance: { ...DENY_ALL },
  hr_payroll_management: { ...DENY_ALL },
  customer_care_disputes_refunds: { ...DENY_ALL },
  audit_logs: { ...DENY_ALL }
};

export function isScopedDeliveryAdmin(
  user: UserProfile | undefined | null,
  overrides: GovernancePermissionOverride[] = []
): boolean {
  if (!user) return false;
  const roles = normalizeRoleList(user.roles, user.primaryRole);
  if (
    roles.includes('super_admin') ||
    roles.includes('managing_director') ||
    roles.includes('divisional_admin') ||
    roles.includes('district_admin')
  ) {
    return false;
  }
  if (!roles.includes('upazila_admin')) {
    return false;
  }
  if (user.departmentCode === 'delivery_rider') return true;
  const designation = String(user.operationalDesignation || user.appliedPosition || '')
    .trim()
    .toLowerCase();
  if (designation === 'delivery admin' || designation === 'delivery_admin') return true;

  const combinedOverrides = [
    ...(Array.isArray(user.permissionOverrides) ? user.permissionOverrides : []),
    ...overrides.filter((o) => o.userId === user.id)
  ];
  const sellerOverride = combinedOverrides.find((o) => o.resource === 'seller_dealer_ops');
  const networkOverride = combinedOverrides.find((o) => o.resource === 'customer_network_ops');
  const deliveryOverride = combinedOverrides.find((o) => o.resource === 'delivery_rider_ops');
  return Boolean(
    sellerOverride &&
      !sellerOverride.flags.view &&
      networkOverride &&
      !networkOverride.flags.view &&
      deliveryOverride?.flags.manage
  );
}


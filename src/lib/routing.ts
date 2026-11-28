/**
 * Pure URL & Session Role Routing Helpers for Apon Bazar
 * Keeps Managing Director, Super Admin, Administrative Staff, Operational Portals,
 * and Customer Storefront routing strictly deterministic and unit-testable.
 */

import {
  getDashboardPathForRole,
  isImmutableSuperAdmin,
  isRoleAuthorized,
  normalizeUserRole,
  resolveUserHighestRole
} from './rbac';
import type { ApprovedRole, UserProfile, UserRole } from '../types';

export type PublicRouteKey = 'customer_registration' | 'order_tracking' | 'about' | 'support';

export const FOOTER_CUSTOMER_SERVICE_ROUTES = {
  customerDashboard: '/customer/dashboard',
  networkTree: '/networker/dashboard',
  customerRegistration: '/register',
  orderTracking: '/order-tracking',
  about: '/about',
  support: '/support'
} as const;

export function getPublicRouteFromPathname(pathname: string): PublicRouteKey | null {
  if (!pathname) return null;
  const cleanPath = pathname.toLowerCase().replace(/\/+$/, '') || '/';

  if (cleanPath === '/register' || cleanPath.startsWith('/register/')) {
    return 'customer_registration';
  }
  if (cleanPath === '/order-tracking' || cleanPath === '/track-order') {
    return 'order_tracking';
  }
  if (cleanPath === '/about' || cleanPath === '/about-apon-bazar') {
    return 'about';
  }
  if (cleanPath === '/support' || cleanPath === '/help' || cleanPath === '/help-support') {
    return 'support';
  }
  return null;
}

export function isCustomerDashboardPathname(pathname: string): boolean {
  if (!pathname) return false;
  const cleanPath = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  return (
    cleanPath === '/customer' ||
    cleanPath === '/customer/dashboard' ||
    cleanPath === '/account' ||
    cleanPath === '/account/dashboard'
  );
}

export function navigateToAppRoute(to: string): void {
  if (typeof window === 'undefined') return;
  const target = to || '/';
  if (window.location.pathname + window.location.search !== target) {
    window.history.pushState({}, '', target);
  }
  window.dispatchEvent(new Event('popstate'));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * Resolves a browser URL pathname cleanly to one of the 12 approved roles, or null when on storefront/home/unknown path.
 */
export function getRoleFromPathname(pathname: string): ApprovedRole | null {
  if (!pathname) return null;
  const cleanPath = pathname.toLowerCase().replace(/\/+$/, '');

  // Managing Director paths (strictly independent from Super Admin)
  if (
    cleanPath === '/md' ||
    cleanPath === '/md/dashboard' ||
    cleanPath === '/managing-director' ||
    cleanPath === '/managing-director/dashboard' ||
    cleanPath === '/managing_director' ||
    cleanPath === '/managing_director/dashboard'
  ) {
    return 'managing_director';
  }

  // Super Admin paths (including legacy founder alias)
  if (
    cleanPath === '/super-admin' ||
    cleanPath === '/super-admin/dashboard' ||
    cleanPath === '/super_admin' ||
    cleanPath === '/super_admin/dashboard' ||
    cleanPath === '/superadmin' ||
    cleanPath === '/superadmin/dashboard' ||
    cleanPath === '/founder' ||
    cleanPath === '/founder/dashboard' ||
    cleanPath === '/founder-dashboard'
  ) {
    return 'super_admin';
  }

  // Divisional Admin paths
  if (
    cleanPath === '/divisional-admin' ||
    cleanPath === '/divisional-admin/dashboard' ||
    cleanPath === '/divisional_admin' ||
    cleanPath === '/divisional_admin/dashboard'
  ) {
    return 'divisional_admin';
  }

  // District Admin paths (including legacy admin alias)
  if (
    cleanPath === '/district-admin' ||
    cleanPath === '/district-admin/dashboard' ||
    cleanPath === '/district_admin' ||
    cleanPath === '/district_admin/dashboard' ||
    cleanPath === '/admin' ||
    cleanPath === '/admin/dashboard'
  ) {
    return 'district_admin';
  }

  // Upazila Admin / Operational Officer paths
  if (
    cleanPath === '/upazila-admin' ||
    cleanPath === '/upazila-admin/dashboard' ||
    cleanPath === '/upazila_admin' ||
    cleanPath === '/upazila_admin/dashboard' ||
    cleanPath === '/operations' ||
    cleanPath === '/operations/dashboard' ||
    cleanPath === '/operations-partner' ||
    cleanPath === '/operations-partner/dashboard' ||
    cleanPath === '/operations_partner' ||
    cleanPath === '/operations_partner/dashboard' ||
    cleanPath === '/operations-officer' ||
    cleanPath === '/operations-officer/dashboard' ||
    cleanPath === '/partner' ||
    cleanPath === '/partner/dashboard'
  ) {
    return 'upazila_admin';
  }

  // HR Officer paths
  if (
    cleanPath === '/hr' ||
    cleanPath === '/hr/dashboard' ||
    cleanPath === '/hr-officer' ||
    cleanPath === '/hr-officer/dashboard' ||
    cleanPath === '/hr_officer' ||
    cleanPath === '/hr_officer/dashboard'
  ) {
    return 'hr_officer';
  }

  // Account Officer paths (including legacy finance/accounts aliases)
  if (
    cleanPath === '/account-officer' ||
    cleanPath === '/account-officer/dashboard' ||
    cleanPath === '/account_officer' ||
    cleanPath === '/account_officer/dashboard' ||
    cleanPath === '/finance' ||
    cleanPath === '/finance/dashboard' ||
    cleanPath === '/finance-dashboard' ||
    cleanPath === '/accounts' ||
    cleanPath === '/accounts/dashboard'
  ) {
    return 'account_officer';
  }

  // Customer Care Officer paths
  if (
    cleanPath === '/customer-care' ||
    cleanPath === '/customer-care/dashboard' ||
    cleanPath === '/customer_care' ||
    cleanPath === '/customer_care/dashboard'
  ) {
    return 'customer_care';
  }

  // Delivery Rider paths
  if (
    cleanPath === '/delivery' ||
    cleanPath === '/delivery/dashboard' ||
    cleanPath === '/delivery-man' ||
    cleanPath === '/delivery-man/dashboard' ||
    cleanPath === '/delivery_man' ||
    cleanPath === '/delivery_man/dashboard' ||
    cleanPath === '/delivery-rider' ||
    cleanPath === '/delivery-rider/dashboard' ||
    cleanPath === '/delivery_rider' ||
    cleanPath === '/delivery_rider/dashboard' ||
    cleanPath === '/rider' ||
    cleanPath === '/rider/dashboard'
  ) {
    return 'delivery_rider';
  }

  // Seller paths (including legacy dealer/vendor/shop aliases)
  if (
    cleanPath === '/seller' ||
    cleanPath === '/seller/dashboard' ||
    cleanPath === '/dealer' ||
    cleanPath === '/dealer/dashboard' ||
    cleanPath === '/vendor' ||
    cleanPath === '/vendor/dashboard' ||
    cleanPath === '/shop' ||
    cleanPath === '/shop/dashboard'
  ) {
    return 'seller';
  }

  // Networker paths
  if (
    cleanPath === '/networker' ||
    cleanPath === '/networker/dashboard' ||
    cleanPath === '/network' ||
    cleanPath === '/network/dashboard' ||
    cleanPath === '/network-member' ||
    cleanPath === '/network-member/dashboard' ||
    cleanPath === '/network_member' ||
    cleanPath === '/network_member/dashboard'
  ) {
    return 'networker';
  }

  // Customer paths
  if (
    cleanPath === '/customer' ||
    cleanPath === '/customer/dashboard' ||
    cleanPath === '/account' ||
    cleanPath === '/account/dashboard'
  ) {
    return 'customer';
  }

  return null;
}

/**
 * Resolves the authoritative initial/refreshed activeRole for a logged-in user.
 * Guarantees that non-customer administrative roles (especially `managing_director` and `super_admin`)
 * are NOT misrouted to Customer Dashboard on login or refresh when no explicit `/customer` path is requested.
 */
export function resolveSessionActiveRole(params: {
  user: UserProfile | null | undefined;
  isLoggedIn: boolean;
  storedActiveRole?: string | null;
  pathname?: string;
}): ApprovedRole {
  const { user, isLoggedIn, storedActiveRole, pathname = '/' } = params;
  if (!isLoggedIn || !user) return 'customer';

  const cleanPath = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const pathRole = getRoleFromPathname(cleanPath);
  const highestRole = resolveUserHighestRole(user.roles, user.primaryRole, user.id);

  // If URL points explicitly to a role path that the user is authorized for, honor it
  if (pathRole) {
    if (pathRole === 'customer') return 'customer';
    if (isRoleAuthorized(user.roles, pathRole)) {
      return pathRole;
    }
    return highestRole;
  }

  // Generic `/dashboard` always resolves to highest authoritative role
  if (cleanPath === '/dashboard') {
    return highestRole;
  }

  const normStored = storedActiveRole ? normalizeUserRole(storedActiveRole) : null;

  // Managing Director must NEVER default to Customer Dashboard on '/' or '/dashboard' or stale stored 'customer'
  if (highestRole === 'managing_director') {
    if (normStored && normStored !== 'customer' && isRoleAuthorized(user.roles, normStored)) {
      return normStored;
    }
    return 'managing_director';
  }

  // On root `/`, preserve explicit storefront view only if the user is legitimately browsing storefront (`customer`)
  // UNLESS the user's primary authority is Super Admin without an explicit customer choice,
  // or if storedActiveRole was stale/unauthorized.
  if (isImmutableSuperAdmin(user.id)) {
    if (normStored && normStored !== 'customer' && isRoleAuthorized(user.roles, normStored)) {
      return normStored;
    }
    if (!normStored || normStored === 'customer') {
      return cleanPath === '/' && normStored === 'customer' ? 'customer' : 'super_admin';
    }
    return 'super_admin';
  }

  if (normStored && isRoleAuthorized(user.roles, normStored)) {
    return normStored;
  }

  return highestRole;
}

/**
 * Determines whether a user whose stored role was synced from the backend needs their
 * active dashboard role corrected immediately (e.g., cached localStorage had stale 'customer',
 * or session landed on `/` or `/dashboard` without an explicit `/customer` path).
 */
export function reconcileRoleAfterProfileSync(params: {
  user: UserProfile | null | undefined;
  currentActiveRole: UserRole;
  pathname?: string;
}): { nextRole: ApprovedRole; targetPath: string | null } {
  const { user, currentActiveRole, pathname = '/' } = params;
  if (!user) return { nextRole: 'customer', targetPath: null };

  const cleanPath = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const pathRole = getRoleFromPathname(cleanPath);
  const highestRole = resolveUserHighestRole(user.roles, user.primaryRole, user.id);
  const normCurrent = normalizeUserRole(currentActiveRole);

  // If user is on an explicit dashboard URL for another role they are NOT authorized for, snap back
  if (pathRole && pathRole !== 'customer' && !isRoleAuthorized(user.roles, pathRole)) {
    return {
      nextRole: highestRole,
      targetPath: getDashboardPathForRole(highestRole)
    };
  }

  // Managing Director must ALWAYS render Managing Director Dashboard when on /, /dashboard, or /md*
  if (highestRole === 'managing_director' && pathRole !== 'customer') {
    const needsMdUrl = cleanPath === '/' || cleanPath === '/dashboard';
    return {
      nextRole: normCurrent === 'customer' ? 'managing_director' : normalizeUserRole(normCurrent),
      targetPath: needsMdUrl ? getDashboardPathForRole('managing_director') : null
    };
  }

  if (!isRoleAuthorized(user.roles, normCurrent)) {
    return {
      nextRole: highestRole,
      targetPath: getDashboardPathForRole(highestRole)
    };
  }

  return { nextRole: normalizeUserRole(normCurrent), targetPath: null };
}

/**
 * Strictly distinguishes Managing Director & Admin/Staff dashboard views from Customer Storefront view.
 */
export function isStorefrontActiveView(isLoggedIn: boolean, activeRole: UserRole | string): boolean {
  if (!isLoggedIn) return true;
  return normalizeUserRole(activeRole) === 'customer';
}

/**
 * Administrative & executive roles that must NEVER see Customer Affiliate / Binary MLM activation panels
 * in their executive DashboardHeader unless explicitly viewing Customer / Networker dashboards.
 */
export function shouldHideNetworkMetricsInDashboardHeader(
  activeRole: UserRole | string,
  hideNetworkMetricsProp?: boolean
): boolean {
  if (hideNetworkMetricsProp) return true;
  const norm = normalizeUserRole(activeRole);
  return (
    norm === 'managing_director' ||
    norm === 'divisional_admin' ||
    norm === 'district_admin' ||
    norm === 'upazila_admin' ||
    norm === 'hr_officer' ||
    norm === 'account_officer' ||
    norm === 'customer_care'
  );
}

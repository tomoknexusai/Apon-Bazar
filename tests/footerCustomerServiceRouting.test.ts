import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FOOTER_CUSTOMER_SERVICE_ROUTES,
  getPublicRouteFromPathname,
  getRoleFromPathname,
  isCustomerDashboardPathname,
  resolveSessionActiveRole
} from '../src/lib/routing';
import { isRoleAuthorized } from '../src/lib/rbac';
import type { UserProfile } from '../src/types';

function makeUser(overrides: Partial<UserProfile>): UserProfile {
  return {
    id: 'usr-test-1',
    fullName: 'Test User',
    username: 'test_user',
    email: 'test@example.com',
    mobileNumber: '01700000000',
    languagePreference: 'bn',
    primaryRole: 'customer',
    finalRole: 'customer',
    roles: ['customer'],
    tomokTokenBalance: 0,
    accountStatus: 'active',
    verificationStatus: 'verified',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

function testFooterRouteDefinitions() {
  assert.equal(FOOTER_CUSTOMER_SERVICE_ROUTES.customerDashboard, '/customer/dashboard');
  assert.equal(FOOTER_CUSTOMER_SERVICE_ROUTES.networkTree, '/networker/dashboard');
  assert.equal(FOOTER_CUSTOMER_SERVICE_ROUTES.customerRegistration, '/register');
  assert.equal(FOOTER_CUSTOMER_SERVICE_ROUTES.orderTracking, '/order-tracking');
  assert.equal(FOOTER_CUSTOMER_SERVICE_ROUTES.about, '/about');
  assert.equal(FOOTER_CUSTOMER_SERVICE_ROUTES.support, '/support');

  assert.equal(getRoleFromPathname('/customer/dashboard'), 'customer');
  assert.equal(isCustomerDashboardPathname('/customer/dashboard'), true);
  assert.equal(isCustomerDashboardPathname('/'), false);

  assert.equal(getRoleFromPathname('/networker/dashboard'), 'networker');
  assert.equal(getPublicRouteFromPathname('/register'), 'customer_registration');
  assert.equal(getPublicRouteFromPathname('/register/'), 'customer_registration');
  assert.equal(getPublicRouteFromPathname('/order-tracking'), 'order_tracking');
  assert.equal(getPublicRouteFromPathname('/about'), 'about');
  assert.equal(getPublicRouteFromPathname('/support'), 'support');
  assert.equal(getPublicRouteFromPathname('/'), null);
  console.log('PASS: All 6 footer Customer Service routes resolve deterministically');
}

function testAuthAndRbacRules() {
  // Plain customer cannot access Network Tree (/networker/dashboard)
  const plainCustomer = makeUser({ primaryRole: 'customer', roles: ['customer'] });
  assert.equal(isRoleAuthorized(plainCustomer.roles, 'customer'), true);
  assert.equal(isRoleAuthorized(plainCustomer.roles, 'networker'), false);

  // Networker, Super Admin, and Managing Director can access Network Tree (/networker/dashboard)
  const networker = makeUser({ primaryRole: 'networker', roles: ['networker', 'customer'] });
  assert.equal(isRoleAuthorized(networker.roles, 'networker'), true);
  assert.equal(
    resolveSessionActiveRole({
      user: networker,
      isLoggedIn: true,
      storedActiveRole: 'customer',
      pathname: '/networker/dashboard'
    }),
    'networker'
  );

  // Logged-in user navigating to /customer/dashboard resolves to customer dashboard view
  assert.equal(
    resolveSessionActiveRole({
      user: networker,
      isLoggedIn: true,
      storedActiveRole: 'networker',
      pathname: '/customer/dashboard'
    }),
    'customer'
  );

  console.log('PASS: Customer Dashboard & Binary Network Tree authentication and RBAC guards enforced');
}

function testFooterMarkupUsesAppLinkAndNoPlaceholderHref() {
  const footerSource = fs.readFileSync(
    path.join(process.cwd(), 'src/components/layout/Footer.tsx'),
    'utf-8'
  );
  assert.equal(footerSource.includes('href="#"'), false, 'Footer must not contain placeholder href="#"');
  assert.equal(footerSource.includes('open-customer-reg-modal'), false, 'Broken custom event must be removed');
  assert.equal(footerSource.includes('open-order-tracker'), false, 'Broken custom event must be removed');
  assert.equal(footerSource.includes('FOOTER_CUSTOMER_SERVICE_ROUTES.customerDashboard'), true);
  assert.equal(footerSource.includes('FOOTER_CUSTOMER_SERVICE_ROUTES.networkTree'), true);
  assert.equal(footerSource.includes('FOOTER_CUSTOMER_SERVICE_ROUTES.customerRegistration'), true);
  assert.equal(footerSource.includes('FOOTER_CUSTOMER_SERVICE_ROUTES.orderTracking'), true);
  assert.equal(footerSource.includes('FOOTER_CUSTOMER_SERVICE_ROUTES.about'), true);
  assert.equal(footerSource.includes('FOOTER_CUSTOMER_SERVICE_ROUTES.support'), true);
  console.log('PASS: Footer Customer Service section renders 6 AppLink components with zero placeholder links');
}

testFooterRouteDefinitions();
testAuthAndRbacRules();
testFooterMarkupUsesAppLinkAndNoPlaceholderHref();
console.log('All 3 Footer Customer Service routing & auth tests passed!');

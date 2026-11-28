import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  APPROVED_ROLES,
  FIXED_SUPER_ADMIN_ID,
  canAccessActiveUserList,
  canAccessExecutiveOverview,
  getDashboardPathForRole,
  hasResourcePermission,
  isImmutableSuperAdmin,
  isRoleAuthorized,
  normalizeUserRole,
  resolveUserHighestRole,
  validateActiveUsersAccess,
  validateBackendRoleAccess,
  validateResourcePermission
} from '../src/lib/rbac';
import {
  getRoleFromPathname,
  isStorefrontActiveView,
  reconcileRoleAfterProfileSync,
  resolveSessionActiveRole,
  shouldHideNetworkMetricsInDashboardHeader
} from '../src/lib/routing';
import { SEVEN_DEPARTMENTS } from '../src/lib/departments';
import { createDepartmentGovernanceStore } from '../src/server/departmentGovernanceStore';
import { createGeneralUsersProfileStore } from '../src/server/generalUsersProfileStore';
import { createCompanyAccountsAuthStore } from '../src/server/companyAccountsAuthStore';
import type { ApprovedRole, UserProfile } from '../src/types';

function makeUser(role: ApprovedRole, overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: `usr-${role}-test`,
    email: `${role}@aponbazar.test`,
    fullName: `Test ${role}`,
    mobileNumber: '01711000111',
    languagePreference: 'bn',
    accountStatus: 'active',
    verificationStatus: 'verified',
    tomokTokenBalance: 0,
    roles: [role],
    primaryRole: role,
    finalRole: role,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

async function runTests() {
  let passed = 0;
  const tempDirs: string[] = [];

  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  try {
    // 1. MD Login & Route Mapping
    await test('Routes Managing Director login and canonical URLs to Managing Director Dashboard (never Customer Dashboard)', () => {
      const mdUser = makeUser('managing_director', {
        id: 'usr-md-mirza',
        fullName: 'Mirza Khatib',
        roles: ['managing_director']
      });

      const resolvedRole = resolveUserHighestRole(mdUser.roles, mdUser.primaryRole, mdUser.id);
      assert.equal(resolvedRole, 'managing_director');
      assert.equal(getDashboardPathForRole(resolvedRole), '/md/dashboard');

      for (const mdPath of [
        '/md',
        '/md/dashboard',
        '/managing-director',
        '/managing-director/dashboard',
        '/managing_director',
        '/managing_director/dashboard'
      ]) {
        assert.equal(getRoleFromPathname(mdPath), 'managing_director', `Path ${mdPath} must resolve to managing_director`);
      }

      // MD is NOT storefront/customer view
      assert.equal(isStorefrontActiveView(true, 'managing_director'), false);
    });

    // 2. Refresh & Stale Storage Recovery
    await test('Preserves Managing Director role across page refresh and recovers from stale customer role in storage', () => {
      const mdUser = makeUser('managing_director', {
        id: 'usr-md-refresh',
        fullName: 'Mirza Khatib',
        roles: ['managing_director', 'customer']
      });

      // Refresh on /md/dashboard
      assert.equal(
        resolveSessionActiveRole({
          user: mdUser,
          isLoggedIn: true,
          storedActiveRole: 'managing_director',
          pathname: '/md/dashboard'
        }),
        'managing_director'
      );

      // Refresh when localStorage had stale 'customer' on '/', '/dashboard', or '/md/dashboard'
      for (const pathInput of ['/', '/dashboard', '/md/dashboard']) {
        assert.equal(
          resolveSessionActiveRole({
            user: mdUser,
            isLoggedIn: true,
            storedActiveRole: 'customer',
            pathname: pathInput
          }),
          'managing_director',
          `MD must never stay on Customer Dashboard when refreshing '${pathInput}'`
        );

        const reconciled = reconcileRoleAfterProfileSync({
          user: mdUser,
          currentActiveRole: 'customer',
          pathname: pathInput
        });
        assert.equal(reconciled.nextRole, 'managing_director');
        if (pathInput === '/' || pathInput === '/dashboard') {
          assert.equal(reconciled.targetPath, '/md/dashboard');
        }
      }
    });

    // 3. Unauthorized Role & Unauthenticated Rejection on MD Executive Resources
    await test('Rejects unauthorized roles and unauthenticated callers from MD executive endpoints and permissions', async () => {
      const unauthOverview = validateResourcePermission(null, 'executive_reports', 'VIEW');
      assert.equal(unauthOverview.authorized, false);
      assert.equal(unauthOverview.errorCode, 401);

      const unauthApproval = validateResourcePermission(null, 'executive_approvals', 'APPROVE');
      assert.equal(unauthApproval.authorized, false);
      assert.equal(unauthApproval.errorCode, 401);

      for (const nonExecRole of [
        'customer',
        'networker',
        'seller',
        'delivery_rider',
        'hr_officer',
        'account_officer',
        'customer_care',
        'upazila_admin',
        'district_admin',
        'divisional_admin'
      ] as ApprovedRole[]) {
        const u = makeUser(nonExecRole);
        assert.equal(canAccessExecutiveOverview(u), false);
        const viewCheck = validateResourcePermission(u, 'executive_reports', 'VIEW');
        assert.equal(viewCheck.authorized, false);
        assert.equal(viewCheck.errorCode, 403);

        const approveCheck = validateResourcePermission(u, 'executive_approvals', 'APPROVE');
        assert.equal(approveCheck.authorized, false);
        assert.equal(approveCheck.errorCode, 403);
      }

      const mdUser = makeUser('managing_director');
      assert.equal(canAccessExecutiveOverview(mdUser), true);
      assert.equal(hasResourcePermission(mdUser, 'executive_reports', 'VIEW'), true);
      assert.equal(hasResourcePermission(mdUser, 'executive_approvals', 'APPROVE'), true);
    });

    // 4. All 12 Approved Roles Path & RBAC Round-Trip (Customer/Networker preserved)
    await test('Preserves Customer & Networker routing and verifies all 12 roles resolve deterministically', () => {
      const customerUser = makeUser('customer');
      assert.equal(resolveSessionActiveRole({ user: customerUser, isLoggedIn: true, pathname: '/' }), 'customer');
      assert.equal(isStorefrontActiveView(true, 'customer'), true);
      assert.equal(shouldHideNetworkMetricsInDashboardHeader('customer'), false);

      const networkerUser = makeUser('networker', { roles: ['networker', 'customer'] });
      assert.equal(
        resolveSessionActiveRole({ user: networkerUser, isLoggedIn: true, pathname: '/networker/dashboard' }),
        'networker'
      );
      assert.equal(getDashboardPathForRole('networker'), '/networker/dashboard');
      assert.equal(shouldHideNetworkMetricsInDashboardHeader('networker'), false);

      for (const role of APPROVED_ROLES) {
        const pathForRole = getDashboardPathForRole(role);
        if (role === 'customer') {
          assert.equal(pathForRole, '/');
        } else {
          assert.notEqual(pathForRole, '/', `Role '${role}' must have a non-storefront dashboard path`);
          assert.equal(getRoleFromPathname(pathForRole), role, `Path '${pathForRole}' must map back to '${role}'`);
        }
      }
    });

    // 5. Hides Customer / Affiliate / Binary MLM UI & Super Admin Controls on Managing Director Dashboard
    await test('Suppresses Customer membership, affiliate, binary MLM & Super Admin ID controls on MD Dashboard', () => {
      assert.equal(shouldHideNetworkMetricsInDashboardHeader('managing_director'), true);
      assert.equal(shouldHideNetworkMetricsInDashboardHeader('managing_director', false), true);
      assert.equal(shouldHideNetworkMetricsInDashboardHeader('customer', true), true);

      const mdSource = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/dashboards/ManagingDirectorDashboard.tsx'),
        'utf8'
      );
      assert.ok(mdSource.includes('hideNetworkMetrics={true}'));
      assert.equal(mdSource.includes('ActivateNetworkModal'), false);
      assert.equal(mdSource.includes('CustomerRegistrationModal'), false);
      assert.equal(mdSource.includes('BinaryTreeViewer'), false);
      assert.equal(mdSource.includes('SuperAdminIDProfileManager'), false);
      assert.equal(mdSource.includes('SuperAdminRoleDropdown'), false);
      assert.equal(mdSource.includes('DailyTrendsWidget'), false);
      assert.equal(mdSource.includes('184500'), false);
      assert.equal(mdSource.includes('4850000'), false);

      assert.equal(SEVEN_DEPARTMENTS.length, 7);
    });

    // 6. Strict Separation Between Super Admin and Managing Director (Backend & Governance Store)
    await test('Enforces strict separation: MD cannot access Super Admin User ID management; Super Admin cannot decide MD approvals', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-md-sep-'));
      tempDirs.push(tmpDir);

      const govStore = createDepartmentGovernanceStore(path.join(tmpDir, 'gov.json'));
      const genStore = createGeneralUsersProfileStore(path.join(tmpDir, 'general.json'));
      const compStore = createCompanyAccountsAuthStore(path.join(tmpDir, 'company.json'));

      // Verify zero seeded dummy data in fresh governance store
      const initialState = await govStore.getState();
      assert.equal(initialState.departmentAssignments.length, 0);
      assert.equal(initialState.territoryAssignments.length, 0);
      assert.equal(initialState.executiveApprovals.length, 0);

      // Root immutable Super Admin AANO-SADMIN-001 and AB-1000000001 remain intact and are NEVER converted to MD
      const saProfile = await genStore.findById(FIXED_SUPER_ADMIN_ID);
      assert.ok(saProfile);
      assert.equal(normalizeUserRole(saProfile.primaryRole), 'super_admin');
      assert.equal(isImmutableSuperAdmin(FIXED_SUPER_ADMIN_ID), true);
      assert.equal(canAccessActiveUserList(saProfile), true);

      const compAccounts = await compStore.listAccountsSanitized();
      assert.equal(compAccounts.length, 7);
      assert.equal(compAccounts[0].companyId, 'AB-1000000001');
      assert.equal(compAccounts[0].primaryRole, 'super_admin');

      // Managing Director cannot access Super Admin All User ID Management
      const mdUser = makeUser('managing_director', { id: 'usr-md-01', fullName: 'Mirza Khatib' });
      assert.equal(canAccessActiveUserList(mdUser), false);
      const mdActiveUsersCheck = validateActiveUsersAccess(mdUser);
      assert.equal(mdActiveUsersCheck.authorized, false);
      assert.equal(mdActiveUsersCheck.errorCode, 403);

      // Super Admin cannot switch into MD without explicit MD role
      assert.equal(isRoleAuthorized(['super_admin'], 'managing_director'), false);
      assert.equal(validateBackendRoleAccess(saProfile, 'managing_director').authorized, false);
      assert.equal(validateBackendRoleAccess(mdUser, 'super_admin').authorized, false);

      // Create an executive approval request submitted by Account Officer
      const reqRes = await govStore.createExecutiveApprovalRequest({
        category: 'settlement_payout',
        departmentCode: 'accounts_finance',
        title: 'Thakurgaon Hub Settlement Batch #12',
        description: 'Monthly verified COD settlement batch awaiting MD sign-off.',
        amountBdt: 45000,
        divisionName: 'রংপুর',
        districtName: 'ঠাকুরগাঁও',
        requestedByUserId: 'usr-acc-01',
        requestedByName: 'Account Officer',
        requestedByRole: 'account_officer'
      });
      assert.equal(reqRes.success, true);
      assert.ok(reqRes.data);

      // Super Admin CANNOT approve MD-exclusive executive_approvals
      const saAttempt = await govStore.decideExecutiveApproval({
        approvalId: reqRes.data.id,
        decision: 'approved',
        actorUser: saProfile
      });
      assert.equal(saAttempt.success, false);
      assert.equal(saAttempt.statusCode, 403);

      // Customer CANNOT approve
      const custAttempt = await govStore.decideExecutiveApproval({
        approvalId: reqRes.data.id,
        decision: 'approved',
        actorUser: makeUser('customer')
      });
      assert.equal(custAttempt.success, false);
      assert.equal(custAttempt.statusCode, 403);

      // Managing Director CAN approve and audit trail persists across reload
      const mdApprove = await govStore.decideExecutiveApproval({
        approvalId: reqRes.data.id,
        decision: 'approved',
        reason: 'Verified against division settlement register.',
        actorUser: mdUser
      });
      assert.equal(mdApprove.success, true);
      assert.equal(mdApprove.statusCode, 200);
      assert.equal(mdApprove.data?.status, 'approved');

      // Re-open store from disk to verify persistence & audit log
      const reloadedStore = createDepartmentGovernanceStore(path.join(tmpDir, 'gov.json'));
      const approvals = await reloadedStore.listExecutiveApprovals('approved');
      assert.equal(approvals.length, 1);
      assert.equal(approvals[0].decidedByUserId, 'usr-md-01');
      const logs = await reloadedStore.listGovernanceAuditLogs(10);
      assert.ok(logs.some((l) => l.action === 'EXECUTIVE_APPROVAL_APPROVED' && l.actorId === 'usr-md-01'));
    });

    console.log(`\nAll ${passed} Managing Director Dashboard, routing & separation tests passed!`);
  } finally {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});

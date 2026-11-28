import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  APPROVED_ROLES,
  FINAL_ROLE_DEFINITIONS,
  FIXED_SUPER_ADMIN_ID,
  type UserProfile,
  type UserRole
} from '../src/types';
import {
  EIGHT_STRUCTURE_DASHBOARD_KEYS,
  EIGHT_STRUCTURE_DASHBOARDS,
  SEVEN_DEPARTMENT_CODES,
  SEVEN_DEPARTMENTS,
  getDefaultDashboardForRole,
  getDefaultDepartmentForRole,
  isValidDepartmentCode,
  isValidStructureDashboardKey
} from '../src/lib/departments';
import {
  ROLE_PERMISSIONS,
  checkFinancialSelfApproval,
  getDashboardPathForRole,
  getFinancialAccessLevel,
  hasResourcePermission,
  isImmutableSuperAdmin,
  normalizeUserRole,
  resolveUserHighestRole,
  validateResourcePermission
} from '../src/lib/rbac';
import { UniqueIdService } from '../src/services/UniqueIdService';
import { createDepartmentGovernanceStore } from '../src/server/departmentGovernanceStore';

function makeUser(role: UserRole, id = `usr-test-${role}`, extra: Partial<UserProfile> = {}): UserProfile {
  return {
    id,
    email: `${id}@aponbazar.test`,
    fullName: `Test ${role}`,
    mobileNumber: '01711000000',
    languagePreference: 'bn',
    accountStatus: 'active',
    verificationStatus: 'verified',
    tomokTokenBalance: 0,
    roles: [role],
    primaryRole: role,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extra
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
    await test('Defines 12 roles preserving all 10 existing roles and strictly separating MD vs Super Admin', () => {
      assert.equal(APPROVED_ROLES.length, 12);
      assert.equal(Object.keys(FINAL_ROLE_DEFINITIONS).length, 12);

      // Existing 10 roles remain untouched
      for (const existing of [
        'super_admin',
        'divisional_admin',
        'district_admin',
        'upazila_admin',
        'hr_officer',
        'account_officer',
        'delivery_rider',
        'seller',
        'customer',
        'networker'
      ] as const) {
        assert.ok(APPROVED_ROLES.includes(existing), `Missing preserved role ${existing}`);
      }

      // MD & Customer Care added separately
      assert.ok(APPROVED_ROLES.includes('managing_director'));
      assert.ok(APPROVED_ROLES.includes('customer_care'));

      // Never cross-convert MD <-> Super Admin
      assert.equal(normalizeUserRole('managing_director'), 'managing_director');
      assert.equal(normalizeUserRole('md'), 'managing_director');
      assert.equal(normalizeUserRole('super_admin'), 'super_admin');
      assert.equal(normalizeUserRole('sadmin'), 'super_admin');
      assert.equal(normalizeUserRole('customer_care'), 'customer_care');
      assert.equal(normalizeUserRole('support_agent'), 'customer_care');

      const mdUser = makeUser('managing_director', 'usr-md-01');
      const saUser = makeUser('super_admin', FIXED_SUPER_ADMIN_ID);

      assert.equal(resolveUserHighestRole(mdUser.roles, mdUser.primaryRole, mdUser.id), 'managing_director');
      assert.equal(resolveUserHighestRole(saUser.roles, saUser.primaryRole, saUser.id), 'super_admin');
      assert.equal(isImmutableSuperAdmin(mdUser), false);
      assert.equal(isImmutableSuperAdmin(saUser), true);

      assert.equal(ROLE_PERMISSIONS.super_admin.includes('managing_director'), false);
      assert.equal(ROLE_PERMISSIONS.managing_director.includes('super_admin'), false);

      assert.equal(getDashboardPathForRole('managing_director'), '/md/dashboard');
      assert.equal(getDashboardPathForRole('customer_care'), '/customer-care/dashboard');

      // Unique ID prefixes & regex validation
      const mdId = UniqueIdService.generateNextUniqueId('managing_director', undefined, []);
      const ccId = UniqueIdService.generateNextUniqueId('customer_care', undefined, []);
      assert.equal(mdId, 'AponMD-000001');
      assert.equal(ccId, 'AponCC-000001');
      assert.equal(UniqueIdService.isUniqueIdValid(mdId), true);
      assert.equal(UniqueIdService.isUniqueIdValid(ccId), true);
    });

    await test('Enforces strictly 7 Primary Departments and 8 Structure Dashboards', () => {
      assert.equal(SEVEN_DEPARTMENTS.length, 7);
      assert.equal(SEVEN_DEPARTMENT_CODES.length, 7);
      assert.deepEqual(
        SEVEN_DEPARTMENTS.map((d) => d.code),
        ['admin_marketing', 'customer_network', 'seller', 'delivery_rider', 'accounts_finance', 'hr', 'customer_care']
      );
      assert.equal(isValidDepartmentCode('admin_marketing'), true);
      assert.equal(isValidDepartmentCode('extra_department'), false);

      assert.equal(EIGHT_STRUCTURE_DASHBOARDS.length, 8);
      assert.equal(EIGHT_STRUCTURE_DASHBOARD_KEYS.length, 8);
      assert.equal(
        EIGHT_STRUCTURE_DASHBOARDS.filter((d) => d.category === 'administrative_hierarchy').length,
        5
      );
      assert.equal(EIGHT_STRUCTURE_DASHBOARDS.filter((d) => d.category === 'functional').length, 3);
      assert.equal(isValidStructureDashboardKey('managing_director_dashboard'), true);
      assert.equal(isValidStructureDashboardKey('unknown_dashboard'), false);

      assert.equal(getDefaultDepartmentForRole('managing_director'), 'admin_marketing');
      assert.equal(getDefaultDepartmentForRole('hr_officer'), 'hr');
      assert.equal(getDefaultDepartmentForRole('account_officer'), 'accounts_finance');
      assert.equal(getDefaultDepartmentForRole('customer_care'), 'customer_care');
      assert.equal(getDefaultDashboardForRole('managing_director'), 'managing_director_dashboard');
      assert.equal(getDefaultDashboardForRole('customer_care'), 'customer_care_dashboard');
    });

    await test('Enforces granular VIEW/MANAGE/APPROVE rules, role boundaries, and maker-checker', () => {
      const md = makeUser('managing_director', 'usr-md-01');
      const sa = makeUser('super_admin', FIXED_SUPER_ADMIN_ID);
      const hr = makeUser('hr_officer', 'usr-hr-01');
      const cc = makeUser('customer_care', 'usr-cc-01');
      const ao = makeUser('account_officer', 'usr-ao-01');

      // MD vs Super Admin split
      assert.equal(hasResourcePermission(md, 'executive_approvals', 'APPROVE'), true);
      assert.equal(hasResourcePermission(md, 'system_security_settings', 'MANAGE'), false);
      assert.equal(hasResourcePermission(sa, 'system_security_settings', 'MANAGE'), true);
      assert.equal(hasResourcePermission(sa, 'user_identity_management', 'MANAGE'), true);
      assert.equal(hasResourcePermission(sa, 'executive_approvals', 'APPROVE'), false);
      assert.equal(getFinancialAccessLevel('managing_director').level, 'managing_director_executive');
      assert.equal(getFinancialAccessLevel('managing_director').canMakeAdjustments, false);

      // HR blocked from detailed company financial ledger
      assert.equal(hasResourcePermission(hr, 'hr_employees_attendance', 'MANAGE'), true);
      assert.equal(hasResourcePermission(hr, 'finance_company_ledger', 'VIEW'), false);
      assert.equal(validateResourcePermission(hr, 'finance_company_ledger', 'VIEW').errorCode, 403);

      // Customer Care blocked from financial ledger mutations & approvals
      assert.equal(hasResourcePermission(cc, 'customer_care_tickets', 'MANAGE'), true);
      assert.equal(hasResourcePermission(cc, 'finance_company_ledger', 'MANAGE'), false);
      assert.equal(hasResourcePermission(cc, 'finance_settlements_withdrawals', 'APPROVE'), false);
      assert.equal(getFinancialAccessLevel('customer_care').level, 'customer_care_readonly');

      // Account Officer can manage ledger & approve settlements, but cannot self-approve
      assert.equal(hasResourcePermission(ao, 'finance_company_ledger', 'MANAGE'), true);
      assert.equal(hasResourcePermission(ao, 'finance_settlements_withdrawals', 'APPROVE'), true);
      assert.equal(checkFinancialSelfApproval('usr-ao-01', 'usr-ao-01').allowed, false);
      assert.equal(checkFinancialSelfApproval('usr-ao-01', 'usr-md-01').allowed, true);

      // Audit logs immutable for everyone including Super Admin & MD
      assert.equal(hasResourcePermission(sa, 'audit_logs', 'VIEW'), true);
      assert.equal(hasResourcePermission(sa, 'audit_logs', 'MANAGE'), false);
      assert.equal(hasResourcePermission(md, 'audit_logs', 'MANAGE'), false);
      assert.equal(hasResourcePermission(ao, 'audit_logs', 'APPROVE'), false);
    });

    await test('Persists department, territory hierarchy, permission overrides & immutable audit logs atomically', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-phase1-gov-'));
      tempDirs.push(tmpDir);
      const storePath = path.join(tmpDir, 'department-governance.json');

      const store1 = createDepartmentGovernanceStore(storePath);

      // 1. Reject 8th department creation/assignment & protect AANO-SADMIN-001
      const invalidDept = await store1.assignUserDepartment({
        userId: 'usr-md-01',
        departmentCode: 'shadow_dept',
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(invalidDept.success, false);
      assert.equal(invalidDept.statusCode, 400);

      const moveRootSa = await store1.assignUserDepartment({
        userId: FIXED_SUPER_ADMIN_ID,
        departmentCode: 'hr',
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(moveRootSa.success, false);
      assert.equal(moveRootSa.statusCode, 403);

      const okDept = await store1.assignUserDepartment({
        userId: 'usr-cc-01',
        departmentCode: 'customer_care',
        isPrimary: true,
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(okDept.success, true);

      // 2. Geographic territory validation against official BD hierarchy
      const badScope = await store1.assignUserTerritory({
        userId: 'usr-div-01',
        roleCode: 'divisional_admin',
        scopeLevel: 'national',
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(badScope.success, false);
      assert.equal(badScope.statusCode, 400);

      const mismatchedHierarchy = await store1.assignUserTerritory({
        userId: 'usr-dist-01',
        roleCode: 'district_admin',
        scopeLevel: 'district',
        divisionId: 'div_30', // Dhaka division
        districtId: 'dist_94', // Thakurgaon district (actually in Rangpur div_55)
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(mismatchedHierarchy.success, false);
      assert.equal(mismatchedHierarchy.statusCode, 400);

      const validUpazila = await store1.assignUserTerritory({
        userId: 'usr-upz-01',
        roleCode: 'upazila_admin',
        scopeLevel: 'upazila_zone',
        zoneId: 'upz_435', // Thakurgaon Sadar
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(validUpazila.success, true);
      assert.equal(validUpazila.data?.divisionId, 'div_55');
      assert.equal(validUpazila.data?.districtId, 'dist_94');
      assert.equal(validUpazila.data?.upazilaId, 'upz_435');
      assert.equal(validUpazila.data?.zoneId, 'upz_435');

      // 3. Permission override safeguards
      const hrUser = makeUser('hr_officer', 'usr-hr-01');
      const blockedHrFinance = await store1.setUserPermissionOverride({
        targetUser: hrUser,
        resource: 'finance_company_ledger',
        flags: { view: true, manage: false, approve: false },
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(blockedHrFinance.success, false);
      assert.equal(blockedHrFinance.statusCode, 403);

      const blockedAuditMutate = await store1.setUserPermissionOverride({
        targetUser: makeUser('super_admin', FIXED_SUPER_ADMIN_ID),
        resource: 'audit_logs',
        flags: { view: true, manage: true, approve: false },
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(blockedAuditMutate.success, false);
      assert.equal(blockedAuditMutate.statusCode, 403);

      const okOverride = await store1.setUserPermissionOverride({
        targetUser: makeUser('divisional_admin', 'usr-div-01'),
        resource: 'marketing_campaigns',
        flags: { view: true, manage: true, approve: true },
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(okOverride.success, true);

      // 4. Reload from disk & verify persistence + append-only audit logs
      const store2 = createDepartmentGovernanceStore(storePath);
      const reloadedDepts = await store2.getUserDepartments('usr-cc-01', 'customer_care');
      assert.equal(reloadedDepts[0].departmentCode, 'customer_care');

      const reloadedTerr = await store2.getUserTerritory(makeUser('upazila_admin', 'usr-upz-01'));
      assert.equal(reloadedTerr.scopeLevel, 'upazila_zone');
      assert.equal(reloadedTerr.divisionId, 'div_55');
      assert.equal(reloadedTerr.districtId, 'dist_94');
      assert.equal(reloadedTerr.zoneId, 'upz_435');

      const effectiveDiv = await store2.getEffectiveUserPermissions(makeUser('divisional_admin', 'usr-div-01'));
      assert.equal(effectiveDiv.marketing_campaigns.approve, true);
      assert.equal(effectiveDiv.audit_logs.manage, false);

      const auditEntries = await store2.listGovernanceAuditLogs();
      assert.equal(auditEntries.length, 3);
      assert.ok(auditEntries.some((a) => a.action === 'DEPARTMENT_ASSIGNED'));
      assert.ok(auditEntries.some((a) => a.action === 'TERRITORY_ASSIGNED'));
      assert.ok(auditEntries.some((a) => a.action === 'PERMISSION_OVERRIDE_UPDATED'));
    });

    console.log(`\nAll ${passed} Phase 1 Governance, 12-Role & 7-Department tests passed!`);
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

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  APPROVED_ROLES,
  FINAL_ROLE_DEFINITIONS,
  FIXED_SUPER_ADMIN_ID,
  type ApplicationRoleType,
  type GovernanceResourceKey,
  type UserProfile
} from '../src/types';
import {
  APPLICATION_ROLE_CONFIGS,
  APPLICATION_ROLE_TYPES,
  DELIVERY_ADMIN_EXPLICIT_PERMISSIONS,
  hasResourcePermission,
  isScopedDeliveryAdmin,
  normalizeApplicationRoleType,
  normalizeUserRole
} from '../src/lib/rbac';
import { createRoleApplicationsStore, toPublicTrackingView } from '../src/server/roleApplicationsStore';
import { createDepartmentGovernanceStore } from '../src/server/departmentGovernanceStore';
import { createStaffAccountsAuthStore } from '../src/server/staffAccountsAuthStore';
import { createGeneralUsersProfileStore } from '../src/server/generalUsersProfileStore';
import { getZoneById, isSameZone } from '../src/services/DeliveryZoneService';

function makeActiveUser(
  role: UserProfile['primaryRole'],
  id: string,
  extra: Partial<UserProfile> = {}
): UserProfile {
  return {
    id,
    email: `${id}@aponbazar.test`,
    fullName: `User ${id}`,
    mobileNumber: '01711000001',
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
    await test('Preserves strictly 12 approved RBAC roles and maps all 7 application positions cleanly', () => {
      assert.equal(APPROVED_ROLES.length, 12);
      assert.equal(Object.keys(FINAL_ROLE_DEFINITIONS).length, 12);
      assert.equal(APPLICATION_ROLE_TYPES.length, 7);

      const expected: Array<{
        roleType: ApplicationRoleType;
        approvedRole: UserProfile['primaryRole'];
        dept: string;
        prefix: string;
      }> = [
        { roleType: 'delivery_rider', approvedRole: 'delivery_rider', dept: 'delivery_rider', prefix: 'AponR-' },
        { roleType: 'divisional_admin', approvedRole: 'divisional_admin', dept: 'admin_marketing', prefix: 'AponDA-' },
        { roleType: 'district_admin', approvedRole: 'district_admin', dept: 'admin_marketing', prefix: 'AponDTA-' },
        { roleType: 'upazila_admin', approvedRole: 'upazila_admin', dept: 'admin_marketing', prefix: 'AponOO-' },
        { roleType: 'delivery_admin', approvedRole: 'upazila_admin', dept: 'delivery_rider', prefix: 'AponOO-' },
        { roleType: 'hr', approvedRole: 'hr_officer', dept: 'hr', prefix: 'AponHR-' },
        { roleType: 'accounting', approvedRole: 'account_officer', dept: 'accounts_finance', prefix: 'AponAO-' }
      ];

      for (const item of expected) {
        assert.ok(APPLICATION_ROLE_TYPES.includes(item.roleType));
        const cfg = APPLICATION_ROLE_CONFIGS[item.roleType];
        assert.equal(cfg.approvedRole, item.approvedRole);
        assert.equal(cfg.departmentCode, item.dept);
        assert.equal(cfg.idPrefix, item.prefix);
        assert.ok((APPROVED_ROLES as string[]).includes(cfg.approvedRole));
      }

      assert.equal(normalizeApplicationRoleType('delivery_admin'), 'delivery_admin');
      assert.equal(normalizeApplicationRoleType('accounting'), 'accounting');
      assert.equal(normalizeApplicationRoleType('hr'), 'hr');
      assert.equal(normalizeApplicationRoleType('non_existent_role'), null);
    });

    await test('Enforces Delivery Admin explicit delivery-only permissions without inheriting Upazila Admin permissions', () => {
      const regularUpazilaAdmin = makeActiveUser('upazila_admin', 'usr-upz-reg', {
        departmentCode: 'admin_marketing',
        divisionId: 'div_55',
        districtId: 'dist_94',
        upazilaId: 'upz_435',
        zoneId: 'upz_435'
      });

      const scopedDeliveryAdmin = makeActiveUser('upazila_admin', 'usr-del-adm', {
        departmentCode: 'delivery_rider',
        appliedPosition: 'Delivery Admin',
        operationalDesignation: 'Delivery Admin',
        divisionId: 'div_55',
        districtId: 'dist_94',
        upazilaId: 'upz_435',
        zoneId: 'upz_435'
      });

      assert.equal(isScopedDeliveryAdmin(regularUpazilaAdmin), false);
      assert.equal(isScopedDeliveryAdmin(scopedDeliveryAdmin), true);

      // Delivery Admin receives ONLY explicit delivery_rider_ops permissions
      assert.equal(hasResourcePermission(scopedDeliveryAdmin, 'delivery_rider_ops', 'VIEW'), true);
      assert.equal(hasResourcePermission(scopedDeliveryAdmin, 'delivery_rider_ops', 'MANAGE'), true);
      assert.equal(hasResourcePermission(scopedDeliveryAdmin, 'delivery_rider_ops', 'APPROVE'), true);

      // Unrelated Upazila Admin / Admin / Financial permissions remain strictly denied
      for (const deniedResource of [
        'department_overview',
        'customer_network_ops',
        'seller_dealer_ops',
        'finance_regional_summary',
        'customer_care_tickets',
        'executive_reports',
        'user_identity_management',
        'finance_company_ledger'
      ] as GovernanceResourceKey[]) {
        assert.equal(
          hasResourcePermission(scopedDeliveryAdmin, deniedResource, 'VIEW'),
          false,
          `Delivery Admin must NOT inherit VIEW on ${deniedResource}`
        );
        assert.equal(
          hasResourcePermission(scopedDeliveryAdmin, deniedResource, 'MANAGE'),
          false,
          `Delivery Admin must NOT inherit MANAGE on ${deniedResource}`
        );
      }

      // Regular Upazila Admin retains its operational permissions
      assert.equal(hasResourcePermission(regularUpazilaAdmin, 'seller_dealer_ops', 'VIEW'), true);
      assert.equal(hasResourcePermission(regularUpazilaAdmin, 'customer_network_ops', 'VIEW'), true);
      assert.equal(hasResourcePermission(regularUpazilaAdmin, 'delivery_rider_ops', 'MANAGE'), true);

      // HR & Accounting preserve existing department permissions
      const hrUser = makeActiveUser('hr_officer', 'usr-hr-01');
      assert.equal(hasResourcePermission(hrUser, 'hr_employees_attendance', 'MANAGE'), true);
      assert.equal(hasResourcePermission(hrUser, 'hr_payroll_management', 'VIEW'), true);
      assert.equal(hasResourcePermission(hrUser, 'finance_company_ledger', 'VIEW'), false);

      const accUser = makeActiveUser('account_officer', 'usr-ao-01');
      assert.equal(hasResourcePermission(accUser, 'finance_company_ledger', 'MANAGE'), true);
      assert.equal(hasResourcePermission(accUser, 'finance_settlements_withdrawals', 'APPROVE'), true);
    });

    await test('Validates territory rules, initial Pending status, duplicates, and 1-per-area quotas for all 7 roles', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-app-7roles-'));
      tempDirs.push(tmpDir);
      const appStore = createRoleApplicationsStore(path.join(tmpDir, 'role-applications.json'));

      // Occupied regular Upazila Admin in upz_435 (Thakurgaon Sadar, dist_94, div_55)
      // Must block new upazila_admin in upz_435, yet still allow delivery_admin in upz_435!
      const occupiedUpzAdmin = makeActiveUser('upazila_admin', 'usr-occ-upz', {
        departmentCode: 'admin_marketing',
        divisionId: 'div_55',
        districtId: 'dist_94',
        upazilaId: 'upz_435',
        zoneId: 'upz_435'
      });

      const occupiedDistrictAdmin = makeActiveUser('district_admin', 'usr-occ-dist', {
        divisionId: 'div_30',
        districtId: 'dist_26' // Dhaka
      });

      const existingUsers = [occupiedUpzAdmin, occupiedDistrictAdmin];

      // 1. Missing required division for divisional_admin -> 400
      const missingDiv = await appStore.submitApplication({
        body: {
          roleType: 'divisional_admin',
          fullName: 'Bad Div Applicant',
          mobileNumber: '01711111111',
          nationalId: '1990123456789'
        },
        existingUsers
      });
      assert.equal(missingDiv.success, false);
      assert.equal(missingDiv.statusCode, 400);

      // 2. Mismatched hierarchy (div_30 Dhaka + dist_94 Thakurgaon) -> 400
      const mismatchDist = await appStore.submitApplication({
        body: {
          roleType: 'district_admin',
          fullName: 'Mismatch Dist Applicant',
          mobileNumber: '01711111112',
          nationalId: '1990123456780',
          divisionId: 'div_30',
          districtId: 'dist_94'
        },
        existingUsers
      });
      assert.equal(mismatchDist.success, false);
      assert.equal(mismatchDist.statusCode, 400);

      // 3. Occupied District quota (dist_26 Dhaka) -> 409
      const occupiedDistRes = await appStore.submitApplication({
        body: {
          roleType: 'district_admin',
          fullName: 'Blocked Dhaka Dist',
          mobileNumber: '01711111113',
          nationalId: '1990123456781',
          divisionId: 'div_30',
          districtId: 'dist_26'
        },
        existingUsers
      });
      assert.equal(occupiedDistRes.success, false);
      assert.equal(occupiedDistRes.statusCode, 409);

      // 4. Occupied Upazila quota (upz_435) -> 409
      const occupiedUpzRes = await appStore.submitApplication({
        body: {
          roleType: 'upazila_admin',
          fullName: 'Blocked Upazila Admin',
          mobileNumber: '01711111114',
          nationalId: '1990123456782',
          divisionId: 'div_55',
          districtId: 'dist_94',
          upazilaId: 'upz_435'
        },
        existingUsers
      });
      assert.equal(occupiedUpzRes.success, false);
      assert.equal(occupiedUpzRes.statusCode, 409);

      // 5. Submit all 7 valid roles (using vacant areas for district_admin/upazila_admin, and upz_435 for delivery_admin!)
      const validSubmissions: Array<{ roleType: ApplicationRoleType; body: Record<string, unknown> }> = [
        {
          roleType: 'delivery_rider',
          body: {
            roleType: 'delivery_rider',
            status: 'Approved', // client attempt to spoof Approved must be ignored!
            fullName: 'Hasan Rider',
            mobileNumber: '01720000001',
            nationalId: '1995000000001',
            divisionId: 'div_55',
            districtId: 'dist_94',
            upazilaId: 'upz_435',
            vehicleType: 'Motorcycle',
            fullAddress: 'Thakurgaon Sadar Bazar'
          }
        },
        {
          roleType: 'divisional_admin',
          body: {
            roleType: 'divisional_admin',
            fullName: 'Karim Divisional',
            mobileNumber: '01720000002',
            nationalId: '1995000000002',
            divisionId: 'div_55'
          }
        },
        {
          roleType: 'district_admin',
          body: {
            roleType: 'district_admin',
            fullName: 'Rafiq District',
            mobileNumber: '01720000003',
            nationalId: '1995000000003',
            divisionId: 'div_55',
            districtId: 'dist_94'
          }
        },
        {
          roleType: 'upazila_admin',
          body: {
            roleType: 'upazila_admin',
            fullName: 'Nadia Upazila',
            mobileNumber: '01720000004',
            nationalId: '1995000000004',
            divisionId: 'div_55',
            districtId: 'dist_94',
            upazilaId: 'upz_436' // Baliadangi (vacant)
          }
        },
        {
          roleType: 'delivery_admin',
          body: {
            roleType: 'delivery_admin',
            fullName: 'Tariq Delivery Admin',
            mobileNumber: '01720000005',
            nationalId: '1995000000005',
            divisionId: 'div_55',
            districtId: 'dist_94',
            upazilaId: 'upz_435' // Thakurgaon Sadar delivery zone (vacant for Delivery Admin!)
          }
        },
        {
          roleType: 'hr',
          body: {
            roleType: 'hr',
            fullName: 'Sadia HR Officer',
            mobileNumber: '01720000006',
            nationalId: '1995000000006',
            educationalQualification: 'MBA in HRM',
            relevantSkillOrSoftware: 'HRIS & Payroll Compliance'
          }
        },
        {
          roleType: 'accounting',
          body: {
            roleType: 'accounting',
            fullName: 'Mahmud Account Officer',
            mobileNumber: '01720000007',
            nationalId: '1995000000007',
            educationalQualification: 'BBA & CA Part-Qualified',
            relevantSkillOrSoftware: 'Tally & Double-Entry Ledger'
          }
        }
      ];

      const submittedIds: Record<string, string> = {};
      for (const item of validSubmissions) {
        const res = await appStore.submitApplication({ body: item.body, existingUsers });
        assert.equal(res.success, true, `Expected ${item.roleType} submit to succeed: ${res.message}`);
        assert.equal(res.statusCode, 201);
        assert.equal(res.application?.status, 'Pending', `${item.roleType} must initialize strictly as Pending`);
        assert.ok(res.trackingNumber);
        submittedIds[item.roleType] = res.application!.id;
      }

      // 6. Duplicate pending submission for same mobile + roleType + zone -> 409
      const dupDeliveryAdmin = await appStore.submitApplication({
        body: validSubmissions.find((s) => s.roleType === 'delivery_admin')!.body,
        existingUsers
      });
      assert.equal(dupDeliveryAdmin.success, false);
      assert.equal(dupDeliveryAdmin.statusCode, 409);

      // 7. Public tracking exposes sanitized status without NID/internalNotes/secrets
      const tracked = await appStore.trackApplicationPublic(submittedIds.delivery_admin);
      assert.ok(tracked);
      assert.equal(tracked.roleType, 'delivery_admin');
      assert.equal(tracked.approvedRole, 'upazila_admin');
      assert.equal(tracked.status, 'Pending');
      assert.equal((tracked as unknown as Record<string, unknown>).nationalId, undefined);
      assert.equal((tracked as unknown as Record<string, unknown>).internalNotes, undefined);
    });

    await test('Super Admin approves into durable stores, enforces Delivery Admin isolation, protects root accounts, and verifies zero secret leakage', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-app-commit-'));
      tempDirs.push(tmpDir);

      const appStorePath = path.join(tmpDir, 'role-applications.json');
      const appStore = createRoleApplicationsStore(appStorePath);
      const govStore = createDepartmentGovernanceStore(path.join(tmpDir, 'gov.json'));
      const staffStore = createStaffAccountsAuthStore(path.join(tmpDir, 'staff.json'));
      const generalStore = createGeneralUsersProfileStore(path.join(tmpDir, 'general.json'));

      // Existing immutable Super Admin & existing customer record with wallet & sponsor preservation
      const rootSa = makeActiveUser('super_admin', FIXED_SUPER_ADMIN_ID, {
        permanentMemberId: FIXED_SUPER_ADMIN_ID,
        mobileNumber: '01700000000',
        email: 'superadmin@aponbazar.com'
      });
      const existingCustomer = makeActiveUser('customer', 'usr-cust-keep-1', {
        customerId: 'AponCN-000777',
        permanentMemberId: 'AponCN-000777',
        mobileNumber: '01811111111',
        tomokTokenBalance: 2450,
        sponsorId: 'usr-sponsor-01',
        referralId: 'REF-777',
        placementId: 'PLC-777'
      });

      // A. Protect immutable Super Admin from overwrite via application mobile match
      const spoofSaApp = await appStore.submitApplication({
        body: {
          roleType: 'hr',
          fullName: 'Attempt Overwrite Root',
          mobileNumber: '01700000000',
          nationalId: '1990999999999'
        },
        existingUsers: [rootSa, existingCustomer]
      });
      assert.equal(spoofSaApp.success, true);

      const blockSaCommit = await appStore.prepareAndCommitApproval({
        idOrTracking: spoofSaApp.application!.id,
        existingUsers: [rootSa, existingCustomer],
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        provisionAccount: async () => ({
          success: true,
          statusCode: 200,
          message: 'should never reach'
        })
      });
      assert.equal(blockSaCommit.success, false);
      assert.equal(blockSaCommit.statusCode, 403);

      // B. Preserve existing customer IDs/wallet/referrals when approved as Accounting
      const accExistingApp = await appStore.submitApplication({
        body: {
          roleType: 'accounting',
          fullName: 'Existing Customer Now AO',
          mobileNumber: '01811111111',
          nationalId: '1991888888888'
        },
        existingUsers: [rootSa, existingCustomer]
      });
      assert.equal(accExistingApp.success, true);

      let preservedUserRef: UserProfile = { ...existingCustomer };
      const approveExistingRes = await appStore.prepareAndCommitApproval({
        idOrTracking: accExistingApp.application!.id,
        existingUsers: [rootSa, existingCustomer],
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        provisionAccount: async ({ existingMatchedUser, approvedRole, departmentCode }) => {
          assert.equal(existingMatchedUser?.id, existingCustomer.id);
          assert.equal(existingMatchedUser?.customerId, 'AponCN-000777');
          assert.equal(existingMatchedUser?.tomokTokenBalance, 2450);
          assert.equal(existingMatchedUser?.sponsorId, 'usr-sponsor-01');
          preservedUserRef = {
            ...existingMatchedUser!,
            primaryRole: approvedRole,
            roles: ['customer', approvedRole],
            departmentCode
          };
          return {
            success: true,
            statusCode: 200,
            message: 'Upgraded existing user while preserving IDs and wallet.',
            userId: existingCustomer.id,
            passwordSetupRequired: false
          };
        }
      });
      assert.equal(approveExistingRes.success, true);
      assert.equal(approveExistingRes.assignedUserId, existingCustomer.id);
      assert.ok(approveExistingRes.assignedRoleUniqueId?.startsWith('AponAO-'));
      assert.equal(preservedUserRef.customerId, 'AponCN-000777');
      assert.equal(preservedUserRef.tomokTokenBalance, 2450);
      assert.equal(preservedUserRef.sponsorId, 'usr-sponsor-01');

      // Double-approval must be rejected with 409
      const doubleApprove = await appStore.prepareAndCommitApproval({
        idOrTracking: accExistingApp.application!.id,
        existingUsers: [rootSa, preservedUserRef],
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        provisionAccount: async () => ({ success: true, statusCode: 200, message: 'noop' })
      });
      assert.equal(doubleApprove.success, false);
      assert.equal(doubleApprove.statusCode, 409);

      // C. Full durable provisioning + one-time credential setup for Delivery Admin & Delivery Rider
      const delAdminApp = await appStore.submitApplication({
        body: {
          roleType: 'delivery_admin',
          fullName: 'Farhan Delivery Admin',
          mobileNumber: '01733333331',
          email: 'farhan.deladmin@aponbazar.test',
          nationalId: '1993111111111',
          divisionId: 'div_55',
          districtId: 'dist_94',
          upazilaId: 'upz_435'
        },
        existingUsers: []
      });
      assert.equal(delAdminApp.success, true);

      const commitDelAdmin = await appStore.prepareAndCommitApproval({
        idOrTracking: delAdminApp.application!.id,
        existingUsers: [],
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        provisionAccount: async ({ application, canonicalRoleUniqueId, approvedRole, departmentCode }) => {
          assert.equal(approvedRole, 'upazila_admin');
          assert.equal(departmentCode, 'delivery_rider');
          assert.ok(canonicalRoleUniqueId.startsWith('AponOO-'));

          const created = await generalStore.createUser({
            username: canonicalRoleUniqueId,
            aponUniqueId: canonicalRoleUniqueId,
            permanentMemberId: canonicalRoleUniqueId,
            fullName: application.fullName,
            mobileNumber: application.mobileNumber,
            email: application.email,
            password: 'TempInit#9921StrongSecret',
            mustChangePassword: true,
            primaryRole: approvedRole,
            roles: [approvedRole],
            accountStatus: 'active',
            verificationStatus: 'verified',
            departmentCode,
            appliedPosition: application.appliedPosition,
            operationalDesignation: 'Delivery Admin',
            divisionId: application.divisionId,
            districtId: application.districtId,
            upazilaId: application.upazilaId,
            zoneId: application.zoneId,
            zoneName: application.zoneName
          });
          assert.equal(created.success, true);
          const createdUser = created.user!;

          await govStore.assignUserDepartment({
            userId: createdUser.id,
            departmentCode,
            isPrimary: true,
            actorId: FIXED_SUPER_ADMIN_ID,
            actorName: 'Mirza Khatib Uddin',
            actorRole: 'super_admin'
          });
          await govStore.assignUserTerritory({
            userId: createdUser.id,
            roleCode: approvedRole,
            scopeLevel: 'upazila_zone',
            divisionId: application.divisionId,
            districtId: application.districtId,
            upazilaId: application.upazilaId,
            zoneId: application.zoneId,
            actorId: FIXED_SUPER_ADMIN_ID,
            actorName: 'Mirza Khatib Uddin',
            actorRole: 'super_admin'
          });

          const tempProfile = makeActiveUser(approvedRole, createdUser.id, {
            departmentCode,
            appliedPosition: application.appliedPosition,
            operationalDesignation: 'Delivery Admin'
          });
          for (const [resource, flags] of Object.entries(DELIVERY_ADMIN_EXPLICIT_PERMISSIONS) as Array<
            [GovernanceResourceKey, { view: boolean; manage: boolean; approve: boolean }]
          >) {
            await govStore.setUserPermissionOverride({
              targetUser: tempProfile,
              resource,
              flags,
              actorId: FIXED_SUPER_ADMIN_ID,
              actorName: 'Mirza Khatib Uddin',
              actorRole: 'super_admin'
            });
          }

          return {
            success: true,
            statusCode: 200,
            message: 'Provisioned Delivery Admin',
            userId: createdUser.id,
            passwordSetupRequired: true
          };
        }
      });
      assert.equal(commitDelAdmin.success, true);

      // Verify Delivery Admin appears in generalStore with active status & persisted overrides block unrelated permissions
      const listedGeneral = await generalStore.listSanitized();
      const createdDelRecord = listedGeneral.find((u) => u.id === commitDelAdmin.assignedUserId);
      assert.ok(createdDelRecord);
      assert.equal(createdDelRecord.accountStatus, 'active');
      assert.equal(createdDelRecord.primaryRole, 'upazila_admin');
      assert.equal(createdDelRecord.departmentCode, 'delivery_rider');
      assert.equal(createdDelRecord.operationalDesignation, 'Delivery Admin');

      const effectiveDelPerms = await govStore.getEffectiveUserPermissions(
        makeActiveUser('upazila_admin', createdDelRecord.id, {
          departmentCode: 'delivery_rider',
          operationalDesignation: 'Delivery Admin'
        })
      );
      assert.equal(effectiveDelPerms.delivery_rider_ops.manage, true);
      assert.equal(effectiveDelPerms.seller_dealer_ops.view, false);
      assert.equal(effectiveDelPerms.customer_network_ops.view, false);
      assert.equal(effectiveDelPerms.finance_regional_summary.view, false);

      // Verify zone matching logic for assigned Delivery Zone vs foreign zone
      const assignedZone = getZoneById(createdDelRecord.zoneId || createdDelRecord.upazilaId || '');
      assert.ok(assignedZone);
      assert.equal(isSameZone(assignedZone.zone_id, 'upz_435'), true);
      assert.equal(isSameZone(assignedZone.zone_id, 'upz_436'), false);

      // Verify Delivery Rider account creation & credential setup
      const riderApp = await appStore.submitApplication({
        body: {
          roleType: 'delivery_rider',
          fullName: 'Babul Delivery Rider',
          mobileNumber: '01733333332',
          nationalId: '1994222222222',
          divisionId: 'div_55',
          districtId: 'dist_94',
          upazilaId: 'upz_435',
          vehicleType: 'Bicycle'
        },
        existingUsers: []
      });
      assert.equal(riderApp.success, true);

      const commitRider = await appStore.prepareAndCommitApproval({
        idOrTracking: riderApp.application!.id,
        existingUsers: [],
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        provisionAccount: async ({ application, canonicalRoleUniqueId }) => {
          assert.ok(canonicalRoleUniqueId.startsWith('AponR-'));
          const r = await staffStore.createAccount({
            roleGroup: 'rider',
            username: canonicalRoleUniqueId,
            permanentMemberId: canonicalRoleUniqueId,
            aponUniqueId: canonicalRoleUniqueId,
            email: `${canonicalRoleUniqueId.toLowerCase()}@rider.aponbazar.local`,
            fullName: application.fullName,
            mobileNumber: application.mobileNumber,
            password: 'RiderInit#8891TempPassword',
            forceChangeOnNextLogin: true,
            divisionId: application.divisionId,
            districtId: application.districtId,
            upazilaId: application.upazilaId,
            zoneId: application.zoneId,
            zoneName: application.zoneName,
            actorId: FIXED_SUPER_ADMIN_ID,
            actorName: 'Mirza Khatib Uddin'
          });
          assert.equal(r.success, true);
          return {
            success: true,
            statusCode: 200,
            message: 'Provisioned Delivery Rider',
            userId: r.account!.id,
            passwordSetupRequired: true
          };
        }
      });
      assert.equal(commitRider.success, true);

      // Credential Setup Token flow: reject pending / bad mobile / bad OTP, succeed once, reject replay
      const badOtpRes = await appStore.issueCredentialSetupToken({
        trackingNumberOrApplicationId: commitRider.application!.trackingNumber,
        mobileNumber: '01733333332',
        otp: '00'
      });
      assert.equal(badOtpRes.success, false);
      assert.equal(badOtpRes.statusCode, 401);

      const wrongMobileRes = await appStore.issueCredentialSetupToken({
        trackingNumberOrApplicationId: commitRider.application!.trackingNumber,
        mobileNumber: '01799999999',
        otp: '1234'
      });
      assert.equal(wrongMobileRes.success, false);
      assert.equal(wrongMobileRes.statusCode, 404);

      const tokenRes = await appStore.issueCredentialSetupToken({
        trackingNumberOrApplicationId: commitRider.application!.trackingNumber,
        mobileNumber: '01733333332',
        otp: '1234'
      });
      assert.equal(tokenRes.success, true);
      assert.ok(tokenRes.setupToken);

      // Ensure raw setupToken is NEVER written unhashed to disk!
      const rawDiskJson = fs.readFileSync(appStorePath, 'utf8');
      assert.equal(rawDiskJson.includes(tokenRes.setupToken!), false);
      assert.equal(rawDiskJson.includes('TempInit#9921StrongSecret'), false);
      assert.equal(rawDiskJson.includes('RiderInit#8891TempPassword'), false);
      assert.equal(rawDiskJson.includes('"passwordHash"'), false);
      assert.equal(rawDiskJson.includes('"temporaryPassword"'), false);

      // Consume token once and complete password setup in staffStore
      const consume1 = await appStore.verifyAndConsumeSetupToken({ setupToken: tokenRes.setupToken! });
      assert.equal(consume1.success, true);
      assert.equal(consume1.userId, commitRider.assignedUserId);

      const setPwRes = await staffStore.completeCredentialSetupPassword({
        targetId: consume1.userId!,
        newPassword: 'BabulNewStrong#2026'
      });
      assert.equal(setPwRes.success, true);

      // Authenticate rider with newly set password
      const authRider = await staffStore.authenticateStaff(
        commitRider.assignedRoleUniqueId!,
        'BabulNewStrong#2026'
      );
      assert.equal(authRider.authenticated, true);
      assert.equal(normalizeUserRole(authRider.account?.primaryRole), 'delivery_rider');

      // Token replay must fail with 409
      const replayRes = await appStore.verifyAndConsumeSetupToken({ setupToken: tokenRes.setupToken! });
      assert.equal(replayRes.success, false);
      assert.equal(replayRes.statusCode, 409);

      // Quota now marks upz_435 Delivery Admin slot as occupied when queried against generalStore users
      const vacancyAfter = await appStore.getVacanciesSummary(
        listedGeneral.map((g) =>
          makeActiveUser(normalizeUserRole(g.primaryRole), g.id, {
            departmentCode: g.departmentCode,
            appliedPosition: g.appliedPosition,
            operationalDesignation: g.operationalDesignation,
            divisionId: g.divisionId,
            districtId: g.districtId,
            upazilaId: g.upazilaId,
            zoneId: g.zoneId
          })
        )
      );
      assert.equal(vacancyAfter.deliveryZonesOccupied, 1);
      const zoneQuotaRow = vacancyAfter.upazilaQuotas.find((z) => z.zoneId === 'upz_435');
      assert.equal(zoneQuotaRow?.hasActiveDeliveryAdmin, true);
    });

    console.log(`\nAll ${passed} Seven-Role Application & Approval Workflow tests passed!`);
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

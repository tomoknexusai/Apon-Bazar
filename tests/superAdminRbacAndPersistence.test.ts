import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  APPROVED_ROLES,
  FIXED_SUPER_ADMIN_ID,
  isApprovedRole,
  normalizeUserRole,
  normalizeRoleList,
  canAccessActiveUserList,
  validateActiveUsersAccess,
  validateSuperAdminImmutability,
  getRoleVisibleName
} from '../src/lib/rbac';
import { createGeneralUsersProfileStore } from '../src/server/generalUsersProfileStore';
import { createStaffAccountsAuthStore } from '../src/server/staffAccountsAuthStore';
import { createCompanyAccountsAuthStore } from '../src/server/companyAccountsAuthStore';
import { createCustomerLedgerStore } from '../src/server/customerLedgerStore';
import type { UserProfile, UserRole } from '../src/types';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeDummyUserProfile(role: UserRole, id = `usr-test-${role}`): UserProfile {
  return {
    id,
    email: `${id}@aponbazar.test`,
    fullName: `Test ${role}`,
    mobileNumber: '01711111111',
    languagePreference: 'bn',
    accountStatus: 'active',
    verificationStatus: 'verified',
    tomokTokenBalance: 0,
    roles: [role],
    primaryRole: role,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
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
    // 1. Strict 12 Approved Roles Policy & Legacy Alias Normalization
    await test('Enforces strictly the 12 approved roles and normalizes legacy aliases', () => {
      assert.equal(APPROVED_ROLES.length, 12);
      assert.deepEqual([...APPROVED_ROLES], [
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
        'customer',
        'networker'
      ]);

      assert.equal(isApprovedRole('super_admin'), true);
      assert.equal(isApprovedRole('managing_director'), true);
      assert.equal(isApprovedRole('upazila_admin'), true);
      assert.equal(isApprovedRole('account_officer'), true);
      assert.equal(isApprovedRole('customer_care'), true);
      assert.equal(isApprovedRole('seller'), true);
      assert.equal(isApprovedRole('networker'), true);

      // Legacy strings MUST NOT pass isApprovedRole
      for (const legacy of [
        'founder',
        'md',
        'admin',
        'sub_admin',
        'administrator',
        'operations_partner',
        'operations_officer',
        'operational_officer',
        'finance',
        'finance_officer',
        'hr',
        'support',
        'call_center',
        'delivery_man',
        'rider',
        'dealer',
        'vendor',
        'merchant',
        'shopkeeper',
        'vendor_dealer_shop',
        'customer_networker',
        'network_member'
      ]) {
        assert.equal(isApprovedRole(legacy), false, `Legacy role '${legacy}' must not be approved`);
        const normalized = normalizeUserRole(legacy);
        assert.equal(
          isApprovedRole(normalized),
          true,
          `Normalized result '${normalized}' for '${legacy}' must be an approved role`
        );
      }

      assert.equal(normalizeUserRole('founder'), 'super_admin');
      assert.equal(normalizeUserRole('md'), 'managing_director');
      assert.equal(normalizeUserRole('managing director'), 'managing_director');
      assert.equal(normalizeUserRole('admin'), 'district_admin');
      assert.equal(normalizeUserRole('operations_partner'), 'upazila_admin');
      assert.equal(normalizeUserRole('operational_officer'), 'upazila_admin');
      assert.equal(normalizeUserRole('finance'), 'account_officer');
      assert.equal(normalizeUserRole('support'), 'customer_care');
      assert.equal(normalizeUserRole('delivery_man'), 'delivery_rider');
      assert.equal(normalizeUserRole('dealer'), 'seller');
      assert.equal(normalizeUserRole('network_member'), 'networker');

      const deduped = normalizeRoleList(['dealer', 'vendor', 'seller', 'customer'], 'seller');
      assert.deepEqual(deduped, ['seller', 'customer']);
      assert.equal(getRoleVisibleName('upazila_admin', 'en'), 'Upazila Admin / Operational Officer');
      assert.equal(getRoleVisibleName('managing_director', 'en'), 'Managing Director');
      assert.equal(getRoleVisibleName('customer_care', 'en'), 'Customer Care Officer');
    });

    // 2. Super Admin RBAC Enforcement & Root Immutability
    await test('Restricts All User ID Management exclusively to Super Admin and protects immutable roots', async () => {
      const rootSa = makeDummyUserProfile('super_admin', FIXED_SUPER_ADMIN_ID);
      assert.equal(canAccessActiveUserList(rootSa), true);
      assert.equal(validateActiveUsersAccess(rootSa).authorized, true);
      assert.equal(validateActiveUsersAccess(null).errorCode, 401);

      for (const nonSaRole of APPROVED_ROLES.filter((r) => r !== 'super_admin')) {
        const user = makeDummyUserProfile(nonSaRole);
        assert.equal(
          canAccessActiveUserList(user),
          false,
          `Role '${nonSaRole}' must NOT access full User ID Management`
        );
        const access = validateActiveUsersAccess(user);
        assert.equal(access.authorized, false);
        assert.equal(access.errorCode, 403);
      }

      assert.equal(validateSuperAdminImmutability(FIXED_SUPER_ADMIN_ID, 'DELETE').allowed, false);
      assert.equal(validateSuperAdminImmutability(FIXED_SUPER_ADMIN_ID, 'CHANGE_ROLE').allowed, false);
      assert.equal(validateSuperAdminImmutability('AB-1000000001', 'DELETE').allowed, true); // Covered at companyAccountsAuthStore

      const tmpDir = makeTempDir('ab-rbac-');
      tempDirs.push(tmpDir);
      const generalPath = path.join(tmpDir, 'general.json');
      const companyPath = path.join(tmpDir, 'company.json');
      const generalStore = createGeneralUsersProfileStore(generalPath);
      const companyStore = createCompanyAccountsAuthStore(companyPath);

      const delRoot = await generalStore.deleteBySuperAdmin(FIXED_SUPER_ADMIN_ID);
      assert.equal(delRoot.success, false);
      assert.equal(delRoot.statusCode, 403);

      const downgradeRoot = await generalStore.updateProfile({
        targetId: FIXED_SUPER_ADMIN_ID,
        allowAdminFields: true,
        updates: { primaryRole: 'customer' }
      });
      assert.equal(downgradeRoot.success, false);
      assert.equal(downgradeRoot.statusCode, 403);

      const suspendRoot = await generalStore.updateStatusBySuperAdmin({
        targetId: FIXED_SUPER_ADMIN_ID,
        accountStatus: 'suspended'
      });
      assert.equal(suspendRoot.success, false);
      assert.equal(suspendRoot.statusCode, 403);

      const downgradeCompanyRoot = await companyStore.updateCompanyProfile({
        identifierOrUserId: 'AB-1000000001',
        allowAdminFields: true,
        updates: { primaryRole: 'networker' }
      });
      assert.equal(downgradeCompanyRoot.success, false);
      assert.equal(downgradeCompanyRoot.statusCode, 403);

      const suspendCompanyRoot = await companyStore.updateStatusBySuperAdmin({
        identifierOrUserId: 'AB-1000000001',
        accountStatus: 'suspended'
      });
      assert.equal(suspendCompanyRoot.success, false);
      assert.equal(suspendCompanyRoot.statusCode, 403);
    });

    // 3. Permanent Profile Edit, Multiline Service Address, Zone & Password Persistence (General Store)
    await test('Persists General User profile edits, multiline service address, role updates and password changes across store reload', async () => {
      const tmpDir = makeTempDir('ab-gen-');
      tempDirs.push(tmpDir);
      const storePath = path.join(tmpDir, 'general-users.json');

      const store1 = createGeneralUsersProfileStore(storePath);
      const created = await store1.createUser({
        email: 'staff.hr@aponbazar.test',
        fullName: 'Karim Ahmed',
        mobileNumber: '01712345678',
        password: 'InitialPass@2026',
        primaryRole: 'hr_officer',
        roles: ['hr_officer', 'customer']
      });
      assert.equal(created.success, true);
      assert.equal(created.statusCode, 201);
      assert.ok(created.user);
      assert.equal((created.user as unknown as Record<string, unknown>).passwordHash, undefined);

      // Legacy role assignment must be rejected
      const badRole = await store1.createUser({
        email: 'bad.role@aponbazar.test',
        fullName: 'Bad Role User',
        mobileNumber: '01799999999',
        password: 'BadRolePass@2026',
        primaryRole: 'finance' as unknown as UserRole
      });
      assert.equal(badRole.success, false);
      assert.equal(badRole.statusCode, 400);

      // Update profile with multiline fullServiceAddress, new mobile, email, role assignment
      const multilineAddress = 'House 24, Road 7\nBlock C, Kalibari Bazar\nThakurgaon Sadar - 5100';
      const updated = await store1.updateProfile({
        targetId: created.user.id,
        allowAdminFields: true,
        updates: {
          fullName: 'Karim Ahmed Chowdhury',
          email: 'karim.hr@aponbazar.test',
          mobileNumber: '01812345678',
          primaryRole: 'account_officer',
          roles: ['account_officer', 'hr_officer', 'customer'],
          zoneId: 'upz_435',
          mandatoryAddress: {
            fullServiceAddress: multilineAddress,
            area: 'Kalibari Bazar',
            postalCode: '5100'
          }
        }
      });
      assert.equal(updated.success, true);
      assert.equal(updated.user?.primaryRole, 'account_officer');
      assert.equal(updated.user?.mandatoryAddress?.fullServiceAddress, multilineAddress);

      // Self password change + Super Admin password reset
      const wrongSelfPw = await store1.changeOwnPassword({
        identifierOrUserId: created.user.id,
        currentPassword: 'WrongPassword1',
        newPassword: 'UpdatedSelf@2026'
      });
      assert.equal(wrongSelfPw.success, false);
      assert.equal(wrongSelfPw.statusCode, 401);

      const okSelfPw = await store1.changeOwnPassword({
        identifierOrUserId: created.user.id,
        currentPassword: 'InitialPass@2026',
        newPassword: 'UpdatedSelf@2026'
      });
      assert.equal(okSelfPw.success, true);

      // Re-instantiate store from disk to prove permanent persistence across restart/refresh
      const store2 = createGeneralUsersProfileStore(storePath);
      const reloaded = await store2.findById(created.user.id);
      assert.ok(reloaded);
      assert.equal(reloaded.fullName, 'Karim Ahmed Chowdhury');
      assert.equal(reloaded.email, 'karim.hr@aponbazar.test');
      assert.equal(reloaded.mobileNumber, '01812345678');
      assert.equal(reloaded.primaryRole, 'account_officer');
      assert.deepEqual(reloaded.roles, ['account_officer', 'hr_officer', 'customer']);
      assert.equal(reloaded.mandatoryAddress?.fullServiceAddress, multilineAddress);
      assert.equal(reloaded.zoneId, 'upz_435');

      const oldPwLogin = await store2.authenticateGeneralUser('karim.hr@aponbazar.test', 'InitialPass@2026');
      assert.equal(oldPwLogin.authenticated, false);
      assert.equal(oldPwLogin.statusCode, 401);

      const newPwLogin = await store2.authenticateGeneralUser('karim.hr@aponbazar.test', 'UpdatedSelf@2026');
      assert.equal(newPwLogin.authenticated, true);
      assert.equal(newPwLogin.statusCode, 200);
      assert.equal((newPwLogin.account as unknown as Record<string, unknown>)?.passwordHash, undefined);

      // Verify duplicate email returns 409 Conflict
      const dupEmail = await store2.createUser({
        email: 'karim.hr@aponbazar.test',
        fullName: 'Duplicate Email User',
        mobileNumber: '01788888888',
        password: 'DupPass@2026',
        primaryRole: 'customer'
      });
      assert.equal(dupEmail.success, false);
      assert.equal(dupEmail.statusCode, 409);
    });

    // 4. Seller/Dealer Profile Edit (Multiline Full Service Address & Zone) & Staff Password Reset Persistence
    await test('Persists Seller/Dealer multiline Full Service Address, Zone mapping, and password reset across reload', async () => {
      const tmpDir = makeTempDir('ab-staff-');
      tempDirs.push(tmpDir);
      const staffPath = path.join(tmpDir, 'staff-accounts.json');

      const staff1 = createStaffAccountsAuthStore(staffPath);
      const createdDealer = await staff1.createAccount({
        roleGroup: 'dealer',
        username: 'thakurgaon_seller_1',
        email: 'seller1@aponbazar.test',
        fullName: 'Rahman Enterprise',
        mobileNumber: '01755667788',
        password: 'DealerPass@2026',
        shopName: 'Rahman Enterprise',
        zoneId: 'upz_435',
        division: 'রংপুর',
        district: 'ঠাকুরগাঁও',
        upazila: 'ঠাকুরগাঁও সদর',
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin'
      });
      assert.equal(createdDealer.success, true);
      assert.ok(createdDealer.account);
      assert.equal(createdDealer.account.primaryRole, 'seller');

      const multilineDealerAddr = 'Shop #12, Ground Floor\nBazar Super Market\nThakurgaon Sadar, Thakurgaon';
      const edited = await staff1.updateOwnProfile({
        accountId: createdDealer.account.id,
        updates: {
          fullName: 'Rahman Agro & Departmental Dealer',
          email: 'rahman.updated@aponbazar.test',
          mobileNumber: '01955667788',
          shopName: 'Rahman Agro Store',
          zoneId: 'upz_435',
          mandatoryAddress: {
            fullServiceAddress: multilineDealerAddr,
            area: 'Bazar Super Market',
            postalCode: '5100'
          }
        }
      });
      assert.equal(edited.success, true);
      assert.equal(edited.account?.mandatoryAddress?.fullServiceAddress, multilineDealerAddr);

      const resetRes = await staff1.resetPasswordFlexibleBySuperAdmin({
        accountId: createdDealer.account.id,
        newPassword: 'ResetSeller#2026',
        forceChangeOnNextLogin: false,
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin'
      });
      assert.equal(resetRes.success, true);

      // Reload store
      const staff2 = createStaffAccountsAuthStore(staffPath);
      const reloaded = await staff2.findStaffById(createdDealer.account.id);
      assert.ok(reloaded);
      assert.equal(reloaded.fullName, 'Rahman Agro & Departmental Dealer');
      assert.equal(reloaded.email, 'rahman.updated@aponbazar.test');
      assert.equal(reloaded.mobileNumber, '01955667788');
      assert.equal(reloaded.shopName, 'Rahman Agro Store');
      assert.equal(reloaded.zoneId, 'upz_435');
      assert.equal(reloaded.mandatoryAddress?.fullServiceAddress, multilineDealerAddr);

      const failOld = await staff2.authenticateStaff('thakurgaon_seller_1', 'DealerPass@2026');
      assert.equal(failOld.authenticated, false);
      const passNew = await staff2.authenticateStaff('thakurgaon_seller_1', 'ResetSeller#2026');
      assert.equal(passNew.authenticated, true);
    });

    // 5. Customer Store Permanent Profile, Password Edit & Safe Demo Account Cleanup (Preserving Genuine Users & Ledger Links)
    await test('Preserves genuine accounts (even incomplete profiles) & ledger-linked IDs during safe cleanup while deleting unlinked test accounts', async () => {
      const tmpDir = makeTempDir('ab-cleanup-');
      tempDirs.push(tmpDir);
      const generalPath = path.join(tmpDir, 'general.json');
      const staffPath = path.join(tmpDir, 'staff.json');
      const customerPath = path.join(tmpDir, 'customer.json');

      const gen = createGeneralUsersProfileStore(generalPath);
      const cust = createCustomerLedgerStore(customerPath);

      // Seed a confirmed demo account ID + a genuine user with incomplete profile
      await gen.createUser({
        id: 'usr-admin-02', // Confirmed demo ID
        username: 'demo_admin_02',
        email: 'demo.admin02@aponbazar.test',
        fullName: 'Demo Seed Admin',
        mobileNumber: '01700000002',
        password: 'DemoPass@2026',
        primaryRole: 'district_admin'
      });

      const genuineIncomplete = await gen.createUser({
        id: 'usr-real-incomplete-99',
        username: 'real_incomplete',
        email: 'real.incomplete@aponbazar.test',
        fullName: 'Genuine Customer Minimal',
        mobileNumber: '01611223344',
        password: 'RealUser@2026',
        primaryRole: 'customer'
      });
      assert.equal(genuineIncomplete.success, true);

      // Run purgeConfirmedDemoUsers -> must remove ONLY confirmed demo ID, keeping root SA & genuine incomplete user
      const purgeRes = await gen.purgeConfirmedDemoUsers();
      assert.deepEqual(purgeRes.removedIds, ['usr-admin-02']);

      const allGenAfterPurge = await gen.listSanitized();
      assert.ok(allGenAfterPurge.some((u) => u.id === FIXED_SUPER_ADMIN_ID));
      assert.ok(allGenAfterPurge.some((u) => u.id === 'usr-real-incomplete-99'));
      assert.equal(allGenAfterPurge.some((u) => u.id === 'usr-admin-02'), false);

      // Write legacy staff store payload to verify purgeConfirmedDemoStaff + protectIds
      fs.writeFileSync(
        staffPath,
        JSON.stringify({
          version: 1,
          accounts: [
            {
              id: 'usr-rider-06',
              username: 'rider06',
              permanentMemberId: 'AponR-000001',
              aponUniqueId: 'AponR-000001',
              fullName: 'Seeded Protected Rider',
              email: 'rider06@aponbazar.test',
              mobileNumber: '01711000006',
              roleGroup: 'rider',
              primaryRole: 'delivery_rider',
              roles: ['delivery_rider'],
              accountStatus: 'active',
              mustChangePassword: false,
              passwordSetBySuperAdmin: false,
              passwordHash: '',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z'
            },
            {
              id: 'usr-rider-08',
              username: 'rider08',
              permanentMemberId: 'AponR-000002',
              aponUniqueId: 'AponR-000002',
              fullName: 'Seeded Unlinked Demo Rider',
              email: 'rider08@aponbazar.test',
              mobileNumber: '01711000008',
              roleGroup: 'rider',
              primaryRole: 'delivery_rider',
              roles: ['delivery_rider'],
              accountStatus: 'active',
              mustChangePassword: false,
              passwordSetBySuperAdmin: false,
              passwordHash: '',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z'
            },
            {
              id: 'usr-real-rider-1',
              username: 'realrider1',
              permanentMemberId: 'AponR-000003',
              aponUniqueId: 'AponR-000003',
              fullName: 'Genuine Registered Rider',
              email: 'realrider@aponbazar.test',
              mobileNumber: '01711000099',
              roleGroup: 'rider',
              primaryRole: 'delivery_rider',
              roles: ['delivery_rider'],
              accountStatus: 'active',
              mustChangePassword: false,
              passwordSetBySuperAdmin: true,
              passwordHash: '',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z'
            }
          ],
          auditLogs: []
        }),
        'utf8'
      );
      const staffFromLegacy = createStaffAccountsAuthStore(staffPath);
      const staffCleanup = await staffFromLegacy.purgeConfirmedDemoStaff(new Set(['usr-rider-06']));
      assert.deepEqual(staffCleanup.skippedIds, ['usr-rider-06']);
      assert.deepEqual(staffCleanup.removedIds, ['usr-rider-08']);
      const remainingStaff = await staffFromLegacy.listAccounts();
      assert.equal(remainingStaff.some((s) => s.id === 'usr-rider-06'), true);
      assert.equal(remainingStaff.some((s) => s.id === 'usr-real-rider-1'), true);
      assert.equal(remainingStaff.some((s) => s.id === 'usr-rider-08'), false);

      // Customer ledger foreign-key protection
      await cust.upsertRegisteredCustomerAccount({
        userId: 'usr-cust-linked',
        customerId: 'AB-1000000901',
        username: 'AB-1000000901',
        fullName: 'Linked Customer',
        mobileNumber: '01722334455',
        email: 'linked@aponbazar.test',
        plainPassword: 'CustPass@2026',
        sponsorId: 'AB-1000000001',
        placementParentId: 'AB-1000000001',
        placementPosition: 'LEFT',
        placementLevel: 2,
        registeredAt: '2026-02-01T00:00:00.000Z'
      });

      await cust.recordWalletTransaction({
        userId: 'usr-cust-linked',
        customerId: 'AB-1000000901',
        walletType: 'main',
        type: 'credit',
        amount: 500,
        source: 'deposit',
        description: 'Genuine wallet deposit'
      });

      const blockedDel = await cust.deleteCustomerSafely({ targetId: 'AB-1000000901' });
      assert.equal(blockedDel.success, false);
      assert.equal(blockedDel.statusCode, 409);

      // Update profile & password on linked customer and verify across reload
      const custEdit = await cust.updateCustomerProfile({
        targetId: 'AB-1000000901',
        allowAdminFields: true,
        updates: {
          fullName: 'Linked Customer Updated',
          mobileNumber: '01822334455',
          email: 'linked.updated@aponbazar.test',
          primaryRole: 'networker',
          roles: ['networker', 'customer']
        }
      });
      assert.equal(custEdit.success, true);

      const custPwReset = await cust.resetPasswordBySuperAdmin({
        targetId: 'AB-1000000901',
        newPassword: 'NewCustPass@2026'
      });
      assert.equal(custPwReset.success, true);

      const custReload = createCustomerLedgerStore(customerPath);
      const loadedCust = await custReload.findAccountByUserIdOrCustomerId('AB-1000000901');
      assert.ok(loadedCust);
      assert.equal(loadedCust.fullName, 'Linked Customer Updated');
      assert.equal(loadedCust.primaryRole, 'networker');
      assert.equal(loadedCust.mobileNumber, '01822334455');

      // Also verify an unlinked account can be deleted cleanly when safe
      await custReload.upsertRegisteredCustomerAccount({
        userId: 'usr-cust-unlinked',
        customerId: 'AB-1000000902',
        username: 'AB-1000000902',
        fullName: 'Unlinked Test Customer',
        mobileNumber: '01733445566',
        email: 'unlinked@aponbazar.test',
        plainPassword: 'CustPass@2026',
        sponsorId: 'AB-1000000001',
        placementParentId: 'AB-1000000001',
        placementPosition: 'RIGHT',
        placementLevel: 2,
        registeredAt: '2026-02-01T00:00:00.000Z'
      });
      const safeDel = await custReload.deleteCustomerSafely({ targetId: 'AB-1000000902' });
      assert.equal(safeDel.success, true);
      assert.equal(safeDel.statusCode, 200);
    });

    console.log(`\nAll ${passed} Super Admin RBAC, persistence & safe cleanup tests passed!`);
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

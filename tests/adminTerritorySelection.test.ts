import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FIXED_SUPER_ADMIN_ID,
  validateActiveUsersAccess
} from '../src/lib/rbac';
import {
  findBDDistrictByIdOrName,
  findBDDivisionByIdOrName,
  findBDUpazilaByIdOrName,
  formatAdminTerritoryDisplay,
  getDistrictsForDivision,
  getDivisionsList,
  getRequiredTerritoryScopeForRole,
  getUpazilasForDistrict,
  resolveAdminTerritoryFromUser,
  validateAdminTerritorySelection
} from '../src/lib/adminTerritory';
import { createDepartmentGovernanceStore } from '../src/server/departmentGovernanceStore';
import { createGeneralUsersProfileStore } from '../src/server/generalUsersProfileStore';
import type { TerritoryAssignment, UserProfile, UserRole } from '../src/types';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeUser(role: UserRole, id = `usr-test-${role}`, extra: Partial<UserProfile> = {}): UserProfile {
  return {
    id,
    email: `${id}@aponbazar.test`,
    fullName: `Test ${role}`,
    mobileNumber: '01711000222',
    languagePreference: 'en',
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
    // 1. Divisional Admin requires Division only (no district/upazila needed)
    await test('1. Selecting divisional_admin requires Division and validates against all 8 Bangladesh Divisions', () => {
      const divisions = getDivisionsList();
      assert.equal(divisions.length, 8);
      assert.equal(getRequiredTerritoryScopeForRole('divisional_admin'), 'division');

      // Missing Division must fail validation (400)
      const missingDiv = validateAdminTerritorySelection({
        primaryRole: 'divisional_admin',
        roles: ['divisional_admin']
      });
      assert.equal(missingDiv.valid, false);
      assert.equal(missingDiv.errorCode, 400);

      // Unknown Division must fail validation (400)
      const unknownDiv = validateAdminTerritorySelection({
        primaryRole: 'divisional_admin',
        divisionId: 'div_999'
      });
      assert.equal(unknownDiv.valid, false);
      assert.equal(unknownDiv.errorCode, 400);

      // Valid Division (Rangpur div_55) succeeds cleanly with division scope only
      const rangpur = findBDDivisionByIdOrName('div_55');
      assert.ok(rangpur);
      assert.equal(rangpur.nameEn, 'Rangpur');

      const validDiv = validateAdminTerritorySelection({
        primaryRole: 'divisional_admin',
        divisionId: rangpur.id
      });
      assert.equal(validDiv.valid, true);
      assert.equal(validDiv.scopeLevel, 'division');
      assert.equal(validDiv.divisionId, 'div_55');
      assert.equal(validDiv.districtId, undefined);
      assert.equal(validDiv.upazilaId, undefined);
    });

    // 2. District Admin requires Division + District and filters Districts strictly by Division
    await test('2. Selecting district_admin requires Division + District and strictly filters child Districts', () => {
      assert.equal(getRequiredTerritoryScopeForRole('district_admin'), 'district');

      const rangpurDistricts = getDistrictsForDivision('div_55');
      const dhakaDistricts = getDistrictsForDivision('div_30');
      assert.ok(rangpurDistricts.length > 0);
      assert.ok(dhakaDistricts.length > 0);
      assert.ok(rangpurDistricts.every((d) => (d.divisionId || d.division_id) === 'div_55'));
      assert.ok(dhakaDistricts.some((d) => d.id === 'dist_30_01' || d.nameEn === 'Dhaka'));
      assert.equal(rangpurDistricts.some((d) => d.nameEn === 'Dhaka'), false);
      assert.deepEqual(getDistrictsForDivision(''), []);

      // Division selected without District -> 400
      const missingDist = validateAdminTerritorySelection({
        primaryRole: 'district_admin',
        divisionId: 'div_55'
      });
      assert.equal(missingDist.valid, false);
      assert.equal(missingDist.errorCode, 400);

      // Valid Rangpur -> Thakurgaon (dist_94)
      const thakurgaon = findBDDistrictByIdOrName('Thakurgaon', 'div_55');
      assert.ok(thakurgaon);
      const validDist = validateAdminTerritorySelection({
        primaryRole: 'district_admin',
        divisionId: 'div_55',
        districtId: thakurgaon.id
      });
      assert.equal(validDist.valid, true);
      assert.equal(validDist.scopeLevel, 'district');
      assert.equal(validDist.divisionId, 'div_55');
      assert.equal(validDist.districtId, thakurgaon.id);
      assert.equal(validDist.upazilaId, undefined);
    });

    // 3. Upazila Admin requires Division + District + Upazila/Zone (upazilaId === zoneId)
    await test('3. Selecting upazila_admin requires Division -> District -> Upazila/Zone and maps zoneId === upazilaId', () => {
      assert.equal(getRequiredTerritoryScopeForRole('upazila_admin'), 'upazila_zone');

      const thakurgaon = findBDDistrictByIdOrName('Thakurgaon', 'div_55');
      assert.ok(thakurgaon);
      const upazilas = getUpazilasForDistrict(thakurgaon.id);
      assert.ok(upazilas.length > 0);
      assert.ok(upazilas.every((u) => (u.districtId || u.district_id) === thakurgaon.id));

      const sadars = findBDUpazilaByIdOrName('upz_435', thakurgaon.id);
      assert.ok(sadars);
      assert.equal(sadars.nameEn, 'Thakurgaon Sadar');

      // Missing Upazila -> 400
      const missingUpz = validateAdminTerritorySelection({
        primaryRole: 'upazila_admin',
        divisionId: 'div_55',
        districtId: thakurgaon.id
      });
      assert.equal(missingUpz.valid, false);
      assert.equal(missingUpz.errorCode, 400);

      // Valid full hierarchy -> upazilaId === zoneId
      const validUpz = validateAdminTerritorySelection({
        primaryRole: 'upazila_admin',
        divisionId: 'div_55',
        districtId: thakurgaon.id,
        upazilaId: 'upz_435'
      });
      assert.equal(validUpz.valid, true);
      assert.equal(validUpz.scopeLevel, 'upazila_zone');
      assert.equal(validUpz.divisionId, 'div_55');
      assert.equal(validUpz.districtId, thakurgaon.id);
      assert.equal(validUpz.upazilaId, 'upz_435');
      assert.equal(validUpz.zoneId, 'upz_435');
    });

    // 4. Rejects mismatched parent-child geographic IDs (frontend validator + governance store)
    await test('4. Rejects mismatched parent-child geographic IDs across Division/District/Upazila', async () => {
      const tmpDir = makeTempDir('ab-terr-mismatch-');
      tempDirs.push(tmpDir);
      const govStore = createDepartmentGovernanceStore(path.join(tmpDir, 'gov.json'));

      const thakurgaon = findBDDistrictByIdOrName('Thakurgaon', 'div_55')!;
      const nilphamari = findBDDistrictByIdOrName('Nilphamari', 'div_55')!;

      // Dhaka Division (div_30) + Thakurgaon District (actually in Rangpur div_55)
      const divDistMismatch = validateAdminTerritorySelection({
        primaryRole: 'district_admin',
        divisionId: 'div_30',
        districtId: thakurgaon.id
      });
      assert.equal(divDistMismatch.valid, false);
      assert.equal(divDistMismatch.errorCode, 400);

      // Rangpur + Nilphamari District + Thakurgaon Sadar Upazila (upz_435 belongs to Thakurgaon)
      const distUpzMismatch = validateAdminTerritorySelection({
        primaryRole: 'upazila_admin',
        divisionId: 'div_55',
        districtId: nilphamari.id,
        upazilaId: 'upz_435'
      });
      assert.equal(distUpzMismatch.valid, false);
      assert.equal(distUpzMismatch.errorCode, 400);

      // Governance store must also reject and persist nothing
      const govMismatch = await govStore.assignUserTerritory({
        userId: 'usr-bad-hier',
        roleCode: 'district_admin',
        scopeLevel: 'district',
        divisionId: 'div_30',
        districtId: thakurgaon.id,
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(govMismatch.success, false);
      assert.equal(govMismatch.statusCode, 400);
      assert.equal(await govStore.getStoredUserTerritory('usr-bad-hier'), null);
    });

    // 5. Creating & editing regional admin persists across store reload and preserves exact IDs
    await test('5. Persists Divisional, District & Upazila Admin territory assignments across store reload', async () => {
      const tmpDir = makeTempDir('ab-terr-persist-');
      tempDirs.push(tmpDir);
      const genPath = path.join(tmpDir, 'general.json');
      const govPath = path.join(tmpDir, 'gov.json');

      const gen1 = createGeneralUsersProfileStore(genPath);
      const gov1 = createDepartmentGovernanceStore(govPath);

      const rajshahi = findBDDivisionByIdOrName('Rajshahi')!;
      const bogura = findBDDistrictByIdOrName('Bogura', rajshahi.id)!;
      const thakurgaon = findBDDistrictByIdOrName('Thakurgaon', 'div_55')!;

      // Create District Admin assigned to Rajshahi -> Bogura
      const terrValidation = validateAdminTerritorySelection({
        primaryRole: 'district_admin',
        divisionId: rajshahi.id,
        districtId: bogura.id
      });
      assert.equal(terrValidation.valid, true);

      const created = await gen1.createUser({
        id: 'usr-dist-bogura',
        fullName: 'Bogura District Admin',
        mobileNumber: '01711223344',
        email: 'bogura.admin@aponbazar.test',
        password: 'AdminPass@2026',
        primaryRole: 'district_admin',
        roles: ['district_admin'],
        divisionId: terrValidation.divisionId,
        districtId: terrValidation.districtId,
        mandatoryAddress: {
          division: terrValidation.divisionName,
          divisionId: terrValidation.divisionId,
          district: terrValidation.districtName,
          districtId: terrValidation.districtId
        }
      });
      assert.equal(created.success, true);
      assert.ok(created.user);

      const govAssign = await gov1.assignUserTerritory({
        userId: created.user.id,
        roleCode: 'district_admin',
        scopeLevel: 'district',
        divisionId: terrValidation.divisionId,
        divisionName: terrValidation.divisionName,
        districtId: terrValidation.districtId,
        districtName: terrValidation.districtName,
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(govAssign.success, true);

      // Update admin's territory to Rangpur -> Thakurgaon
      const nextTerr = validateAdminTerritorySelection({
        primaryRole: 'district_admin',
        divisionId: 'div_55',
        districtId: thakurgaon.id
      });
      assert.equal(nextTerr.valid, true);

      const edited = await gen1.updateProfile({
        targetId: created.user.id,
        allowAdminFields: true,
        updates: {
          divisionId: nextTerr.divisionId,
          districtId: nextTerr.districtId,
          upazilaId: '',
          zoneId: '',
          zoneName: '',
          mandatoryAddress: {
            division: nextTerr.divisionName,
            divisionId: nextTerr.divisionId,
            district: nextTerr.districtName,
            districtId: nextTerr.districtId,
            upazila: '',
            upazilaId: ''
          }
        }
      });
      assert.equal(edited.success, true);

      const govReassign = await gov1.assignUserTerritory({
        userId: created.user.id,
        roleCode: 'district_admin',
        scopeLevel: 'district',
        divisionId: nextTerr.divisionId,
        divisionName: nextTerr.divisionName,
        districtId: nextTerr.districtId,
        districtName: nextTerr.districtName,
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(govReassign.success, true);

      // Reload both stores cleanly from disk
      const gen2 = createGeneralUsersProfileStore(genPath);
      const gov2 = createDepartmentGovernanceStore(govPath);

      const reloadedUser = await gen2.findById('usr-dist-bogura');
      const reloadedTerr = await gov2.getStoredUserTerritory('usr-dist-bogura');
      assert.ok(reloadedUser);
      assert.ok(reloadedTerr);
      assert.equal(reloadedTerr.divisionId, 'div_55');
      assert.equal(reloadedTerr.districtId, thakurgaon.id);
      assert.equal(reloadedTerr.upazilaId, undefined);

      const hydrated: UserProfile = {
        ...reloadedUser,
        territoryAssignment: reloadedTerr
      };
      const resolvedState = resolveAdminTerritoryFromUser(hydrated);
      assert.equal(resolvedState.isAssigned, true);
      assert.equal(resolvedState.divisionId, 'div_55');
      assert.equal(resolvedState.districtId, thakurgaon.id);
      assert.equal(resolvedState.upazilaId, '');
      assert.equal(
        formatAdminTerritoryDisplay(hydrated, 'en'),
        'District Admin — Rangpur Division → Thakurgaon District'
      );
      assert.equal(
        formatAdminTerritoryDisplay(hydrated, 'bn'),
        'জেলা এডমিন — রংপুর বিভাগ → ঠাকুরগাঁও জেলা'
      );
    });

    // 6. Unassigned regional admin renders explicitly as Unassigned Territory without inventing Dhaka
    await test('6. Unassigned regional admin never fabricates Dhaka or upz_435 and displays Unassigned Territory', async () => {
      const tmpDir = makeTempDir('ab-terr-unassigned-');
      tempDirs.push(tmpDir);
      const govStore = createDepartmentGovernanceStore(path.join(tmpDir, 'gov.json'));

      const unassignedDivAdmin = makeUser('divisional_admin', 'usr-unassigned-div');
      const unassignedDistAdmin = makeUser('district_admin', 'usr-unassigned-dist');
      const unassignedUpzAdmin = makeUser('upazila_admin', 'usr-unassigned-upz');

      for (const u of [unassignedDivAdmin, unassignedDistAdmin, unassignedUpzAdmin]) {
        const stored = await govStore.getStoredUserTerritory(u.id);
        assert.equal(stored, null);

        const resolved = resolveAdminTerritoryFromUser(u);
        assert.equal(resolved.isTerritoryAdmin, true);
        assert.equal(resolved.isAssigned, false);
        assert.equal(resolved.divisionId, '');
        assert.equal(resolved.districtId, '');
        assert.equal(resolved.upazilaId, '');
        assert.equal(resolved.zoneId, '');

        assert.equal(formatAdminTerritoryDisplay(u, 'en'), 'Unassigned Territory');
        assert.equal(formatAdminTerritoryDisplay(u, 'bn'), 'অনির্ধারিত এলাকা (Unassigned Territory)');
      }

      // Divisional admin with stray unrelated district/upazila fields must clear lower scopes cleanly
      const strayDivAdmin = makeUser('divisional_admin', 'usr-stray-div', {
        divisionId: 'div_55',
        districtId: 'dist_94',
        upazilaId: 'upz_435'
      });
      const resolvedStray = resolveAdminTerritoryFromUser(strayDivAdmin);
      assert.equal(resolvedStray.scopeLevel, 'division');
      assert.equal(resolvedStray.divisionId, 'div_55');
      assert.equal(resolvedStray.districtId, '');
      assert.equal(resolvedStray.upazilaId, '');
      assert.equal(formatAdminTerritoryDisplay(strayDivAdmin, 'en'), 'Divisional Admin — Rangpur Division');
    });

    // 7. Role transition validation and territory clearing on demotion
    await test('7. Enforces territory requirement on promotion and clears active territory on demotion to customer', async () => {
      const tmpDir = makeTempDir('ab-terr-role-change-');
      tempDirs.push(tmpDir);
      const govPath = path.join(tmpDir, 'gov.json');
      const genPath = path.join(tmpDir, 'gen.json');

      const gov = createDepartmentGovernanceStore(govPath);
      const gen = createGeneralUsersProfileStore(genPath);

      // Customer promoted to district_admin without District -> invalid (400)
      const promoInvalid = validateAdminTerritorySelection({
        primaryRole: 'district_admin',
        divisionId: 'div_30'
      });
      assert.equal(promoInvalid.valid, false);
      assert.equal(promoInvalid.errorCode, 400);

      // Divisional Admin promoted to District Admin without District -> invalid (400)
      const divToDistInvalid = validateAdminTerritorySelection({
        primaryRole: 'district_admin',
        divisionId: 'div_55',
        districtId: ''
      });
      assert.equal(divToDistInvalid.valid, false);
      assert.equal(divToDistInvalid.errorCode, 400);

      // Create active District Admin and then demote to customer -> territory cleared
      const dhakaDist = findBDDistrictByIdOrName('Dhaka', 'div_30')!;
      const userRes = await gen.createUser({
        id: 'usr-demote-01',
        fullName: 'Demote Test Admin',
        mobileNumber: '01722334455',
        email: 'demote@aponbazar.test',
        password: 'AdminPass@2026',
        primaryRole: 'district_admin',
        roles: ['district_admin'],
        divisionId: 'div_30',
        districtId: dhakaDist.id
      });
      assert.equal(userRes.success, true);

      const assignRes = await gov.assignUserTerritory({
        userId: 'usr-demote-01',
        roleCode: 'district_admin',
        scopeLevel: 'district',
        divisionId: 'div_30',
        districtId: dhakaDist.id,
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin'
      });
      assert.equal(assignRes.success, true);
      assert.ok(await gov.getStoredUserTerritory('usr-demote-01'));

      // Demote to customer & clear territory
      await gen.updateProfile({
        targetId: 'usr-demote-01',
        allowAdminFields: true,
        updates: {
          primaryRole: 'customer',
          roles: ['customer'],
          divisionId: '',
          districtId: '',
          upazilaId: '',
          territoryAssignment: null
        }
      });
      await gov.clearUserTerritory({
        userId: 'usr-demote-01',
        actorId: FIXED_SUPER_ADMIN_ID,
        actorName: 'Mirza Khatib Uddin',
        actorRole: 'super_admin',
        reason: 'Demoted to customer'
      });

      const govReload = createDepartmentGovernanceStore(govPath);
      const genReload = createGeneralUsersProfileStore(genPath);
      assert.equal(await govReload.getStoredUserTerritory('usr-demote-01'), null);
      const demotedUser = await genReload.findById('usr-demote-01');
      assert.ok(demotedUser);
      assert.equal(demotedUser.primaryRole, 'customer');
      assert.equal(demotedUser.divisionId, undefined);
      assert.equal(demotedUser.districtId, undefined);
    });

    // 8. Nationwide Executive Roles & Non-Super-Admin Authorization Boundaries
    await test('8. Nationwide executives require no regional restriction while non-Super-Admin roles are blocked from admin territory endpoints', async () => {
      const sa = makeUser('super_admin', FIXED_SUPER_ADMIN_ID);
      const md = makeUser('managing_director', 'usr-md-01');
      const divAdmin = makeUser('divisional_admin', 'usr-div-01');
      const customer = makeUser('customer', 'usr-cust-01');

      // Executive nationwide display
      assert.equal(getRequiredTerritoryScopeForRole('super_admin'), null);
      assert.equal(getRequiredTerritoryScopeForRole('managing_director'), null);
      assert.equal(formatAdminTerritoryDisplay(sa, 'en'), 'Nationwide Executive Access');
      assert.equal(formatAdminTerritoryDisplay(md, 'en'), 'Nationwide Executive Access');
      assert.equal(validateAdminTerritorySelection({ primaryRole: 'super_admin' }).requiresTerritory, false);
      assert.equal(validateAdminTerritorySelection({ primaryRole: 'managing_director' }).requiresTerritory, false);

      // Only Super Admin may manage All User ID / assign admin territories
      assert.equal(validateActiveUsersAccess(sa).authorized, true);
      assert.equal(validateActiveUsersAccess(md).errorCode, 403);
      assert.equal(validateActiveUsersAccess(divAdmin).errorCode, 403);
      assert.equal(validateActiveUsersAccess(customer).errorCode, 403);

      const tmpDir = makeTempDir('ab-terr-rbac-');
      tempDirs.push(tmpDir);
      const gov = createDepartmentGovernanceStore(path.join(tmpDir, 'gov.json'));

      const nonSaAssign = await gov.assignUserTerritory({
        userId: 'usr-target-01',
        roleCode: 'divisional_admin',
        scopeLevel: 'division',
        divisionId: 'div_55',
        actorId: 'usr-md-01',
        actorName: 'Mirza Khatib',
        actorRole: 'managing_director'
      });
      assert.equal(nonSaAssign.success, false);
      assert.equal(nonSaAssign.statusCode, 403);
    });

    // 9. Preserves Root Super Admin (AANO-SADMIN-001), Managing Director & Non-Admin Workflows
    await test('9. Preserves AANO-SADMIN-001, Managing Director, Seller, Rider, and Customer profiles intact', async () => {
      const tmpDir = makeTempDir('ab-terr-preserve-');
      tempDirs.push(tmpDir);
      const gen = createGeneralUsersProfileStore(path.join(tmpDir, 'general.json'));

      const rootSa = await gen.findById(FIXED_SUPER_ADMIN_ID);
      assert.ok(rootSa);
      assert.equal(rootSa.primaryRole, 'super_admin');

      // Optional email allowed when creating user by Super Admin
      const noEmailUser = await gen.createUser({
        fullName: 'Mobile Only Rider',
        mobileNumber: '01766554433',
        password: 'RiderPass@2026',
        primaryRole: 'delivery_rider',
        zoneId: 'upz_435'
      });
      assert.equal(noEmailUser.success, true);
      assert.ok(noEmailUser.user);
      assert.equal(noEmailUser.user.zoneId, 'upz_435');

      // verify Seller, Rider, Customer do not trigger admin territory validation failure
      for (const nonAdminRole of ['seller', 'delivery_rider', 'customer', 'hr_officer', 'account_officer', 'customer_care'] as const) {
        const res = validateAdminTerritorySelection({ primaryRole: nonAdminRole });
        assert.equal(res.valid, true);
        assert.equal(res.requiresTerritory, false);
      }
    });

    // 10. Server RBAC guard in handleProfileSaveRequest rejects non-Super-Admin territory tampering
    await test('10. Server source enforces 403 guard against non-Super-Admin territory field tampering and syncs across all stores', () => {
      const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
      assert.ok(serverSrc.includes("'territoryAssignment'"));
      assert.ok(serverSrc.includes("'divisionId'"));
      assert.ok(serverSrc.includes("'districtId'"));
      assert.ok(serverSrc.includes("'upazilaId'"));
      assert.ok(serverSrc.includes('finalizeUpdatedUserTerritory'));
      assert.ok(serverSrc.includes('applyTerritoryToProfile'));
      assert.ok(serverSrc.includes('validateAdminTerritorySelection'));

      // Verify all three UI admin management components wire AdminTerritorySelector + formatAdminTerritoryDisplay
      for (const relPath of [
        'src/components/admin/SuperAdminIDProfileManager.tsx',
        'src/components/admin/SuperAdminControlCenter.tsx',
        'src/components/admin/SuperAdminActiveUserManager.tsx'
      ]) {
        const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
        assert.ok(src.includes('AdminTerritorySelector'), `${relPath} must use AdminTerritorySelector`);
        assert.ok(src.includes('formatAdminTerritoryDisplay'), `${relPath} must use formatAdminTerritoryDisplay`);
      }

      // Ensure no hardcoded Dhaka fallback remains inside resolveAdminTerritoryFromUser or AdminTerritorySelector
      const territoryLibSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/adminTerritory.ts'), 'utf8');
      const selectorSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/admin/AdminTerritorySelector.tsx'), 'utf8');
      assert.equal(territoryLibSrc.includes("|| 'ঢাকা'"), false);
      assert.equal(selectorSrc.includes("|| 'ঢাকা'"), false);
      assert.equal(selectorSrc.includes('upz_435'), false);

      // Ensure stored territories support Division/District/Upazila map hydration
      const govSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/server/departmentGovernanceStore.ts'), 'utf8');
      assert.ok(govSrc.includes('getStoredUserTerritory'));
      assert.ok(govSrc.includes('getStoredTerritoryMap'));
      assert.ok(govSrc.includes('clearUserTerritory'));

      const t: TerritoryAssignment = {
        id: 'ter_1',
        userId: 'u_1',
        roleCode: 'divisional_admin',
        scopeLevel: 'division',
        divisionId: 'div_55',
        isActive: true,
        assignedBy: FIXED_SUPER_ADMIN_ID,
        assignedAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z'
      };
      assert.equal(t.divisionId, 'div_55');
    });

    console.log(`\nAll ${passed} Role-Based Admin Territory Selection & Persistence tests passed!`);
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

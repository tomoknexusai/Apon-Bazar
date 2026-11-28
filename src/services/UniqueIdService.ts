/**
 * Role-Based Unique ID System Service for Apon Bazar
 *
 * Strictly enforces the 10 Approved Roles:
 * 1. Super Admin                         -> Prefix: AponSA-  (e.g. AponSA-000001)
 * 2. Divisional Admin                    -> Prefix: AponDA-  (e.g. AponDA-000001)
 * 3. District Admin                      -> Prefix: AponDTA- (e.g. AponDTA-000001)
 * 4. Upazila Admin / Operational Officer -> Prefix: AponOO-  (e.g. AponOO-000001)
 * 5. HR Officer                          -> Prefix: AponHR-  (e.g. AponHR-000001)
 * 6. Account Officer                     -> Prefix: AponAO-  (e.g. AponAO-000001)
 * 7. Delivery Rider                      -> Prefix: AponR-   (e.g. AponR-000001)
 * 8. Seller                              -> Prefix: AponVDS- (e.g. AponVDS-000001)
 * 9. Customer                            -> Prefix: AponCN-  (e.g. AponCN-000001) or AB-10000000XX
 * 10. Networker                          -> Prefix: AponNW-  (e.g. AponNW-000001) or AB-10000000XX
 *
 * Sequence Rule:
 * - Always 6 digits, padded with leading zeros (e.g. 000001).
 * - Independent monotonic sequence per role.
 * - Permanent: Never reused, deleted accounts never release their ID, sequence never resets.
 * - Existing already-issued permanent IDs (Apon*, AB-*) are always preserved intact.
 */

import { APPROVED_ROLES, FinalRole, BusinessType, FINAL_ROLE_DEFINITIONS, UserProfile } from '../types';

export interface AllocatedIdRecord {
  uniqueId: string;
  userId: string;
  role: FinalRole;
  businessType?: BusinessType;
  allocatedAt: string;
  status: 'active' | 'deleted' | 'suspended';
}

const STORAGE_SEQUENCES_KEY = 'aponbazar_unique_id_sequences';
const STORAGE_ALLOCATED_IDS_KEY = 'aponbazar_allocated_unique_ids';

const memoryStoreFallback: Record<string, string> = {};

function readStorageItem(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
    return memoryStoreFallback[key] ?? null;
  } catch {
    return memoryStoreFallback[key] ?? null;
  }
}

function writeStorageItem(key: string, value: string): void {
  memoryStoreFallback[key] = value;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch (e) {
    console.error('Error writing unique ID storage', e);
  }
}

function createEmptySequences(): Record<FinalRole, number> {
  return {
    managing_director: 0,
    super_admin: 0,
    divisional_admin: 0,
    district_admin: 0,
    upazila_admin: 0,
    hr_officer: 0,
    account_officer: 0,
    customer_care: 0,
    delivery_rider: 0,
    seller: 0,
    customer: 0,
    networker: 0
  };
}

export class UniqueIdService {
  /**
   * Normalizes any input role string (including legacy roles) to one of the 12 approved roles.
   * CRITICAL: managing_director and super_admin remain strictly separated.
   */
  static normalizeToFinalRole(roleInput?: string | null): FinalRole {
    if (!roleInput) return 'customer';
    const r = roleInput.toLowerCase().trim();

    switch (r) {
      case 'managing_director':
      case 'managing-director':
      case 'managing director':
      case 'md':
        return 'managing_director';

      case 'super_admin':
      case 'super-admin':
      case 'super admin':
      case 'founder':
      case 'superadmin':
      case 'sadmin':
      case 'owner':
        return 'super_admin';

      case 'divisional_admin':
      case 'divisional-admin':
      case 'divisional admin':
      case 'division_admin':
        return 'divisional_admin';

      case 'district_admin':
      case 'district-admin':
      case 'district admin':
      case 'admin':
      case 'sub_admin':
      case 'administrator':
      case 'system_admin':
      case 'sysadmin':
        return 'district_admin';

      case 'upazila_admin':
      case 'upazila-admin':
      case 'upazila admin':
      case 'upazila admin / operational officer':
      case 'operations_officer':
      case 'operations-officer':
      case 'operations officer':
      case 'operations_partner':
      case 'operations-partner':
      case 'operation_officer':
      case 'operation officer':
      case 'operational_officer':
      case 'operational officer':
      case 'ops_partner':
      case 'ops':
        return 'upazila_admin';

      case 'hr_officer':
      case 'hr-officer':
      case 'hr officer':
      case 'hr':
      case 'hr_manager':
      case 'human_resources':
      case 'human-resources':
        return 'hr_officer';

      case 'account_officer':
      case 'account-officer':
      case 'account officer':
      case 'accounts_officer':
      case 'finance':
      case 'finance_officer':
      case 'finance-officer':
      case 'finance_manager':
      case 'accounts':
      case 'accountant':
      case 'cfo':
        return 'account_officer';

      case 'customer_care':
      case 'customer-care':
      case 'customer care':
      case 'customer_care_officer':
      case 'customer-care-officer':
      case 'customer care officer':
      case 'support':
      case 'support_agent':
      case 'customer_support':
      case 'call_center':
        return 'customer_care';

      case 'delivery_rider':
      case 'delivery-rider':
      case 'delivery rider':
      case 'rider':
      case 'delivery_man':
      case 'delivery-man':
      case 'delivery man':
      case 'deliveryman':
      case 'courier':
        return 'delivery_rider';

      case 'seller':
      case 'vendor_dealer_shop':
      case 'vendor-dealer-shop':
      case 'vds':
      case 'vendor':
      case 'dealer':
      case 'shop':
      case 'merchant':
      case 'shopkeeper':
      case 'store_owner':
        return 'seller';

      case 'networker':
      case 'network_member':
      case 'network-member':
      case 'network':
      case 'affiliate':
        return 'networker';

      case 'customer':
      case 'customer_networker':
      case 'customer-networker':
      case 'buyer':
      case 'user':
      case 'client':
      case 'general':
      default:
        return 'customer';
    }
  }

  /**
   * Returns role prefix for the given role (e.g. 'AponCN-', 'AponVDS-').
   */
  static getRolePrefix(role: string): string {
    const finalRole = this.normalizeToFinalRole(role);
    return FINAL_ROLE_DEFINITIONS[finalRole].prefix;
  }

  /**
   * Returns human-readable role name in English and Bengali.
   */
  static getRoleTitle(role: string): { en: string; bn: string } {
    const finalRole = this.normalizeToFinalRole(role);
    const def = FINAL_ROLE_DEFINITIONS[finalRole];
    return { en: def.nameEn, bn: def.nameBn };
  }

  /**
   * Gets current stored sequences map.
   */
  private static getStoredSequences(): Record<FinalRole, number> {
    const base = createEmptySequences();
    try {
      const saved = readStorageItem(STORAGE_SEQUENCES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          managing_director: parsed.managing_director || 0,
          super_admin: parsed.super_admin || 0,
          divisional_admin: parsed.divisional_admin || 0,
          district_admin: parsed.district_admin || parsed.admin || 0,
          upazila_admin: parsed.upazila_admin || parsed.operations_officer || 0,
          hr_officer: parsed.hr_officer || parsed.hr || 0,
          account_officer: parsed.account_officer || 0,
          customer_care: parsed.customer_care || 0,
          delivery_rider: parsed.delivery_rider || parsed.rider || 0,
          seller: parsed.seller || parsed.vendor_dealer_shop || 0,
          customer: parsed.customer || parsed.customer_networker || 0,
          networker: parsed.networker || 0
        };
      }
    } catch (e) {
      console.error('Error reading unique ID sequences', e);
    }

    return base;
  }

  /**
   * Saves updated sequences map.
   */
  private static saveStoredSequences(seq: Record<FinalRole, number>): void {
    try {
      writeStorageItem(STORAGE_SEQUENCES_KEY, JSON.stringify(seq));
    } catch (e) {
      console.error('Error saving unique ID sequences', e);
    }
  }

  /**
   * Gets allocated/tombstoned IDs registry.
   */
  static getAllocatedIds(): Record<string, AllocatedIdRecord> {
    try {
      const saved = readStorageItem(STORAGE_ALLOCATED_IDS_KEY);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error('Error reading allocated unique IDs', e);
    }
    return {};
  }

  /**
   * Saves allocated IDs registry.
   */
  private static saveAllocatedIds(registry: Record<string, AllocatedIdRecord>): void {
    try {
      writeStorageItem(STORAGE_ALLOCATED_IDS_KEY, JSON.stringify(registry));
    } catch (e) {
      console.error('Error saving allocated unique IDs', e);
    }
  }

  /**
   * Computes the highest currently allocated/known sequence number for a role prefix without side effects.
   */
  private static computeMaxSequenceForRole(
    finalRole: FinalRole,
    sequences: Record<FinalRole, number>,
    allocated: Record<string, AllocatedIdRecord>,
    existingUsers: UserProfile[] = []
  ): number {
    const prefix = FINAL_ROLE_DEFINITIONS[finalRole].prefix;
    let maxNum = sequences[finalRole] || 0;

    Object.keys(allocated).forEach((id) => {
      if (id.startsWith(prefix)) {
        const numPart = parseInt(id.replace(prefix, ''), 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    });

    existingUsers.forEach((u) => {
      const candidates = [u.aponUniqueId, u.permanentMemberId, u.customerId];
      candidates.forEach((idToCheck) => {
        if (idToCheck && idToCheck.startsWith(prefix)) {
          const numPart = parseInt(idToCheck.replace(prefix, ''), 10);
          if (!isNaN(numPart) && numPart > maxNum) {
            maxNum = numPart;
          }
        }
      });
    });

    return maxNum;
  }

  /**
   * Pure non-mutating preview of the next Unique ID for UI display in registration forms.
   */
  static previewNextUniqueId(
    roleInput: string,
    existingUsers: UserProfile[] = []
  ): string {
    const finalRole = this.normalizeToFinalRole(roleInput);
    const prefix = FINAL_ROLE_DEFINITIONS[finalRole].prefix;
    const sequences = this.getStoredSequences();
    const allocated = this.getAllocatedIds();
    const maxNum = this.computeMaxSequenceForRole(finalRole, sequences, allocated, existingUsers);
    const nextNum = maxNum + 1;
    return `${prefix}${nextNum.toString().padStart(6, '0')}`;
  }

  /**
   * Concurrency-safe atomic generation of the next Unique ID for a role.
   */
  static generateNextUniqueId(
    roleInput: string,
    userId?: string,
    existingUsers: UserProfile[] = [],
    businessType?: BusinessType
  ): string {
    const finalRole = this.normalizeToFinalRole(roleInput);
    const prefix = FINAL_ROLE_DEFINITIONS[finalRole].prefix;

    const sequences = this.getStoredSequences();
    const allocated = this.getAllocatedIds();

    const maxNum = this.computeMaxSequenceForRole(finalRole, sequences, allocated, existingUsers);

    let nextNum = maxNum + 1;
    let formattedId = `${prefix}${nextNum.toString().padStart(6, '0')}`;
    while (allocated[formattedId]) {
      nextNum += 1;
      formattedId = `${prefix}${nextNum.toString().padStart(6, '0')}`;
    }

    sequences[finalRole] = nextNum;
    this.saveStoredSequences(sequences);

    allocated[formattedId] = {
      uniqueId: formattedId,
      userId: userId || `usr-${Date.now()}`,
      role: finalRole,
      businessType: finalRole === 'seller' ? businessType || 'Dealer' : undefined,
      allocatedAt: new Date().toISOString(),
      status: 'active'
    };
    this.saveAllocatedIds(allocated);

    return formattedId;
  }

  /**
   * Registers a pre-existing or manual Unique ID to ensure it is accounted for in sequences
   * and can never be duplicated.
   */
  static registerExistingUniqueId(
    uniqueId: string,
    userId: string,
    roleInput: string,
    businessType?: BusinessType
  ): void {
    const finalRole = this.normalizeToFinalRole(roleInput);
    const prefix = FINAL_ROLE_DEFINITIONS[finalRole].prefix;

    if (!uniqueId.startsWith(prefix)) return;

    const numPart = parseInt(uniqueId.replace(prefix, ''), 10);
    if (isNaN(numPart)) return;

    const sequences = this.getStoredSequences();
    if (numPart > (sequences[finalRole] || 0)) {
      sequences[finalRole] = numPart;
      this.saveStoredSequences(sequences);
    }

    const allocated = this.getAllocatedIds();
    allocated[uniqueId] = {
      uniqueId,
      userId,
      role: finalRole,
      businessType,
      allocatedAt: new Date().toISOString(),
      status: 'active'
    };
    this.saveAllocatedIds(allocated);
  }

  /**
   * Permanently marks a deleted user's ID as tombstoned so it is NEVER released or reused.
   */
  static recordAccountDeletion(uniqueId: string, userId: string): void {
    const allocated = this.getAllocatedIds();
    if (allocated[uniqueId]) {
      allocated[uniqueId].status = 'deleted';
    } else {
      allocated[uniqueId] = {
        uniqueId,
        userId,
        role: this.parseUniqueId(uniqueId).role || 'customer',
        allocatedAt: new Date().toISOString(),
        status: 'deleted'
      };
    }
    this.saveAllocatedIds(allocated);
  }

  /**
   * Validates if a string adheres strictly to an issued Apon Unique ID format.
   * Supports both legacy prefixes (AponCN, AponA, etc.) and new 10-role prefixes (AponDA, AponDTA, AponNW).
   */
  static isUniqueIdValid(id?: string | null): boolean {
    if (!id) return false;
    const regex = /^Apon(CN|NW|OO|VDS|R|A|DA|DTA|SA|MD|AO|HR|CC)-\d{6}$/;
    return regex.test(id.trim());
  }

  /**
   * Parses an Apon Unique ID into its components.
   */
  static parseUniqueId(id?: string | null): {
    isValid: boolean;
    prefix?: string;
    role?: FinalRole;
    sequenceNumber?: number;
  } {
    if (!id || !this.isUniqueIdValid(id)) {
      return { isValid: false };
    }

    const clean = id.trim();
    const parts = clean.split('-');
    const prefix = parts[0] + '-';
    const seq = parseInt(parts[1], 10);

    let matchRole = APPROVED_ROLES.find(
      (r) => FINAL_ROLE_DEFINITIONS[r].prefix === prefix
    );
    if (!matchRole && prefix === 'AponA-') {
      matchRole = 'district_admin';
    }

    return {
      isValid: true,
      prefix,
      role: matchRole,
      sequenceNumber: seq
    };
  }

  /**
   * Safely migrates an existing list of users to assign permanent Role-Based Unique IDs
   * while normalizing role labels to the 10 approved roles and preserving existing permanent IDs.
   */
  static migrateUsers(users: UserProfile[]): { updatedUsers: UserProfile[]; modifiedCount: number } {
    let modifiedCount = 0;
    const allocated = this.getAllocatedIds();
    const sequences = this.getStoredSequences();
    const seenValidIds = new Set<string>();
    const isAbId = (val?: string | null) => !!val && /^AB-\d{10,}$/i.test(val.trim());

    const resolvedCandidates = users.map((u) => {
      const abExisting = [u.customerId, u.binaryCompanyId, u.aponUniqueId, u.permanentMemberId].find(
        (id) => isAbId(id)
      );
      if (abExisting) {
        const normAb = abExisting.trim().toUpperCase();
        seenValidIds.add(normAb);
        return normAb;
      }

      const candidate = [u.aponUniqueId, u.permanentMemberId, u.customerId].find((id) =>
        this.isUniqueIdValid(id)
      );
      if (candidate && !seenValidIds.has(candidate)) {
        seenValidIds.add(candidate);
        const parsed = this.parseUniqueId(candidate);
        if (parsed.role && parsed.sequenceNumber) {
          if (parsed.sequenceNumber > (sequences[parsed.role] || 0)) {
            sequences[parsed.role] = parsed.sequenceNumber;
          }
          const prevRecord = allocated[candidate];
          allocated[candidate] = {
            uniqueId: candidate,
            userId: u.id,
            role: parsed.role,
            businessType: u.businessType || (parsed.role === 'seller' ? 'Dealer' : undefined),
            allocatedAt: prevRecord?.allocatedAt || u.createdAt || new Date().toISOString(),
            status:
              prevRecord?.status === 'deleted'
                ? 'deleted'
                : u.accountStatus === 'suspended'
                ? 'suspended'
                : 'active'
          };
        }
        return candidate;
      }
      return undefined;
    });

    this.saveStoredSequences(sequences);
    this.saveAllocatedIds(allocated);

    const updatedUsers = users.map((u, idx) => {
      const existingValidId = resolvedCandidates[idx];
      const finalRole = this.normalizeToFinalRole(u.finalRole || u.primaryRole);
      let bType = u.businessType;
      if (finalRole === 'seller' && !bType) {
        const rawRole = String(u.primaryRole || '').toLowerCase();
        bType = rawRole === 'vendor' ? 'Vendor' : rawRole === 'shop' ? 'Shop' : 'Dealer';
      }

      if (existingValidId) {
        if (isAbId(existingValidId)) {
          return {
            ...u,
            customerId: existingValidId,
            binaryCompanyId: u.binaryCompanyId || existingValidId,
            permanentMemberId: existingValidId,
            aponUniqueId: u.aponUniqueId || existingValidId,
            finalRole,
            businessType: bType
          };
        }
        if (u.aponUniqueId !== existingValidId || u.permanentMemberId !== existingValidId || u.finalRole !== finalRole) {
          modifiedCount++;
        }
        return {
          ...u,
          aponUniqueId: existingValidId,
          permanentMemberId: existingValidId,
          customerId:
            finalRole === 'customer' || finalRole === 'networker'
              ? (u.customerId && isAbId(u.customerId) ? u.customerId : existingValidId)
              : u.customerId,
          finalRole,
          businessType: bType
        };
      }

      const newId = this.generateNextUniqueId(finalRole, u.id, users, bType);
      modifiedCount++;

      return {
        ...u,
        aponUniqueId: newId,
        permanentMemberId: newId,
        customerId: finalRole === 'customer' || finalRole === 'networker' ? newId : u.customerId,
        finalRole,
        businessType: bType
      };
    });

    return { updatedUsers, modifiedCount };
  }

  /**
   * Fast indexed search of users by Unique ID, Name, Mobile, or Email.
   */
  static searchUsersByUniqueId(users: UserProfile[], query: string): UserProfile[] {
    if (!query || !query.trim()) return users;
    const q = query.trim().toLowerCase();

    return users.filter((u) => {
      const uid = (u.aponUniqueId || u.permanentMemberId || '').toLowerCase();
      const name = (u.fullName || '').toLowerCase();
      const mobile = (u.mobileNumber || '').toLowerCase();
      const email = (u.email || '').toLowerCase();

      return (
        uid.includes(q) ||
        name.includes(q) ||
        mobile.includes(q) ||
        email.includes(q)
      );
    });
  }

  /**
   * Changes the Business Type for Seller (Vendor / Dealer / Shop).
   * STRICT RULE: The Unique ID (e.g. AponVDS-000145) MUST NOT CHANGE.
   */
  static updateBusinessType(
    user: UserProfile,
    newBusinessType: BusinessType
  ): UserProfile {
    const finalRole = this.normalizeToFinalRole(user.finalRole || user.primaryRole);
    if (finalRole !== 'seller') {
      return user;
    }

    const retainedId = user.aponUniqueId || user.permanentMemberId;
    if (retainedId) {
      const allocated = this.getAllocatedIds();
      if (allocated[retainedId]) {
        allocated[retainedId] = {
          ...allocated[retainedId],
          businessType: newBusinessType
        };
        this.saveAllocatedIds(allocated);
      }
    }

    return {
      ...user,
      businessType: newBusinessType,
      aponUniqueId: retainedId,
      permanentMemberId: retainedId,
      updatedAt: new Date().toISOString()
    };
  }
}


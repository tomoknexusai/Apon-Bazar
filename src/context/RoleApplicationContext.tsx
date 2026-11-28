/**
 * APON BAZAR APPLICATION ROLE SYSTEM ENGINE (7-Role Server-Authoritative Context)
 * Supports all 7 public application positions mapped strictly onto the 12 approved RBAC roles:
 * 1. delivery_rider   -> ApprovedRole: 'delivery_rider'   (AponR-)
 * 2. divisional_admin -> ApprovedRole: 'divisional_admin' (AponDA-)
 * 3. district_admin   -> ApprovedRole: 'district_admin'   (AponDTA-, 1 per District)
 * 4. upazila_admin    -> ApprovedRole: 'upazila_admin'    (AponOO-, 1 per Upazila)
 * 5. delivery_admin   -> ApprovedRole: 'upazila_admin'    (AponOO-, Delivery Zone scoped, 1 per Zone)
 * 6. hr               -> ApprovedRole: 'hr_officer'       (AponHR-)
 * 7. accounting       -> ApprovedRole: 'account_officer'  (AponAO-)
 *
 * STRICT SECURITY RULE:
 * - Application lists & audit logs are visible EXCLUSIVELY to authorized Super Admin.
 * - Super Admin is the ONLY final approver.
 * - Never stores or exposes plaintext passwords, password hashes, or unverified setup secrets.
 */

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import {
  RoleApplication,
  ApplicationRoleType,
  ApprovedRole,
  DepartmentCode,
  ApplicationStatus,
  DistrictAdminQuota,
  UpazilaOfficerQuota,
  DeliveryAdminQuota,
  UserProfile,
  ApplicationAuditLog,
  FIXED_SUPER_ADMIN_ID
} from '../types';
import { useAuth } from './AuthContext';
import { useNotifications } from './NotificationContext';
import { BD_DIVISIONS } from '../lib/bd-locations';
import {
  canAccessRoleApplications,
  isScopedDeliveryAdmin,
  normalizeApplicationRoleType,
  normalizeUserRole
} from '../lib/rbac';

export interface PublicApplicationTrackingView {
  id: string;
  applicationId: string;
  trackingNumber: string;
  roleType: ApplicationRoleType;
  approvedRole: ApprovedRole;
  departmentCode: DepartmentCode;
  appliedPosition: string;
  fullName: string;
  division: string;
  district: string;
  upazila?: string;
  zoneName?: string;
  status: ApplicationStatus;
  assignedRoleUniqueId?: string;
  passwordSetupRequired?: boolean;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

interface ServerVacanciesSummary {
  totalApplications: number;
  pendingApplications: number;
  totalDivisions: number;
  activeDivisionalAdmins: number;
  totalDistricts: number;
  districtsOccupied: number;
  districtsVacant: number;
  totalUpazilas: number;
  upazilasOccupied: number;
  upazilasVacant: number;
  totalDeliveryZones: number;
  deliveryZonesOccupied: number;
  deliveryZonesVacant: number;
  totalDeliveryMen: number;
  activeHrOfficers: number;
  activeAccountOfficers: number;
  districtQuotas: Array<{
    districtId: string;
    districtName: string;
    districtNameEn: string;
    divisionId: string;
    divisionName: string;
    hasActiveAdmin: boolean;
    activeAdminId?: string;
    activeAdminName?: string;
    activeAdminMobile?: string;
    activeAdminMemberId?: string;
    pendingApplicationsCount: number;
  }>;
  upazilaQuotas: Array<{
    upazilaId: string;
    zoneId: string;
    zoneName: string;
    upazilaName: string;
    upazilaNameEn: string;
    districtId: string;
    districtName: string;
    divisionName: string;
    hasActiveOfficer: boolean;
    activeOfficerId?: string;
    activeOfficerName?: string;
    activeOfficerMobile?: string;
    activeOfficerMemberId?: string;
    pendingApplicationsCount: number;
    hasActiveDeliveryAdmin: boolean;
    activeDeliveryAdminId?: string;
    activeDeliveryAdminName?: string;
    activeDeliveryAdminMobile?: string;
    activeDeliveryAdminMemberId?: string;
    pendingDeliveryAdminCount: number;
  }>;
}

interface RoleApplicationContextType {
  applications: RoleApplication[];
  isSuperAdminAuthorized: boolean;
  auditLogs: ApplicationAuditLog[];
  isLoading: boolean;
  refreshApplicationsData: () => Promise<void>;

  // Vacancy & Area Validation Queries across Roles
  checkDivisionalAdminVacancy: (divisionName: string) => {
    isVacant: boolean;
    activeCount: number;
    pendingCount: number;
    message: string;
  };
  checkDistrictAdminVacancy: (districtName: string) => {
    isVacant: boolean;
    activeAdmin?: UserProfile;
    pendingCount: number;
    message: string;
  };
  checkUpazilaOfficerVacancy: (districtName: string, upazilaName: string) => {
    isVacant: boolean;
    activeOfficer?: UserProfile;
    pendingCount: number;
    message: string;
  };
  checkDeliveryAdminVacancy: (districtName: string, upazilaOrZone: string) => {
    isVacant: boolean;
    activeDeliveryAdmin?: UserProfile;
    pendingCount: number;
    message: string;
  };
  getDeliveryMenCountForArea: (districtName: string, upazilaName?: string) => {
    activeCount: number;
    pendingCount: number;
  };

  // Submission & Public Safe Tracking + Credential Setup
  submitRoleApplication: (
    data: Omit<RoleApplication, 'id' | 'trackingNumber' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<{
    success: boolean;
    application?: RoleApplication;
    trackingNumber?: string;
    message: string;
  }>;

  trackApplicationPublic: (
    trackingNumberOrMobile: string
  ) => Promise<{ success: boolean; data?: PublicApplicationTrackingView; message?: string }>;
  getApplicationByTracking: (trackingNumberOrMobile: string) => RoleApplication | undefined;
  getApplicationsByMobile: (mobile: string) => RoleApplication[];
  requestCredentialSetup: (params: {
    trackingNumber?: string;
    applicationId?: string;
    mobileNumber: string;
    otp: string;
  }) => Promise<{ success: boolean; setupToken?: string; message: string }>;
  completePasswordSetup: (params: {
    setupToken: string;
    newPassword: string;
  }) => Promise<{ success: boolean; message: string }>;

  // Super Admin Exclusive Management Actions
  putUnderReview: (applicationId: string, notes?: string) => Promise<{ success: boolean; message: string }>;
  rejectApplication: (applicationId: string, reason: string) => Promise<{ success: boolean; message: string }>;
  approveApplication: (
    applicationId: string
  ) => Promise<{
    success: boolean;
    user?: UserProfile;
    roleId?: string;
    assignedRoleUniqueId?: string;
    message: string;
  }>;
  deleteApplication: (applicationId: string) => Promise<{ success: boolean; message: string }>;
  requestApplicantInfo: (applicationId: string, infoRequestText: string) => Promise<{ success: boolean; message: string }>;
  addInternalNote: (applicationId: string, noteText: string) => Promise<{ success: boolean; message: string }>;
  cancelApplication: (applicationId: string, reason?: string) => Promise<{ success: boolean; message: string }>;
  logApplicationAudit: (
    action: string,
    applicationId: string,
    applicantName?: string,
    position?: string,
    reasonOrNote?: string
  ) => void;

  // Quota & Area Summaries
  getAllDistrictQuotas: () => DistrictAdminQuota[];
  getAllUpazilaQuotas: (districtName?: string) => UpazilaOfficerQuota[];
  getAllDeliveryAdminQuotas: (districtName?: string) => DeliveryAdminQuota[];
  getOverallStats: () => {
    totalApplications: number;
    pendingApplications: number;
    approvedAdminsCount: number;
    totalDivisions: number;
    activeDivisionalAdmins: number;
    totalDistricts: number;
    districtsOccupied: number;
    districtsVacant: number;
    totalUpazilas: number;
    upazilasOccupied: number;
    upazilasVacant: number;
    totalDeliveryZones: number;
    deliveryZonesOccupied: number;
    deliveryZonesVacant: number;
    totalDeliveryMen: number;
    activeHrOfficers: number;
    activeAccountOfficers: number;
  };
}

const RoleApplicationContext = createContext<RoleApplicationContextType | undefined>(undefined);

export const RoleApplicationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { allUsers, currentUser, refreshAllUsersForSuperAdmin } = useAuth();
  const { addToast } = useNotifications();

  const isSuperAdminAuthorized = useMemo(() => {
    return canAccessRoleApplications(currentUser);
  }, [currentUser]);

  const [storedApplications, setStoredApplications] = useState<RoleApplication[]>([]);
  const [auditLogs, setAuditLogs] = useState<ApplicationAuditLog[]>([]);
  const [vacanciesSummary, setVacanciesSummary] = useState<ServerVacanciesSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Clean up any legacy client-side localStorage application caches to prevent stale/demo bleed
  useEffect(() => {
    try {
      localStorage.removeItem('aano_bazar_role_applications_v2');
      localStorage.removeItem('aano_bazar_app_audit_logs_v2');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const buildSuperAdminHeaders = useCallback((): Record<string, string> => {
    const actorId = currentUser?.id || FIXED_SUPER_ADMIN_ID;
    const actorRole = normalizeUserRole(currentUser?.primaryRole || 'super_admin');
    const actorName = encodeURIComponent(currentUser?.fullName || 'Mirza Khatib Uddin');
    return {
      'Content-Type': 'application/json',
      'x-user-id': actorId,
      'x-user-role': actorRole,
      'x-user-name': actorName
    };
  }, [currentUser?.id, currentUser?.primaryRole, currentUser?.fullName]);

  const fetchVacancies = useCallback(async () => {
    try {
      const res = await fetch('/api/applications/vacancies');
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success && json?.data) {
        setVacanciesSummary(json.data as ServerVacanciesSummary);
      }
    } catch {
      // Non-fatal fallback to local user calculation
    }
  }, []);

  const refreshApplicationsData = useCallback(async () => {
    setIsLoading(true);
    try {
      await fetchVacancies();
      if (!isSuperAdminAuthorized) {
        setStoredApplications([]);
        setAuditLogs([]);
        return;
      }

      const headers = buildSuperAdminHeaders();
      const [appsRes, logsRes] = await Promise.all([
        fetch('/api/applications', { headers }),
        fetch('/api/applications/audit-logs', { headers })
      ]);

      if (appsRes.ok) {
        const appsJson = await appsRes.json();
        if (appsJson?.success && Array.isArray(appsJson.data)) {
          setStoredApplications(appsJson.data as RoleApplication[]);
        }
      }
      if (logsRes.ok) {
        const logsJson = await logsRes.json();
        if (logsJson?.success && Array.isArray(logsJson.data)) {
          setAuditLogs(logsJson.data as ApplicationAuditLog[]);
        }
      }
    } catch (err) {
      console.error('Failed to load role applications:', err);
    } finally {
      setIsLoading(false);
    }
  }, [fetchVacancies, isSuperAdminAuthorized, buildSuperAdminHeaders]);

  useEffect(() => {
    void refreshApplicationsData();
  }, [refreshApplicationsData]);

  // Strict Data Visibility: non-Super-Admin always receives empty array
  const applications = useMemo(() => {
    return isSuperAdminAuthorized ? storedApplications : [];
  }, [isSuperAdminAuthorized, storedApplications]);

  const logApplicationAudit = useCallback(
    (
      action: string,
      applicationId: string,
      applicantName?: string,
      position?: string,
      reasonOrNote?: string
    ) => {
      if (!isSuperAdminAuthorized) return;
      const nowIso = new Date().toISOString();
      const newLog: ApplicationAuditLog = {
        id: `AUD-APP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        superAdminId: currentUser?.id || FIXED_SUPER_ADMIN_ID,
        superAdminName: currentUser?.fullName || 'Super Admin',
        applicationId,
        applicantName: applicantName || 'Applicant',
        appliedPosition: position || 'Responsible Position',
        action,
        date: nowIso.slice(0, 10),
        time: new Date().toTimeString().slice(0, 8),
        reasonOrNote: reasonOrNote || `Action '${action}' executed`,
        createdAt: nowIso
      };
      setAuditLogs((prev) => [newLog, ...prev]);
    },
    [isSuperAdminAuthorized, currentUser?.id, currentUser?.fullName]
  );

  // =========================================================================
  // 1. VACANCY & AREA QUOTA QUERIES
  // =========================================================================

  const checkDivisionalAdminVacancy = useCallback(
    (divisionName: string) => {
      if (!divisionName) {
        return { isVacant: true, activeCount: 0, pendingCount: 0, message: 'বিভাগ নির্বাচন করুন।' };
      }
      const cleanDiv = divisionName.trim().toLowerCase();
      const activeCount = allUsers.filter((u) => {
        if (u.accountStatus !== 'active') return false;
        const prim = normalizeUserRole(u.primaryRole);
        if (prim !== 'divisional_admin' && !(u.roles || []).some((r) => normalizeUserRole(r) === 'divisional_admin')) {
          return false;
        }
        const div = (u.mandatoryAddress?.division || '').trim().toLowerCase();
        return div === cleanDiv;
      }).length;

      const pendingCount = storedApplications.filter(
        (a) =>
          normalizeApplicationRoleType(a.roleType) === 'divisional_admin' &&
          (a.status.toLowerCase() === 'pending' || a.status.toLowerCase().includes('review')) &&
          (a.division || '').trim().toLowerCase() === cleanDiv
      ).length;

      return {
        isVacant: true,
        activeCount,
        pendingCount,
        message: `${divisionName} বিভাগে বর্তমানে ${activeCount} জন সক্রিয় বিভাগীয় অ্যাডমিন দায়িত্ব পালন করছেন। আবেদন গ্রহণ করা হচ্ছে।`
      };
    },
    [allUsers, storedApplications]
  );

  const checkDistrictAdminVacancy = useCallback(
    (districtName: string) => {
      if (!districtName) {
        return { isVacant: true, pendingCount: 0, message: 'জেলা নির্বাচন করুন।' };
      }
      const cleanDistrict = districtName.trim().toLowerCase();

      const serverRow = vacanciesSummary?.districtQuotas?.find(
        (d) =>
          d.districtName.trim().toLowerCase() === cleanDistrict ||
          d.districtNameEn.trim().toLowerCase() === cleanDistrict ||
          d.districtId.toLowerCase() === cleanDistrict
      );

      if (serverRow) {
        if (serverRow.hasActiveAdmin) {
          const activeAdmin =
            allUsers.find((u) => u.id === serverRow.activeAdminId) ||
            ({
              id: serverRow.activeAdminId || 'active-district-admin',
              fullName: serverRow.activeAdminName || 'সক্রিয় জেলা অ্যাডমিন',
              permanentMemberId: serverRow.activeAdminMemberId,
              mobileNumber: serverRow.activeAdminMobile || ''
            } as UserProfile);
          return {
            isVacant: false,
            activeAdmin,
            pendingCount: serverRow.pendingApplicationsCount,
            message: `${districtName} জেলায় ইতোমধ্যে একজন অনুমোদিত ও সক্রিয় জেলা অ্যাডমিন (${activeAdmin.fullName}${activeAdmin.permanentMemberId ? ` - আইডি: ${activeAdmin.permanentMemberId}` : ''}) দায়িত্ব পালন করছেন। প্রতি জেলায় সর্বোচ্চ ১ জন জেলা অ্যাডমিন অনুমোদনযোগ্য।`
          };
        }
        return {
          isVacant: true,
          pendingCount: serverRow.pendingApplicationsCount,
          message: `${districtName} জেলায় জেলা অ্যাডমিনের পদটি বর্তমানে খালি (Vacant) রয়েছে। আবেদন গ্রহণ করা হচ্ছে।`
        };
      }

      const activeAdmin = allUsers.find((u) => {
        const isActive = u.accountStatus === 'active';
        const hasAdminRole =
          normalizeUserRole(u.primaryRole) === 'district_admin' ||
          u.roles?.some((r) => normalizeUserRole(r) === 'district_admin');
        const userDistrict = (u.mandatoryAddress?.district || '').trim().toLowerCase();
        return isActive && hasAdminRole && userDistrict === cleanDistrict;
      });

      const pendingCount = storedApplications.filter(
        (app) =>
          normalizeApplicationRoleType(app.roleType) === 'district_admin' &&
          (app.status.toLowerCase() === 'pending' || app.status.toLowerCase().includes('review')) &&
          (app.district || '').trim().toLowerCase() === cleanDistrict
      ).length;

      if (activeAdmin) {
        return {
          isVacant: false,
          activeAdmin,
          pendingCount,
          message: `${districtName} জেলায় ইতোমধ্যে একজন অনুমোদিত ও সক্রিয় জেলা অ্যাডমিন (${activeAdmin.fullName}) দায়িত্ব পালন করছেন। আসনটি বর্তমানে খালি নেই।`
        };
      }

      return {
        isVacant: true,
        pendingCount,
        message: `${districtName} জেলায় জেলা অ্যাডমিনের পদটি বর্তমানে খালি (Vacant) রয়েছে। আবেদন গ্রহণ করা হচ্ছে।`
      };
    },
    [vacanciesSummary, allUsers, storedApplications]
  );

  const checkUpazilaOfficerVacancy = useCallback(
    (districtName: string, upazilaName: string) => {
      if (!upazilaName) {
        return { isVacant: true, pendingCount: 0, message: 'উপজেলা নির্বাচন করুন।' };
      }
      const cleanDistrict = (districtName || '').trim().toLowerCase();
      const cleanUpazila = upazilaName.trim().toLowerCase();

      const serverRow = vacanciesSummary?.upazilaQuotas?.find(
        (u) =>
          (u.upazilaName.trim().toLowerCase() === cleanUpazila ||
            u.upazilaNameEn.trim().toLowerCase() === cleanUpazila ||
            u.upazilaId.toLowerCase() === cleanUpazila) &&
          (!cleanDistrict ||
            u.districtName.trim().toLowerCase() === cleanDistrict ||
            u.districtId.toLowerCase() === cleanDistrict)
      );

      if (serverRow) {
        if (serverRow.hasActiveOfficer) {
          const activeOfficer =
            allUsers.find((u) => u.id === serverRow.activeOfficerId) ||
            ({
              id: serverRow.activeOfficerId || 'active-upazila-admin',
              fullName: serverRow.activeOfficerName || 'সক্রিয় উপজেলা অ্যাডমিন',
              permanentMemberId: serverRow.activeOfficerMemberId,
              mobileNumber: serverRow.activeOfficerMobile || ''
            } as UserProfile);
          return {
            isVacant: false,
            activeOfficer,
            pendingCount: serverRow.pendingApplicationsCount,
            message: `${upazilaName} উপজেলায় ইতোমধ্যে একজন অনুমোদিত ও সক্রিয় উপজেলা অ্যাডমিন / অপারেশনাল অফিসার (${activeOfficer.fullName}) দায়িত্ব পালন করছেন। প্রতি উপজেলায় সর্বোচ্চ ১ জন অফিসার অনুমোদনযোগ্য।`
          };
        }
        return {
          isVacant: true,
          pendingCount: serverRow.pendingApplicationsCount,
          message: `${upazilaName} উপজেলায় উপজেলা অ্যাডমিন / অপারেশনাল অফিসারের পদটি বর্তমানে খালি (Vacant) রয়েছে।`
        };
      }

      const activeOfficer = allUsers.find((u) => {
        const isActive = u.accountStatus === 'active';
        const hasOpsRole =
          normalizeUserRole(u.primaryRole) === 'upazila_admin' ||
          u.roles?.some((r) => normalizeUserRole(r) === 'upazila_admin');
        const userUpazila = (u.mandatoryAddress?.upazila || '').trim().toLowerCase();
        const userDistrict = (u.mandatoryAddress?.district || '').trim().toLowerCase();
        return (
          isActive &&
          hasOpsRole &&
          !isScopedDeliveryAdmin(u) &&
          userUpazila === cleanUpazila &&
          (!cleanDistrict || userDistrict === cleanDistrict)
        );
      });

      const pendingCount = storedApplications.filter(
        (app) =>
          normalizeApplicationRoleType(app.roleType) === 'upazila_admin' &&
          (app.status.toLowerCase() === 'pending' || app.status.toLowerCase().includes('review')) &&
          (app.upazila || '').trim().toLowerCase() === cleanUpazila
      ).length;

      if (activeOfficer) {
        return {
          isVacant: false,
          activeOfficer,
          pendingCount,
          message: `${upazilaName} উপজেলায় ইতোমধ্যে একজন সক্রিয় উপজেলা অ্যাডমিন / অপারেশনাল অফিসার (${activeOfficer.fullName}) দায়িত্ব পালন করছেন।`
        };
      }

      return {
        isVacant: true,
        pendingCount,
        message: `${upazilaName} উপজেলায় উপজেলা অ্যাডমিন / অপারেশনাল অফিসারের পদটি বর্তমানে খালি (Vacant) রয়েছে।`
      };
    },
    [vacanciesSummary, allUsers, storedApplications]
  );

  const checkDeliveryAdminVacancy = useCallback(
    (districtName: string, upazilaOrZone: string) => {
      if (!upazilaOrZone) {
        return { isVacant: true, pendingCount: 0, message: 'ডেলিভারি জোন / উপজেলা নির্বাচন করুন।' };
      }
      const cleanDistrict = (districtName || '').trim().toLowerCase();
      const cleanTarget = upazilaOrZone.trim().toLowerCase();

      const serverRow = vacanciesSummary?.upazilaQuotas?.find(
        (u) =>
          (u.upazilaName.trim().toLowerCase() === cleanTarget ||
            u.upazilaNameEn.trim().toLowerCase() === cleanTarget ||
            u.zoneId.toLowerCase() === cleanTarget ||
            u.upazilaId.toLowerCase() === cleanTarget) &&
          (!cleanDistrict ||
            u.districtName.trim().toLowerCase() === cleanDistrict ||
            u.districtId.toLowerCase() === cleanDistrict)
      );

      if (serverRow) {
        if (serverRow.hasActiveDeliveryAdmin) {
          const activeDeliveryAdmin =
            allUsers.find((u) => u.id === serverRow.activeDeliveryAdminId) ||
            ({
              id: serverRow.activeDeliveryAdminId || 'active-delivery-admin',
              fullName: serverRow.activeDeliveryAdminName || 'সক্রিয় ডেলিভারি অ্যাডমিন',
              permanentMemberId: serverRow.activeDeliveryAdminMemberId,
              mobileNumber: serverRow.activeDeliveryAdminMobile || ''
            } as UserProfile);
          return {
            isVacant: false,
            activeDeliveryAdmin,
            pendingCount: serverRow.pendingDeliveryAdminCount,
            message: `${upazilaOrZone} ডেলিভারি জোনে ইতোমধ্যে একজন সক্রিয় ডেলিভারি অ্যাডমিন (${activeDeliveryAdmin.fullName}) দায়িত্ব পালন করছেন। প্রতি ডেলিভারি জোনে সর্বোচ্চ ১ জন ডেলিভারি অ্যাডমিন অনুমোদনযোগ্য।`
          };
        }
        return {
          isVacant: true,
          pendingCount: serverRow.pendingDeliveryAdminCount,
          message: `${upazilaOrZone} ডেলিভারি জোনে ডেলিভারি অ্যাডমিনের আসনটি খালি (Vacant) রয়েছে।`
        };
      }

      const activeDeliveryAdmin = allUsers.find((u) => {
        if (u.accountStatus !== 'active' || !isScopedDeliveryAdmin(u)) return false;
        const userUpazila = (u.mandatoryAddress?.upazila || '').trim().toLowerCase();
        const userZoneId = (u.zoneId || u.territoryAssignment?.zoneId || '').trim().toLowerCase();
        return userUpazila === cleanTarget || userZoneId === cleanTarget;
      });

      const pendingCount = storedApplications.filter(
        (app) =>
          normalizeApplicationRoleType(app.roleType) === 'delivery_admin' &&
          (app.status.toLowerCase() === 'pending' || app.status.toLowerCase().includes('review')) &&
          ((app.upazila || '').trim().toLowerCase() === cleanTarget ||
            (app.zoneId || '').trim().toLowerCase() === cleanTarget)
      ).length;

      if (activeDeliveryAdmin) {
        return {
          isVacant: false,
          activeDeliveryAdmin,
          pendingCount,
          message: `${upazilaOrZone} ডেলিভারি জোনে ইতোমধ্যে একজন সক্রিয় ডেলিভারি অ্যাডমিন (${activeDeliveryAdmin.fullName}) নিযুক্ত আছেন।`
        };
      }

      return {
        isVacant: true,
        pendingCount,
        message: `${upazilaOrZone} ডেলিভারি জোনে ডেলিভারি অ্যাডমিনের আসনটি খালি (Vacant) রয়েছে।`
      };
    },
    [vacanciesSummary, allUsers, storedApplications]
  );

  const getDeliveryMenCountForArea = useCallback(
    (districtName: string, upazilaName?: string) => {
      const cleanDistrict = (districtName || '').trim().toLowerCase();
      const cleanUpazila = (upazilaName || '').trim().toLowerCase();

      const activeCount = allUsers.filter((u) => {
        const isActive = u.accountStatus === 'active';
        const isRider =
          normalizeUserRole(u.primaryRole) === 'delivery_rider' ||
          u.roles?.some((r) => normalizeUserRole(r) === 'delivery_rider');
        const userDistrict = (u.mandatoryAddress?.district || '').trim().toLowerCase();
        const userUpazila = (u.mandatoryAddress?.upazila || '').trim().toLowerCase();
        if (!isActive || !isRider) return false;
        if (cleanUpazila) return userUpazila === cleanUpazila;
        return userDistrict === cleanDistrict;
      }).length;

      const pendingCount = storedApplications.filter((app) => {
        if (normalizeApplicationRoleType(app.roleType) !== 'delivery_rider') return false;
        const st = app.status.toLowerCase();
        if (st !== 'pending' && !st.includes('review')) return false;
        if (cleanUpazila) return (app.upazila || '').trim().toLowerCase() === cleanUpazila;
        return (app.district || '').trim().toLowerCase() === cleanDistrict;
      }).length;

      return { activeCount, pendingCount };
    },
    [allUsers, storedApplications]
  );

  // =========================================================================
  // 2. SUBMISSION, PUBLIC TRACKING & CREDENTIAL SETUP
  // =========================================================================

  const submitRoleApplication = async (
    data: Omit<RoleApplication, 'id' | 'trackingNumber' | 'status' | 'createdAt' | 'updatedAt'>
  ): Promise<{
    success: boolean;
    application?: RoleApplication;
    trackingNumber?: string;
    message: string;
  }> => {
    try {
      const res = await fetch('/api/applications/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        return {
          success: false,
          message: json?.message || json?.error || 'আবেদন জমা দিতে সমস্যা হয়েছে।'
        };
      }

      await refreshApplicationsData();
      addToast({
        title: 'আবেদন সফলভাবে জমা হয়েছে!',
        message: `ট্র্যাকিং আইডি: ${json.trackingNumber} — আপনার আবেদনটি 'Pending' অবস্থায় সুপার অ্যাডমিনের পর্যালোচনার জন্য পাঠানো হয়েছে।`,
        type: 'success'
      });

      return {
        success: true,
        application: json.application as RoleApplication,
        trackingNumber: json.trackingNumber as string,
        message: json.message as string
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'সার্ভারে আবেদন জমা দিতে সমস্যা হয়েছে।'
      };
    }
  };

  const trackApplicationPublic = useCallback(async (trackingNumberOrMobile: string) => {
    const clean = (trackingNumberOrMobile || '').trim();
    if (!clean) {
      return { success: false, message: 'ট্র্যাকিং আইডি বা মোবাইল নম্বর প্রদান করুন।' };
    }
    try {
      const res = await fetch(`/api/applications/track?query=${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok || !json?.success) {
        return {
          success: false,
          message: json?.message || 'কোনো আবেদন খুঁজে পাওয়া যায়নি।'
        };
      }
      return { success: true, data: json.data as PublicApplicationTrackingView };
    } catch (err: any) {
      return { success: false, message: err?.message || 'আবেদন ট্র্যাক করতে ব্যর্থ হয়েছে।' };
    }
  }, []);

  const getApplicationByTracking = useCallback(
    (trackingNumberOrMobile: string): RoleApplication | undefined => {
      if (!trackingNumberOrMobile || !trackingNumberOrMobile.trim()) return undefined;
      const clean = trackingNumberOrMobile.trim().toLowerCase();
      const cleanDigits = clean.replace(/\D/g, '');
      return storedApplications.find((app) => {
        if (app.trackingNumber.toLowerCase() === clean) return true;
        if (app.id.toLowerCase() === clean) return true;
        if (app.applicationId && app.applicationId.toLowerCase() === clean) return true;
        if (cleanDigits && app.mobileNumber.replace(/\D/g, '') === cleanDigits) return true;
        return false;
      });
    },
    [storedApplications]
  );

  const getApplicationsByMobile = useCallback(
    (mobile: string): RoleApplication[] => {
      if (!mobile) return [];
      const cleanDigits = mobile.trim().replace(/\D/g, '');
      return storedApplications.filter((app) => app.mobileNumber.replace(/\D/g, '').includes(cleanDigits));
    },
    [storedApplications]
  );

  const requestCredentialSetup = useCallback(
    async (params: { trackingNumber?: string; applicationId?: string; mobileNumber: string; otp: string }) => {
      try {
        const res = await fetch('/api/auth/request-credential-setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params)
        });
        const json = await res.json();
        return {
          success: Boolean(res.ok && json?.success),
          setupToken: json?.setupToken as string | undefined,
          message: json?.message || 'টোকেন অনুরোধ ব্যর্থ হয়েছে।'
        };
      } catch (err: any) {
        return { success: false, message: err?.message || 'নেটওয়ার্ক ত্রুটি।' };
      }
    },
    []
  );

  const completePasswordSetup = useCallback(
    async (params: { setupToken: string; newPassword: string }) => {
      try {
        const res = await fetch('/api/auth/complete-password-setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params)
        });
        const json = await res.json();
        return {
          success: Boolean(res.ok && json?.success),
          message: json?.message || 'পাসওয়ার্ড সেট করতে সমস্যা হয়েছে।'
        };
      } catch (err: any) {
        return { success: false, message: err?.message || 'নেটওয়ার্ক ত্রুটি।' };
      }
    },
    []
  );

  // =========================================================================
  // 3. SUPER ADMIN EXCLUSIVE MANAGEMENT ACTIONS (Backend Authoritative)
  // =========================================================================

  const runSuperAdminAction = async (
    applicationId: string,
    payloadBody: Record<string, unknown>,
    toastTitle?: string
  ) => {
    if (!isSuperAdminAuthorized) {
      return { success: false, message: '403 Forbidden: শুধুমাত্র সুপার অ্যাডমিন আবেদন পরিচালনা ও অনুমোদন করতে পারেন।' };
    }
    try {
      const res = await fetch(`/api/applications/${encodeURIComponent(applicationId)}/action`, {
        method: 'POST',
        headers: buildSuperAdminHeaders(),
        body: JSON.stringify(payloadBody)
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        return { success: false, message: json?.message || 'কার্যক্রম সম্পন্ন করতে ব্যর্থ হয়েছে।' };
      }

      await refreshApplicationsData();
      if (payloadBody.action === 'approve') {
        await refreshAllUsersForSuperAdmin();
      }
      if (toastTitle) {
        addToast({
          title: toastTitle,
          message: json.message || toastTitle,
          type: payloadBody.action === 'reject' ? 'warning' : 'success'
        });
      }
      return {
        success: true,
        user: json.user as UserProfile | undefined,
        roleId: (json.assignedRoleUniqueId || json.roleId) as string | undefined,
        assignedRoleUniqueId: (json.assignedRoleUniqueId || json.roleId) as string | undefined,
        message: json.message as string
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।' };
    }
  };

  const putUnderReview = async (applicationId: string, notes?: string) =>
    runSuperAdminAction(
      applicationId,
      { action: 'under_review', note: notes },
      'আবেদন পর্যালোচনা তালিকায় রাখা হয়েছে'
    );

  const requestApplicantInfo = async (applicationId: string, infoRequestText: string) =>
    runSuperAdminAction(applicationId, { action: 'request_info', requestedInfoText: infoRequestText });

  const addInternalNote = async (applicationId: string, noteText: string) =>
    runSuperAdminAction(applicationId, { action: 'add_internal_note', note: noteText });

  const rejectApplication = async (applicationId: string, reason: string) =>
    runSuperAdminAction(applicationId, { action: 'reject', reason }, 'আবেদন বাতিল করা হয়েছে');

  const cancelApplication = async (applicationId: string, reason?: string) =>
    runSuperAdminAction(applicationId, { action: 'cancel', reason });

  const approveApplication = async (applicationId: string) =>
    runSuperAdminAction(applicationId, { action: 'approve' }, 'আবেদন অনুমোদিত হয়েছে!');

  const deleteApplication = async (applicationId: string) => {
    if (!isSuperAdminAuthorized) {
      return { success: false, message: '403 Forbidden: Only Super Admin can delete applications.' };
    }
    try {
      const res = await fetch(`/api/applications/${encodeURIComponent(applicationId)}`, {
        method: 'DELETE',
        headers: buildSuperAdminHeaders()
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        return { success: false, message: json?.message || 'আবেদন মুছে ফেলতে ব্যর্থ হয়েছে।' };
      }
      await refreshApplicationsData();
      return { success: true, message: json.message || 'আবেদন সফলভাবে মুছে ফেলা হয়েছে।' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'সার্ভার ত্রুটি।' };
    }
  };

  // =========================================================================
  // 4. QUOTAS & AGGREGATE SUMMARIES
  // =========================================================================

  const getAllDistrictQuotas = useCallback((): DistrictAdminQuota[] => {
    if (vacanciesSummary?.districtQuotas?.length) {
      return vacanciesSummary.districtQuotas.map((d) => ({
        districtName: d.districtName,
        divisionName: d.divisionName,
        hasActiveAdmin: d.hasActiveAdmin,
        activeAdminId: d.activeAdminId,
        activeAdminName: d.activeAdminName,
        activeAdminMobile: d.activeAdminMobile,
        activeAdminMemberId: d.activeAdminMemberId,
        pendingApplicationsCount: d.pendingApplicationsCount
      }));
    }

    const list: DistrictAdminQuota[] = [];
    BD_DIVISIONS.forEach((div) => {
      div.districts.forEach((dist) => {
        const v = checkDistrictAdminVacancy(dist.nameBn);
        list.push({
          districtName: dist.nameBn,
          divisionName: div.nameBn,
          hasActiveAdmin: !v.isVacant,
          activeAdminId: v.activeAdmin?.id,
          activeAdminName: v.activeAdmin?.fullName,
          activeAdminMobile: v.activeAdmin?.mobileNumber,
          activeAdminMemberId: v.activeAdmin?.permanentMemberId,
          pendingApplicationsCount: v.pendingCount
        });
      });
    });
    return list;
  }, [vacanciesSummary, checkDistrictAdminVacancy]);

  const getAllUpazilaQuotas = useCallback(
    (filterDistrict?: string): UpazilaOfficerQuota[] => {
      if (vacanciesSummary?.upazilaQuotas?.length) {
        const cleanFilter = (filterDistrict || '').trim().toLowerCase();
        return vacanciesSummary.upazilaQuotas
          .filter(
            (u) =>
              !cleanFilter ||
              u.districtName.trim().toLowerCase() === cleanFilter ||
              u.districtId.toLowerCase() === cleanFilter
          )
          .map((u) => ({
            upazilaName: u.upazilaName,
            districtName: u.districtName,
            divisionName: u.divisionName,
            hasActiveOfficer: u.hasActiveOfficer,
            activeOfficerId: u.activeOfficerId,
            activeOfficerName: u.activeOfficerName,
            activeOfficerMobile: u.activeOfficerMobile,
            activeOfficerMemberId: u.activeOfficerMemberId,
            pendingApplicationsCount: u.pendingApplicationsCount
          }));
      }

      const list: UpazilaOfficerQuota[] = [];
      BD_DIVISIONS.forEach((div) => {
        div.districts.forEach((dist) => {
          if (filterDistrict && dist.nameBn !== filterDistrict && dist.nameEn !== filterDistrict) return;
          dist.upazilas.forEach((upz) => {
            const v = checkUpazilaOfficerVacancy(dist.nameBn, upz.nameBn);
            list.push({
              upazilaName: upz.nameBn,
              districtName: dist.nameBn,
              divisionName: div.nameBn,
              hasActiveOfficer: !v.isVacant,
              activeOfficerId: v.activeOfficer?.id,
              activeOfficerName: v.activeOfficer?.fullName,
              activeOfficerMobile: v.activeOfficer?.mobileNumber,
              activeOfficerMemberId: v.activeOfficer?.permanentMemberId,
              pendingApplicationsCount: v.pendingCount
            });
          });
        });
      });
      return list;
    },
    [vacanciesSummary, checkUpazilaOfficerVacancy]
  );

  const getAllDeliveryAdminQuotas = useCallback(
    (filterDistrict?: string): DeliveryAdminQuota[] => {
      if (vacanciesSummary?.upazilaQuotas?.length) {
        const cleanFilter = (filterDistrict || '').trim().toLowerCase();
        return vacanciesSummary.upazilaQuotas
          .filter(
            (u) =>
              !cleanFilter ||
              u.districtName.trim().toLowerCase() === cleanFilter ||
              u.districtId.toLowerCase() === cleanFilter
          )
          .map((u) => ({
            zoneId: u.zoneId,
            zoneName: u.zoneName,
            upazilaName: u.upazilaName,
            districtName: u.districtName,
            divisionName: u.divisionName,
            hasActiveDeliveryAdmin: u.hasActiveDeliveryAdmin,
            activeDeliveryAdminId: u.activeDeliveryAdminId,
            activeDeliveryAdminName: u.activeDeliveryAdminName,
            activeDeliveryAdminMobile: u.activeDeliveryAdminMobile,
            activeDeliveryAdminMemberId: u.activeDeliveryAdminMemberId,
            pendingApplicationsCount: u.pendingDeliveryAdminCount
          }));
      }

      const list: DeliveryAdminQuota[] = [];
      BD_DIVISIONS.forEach((div) => {
        div.districts.forEach((dist) => {
          if (filterDistrict && dist.nameBn !== filterDistrict && dist.nameEn !== filterDistrict) return;
          dist.upazilas.forEach((upz) => {
            const v = checkDeliveryAdminVacancy(dist.nameBn, upz.nameBn);
            list.push({
              zoneId: upz.nameEn,
              zoneName: upz.nameBn,
              upazilaName: upz.nameBn,
              districtName: dist.nameBn,
              divisionName: div.nameBn,
              hasActiveDeliveryAdmin: !v.isVacant,
              activeDeliveryAdminId: v.activeDeliveryAdmin?.id,
              activeDeliveryAdminName: v.activeDeliveryAdmin?.fullName,
              activeDeliveryAdminMobile: v.activeDeliveryAdmin?.mobileNumber,
              activeDeliveryAdminMemberId: v.activeDeliveryAdmin?.permanentMemberId,
              pendingApplicationsCount: v.pendingCount
            });
          });
        });
      });
      return list;
    },
    [vacanciesSummary, checkDeliveryAdminVacancy]
  );

  const getOverallStats = useCallback(() => {
    if (vacanciesSummary) {
      return {
        totalApplications: isSuperAdminAuthorized ? storedApplications.length : vacanciesSummary.totalApplications,
        pendingApplications: vacanciesSummary.pendingApplications,
        approvedAdminsCount: vacanciesSummary.districtsOccupied,
        totalDivisions: vacanciesSummary.totalDivisions,
        activeDivisionalAdmins: vacanciesSummary.activeDivisionalAdmins,
        totalDistricts: vacanciesSummary.totalDistricts,
        districtsOccupied: vacanciesSummary.districtsOccupied,
        districtsVacant: vacanciesSummary.districtsVacant,
        totalUpazilas: vacanciesSummary.totalUpazilas,
        upazilasOccupied: vacanciesSummary.upazilasOccupied,
        upazilasVacant: vacanciesSummary.upazilasVacant,
        totalDeliveryZones: vacanciesSummary.totalDeliveryZones,
        deliveryZonesOccupied: vacanciesSummary.deliveryZonesOccupied,
        deliveryZonesVacant: vacanciesSummary.deliveryZonesVacant,
        totalDeliveryMen: vacanciesSummary.totalDeliveryMen,
        activeHrOfficers: vacanciesSummary.activeHrOfficers,
        activeAccountOfficers: vacanciesSummary.activeAccountOfficers
      };
    }

    const allDistricts = getAllDistrictQuotas();
    const occupiedDistricts = allDistricts.filter((d) => d.hasActiveAdmin).length;
    const allUpazilas = getAllUpazilaQuotas();
    const occupiedUpazilas = allUpazilas.filter((u) => u.hasActiveOfficer).length;
    const allDeliveryZones = getAllDeliveryAdminQuotas();
    const occupiedZones = allDeliveryZones.filter((z) => z.hasActiveDeliveryAdmin).length;

    return {
      totalApplications: storedApplications.length,
      pendingApplications: storedApplications.filter((a) => {
        const s = a.status.toLowerCase();
        return s === 'pending' || s.includes('review');
      }).length,
      approvedAdminsCount: occupiedDistricts,
      totalDivisions: BD_DIVISIONS.length,
      activeDivisionalAdmins: allUsers.filter(
        (u) => u.accountStatus === 'active' && normalizeUserRole(u.primaryRole) === 'divisional_admin'
      ).length,
      totalDistricts: allDistricts.length || 64,
      districtsOccupied: occupiedDistricts,
      districtsVacant: (allDistricts.length || 64) - occupiedDistricts,
      totalUpazilas: allUpazilas.length || 504,
      upazilasOccupied: occupiedUpazilas,
      upazilasVacant: (allUpazilas.length || 504) - occupiedUpazilas,
      totalDeliveryZones: allDeliveryZones.length || 504,
      deliveryZonesOccupied: occupiedZones,
      deliveryZonesVacant: (allDeliveryZones.length || 504) - occupiedZones,
      totalDeliveryMen: allUsers.filter(
        (u) => u.accountStatus === 'active' && normalizeUserRole(u.primaryRole) === 'delivery_rider'
      ).length,
      activeHrOfficers: allUsers.filter(
        (u) => u.accountStatus === 'active' && normalizeUserRole(u.primaryRole) === 'hr_officer'
      ).length,
      activeAccountOfficers: allUsers.filter(
        (u) => u.accountStatus === 'active' && normalizeUserRole(u.primaryRole) === 'account_officer'
      ).length
    };
  }, [
    vacanciesSummary,
    isSuperAdminAuthorized,
    storedApplications,
    getAllDistrictQuotas,
    getAllUpazilaQuotas,
    getAllDeliveryAdminQuotas,
    allUsers
  ]);

  return (
    <RoleApplicationContext.Provider
      value={{
        applications,
        isSuperAdminAuthorized,
        auditLogs,
        isLoading,
        refreshApplicationsData,
        checkDivisionalAdminVacancy,
        checkDistrictAdminVacancy,
        checkUpazilaOfficerVacancy,
        checkDeliveryAdminVacancy,
        getDeliveryMenCountForArea,
        submitRoleApplication,
        trackApplicationPublic,
        getApplicationByTracking,
        getApplicationsByMobile,
        requestCredentialSetup,
        completePasswordSetup,
        putUnderReview,
        rejectApplication,
        approveApplication,
        deleteApplication,
        requestApplicantInfo,
        addInternalNote,
        cancelApplication,
        logApplicationAudit,
        getAllDistrictQuotas,
        getAllUpazilaQuotas,
        getAllDeliveryAdminQuotas,
        getOverallStats
      }}
    >
      {children}
    </RoleApplicationContext.Provider>
  );
};

export const useRoleApplications = () => {
  const context = useContext(RoleApplicationContext);
  if (!context) {
    throw new Error('useRoleApplications must be used within a RoleApplicationProvider');
  }
  return context;
};

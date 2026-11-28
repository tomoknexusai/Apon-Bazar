/**
 * APON BAZAR APPLICATION ROLE SYSTEM ENGINE
 * Comprehensive Management for:
 * 1. District Admin (Strictly 1 Active per District)
 * 2. Upazila Operational Officer (Strictly 1 Active per Upazila)
 * 3. Product Delivery Man (Unlimited across all Districts/Upazilas)
 *
 * STRICT SECURITY RULE:
 * Application data is sensitive administrative information and is visible
 * EXCLUSIVELY to authorized Super Admin users.
 *
 * Project: আপন বাজার (APON BAZAR)
 */

import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import {
  RoleApplication,
  ApplicationRoleType,
  ApplicationStatus,
  DistrictAdminQuota,
  UpazilaOfficerQuota,
  UserProfile,
  UserRole,
  ServiceAddress,
  ApplicationAuditLog,
  FIXED_SUPER_ADMIN_ID
} from '../types';
import { useAuth } from './AuthContext';
import { useNotifications } from './NotificationContext';
import { BD_DIVISIONS } from '../lib/bd-locations';
import { canAccessRoleApplications } from '../lib/rbac';

interface RoleApplicationContextType {
  applications: RoleApplication[];
  isSuperAdminAuthorized: boolean;
  auditLogs: ApplicationAuditLog[];
  
  // Vacancy & Area Validation Queries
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
  getDeliveryMenCountForArea: (districtName: string, upazilaName?: string) => {
    activeCount: number;
    pendingCount: number;
  };
  
  // Submission & Tracking (Applicant-safe)
  submitRoleApplication: (
    data: Omit<RoleApplication, 'id' | 'trackingNumber' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<{ success: boolean; application?: RoleApplication; trackingNumber?: string; message: string }>;
  
  getApplicationByTracking: (trackingNumberOrMobile: string) => RoleApplication | undefined;
  getApplicationsByMobile: (mobile: string) => RoleApplication[];
  
  // Super Admin Exclusive Management Actions
  putUnderReview: (applicationId: string, notes?: string) => Promise<{ success: boolean; message: string }>;
  rejectApplication: (applicationId: string, reason: string) => Promise<{ success: boolean; message: string }>;
  approveApplication: (applicationId: string) => Promise<{ success: boolean; user?: UserProfile; roleId?: string; message: string }>;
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
  getOverallStats: () => {
    totalApplications: number;
    pendingApplications: number;
    approvedAdminsCount: number;
    totalDistricts: number;
    districtsOccupied: number;
    districtsVacant: number;
    totalUpazilas: number;
    upazilasOccupied: number;
    upazilasVacant: number;
    totalDeliveryMen: number;
  };
}

const STORAGE_APPLICATIONS_KEY = 'aano_bazar_role_applications_v2';
const STORAGE_APP_AUDIT_LOGS_KEY = 'aano_bazar_app_audit_logs_v2';

const CONFIRMED_DEMO_APP_IDS = new Set([
  'APP-000001',
  'APP-000002',
  'APP-000003',
  'APP-000004',
  'APP-000005',
  'APP-000006'
]);

const initialSeedApplications: RoleApplication[] = [];

const initialSeedAuditLogs: ApplicationAuditLog[] = [];

const RoleApplicationContext = createContext<RoleApplicationContextType | undefined>(undefined);

export const RoleApplicationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { allUsers, currentUser, updateUserByAdmin, registerUser } = useAuth();
  const { addToast, sendNotification } = useNotifications();

  const isSuperAdminAuthorized = useMemo(() => {
    return canAccessRoleApplications(currentUser);
  }, [currentUser]);

  // Secure raw applications store (strips confirmed demo IDs if cached locally)
  const [storedApplications, setStoredApplications] = useState<RoleApplication[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_APPLICATIONS_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((app) => !CONFIRMED_DEMO_APP_IDS.has(app?.id || app?.applicationId))
            .map((app) => {
              const rawType = String(app?.roleType || '').toLowerCase();
              const normalizedType: ApplicationRoleType =
                rawType === 'divisional_admin'
                  ? 'divisional_admin'
                  : rawType === 'admin' || rawType === 'district_admin'
                  ? 'district_admin'
                  : rawType === 'operational_officer' || rawType === 'operations_officer' || rawType === 'upazila_admin'
                  ? 'upazila_admin'
                  : 'delivery_rider';
              return { ...app, roleType: normalizedType };
            });
        }
      }
    } catch (e) {
      console.error('Failed to load applications from localStorage', e);
    }
    return initialSeedApplications;
  });

  // Secure audit logs store
  const [auditLogs, setAuditLogs] = useState<ApplicationAuditLog[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_APP_AUDIT_LOGS_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter((log) => !CONFIRMED_DEMO_APP_IDS.has(log?.applicationId));
        }
      }
    } catch (e) {
      console.error('Failed to load audit logs from localStorage', e);
    }
    return initialSeedAuditLogs;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_APPLICATIONS_KEY, JSON.stringify(storedApplications));
    } catch (e) {
      console.error('Failed to persist applications to localStorage', e);
    }
  }, [storedApplications]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_APP_AUDIT_LOGS_KEY, JSON.stringify(auditLogs));
    } catch (e) {
      console.error('Failed to persist audit logs to localStorage', e);
    }
  }, [auditLogs]);

  // =========================================================================
  // STRICT DATA VISIBILITY ENFORCEMENT:
  // If user is NOT Super Admin, return empty array to prevent client leaks.
  // =========================================================================
  const applications = useMemo(() => {
    if (!isSuperAdminAuthorized) {
      return [];
    }
    return storedApplications;
  }, [isSuperAdminAuthorized, storedApplications]);

  // Helper to log application audit
  const logApplicationAudit = (
    action: string,
    applicationId: string,
    applicantName?: string,
    position?: string,
    reasonOrNote?: string
  ) => {
    const nowIso = new Date().toISOString();
    const nowDate = nowIso.slice(0, 10);
    const nowTime = new Date().toTimeString().slice(0, 8);

    const newLog: ApplicationAuditLog = {
      id: `AUD-APP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      superAdminId: currentUser?.id || FIXED_SUPER_ADMIN_ID,
      superAdminName: currentUser?.fullName || 'Super Admin',
      applicationId,
      applicantName: applicantName || 'Applicant',
      appliedPosition: position || 'Responsible Position',
      action,
      date: nowDate,
      time: nowTime,
      reasonOrNote: reasonOrNote || `Action '${action}' executed`,
      createdAt: nowIso
    };

    setAuditLogs((prev) => [newLog, ...prev]);
  };

  // =========================================================================
  // 1. VACANCY & AREA QUOTA LOGIC (Strict 1 Admin / District, 1 Officer / Upazila)
  // =========================================================================

  const checkDistrictAdminVacancy = (districtName: string) => {
    if (!districtName) {
      return { isVacant: true, pendingCount: 0, message: 'জেলা নির্বাচন করুন।' };
    }

    const cleanDistrict = districtName.trim().toLowerCase();

    // 1. Find active District Admin in allUsers
    const activeAdmin = allUsers.find((u) => {
      const isActive = u.accountStatus === 'active';
      const hasAdminRole = u.roles?.includes('district_admin') || u.primaryRole === 'district_admin';
      const userDistrict = (u.mandatoryAddress?.district || '').trim().toLowerCase();
      return isActive && hasAdminRole && userDistrict === cleanDistrict;
    });

    // 2. Count pending applications for this district
    const pendingCount = storedApplications.filter(
      (app) =>
        app.roleType === 'district_admin' &&
        (app.status.toLowerCase() === 'pending' || app.status.toLowerCase() === 'under_review' || app.status.toLowerCase() === 'under review') &&
        (app.district || '').trim().toLowerCase() === cleanDistrict
    ).length;

    if (activeAdmin) {
      return {
        isVacant: false,
        activeAdmin,
        pendingCount,
        message: `${districtName} জেলায় ইতোমধ্যে একজন অনুমোদিত ও সক্রিয় জেলা অ্যাডমিন (${activeAdmin.fullName} - আইডি: ${activeAdmin.permanentMemberId || activeAdmin.id}) দায়িত্ব পালন করছেন। নতুন অ্যাডমিন নিয়োগের জন্য আসনটি বর্তমানে খালি নেই।`
      };
    }

    return {
      isVacant: true,
      pendingCount,
      message: `${districtName} জেলায় জেলা অ্যাডমিনের পদটি বর্তমানে খালি (Vacant) রয়েছে। আবেদন গ্রহণ করা হচ্ছে।`
    };
  };

  const checkUpazilaOfficerVacancy = (districtName: string, upazilaName: string) => {
    if (!upazilaName) {
      return { isVacant: true, pendingCount: 0, message: 'উপজেলা নির্বাচন করুন।' };
    }

    const cleanDistrict = (districtName || '').trim().toLowerCase();
    const cleanUpazila = upazilaName.trim().toLowerCase();

    const activeOfficer = allUsers.find((u) => {
      const isActive = u.accountStatus === 'active';
      const hasOpsRole = u.roles?.includes('upazila_admin') || u.primaryRole === 'upazila_admin';
      const userUpazila = (u.mandatoryAddress?.upazila || '').trim().toLowerCase();
      const userDistrict = (u.mandatoryAddress?.district || '').trim().toLowerCase();
      return isActive && hasOpsRole && userUpazila === cleanUpazila && (!cleanDistrict || userDistrict === cleanDistrict);
    });

    const pendingCount = storedApplications.filter(
      (app) =>
        app.roleType === 'upazila_admin' &&
        (app.status.toLowerCase() === 'pending' || app.status.toLowerCase() === 'under_review' || app.status.toLowerCase() === 'under review') &&
        (app.upazila || '').trim().toLowerCase() === cleanUpazila
    ).length;

    if (activeOfficer) {
      return {
        isVacant: false,
        activeOfficer,
        pendingCount,
        message: `${upazilaName} উপজেলায় ইতোমধ্যে একজন অনুমোদিত ও সক্রিয় উপজেলা অ্যাডমিন / অপারেশনাল অফিসার (${activeOfficer.fullName} - আইডি: ${activeOfficer.permanentMemberId || activeOfficer.id}) দায়িত্ব পালন করছেন। নতুন অফিসারের জন্য আসনটি বর্তমানে খালি নেই।`
      };
    }

    return {
      isVacant: true,
      pendingCount,
      message: `${upazilaName} উপজেলায় উপজেলা অ্যাডমিন / অপারেশনাল অফিসারের পদটি বর্তমানে খালি (Vacant) রয়েছে। আবেদন গ্রহণ করা হচ্ছে।`
    };
  };

  const getDeliveryMenCountForArea = (districtName: string, upazilaName?: string) => {
    const cleanDistrict = (districtName || '').trim().toLowerCase();
    const cleanUpazila = (upazilaName || '').trim().toLowerCase();

    const activeCount = allUsers.filter((u) => {
      const isActive = u.accountStatus === 'active';
      const isRider = u.roles?.includes('delivery_rider') || u.primaryRole === 'delivery_rider';
      const userDistrict = (u.mandatoryAddress?.district || '').trim().toLowerCase();
      const userUpazila = (u.mandatoryAddress?.upazila || '').trim().toLowerCase();

      if (!isActive || !isRider) return false;
      if (cleanUpazila) {
        return userUpazila === cleanUpazila;
      }
      return userDistrict === cleanDistrict;
    }).length;

    const pendingCount = storedApplications.filter((app) => {
      if (app.roleType !== 'delivery_rider') return false;
      const st = app.status.toLowerCase();
      if (st !== 'pending' && st !== 'under_review' && st !== 'under review') return false;
      if (cleanUpazila) {
        return (app.upazila || '').trim().toLowerCase() === cleanUpazila;
      }
      return (app.district || '').trim().toLowerCase() === cleanDistrict;
    }).length;

    return { activeCount, pendingCount };
  };

  // =========================================================================
  // 2. SUBMISSION LOGIC (Public / Applicant Portal)
  // =========================================================================

  const submitRoleApplication = async (
    data: Omit<RoleApplication, 'id' | 'trackingNumber' | 'status' | 'createdAt' | 'updatedAt'>
  ): Promise<{ success: boolean; application?: RoleApplication; trackingNumber?: string; message: string }> => {
    try {
      // 1. Validation for Role Rules & Area Availability
      if (data.roleType === 'district_admin') {
        const vacancy = checkDistrictAdminVacancy(data.district);
        if (!vacancy.isVacant) {
          return {
            success: false,
            message: `আবেদন ব্যর্থ: ${data.district} জেলায় ইতোমধ্যে একজন সক্রিয় জেলা অ্যাডমিন নিয়োজিত রয়েছেন। এক জেলায় একাধিক জেলা অ্যাডমিন নিযুক্ত করা সম্ভব নয়।`
          };
        }
      } else if (data.roleType === 'upazila_admin') {
        if (!data.upazila) {
          return { success: false, message: 'উপজেলা অ্যাডমিন / অপারেশনাল অফিসার আবেদনের জন্য উপজেলা নির্বাচন আবশ্যক।' };
        }
        const vacancy = checkUpazilaOfficerVacancy(data.district, data.upazila);
        if (!vacancy.isVacant) {
          return {
            success: false,
            message: `আবেদন ব্যর্থ: ${data.upazila} উপজেলায় ইতোমধ্যে একজন সক্রিয় উপজেলা অ্যাডমিন / অপারেশনাল অফিসার নিয়োজিত রয়েছেন। এক উপজেলায় একাধিক অফিসার নিযুক্ত করা সম্ভব নয়।`
          };
        }
      }

      // 2. Check for duplicate pending application for the same mobile and role
      const cleanMobile = data.mobileNumber.trim().replace(/\D/g, '');
      const existingPending = storedApplications.find(
        (app) =>
          app.roleType === data.roleType &&
          (app.status.toLowerCase() === 'pending' || app.status.toLowerCase().includes('review')) &&
          app.mobileNumber.trim().replace(/\D/g, '') === cleanMobile
      );

      if (existingPending) {
        return {
          success: false,
          message: `মোবাইল নম্বর ${data.mobileNumber} দিয়ে ইতোমধ্যেই এই পদের একটি আবেদন জমা রয়েছে (ট্র্যাকিং আইডি: ${existingPending.trackingNumber})। দয়া করে স্ট্যাটাস চেক করুন।`
        };
      }

      // 3. Generate IDs
      const prefix =
        data.roleType === 'divisional_admin'
          ? 'APP-DIV'
          : data.roleType === 'district_admin'
          ? 'APP-DTA'
          : data.roleType === 'upazila_admin'
          ? 'APP-UPZ'
          : 'APP-RDR';
      const timestampPart = Date.now().toString().slice(-6);
      const trackingNumber = `${prefix}-${timestampPart}`;
      const applicationId = `APP-${String(storedApplications.length + 101).padStart(6, '0')}`;

      const appliedPosition =
        data.roleType === 'divisional_admin'
          ? 'Divisional Admin'
          : data.roleType === 'district_admin'
          ? 'District Admin'
          : data.roleType === 'upazila_admin'
          ? 'Upazila Admin / Operational Officer'
          : 'Delivery Rider';

      const nowIso = new Date().toISOString();

      const newApp: RoleApplication = {
        ...data,
        id: applicationId,
        applicationId,
        trackingNumber,
        appliedPosition,
        applicantName: data.fullName,
        status: 'Pending',
        adminNotes: '',
        internalNotes: [],
        history: [
          {
            id: `HIST-${Date.now()}`,
            action: 'Application Submitted',
            actorId: 'public_portal',
            actorName: data.fullName,
            timestamp: nowIso,
            note: 'Application submitted via public role application portal'
          }
        ],
        applicationDate: nowIso.slice(0, 10),
        createdAt: nowIso,
        updatedAt: nowIso
      };

      setStoredApplications((prev) => [newApp, ...prev]);

      // 4. Notification EXCLUSIVELY to Super Admin
      sendNotification(
        FIXED_SUPER_ADMIN_ID,
        `New ${appliedPosition} Application Received`,
        `Application ID: ${applicationId}. Applicant: ${data.fullName}, Position: ${appliedPosition}, Location: ${data.district}${data.upazila ? ', ' + data.upazila : ''}. Visible in Super Admin Dashboard.`,
        'in_app',
        { applicationId, trackingNumber, position: appliedPosition, district: data.district }
      );

      // 5. Record Audit Log
      logApplicationAudit(
        'Application Submitted',
        applicationId,
        data.fullName,
        appliedPosition,
        `New application submitted via public portal for location: ${data.district}${data.upazila ? ', ' + data.upazila : ''}.`
      );

      addToast({
        title: 'আবেদন সফলভাবে জমা হয়েছে!',
        message: `আপনার ${
          data.roleType === 'divisional_admin'
            ? 'বিভাগীয় অ্যাডমিন'
            : data.roleType === 'district_admin'
            ? 'জেলা অ্যাডমিন'
            : data.roleType === 'upazila_admin'
            ? 'উপজেলা অ্যাডমিন / অপারেশনাল অফিসার'
            : 'ডেলিভারি রাইডার'
        } আবেদন গৃহীত হয়েছে। ট্র্যাকিং আইডি: ${trackingNumber}`,
        type: 'success'
      });

      return {
        success: true,
        application: newApp,
        trackingNumber,
        message: `আপনার আবেদন সফলভাবে গৃহীত হয়েছে। আপনার ট্র্যাকিং আইডি: ${trackingNumber} (Application ID: ${applicationId})। কর্তৃপক্ষ যাচাই-বাছাই শেষে অনুমোদন প্রদান করবেন।`
      };
    } catch (err: any) {
      console.error('Failed to submit role application:', err);
      return { success: false, message: err?.message || 'আবেদন জমা দিতে সমস্যা হয়েছে।' };
    }
  };

  // Status tracker lookup (applicant safe lookup for single record)
  const getApplicationByTracking = (trackingNumberOrMobile: string): RoleApplication | undefined => {
    if (!trackingNumberOrMobile || !trackingNumberOrMobile.trim()) return undefined;
    const clean = trackingNumberOrMobile.trim().toLowerCase();
    const cleanDigits = clean.replace(/\D/g, '');

    return storedApplications.find((app) => {
      if (app.trackingNumber.toLowerCase() === clean) return true;
      if (app.id.toLowerCase() === clean) return true;
      if (app.applicationId && app.applicationId.toLowerCase() === clean) return true;
      if (cleanDigits && app.mobileNumber.replace(/\D/g, '') === cleanDigits) return true;
      if (app.nationalId && app.nationalId.toLowerCase() === clean) return true;
      return false;
    });
  };

  const getApplicationsByMobile = (mobile: string): RoleApplication[] => {
    if (!mobile) return [];
    const cleanDigits = mobile.trim().replace(/\D/g, '');
    return storedApplications.filter((app) => app.mobileNumber.replace(/\D/g, '').includes(cleanDigits));
  };

  // =========================================================================
  // 3. SUPER ADMIN EXCLUSIVE ACTIONS (With Strict RBAC & Audit Trail)
  // =========================================================================

  const putUnderReview = async (applicationId: string, notes?: string): Promise<{ success: boolean; message: string }> => {
    if (!isSuperAdminAuthorized) {
      return { success: false, message: '403 Forbidden: Only Super Admin can manage applications.' };
    }

    const app = storedApplications.find((a) => a.id === applicationId || a.applicationId === applicationId || a.trackingNumber === applicationId);
    if (!app) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };

    const nowIso = new Date().toISOString();

    setStoredApplications((prev) =>
      prev.map((a) =>
        a.id === app.id
          ? {
              ...a,
              status: 'Under Review',
              adminNotes: notes ? (a.adminNotes ? `${a.adminNotes}\n${notes}` : notes) : a.adminNotes,
              reviewedBy: `${currentUser?.fullName || 'Super Admin'} (Super Admin)`,
              reviewedByUserId: currentUser?.id,
              reviewedByUserName: currentUser?.fullName,
              reviewDate: nowIso.slice(0, 10),
              reviewedAt: nowIso,
              updatedAt: nowIso,
              history: [
                ...(a.history || []),
                {
                  id: `HIST-${Date.now()}`,
                  action: 'Application Reviewed',
                  actorId: currentUser?.id || FIXED_SUPER_ADMIN_ID,
                  actorName: currentUser?.fullName || 'Super Admin',
                  timestamp: nowIso,
                  note: notes || 'Put under review'
                }
              ]
            }
          : a
      )
    );

    logApplicationAudit(
      'Application Reviewed',
      app.applicationId || app.id,
      app.fullName,
      app.appliedPosition,
      notes || 'Put under active review by Super Admin.'
    );

    addToast({
      title: 'আবেদন পর্যালোচনা তালিকায় রাখা হয়েছে',
      message: `ট্র্যাকিং আইডি: ${app.trackingNumber} এখন পর্যালোচনায় রয়েছে।`,
      type: 'info'
    });

    return { success: true, message: 'আবেদন সফলভাবে পর্যালোচনা তালিকায় যুক্ত করা হয়েছে।' };
  };

  const requestApplicantInfo = async (applicationId: string, infoRequestText: string): Promise<{ success: boolean; message: string }> => {
    if (!isSuperAdminAuthorized) {
      return { success: false, message: '403 Forbidden: Only Super Admin can request applicant information.' };
    }

    const app = storedApplications.find((a) => a.id === applicationId || a.applicationId === applicationId || a.trackingNumber === applicationId);
    if (!app) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };

    const nowIso = new Date().toISOString();

    setStoredApplications((prev) =>
      prev.map((a) =>
        a.id === app.id
          ? {
              ...a,
              status: 'Under Review',
              internalNotes: [
                ...(a.internalNotes || []),
                {
                  id: `NOTE-${Date.now()}`,
                  authorId: currentUser?.id || FIXED_SUPER_ADMIN_ID,
                  authorName: currentUser?.fullName || 'Super Admin',
                  text: `[Applicant Info Request]: ${infoRequestText}`,
                  createdAt: nowIso,
                  isInfoRequest: true
                }
              ],
              history: [
                ...(a.history || []),
                {
                  id: `HIST-${Date.now()}`,
                  action: 'Information Requested',
                  actorId: currentUser?.id || FIXED_SUPER_ADMIN_ID,
                  actorName: currentUser?.fullName || 'Super Admin',
                  timestamp: nowIso,
                  note: infoRequestText
                }
              ],
              updatedAt: nowIso
            }
          : a
      )
    );

    logApplicationAudit(
      'Information Requested',
      app.applicationId || app.id,
      app.fullName,
      app.appliedPosition,
      infoRequestText
    );

    return { success: true, message: 'আবেদনকারীর নিকট প্রয়োজনীয় অতিরিক্ত তথ্যের অনুরোধ নথিভুক্ত হয়েছে।' };
  };

  const addInternalNote = async (applicationId: string, noteText: string): Promise<{ success: boolean; message: string }> => {
    if (!isSuperAdminAuthorized) {
      return { success: false, message: '403 Forbidden: Only Super Admin can add internal notes.' };
    }

    const app = storedApplications.find((a) => a.id === applicationId || a.applicationId === applicationId || a.trackingNumber === applicationId);
    if (!app) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };

    const nowIso = new Date().toISOString();

    setStoredApplications((prev) =>
      prev.map((a) =>
        a.id === app.id
          ? {
              ...a,
              internalNotes: [
                ...(a.internalNotes || []),
                {
                  id: `NOTE-${Date.now()}`,
                  authorId: currentUser?.id || FIXED_SUPER_ADMIN_ID,
                  authorName: currentUser?.fullName || 'Super Admin',
                  text: noteText,
                  createdAt: nowIso
                }
              ],
              updatedAt: nowIso
            }
          : a
      )
    );

    logApplicationAudit(
      'Internal Note Added',
      app.applicationId || app.id,
      app.fullName,
      app.appliedPosition,
      noteText
    );

    return { success: true, message: 'অভ্যন্তরীণ নোট সফলভাবে সংরক্ষণ করা হয়েছে।' };
  };

  const rejectApplication = async (applicationId: string, reason: string): Promise<{ success: boolean; message: string }> => {
    if (!isSuperAdminAuthorized) {
      return { success: false, message: '403 Forbidden: Only Super Admin can reject applications.' };
    }

    const app = storedApplications.find((a) => a.id === applicationId || a.applicationId === applicationId || a.trackingNumber === applicationId);
    if (!app) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };

    const nowIso = new Date().toISOString();

    setStoredApplications((prev) =>
      prev.map((a) =>
        a.id === app.id
          ? {
              ...a,
              status: 'Rejected',
              rejectionReason: reason || 'যোগ্যতা বা এলাকার নীতিমালার সাথে সংগতিপূর্ণ না হওয়ায় বাতিল করা হয়েছে।',
              reviewedBy: `${currentUser?.fullName || 'Super Admin'} (Super Admin)`,
              reviewedByUserId: currentUser?.id,
              reviewedByUserName: currentUser?.fullName,
              reviewDate: nowIso.slice(0, 10),
              reviewedAt: nowIso,
              updatedAt: nowIso,
              history: [
                ...(a.history || []),
                {
                  id: `HIST-${Date.now()}`,
                  action: 'Application Rejected',
                  actorId: currentUser?.id || FIXED_SUPER_ADMIN_ID,
                  actorName: currentUser?.fullName || 'Super Admin',
                  timestamp: nowIso,
                  note: reason
                }
              ]
            }
          : a
      )
    );

    logApplicationAudit(
      'Application Rejected',
      app.applicationId || app.id,
      app.fullName,
      app.appliedPosition,
      reason || 'Application rejected by Super Admin.'
    );

    addToast({
      title: 'আবেদন বাতিল করা হয়েছে',
      message: `আবেদন ${app.trackingNumber} বাতিল করা হয়েছে।`,
      type: 'warning'
    });

    return { success: true, message: 'আবেদন বাতিল করা হয়েছে।' };
  };

  const cancelApplication = async (applicationId: string, reason?: string): Promise<{ success: boolean; message: string }> => {
    if (!isSuperAdminAuthorized) {
      return { success: false, message: '403 Forbidden: Only Super Admin can cancel applications.' };
    }

    const app = storedApplications.find((a) => a.id === applicationId || a.applicationId === applicationId || a.trackingNumber === applicationId);
    if (!app) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };

    const nowIso = new Date().toISOString();

    setStoredApplications((prev) =>
      prev.map((a) =>
        a.id === app.id
          ? {
              ...a,
              status: 'Cancelled',
              rejectionReason: reason || 'Cancelled',
              updatedAt: nowIso,
              history: [
                ...(a.history || []),
                {
                  id: `HIST-${Date.now()}`,
                  action: 'Application Cancelled',
                  actorId: currentUser?.id || FIXED_SUPER_ADMIN_ID,
                  actorName: currentUser?.fullName || 'Super Admin',
                  timestamp: nowIso,
                  note: reason || 'Application cancelled'
                }
              ]
            }
          : a
      )
    );

    logApplicationAudit(
      'Status Changed',
      app.applicationId || app.id,
      app.fullName,
      app.appliedPosition,
      reason || 'Application marked as Cancelled by Super Admin.'
    );

    return { success: true, message: 'আবেদন বাতিল (Cancelled) তালিকায় রাখা হয়েছে।' };
  };

  const deleteApplication = async (applicationId: string): Promise<{ success: boolean; message: string }> => {
    if (!isSuperAdminAuthorized) {
      return { success: false, message: '403 Forbidden: Only Super Admin can delete applications.' };
    }

    const app = storedApplications.find((a) => a.id === applicationId || a.applicationId === applicationId);
    setStoredApplications((prev) => prev.filter((a) => a.id !== applicationId && a.applicationId !== applicationId));

    if (app) {
      logApplicationAudit(
        'Application Deleted',
        app.applicationId || app.id,
        app.fullName,
        app.appliedPosition,
        'Application record deleted by Super Admin'
      );
    }

    return { success: true, message: 'আবেদন সফলভাবে মুছে ফেলা হয়েছে।' };
  };

  const approveApplication = async (
    applicationId: string
  ): Promise<{ success: boolean; user?: UserProfile; roleId?: string; message: string }> => {
    if (!isSuperAdminAuthorized) {
      return { success: false, message: '403 Forbidden: Only Super Admin can approve applications.' };
    }

    const app = storedApplications.find((a) => a.id === applicationId || a.applicationId === applicationId || a.trackingNumber === applicationId);
    if (!app) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };

    // 1. Re-verify area quota rules at the moment of approval
    if (app.roleType === 'district_admin') {
      const vacancy = checkDistrictAdminVacancy(app.district);
      if (!vacancy.isVacant && vacancy.activeAdmin?.id !== app.assignedUserId) {
        return {
          success: false,
          message: `অনুমোদন ব্যর্থ: ${app.district} জেলায় ইতোমধ্যে একজন সক্রিয় জেলা অ্যাডমিন নিযুক্ত রয়েছেন (${vacancy.activeAdmin?.fullName})। প্রথমে বর্তমান অ্যাডমিনকে প্রত্যাহার/স্থগিত করুন।`
        };
      }
    } else if (app.roleType === 'upazila_admin') {
      if (!app.upazila) return { success: false, message: 'উপজেলা তথ্য অনুপস্থিত।' };
      const vacancy = checkUpazilaOfficerVacancy(app.district, app.upazila);
      if (!vacancy.isVacant && vacancy.activeOfficer?.id !== app.assignedUserId) {
        return {
          success: false,
          message: `অনুমোদন ব্যর্থ: ${app.upazila} উপজেলায় ইতোমধ্যে একজন সক্রিয় উপজেলা অ্যাডমিন / অপারেশনাল অফিসার নিযুক্ত রয়েছেন (${vacancy.activeOfficer?.fullName})। প্রথমে বর্তমান অফিসারকে প্রত্যাহার/স্থগিত করুন।`
        };
      }
    }

    // 2. Generate appropriate Unique Role ID using strictly the 10 approved roles
    let roleUniqueId = '';
    let targetRole: UserRole = 'customer';

    if (app.roleType === 'divisional_admin') {
      targetRole = 'divisional_admin';
      const divCode = (app.division || 'DIV').replace(/\s+/g, '').slice(0, 4).toUpperCase();
      roleUniqueId = `DIV-${divCode}-${Date.now().toString().slice(-4)}`;
    } else if (app.roleType === 'district_admin') {
      targetRole = 'district_admin';
      const districtCode = app.district.replace(/\s+/g, '').slice(0, 4).toUpperCase();
      roleUniqueId = `DTA-${districtCode}-${Date.now().toString().slice(-4)}`;
    } else if (app.roleType === 'upazila_admin') {
      targetRole = 'upazila_admin';
      const upazilaCode = (app.upazila || 'UPZ').replace(/\s+/g, '').slice(0, 4).toUpperCase();
      roleUniqueId = `UPZ-${upazilaCode}-${Date.now().toString().slice(-4)}`;
    } else {
      targetRole = 'delivery_rider';
      roleUniqueId = `DEL-${Date.now().toString().slice(-6)}`;
    }

    // 3. Find or Create User
    const cleanMobile = app.mobileNumber.trim().replace(/\D/g, '');
    const existingUser = allUsers.find(
      (u) => u.mobileNumber.trim().replace(/\D/g, '') === cleanMobile
    );

    const resultingUserId = existingUser?.id || `usr-${targetRole.replace('_', '-')}-${Date.now().toString().slice(-5)}`;

    const effectiveAddress: ServiceAddress = {
      id: `addr-role-${Date.now()}`,
      userId: resultingUserId,
      title: `${
        app.roleType === 'divisional_admin'
          ? 'বিভাগীয় অ্যাডমিন কার্যালয়'
          : app.roleType === 'district_admin'
          ? 'জেলা অ্যাডমিন কার্যনির্বাহী কার্যালয়'
          : app.roleType === 'upazila_admin'
          ? 'উপজেলা অপারেশনাল অফিস'
          : 'ডেলিভারি সার্ভিস এরিয়া'
      }`,
      division: app.division,
      district: app.district,
      upazila: app.upazila || (app.district + ' সদর'),
      unionName: app.unionName || 'কেন্দ্রীয় এলাকা',
      area: app.serviceAreaName || app.villagePara || app.fullAddress || app.district,
      fullServiceAddress: app.fullAddress || `${app.district}, ${app.division}`,
      postalCode: '1000',
      motorcycleModel: app.vehicleType,
      vehicleRegNumber: app.vehicleRegNumber,
      drivingLicenseNumber: app.drivingLicenseNumber,
      isMandatoryServiceAddress: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (existingUser) {
      const existingRoles = existingUser.roles || [existingUser.primaryRole];
      const updatedRoles = Array.from(new Set([...existingRoles, targetRole]));

      const updatedUser: UserProfile = {
        ...existingUser,
        accountStatus: 'active',
        verificationStatus: 'verified',
        primaryRole: targetRole,
        roles: updatedRoles,
        finalRole: targetRole,
        permanentMemberId: existingUser.permanentMemberId || roleUniqueId,
        mandatoryAddress: effectiveAddress,
        vehicleType: app.vehicleType || existingUser.vehicleType,
        vehicleRegNumber: app.vehicleRegNumber || existingUser.vehicleRegNumber,
        drivingLicenseNumber: app.drivingLicenseNumber || existingUser.drivingLicenseNumber,
        updatedAt: new Date().toISOString()
      };

      try {
        await updateUserByAdmin(existingUser.id, updatedUser, effectiveAddress);
      } catch (e) {
        console.warn('updateUserByAdmin fallback', e);
      }
    } else {
      try {
        registerUser({
          fullName: app.fullName,
          mobileNumber: app.mobileNumber,
          email: app.email,
          role: targetRole,
          nationalId: app.nationalId,
          division: app.division,
          district: app.district,
          upazila: app.upazila,
          unionName: app.unionName,
          area: app.serviceAreaName || app.villagePara || app.fullAddress,
          fullServiceAddress: app.fullAddress || `${app.district}, ${app.division}`,
          vehicleType: app.vehicleType,
          vehicleRegNumber: app.vehicleRegNumber,
          drivingLicenseNumber: app.drivingLicenseNumber,
          preserveCurrentSession: true
        });
      } catch (e) {
        console.warn('registerUser fallback', e);
      }
    }

    const nowIso = new Date().toISOString();

    // 4. Update Application status
    setStoredApplications((prev) =>
      prev.map((a) =>
        a.id === app.id
          ? {
              ...a,
              status: 'Approved',
              assignedUserId: resultingUserId,
              assignedRoleUniqueId: roleUniqueId,
              reviewedBy: `${currentUser?.fullName || 'Super Admin'} (Super Admin)`,
              reviewedByUserId: currentUser?.id,
              reviewedByUserName: currentUser?.fullName,
              reviewDate: nowIso.slice(0, 10),
              reviewedAt: nowIso,
              approvedAt: nowIso,
              updatedAt: nowIso,
              history: [
                ...(a.history || []),
                {
                  id: `HIST-${Date.now()}`,
                  action: 'Application Approved',
                  actorId: currentUser?.id || FIXED_SUPER_ADMIN_ID,
                  actorName: currentUser?.fullName || 'Super Admin',
                  timestamp: nowIso,
                  note: `Approved and granted Role ID ${roleUniqueId}`
                }
              ]
            }
          : a
      )
    );

    logApplicationAudit(
      'Application Approved',
      app.applicationId || app.id,
      app.fullName,
      app.appliedPosition,
      `Approved by Super Admin. Assigned Role Unique ID: ${roleUniqueId}.`
    );

    addToast({
      title: 'আবেদন অনুমোদিত হয়েছে!',
      message: `${app.fullName}-কে ${
        app.roleType === 'divisional_admin'
          ? 'বিভাগীয় অ্যাডমিন'
          : app.roleType === 'district_admin'
          ? 'জেলা অ্যাডমিন'
          : app.roleType === 'upazila_admin'
          ? 'উপজেলা অ্যাডমিন / অপারেশনাল অফিসার'
          : 'ডেলিভারি রাইডার'
      } হিসেবে অনুমোদন দেওয়া হয়েছে (আইডি: ${roleUniqueId})।`,
      type: 'success'
    });

    return {
      success: true,
      roleId: roleUniqueId,
      message: `আবেদন সফলভাবে অনুমোদিত হয়েছে। তৈরি হওয়া রোল আইডি: ${roleUniqueId}`
    };
  };

  // =========================================================================
  // 4. QUOTAS & AGGREGATE SUMMARIES
  // =========================================================================

  const getAllDistrictQuotas = (): DistrictAdminQuota[] => {
    const list: DistrictAdminQuota[] = [];

    BD_DIVISIONS.forEach((div) => {
      div.districts.forEach((dist) => {
        const vacancy = checkDistrictAdminVacancy(dist.nameBn);
        list.push({
          districtName: dist.nameBn,
          divisionName: div.nameBn,
          hasActiveAdmin: !vacancy.isVacant,
          activeAdminId: vacancy.activeAdmin?.id,
          activeAdminName: vacancy.activeAdmin?.fullName,
          activeAdminMobile: vacancy.activeAdmin?.mobileNumber,
          activeAdminMemberId: vacancy.activeAdmin?.permanentMemberId,
          pendingApplicationsCount: vacancy.pendingCount
        });
      });
    });

    return list;
  };

  const getAllUpazilaQuotas = (filterDistrict?: string): UpazilaOfficerQuota[] => {
    const list: UpazilaOfficerQuota[] = [];

    BD_DIVISIONS.forEach((div) => {
      div.districts.forEach((dist) => {
        if (filterDistrict && dist.nameBn !== filterDistrict && dist.nameEn !== filterDistrict) {
          return;
        }
        dist.upazilas.forEach((upz) => {
          const vacancy = checkUpazilaOfficerVacancy(dist.nameBn, upz.nameBn);
          list.push({
            upazilaName: upz.nameBn,
            districtName: dist.nameBn,
            divisionName: div.nameBn,
            hasActiveOfficer: !vacancy.isVacant,
            activeOfficerId: vacancy.activeOfficer?.id,
            activeOfficerName: vacancy.activeOfficer?.fullName,
            activeOfficerMobile: vacancy.activeOfficer?.mobileNumber,
            activeOfficerMemberId: vacancy.activeOfficer?.permanentMemberId,
            pendingApplicationsCount: vacancy.pendingCount
          });
        });
      });
    });

    return list;
  };

  const getOverallStats = () => {
    const allDistricts = getAllDistrictQuotas();
    const occupiedDistricts = allDistricts.filter((d) => d.hasActiveAdmin).length;
    const vacantDistricts = allDistricts.length - occupiedDistricts;

    const allUpazilas = getAllUpazilaQuotas();
    const occupiedUpazilas = allUpazilas.filter((u) => u.hasActiveOfficer).length;
    const vacantUpazilas = allUpazilas.length - occupiedUpazilas;

    const totalDeliveryMen = allUsers.filter(
      (u) =>
        u.accountStatus === 'active' &&
        (u.roles?.includes('delivery_rider') || u.primaryRole === 'delivery_rider')
    ).length;

    const pendingApps = storedApplications.filter((a) => {
      const st = a.status.toLowerCase();
      return st === 'pending' || st === 'under_review' || st === 'under review';
    }).length;

    return {
      totalApplications: storedApplications.length,
      pendingApplications: pendingApps,
      approvedAdminsCount: occupiedDistricts,
      totalDistricts: allDistricts.length || 64,
      districtsOccupied: occupiedDistricts,
      districtsVacant: vacantDistricts,
      totalUpazilas: allUpazilas.length || 495,
      upazilasOccupied: occupiedUpazilas,
      upazilasVacant: vacantUpazilas,
      totalDeliveryMen
    };
  };

  return (
    <RoleApplicationContext.Provider
      value={{
        applications,
        isSuperAdminAuthorized,
        auditLogs,
        checkDistrictAdminVacancy,
        checkUpazilaOfficerVacancy,
        getDeliveryMenCountForArea,
        submitRoleApplication,
        getApplicationByTracking,
        getApplicationsByMobile,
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

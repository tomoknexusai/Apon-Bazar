/**
 * Apon Bazar ROLE APPLICATION & AREA QUOTA CONTROL CENTER
 * Super Admin Exclusive Management Panel for all 7 Application Positions:
 * 1. Delivery Rider (`delivery_rider` -> AponR-)
 * 2. Divisional Admin (`divisional_admin` -> AponDA-)
 * 3. District Admin (`district_admin` -> AponDTA-, strictly 1 per District)
 * 4. Upazila Admin / Operational Officer (`upazila_admin` -> AponOO-, strictly 1 per Upazila)
 * 5. Delivery Admin (`delivery_admin` -> `upazila_admin` Delivery Zone scoped -> AponOO-, strictly 1 per Delivery Zone)
 * 6. HR (`hr` -> `hr_officer` -> AponHR-)
 * 7. Accounting (`accounting` -> `account_officer` -> AponAO-)
 */

import React, { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useRoleApplications } from '../../context/RoleApplicationContext';
import { useAuth } from '../../context/AuthContext';
import {
  RoleApplication,
  ApplicationRoleType
} from '../../types';
import { BD_DIVISIONS } from '../../lib/bd-locations';
import {
  APPLICATION_ROLE_CONFIGS,
  canAccessRoleApplications,
  normalizeApplicationRoleType,
  normalizeUserRole
} from '../../lib/rbac';
import {
  Building2,
  Briefcase,
  Truck,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Eye,
  Check,
  X,
  AlertTriangle,
  Phone,
  Trash2,
  Lock,
  Compass,
  Users,
  Calculator,
  Globe2,
  RefreshCw
} from 'lucide-react';

const normStatus = (st?: string) => String(st || '').trim().toLowerCase().replace(/\s+/g, '_');

function renderRoleBadge(rawRole: ApplicationRoleType) {
  const roleType = normalizeApplicationRoleType(rawRole);
  switch (roleType) {
    case 'divisional_admin':
      return {
        labelBn: 'বিভাগীয় অ্যাডমিন',
        badgeClass:
          'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200 border border-violet-200 dark:border-violet-800',
        icon: <Globe2 className="w-3.5 h-3.5" />
      };
    case 'district_admin':
      return {
        labelBn: 'জেলা অ্যাডমিন',
        badgeClass:
          'bg-indigo-100 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800',
        icon: <Building2 className="w-3.5 h-3.5" />
      };
    case 'upazila_admin':
      return {
        labelBn: 'উপজেলা অ্যাডমিন / অফিসার',
        badgeClass:
          'bg-teal-100 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200 border border-teal-200 dark:border-teal-800',
        icon: <Briefcase className="w-3.5 h-3.5" />
      };
    case 'delivery_admin':
      return {
        labelBn: 'ডেলিভারি অ্যাডমিন (Zone)',
        badgeClass:
          'bg-cyan-100 text-cyan-900 dark:bg-cyan-950/60 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-800',
        icon: <Compass className="w-3.5 h-3.5" />
      };
    case 'hr':
      return {
        labelBn: 'HR অফিসার',
        badgeClass:
          'bg-pink-100 text-pink-900 dark:bg-pink-950/60 dark:text-pink-200 border border-pink-200 dark:border-pink-800',
        icon: <Users className="w-3.5 h-3.5" />
      };
    case 'accounting':
      return {
        labelBn: 'অ্যাকাউন্টিং অফিসার',
        badgeClass:
          'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 border border-amber-200 dark:border-amber-800',
        icon: <Calculator className="w-3.5 h-3.5" />
      };
    case 'delivery_rider':
    default:
      return {
        labelBn: 'ডেলিভারি রাইডার',
        badgeClass:
          'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800',
        icon: <Truck className="w-3.5 h-3.5" />
      };
  }
}

export const RoleApplicationManager: React.FC = () => {
  const { language } = useLanguage();
  const { currentUser } = useAuth();
  const hasAccess = canAccessRoleApplications(currentUser);
  const isSuperAdmin =
    normalizeUserRole(currentUser?.primaryRole) === 'super_admin' ||
    Boolean(currentUser?.roles?.some((r) => normalizeUserRole(r) === 'super_admin'));

  const {
    applications,
    isLoading,
    refreshApplicationsData,
    putUnderReview,
    rejectApplication,
    approveApplication,
    deleteApplication,
    getAllDistrictQuotas,
    getAllUpazilaQuotas,
    getAllDeliveryAdminQuotas,
    getOverallStats,
    checkDistrictAdminVacancy,
    checkUpazilaOfficerVacancy,
    checkDeliveryAdminVacancy
  } = useRoleApplications();

  const stats = getOverallStats();

  const [activeSubTab, setActiveSubTab] = useState<
    'applications' | 'district_quotas' | 'upazila_quotas' | 'delivery_admin_quotas'
  >('applications');

  const [roleFilter, setRoleFilter] = useState<'all' | ApplicationRoleType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDivision] = useState<string>('all');

  const [viewingApp, setViewingApp] = useState<RoleApplication | null>(null);
  const [rejectingAppId, setRejectingAppId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [districtSearch, setDistrictSearch] = useState('');
  const [quotaDivisionFilter, setQuotaDivisionFilter] = useState('all');
  const [upazilaDistrictFilter, setUpazilaDistrictFilter] = useState('');
  const [deliveryZoneDistrictFilter, setDeliveryZoneDistrictFilter] = useState('');

  if (!hasAccess || !isSuperAdmin) {
    return (
      <div className="p-8 rounded-3xl bg-neutral-900 border border-red-500/30 text-white space-y-4 max-w-2xl mx-auto shadow-2xl my-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-red-500/20 text-red-400 border border-red-500/30 flex items-center justify-center mx-auto shadow-inner">
          <Lock className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <span className="text-[11px] font-black tracking-widest uppercase text-red-400 bg-red-950/60 px-3 py-1 rounded-md border border-red-800 inline-block">
            403 FORBIDDEN &bull; SUPER ADMIN EXCLUSIVE
          </span>
          <h2 className="text-xl font-bold text-white">
            {language === 'bn'
              ? 'আবেদন ও অনুমোদন শুধুমাত্র সুপার অ্যাডমিনের জন্য সংরক্ষিত'
              : 'Access Restricted: Super Admin Only'}
          </h2>
          <p className="text-sm text-neutral-400 leading-relaxed">
            {language === 'bn'
              ? 'Apon Bazar নিরাপত্তা নীতি অনুযায়ী সকল ৭টি পদের আবেদন পর্যালোচনা ও চূড়ান্ত অনুমোদনের ক্ষমতা শুধুমাত্র সুপার অ্যাডমিনের হাতে সংরক্ষিত।'
              : 'Per Apon Bazar policy, role application management and final approvals are restricted strictly to the Super Admin.'}
          </p>
        </div>
      </div>
    );
  }

  const filteredApplications = applications.filter((app) => {
    const appRole = normalizeApplicationRoleType(app.roleType);
    if (roleFilter !== 'all' && appRole !== roleFilter) return false;
    if (statusFilter !== 'all' && normStatus(app.status) !== normStatus(statusFilter)) return false;
    if (selectedDivision !== 'all' && app.division !== selectedDivision) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        app.fullName.toLowerCase().includes(q) ||
        app.mobileNumber.includes(q) ||
        app.trackingNumber.toLowerCase().includes(q) ||
        Boolean(app.nationalId && app.nationalId.toLowerCase().includes(q)) ||
        app.district.toLowerCase().includes(q) ||
        Boolean(app.upazila && app.upazila.toLowerCase().includes(q)) ||
        Boolean(app.zoneName && app.zoneName.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleApprove = async (appId: string) => {
    setActionMessage(null);
    setProcessingId(appId);
    try {
      const res = await approveApplication(appId);
      setActionMessage({ text: res.message, type: res.success ? 'success' : 'error' });
    } catch (e: any) {
      setActionMessage({ text: e?.message || 'অনুমোদন ব্যর্থ হয়েছে।', type: 'error' });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReview = async (appId: string) => {
    setActionMessage(null);
    setProcessingId(appId);
    try {
      const res = await putUnderReview(appId);
      setActionMessage({ text: res.message, type: res.success ? 'success' : 'error' });
    } catch (e: any) {
      setActionMessage({ text: e?.message || 'ব্যর্থ হয়েছে।', type: 'error' });
    } finally {
      setProcessingId(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectingAppId) return;
    setActionMessage(null);
    setProcessingId(rejectingAppId);
    try {
      const res = await rejectApplication(rejectingAppId, rejectionReason);
      setActionMessage({ text: res.message, type: res.success ? 'success' : 'error' });
      if (res.success) {
        setRejectingAppId(null);
        setRejectionReason('');
      }
    } catch (e: any) {
      setActionMessage({ text: e?.message || 'বাতিলকরণ ব্যর্থ হয়েছে।', type: 'error' });
    } finally {
      setProcessingId(null);
    }
  };

  const handleDelete = async (appId: string) => {
    if (!window.confirm('আপনি কি নিশ্চিত যে এই আবেদনটি তালিকা থেকে মুছে ফেলতে চান?')) return;
    const res = await deleteApplication(appId);
    setActionMessage({ text: res.message, type: res.success ? 'success' : 'error' });
  };

  const districtQuotas = getAllDistrictQuotas().filter((d) => {
    if (quotaDivisionFilter !== 'all' && d.divisionName !== quotaDivisionFilter) return false;
    if (districtSearch.trim()) {
      const q = districtSearch.trim().toLowerCase();
      return (
        d.districtName.toLowerCase().includes(q) ||
        Boolean(d.activeAdminName && d.activeAdminName.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const upazilaQuotas = getAllUpazilaQuotas(upazilaDistrictFilter || undefined);
  const deliveryAdminQuotas = getAllDeliveryAdminQuotas(deliveryZoneDistrictFilter || undefined);

  return (
    <div className="space-y-6">
      {/* Top Banner & Title */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-neutral-900 via-neutral-800 to-indigo-950 text-white shadow-xl flex flex-col xl:flex-row xl:items-center justify-between gap-4 border border-neutral-700">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 px-2.5 py-0.5 rounded-md">
              7-ROLE APPLICATION &amp; QUOTA CONTROL CENTER
            </span>
            <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-md font-bold">
              Super Admin Exclusive Final Approval
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black">
            {language === 'bn'
              ? '৭টি পদের আবেদন ও এলাকাভিত্তিক কোটা ব্যবস্থাপনা'
              : '7-Role Applications & Area Quota Manager'}
          </h2>
          <p className="text-xs text-neutral-300 max-w-2xl">
            ডেলিভারি রাইডার, বিভাগীয় অ্যাডমিন, জেলা অ্যাডমিন (১/জেলা), উপজেলা অ্যাডমিন (১/উপজেলা), ডেলিভারি অ্যাডমিন (১/জোন), HR এবং অ্যাকাউন্টিং পদের আবেদন যাচাই ও রোল অনুমোদন।
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 bg-black/40 rounded-2xl border border-white/10 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveSubTab('applications')}
            className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
              activeSubTab === 'applications'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            আবেদন ({applications.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('district_quotas')}
            className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
              activeSubTab === 'district_quotas'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            জেলা কোটা ({stats.districtsOccupied}/{stats.totalDistricts})
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('upazila_quotas')}
            className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
              activeSubTab === 'upazila_quotas'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            উপজেলা কোটা ({stats.upazilasOccupied})
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('delivery_admin_quotas')}
            className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
              activeSubTab === 'delivery_admin_quotas'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            ডেলিভারি জোন কোটা ({stats.deliveryZonesOccupied})
          </button>

          <button
            type="button"
            onClick={() => void refreshApplicationsData()}
            disabled={isLoading}
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Action Notification Message */}
      {actionMessage && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-center justify-between ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-300 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="font-bold">{actionMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="p-1 hover:bg-black/10 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Aggregate KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="p-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xs space-y-1">
          <span className="text-[10px] uppercase font-bold text-neutral-500 dark:text-neutral-400 block">
            মোট আবেদন জমা
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-black tabular-nums text-neutral-900 dark:text-white">
              {stats.totalApplications}
            </span>
            <span className="text-xs font-bold tabular-nums text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-950/50 px-2 py-0.5 rounded-md">
              {stats.pendingApplications} অপেক্ষমাণ
            </span>
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xs space-y-1">
          <span className="text-[10px] uppercase font-bold text-neutral-500 dark:text-neutral-400 block">
            জেলা এডমিন (১/জেলা)
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-black tabular-nums text-indigo-600 dark:text-indigo-400">
              {stats.districtsOccupied}{' '}
              <span className="text-xs text-neutral-400 font-normal">/ {stats.totalDistricts}</span>
            </span>
            <span className="text-xs font-bold tabular-nums text-emerald-600 bg-emerald-100 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md">
              {stats.districtsVacant} খালি
            </span>
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xs space-y-1">
          <span className="text-[10px] uppercase font-bold text-neutral-500 dark:text-neutral-400 block">
            উপজেলা অফিসার (১/উপজেলা)
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-black tabular-nums text-teal-600 dark:text-teal-400">
              {stats.upazilasOccupied}{' '}
              <span className="text-xs text-neutral-400 font-normal">/ {stats.totalUpazilas}</span>
            </span>
            <span className="text-xs font-bold tabular-nums text-teal-600 bg-teal-100 dark:bg-teal-950/50 px-2 py-0.5 rounded-md">
              {stats.upazilasVacant} খালি
            </span>
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xs space-y-1">
          <span className="text-[10px] uppercase font-bold text-neutral-500 dark:text-neutral-400 block">
            ডেলিভারি এডমিন (১/জোন)
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-black tabular-nums text-cyan-600 dark:text-cyan-400">
              {stats.deliveryZonesOccupied}{' '}
              <span className="text-xs text-neutral-400 font-normal">/ {stats.totalDeliveryZones}</span>
            </span>
            <span className="text-xs font-bold tabular-nums text-cyan-700 bg-cyan-100 dark:bg-cyan-950/50 px-2 py-0.5 rounded-md">
              {stats.deliveryZonesVacant} খালি
            </span>
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xs space-y-1 col-span-2 md:col-span-1">
          <span className="text-[10px] uppercase font-bold text-neutral-500 dark:text-neutral-400 block">
            রাইডার / HR / অ্যাকাউন্টিং
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400">
              {stats.totalDeliveryMen}
            </span>
            <span className="text-[10px] font-bold text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-md">
              HR:{stats.activeHrOfficers} &bull; AO:{stats.activeAccountOfficers}
            </span>
          </div>
        </div>
      </div>

      {/* SUB-TAB 1: APPLICATIONS LIST */}
      {activeSubTab === 'applications' && (
        <div className="space-y-4">
          <div className="p-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="নাম, মোবাইল, ট্র্যাকিং আইডি বা এলাকা দিয়ে খুঁজুন..."
                className="w-full pl-9 pr-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-neutral-500 font-bold">পদ (৭টি):</span>
              <select
                value={roleFilter}
                onChange={(e: any) => setRoleFilter(e.target.value)}
                className="px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl outline-none font-bold cursor-pointer"
              >
                <option value="all">সকল পদ (All 7 Roles)</option>
                <option value="delivery_rider">১. ডেলিভারি রাইডার (Delivery Rider)</option>
                <option value="divisional_admin">২. বিভাগীয় অ্যাডমিন (Divisional Admin)</option>
                <option value="district_admin">৩. জেলা অ্যাডমিন (District Admin)</option>
                <option value="upazila_admin">৪. উপজেলা অ্যাডমিন / অফিসার</option>
                <option value="delivery_admin">৫. ডেলিভারি অ্যাডমিন (Delivery Zone)</option>
                <option value="hr">৬. HR অফিসার (Human Resources)</option>
                <option value="accounting">৭. অ্যাকাউন্টিং অফিসার (Accounting)</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-neutral-500 font-bold">অবস্থা:</span>
              <select
                value={statusFilter}
                onChange={(e: any) => setStatusFilter(e.target.value)}
                className="px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl outline-none font-bold cursor-pointer"
              >
                <option value="all">সকল অবস্থা (All Status)</option>
                <option value="pending">অপেক্ষমাণ (Pending)</option>
                <option value="under_review">পর্যালোচনাধীন (Under Review)</option>
                <option value="approved">অনুমোদিত (Approved)</option>
                <option value="rejected">বাতিলকৃত (Rejected)</option>
              </select>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 dark:bg-neutral-800/80 text-neutral-500 dark:text-neutral-400 font-bold uppercase text-[10px] tracking-wider border-b border-neutral-200 dark:border-neutral-800">
                  <tr>
                    <th className="px-4 py-3">ট্র্যাকিং ও আবেদনকারী</th>
                    <th className="px-4 py-3">আবেদনকৃত পদ ও রোল</th>
                    <th className="px-4 py-3">এলাকা ও জোন</th>
                    <th className="px-4 py-3">এলাকার অবস্থা</th>
                    <th className="px-4 py-3">স্ট্যাটাস</th>
                    <th className="px-4 py-3 text-right">কার্যক্রম (Actions)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {filteredApplications.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-10 text-neutral-400">
                        কোনো আবেদন পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    filteredApplications.map((app) => {
                      const normRole = normalizeApplicationRoleType(app.roleType);
                      const badge = renderRoleBadge(normRole);
                      const roleCfg = APPLICATION_ROLE_CONFIGS[normRole];
                      const st = normStatus(app.status);
                      const adminVac = checkDistrictAdminVacancy(app.district);
                      const opsVac = app.upazila
                        ? checkUpazilaOfficerVacancy(app.district, app.upazila)
                        : null;
                      const delVac =
                        app.upazila || app.zoneId
                          ? checkDeliveryAdminVacancy(app.district, app.upazila || app.zoneId || '')
                          : null;

                      return (
                        <tr
                          key={app.id}
                          className="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/50 transition-colors"
                        >
                          <td className="px-4 py-3.5">
                            <div className="space-y-0.5">
                              <span className="font-mono text-[10px] font-bold text-neutral-400 block">
                                {app.trackingNumber}
                              </span>
                              <div className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                                <span>{app.fullName}</span>
                              </div>
                              <div className="text-[11px] font-mono text-neutral-500 flex items-center gap-1">
                                <Phone className="w-3 h-3 text-neutral-400" />
                                <span>{app.mobileNumber}</span>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="space-y-1">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-extrabold ${badge.badgeClass}`}
                              >
                                {badge.icon}
                                <span>{badge.labelBn}</span>
                              </span>
                              <span className="text-[10px] font-mono text-neutral-500 block">
                                RBAC: {roleCfg.approvedRole} &bull; Dept: {roleCfg.departmentCode}
                              </span>
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="space-y-0.5">
                              <span className="font-bold text-neutral-800 dark:text-neutral-200 block">
                                {app.district}, {app.division}
                              </span>
                              {(app.zoneName || app.upazila) && (
                                <span className="text-[11px] text-neutral-500 block">
                                  {normRole === 'delivery_admin' ? 'ডেলিভারি জোন: ' : 'উপজেলা: '}
                                  {app.zoneName || app.upazila}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            {normRole === 'divisional_admin' && (
                              <span className="text-[10px] font-bold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/50 px-2 py-0.5 rounded-md border border-violet-200">
                                বিভাগীয় স্কোপ
                              </span>
                            )}
                            {normRole === 'district_admin' && (
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                                  adminVac.isVacant || st === 'approved'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                {st === 'approved'
                                  ? 'অনুমোদিত অ্যাডমিন'
                                  : adminVac.isVacant
                                  ? 'আসন খালি (Vacant)'
                                  : 'আসন পূর্ণ (Occupied)'}
                              </span>
                            )}
                            {normRole === 'upazila_admin' && opsVac && (
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                                  opsVac.isVacant || st === 'approved'
                                    ? 'bg-teal-50 text-teal-800 border-teal-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                {st === 'approved'
                                  ? 'অনুমোদিত অফিসার'
                                  : opsVac.isVacant
                                  ? 'আসন খালি (Vacant)'
                                  : 'আসন পূর্ণ (Occupied)'}
                              </span>
                            )}
                            {normRole === 'delivery_admin' && delVac && (
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                                  delVac.isVacant || st === 'approved'
                                    ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                {st === 'approved'
                                  ? 'অনুমোদিত জোন এডমিন'
                                  : delVac.isVacant
                                  ? 'জোন খালি (Vacant)'
                                  : 'জোন পূর্ণ (Occupied)'}
                              </span>
                            )}
                            {normRole === 'delivery_rider' && (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                আনলিমিটেড
                              </span>
                            )}
                            {(normRole === 'hr' || normRole === 'accounting') && (
                              <span className="text-[10px] font-bold text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700">
                                বিভাগীয় পদ
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3.5">
                            <span
                              className={`text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-md border flex items-center gap-1 w-fit ${
                                st === 'approved'
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200'
                                  : st === 'under_review'
                                  ? 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200'
                                  : st === 'rejected' || st === 'cancelled'
                                  ? 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950 dark:text-rose-200'
                                  : 'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950 dark:text-blue-200'
                              }`}
                            >
                              {st === 'approved' && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                              {st === 'under_review' && <Clock className="w-3 h-3 text-amber-600" />}
                              {(st === 'rejected' || st === 'cancelled') && (
                                <XCircle className="w-3 h-3 text-rose-600" />
                              )}
                              {st === 'pending' && <Clock className="w-3 h-3 text-blue-600" />}
                              <span>
                                {st === 'approved'
                                  ? 'অনুমোদিত'
                                  : st === 'under_review'
                                  ? 'পর্যালোচনাধীন'
                                  : st === 'rejected'
                                  ? 'বাতিলকৃত'
                                  : st === 'cancelled'
                                  ? 'বাতিল'
                                  : 'অপেক্ষমাণ'}
                              </span>
                            </span>
                            {app.assignedRoleUniqueId && (
                              <span className="text-[10px] font-mono tabular-nums text-emerald-600 font-bold block mt-1">
                                আইডি: {app.assignedRoleUniqueId}
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingApp(app)}
                                className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 cursor-pointer"
                                title="সম্পূর্ণ তথ্য দেখুন"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              {st === 'pending' && (
                                <button
                                  type="button"
                                  disabled={processingId === app.id}
                                  onClick={() => handleReview(app.id)}
                                  className="p-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 cursor-pointer"
                                  title="পর্যালোচনাধীন তালিকায় নিন"
                                >
                                  <Clock className="w-4 h-4" />
                                </button>
                              )}

                              {st !== 'approved' && (
                                <button
                                  type="button"
                                  disabled={processingId === app.id}
                                  onClick={() => handleApprove(app.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer shadow-xs"
                                  title="অনুমোদন ও রোল আইডি প্রদান করুন"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>অনুমোদন</span>
                                </button>
                              )}

                              {st !== 'rejected' && st !== 'approved' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectingAppId(app.id);
                                    setRejectionReason('');
                                  }}
                                  className="p-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200 cursor-pointer"
                                  title="বাতিল করুন"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleDelete(app.id)}
                                className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                title="তালিকা থেকে মুছে ফেলুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: 64 DISTRICT ADMIN QUOTA */}
      {activeSubTab === 'district_quotas' && (
        <div className="space-y-4">
          <div className="p-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={districtSearch}
                onChange={(e) => setDistrictSearch(e.target.value)}
                placeholder="জেলা বা বর্তমান অ্যাডমিনের নাম দিয়ে খুঁজুন..."
                className="w-full pl-9 pr-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-neutral-500">বিভাগ:</span>
              <select
                value={quotaDivisionFilter}
                onChange={(e) => setQuotaDivisionFilter(e.target.value)}
                className="px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl outline-none font-bold cursor-pointer"
              >
                <option value="all">সকল বিভাগ (All Divisions)</option>
                {BD_DIVISIONS.map((d) => (
                  <option key={d.nameBn} value={d.nameBn}>
                    {d.nameBn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {districtQuotas.map((dist) => (
              <div
                key={dist.districtName}
                className={`p-4 rounded-3xl border transition-all ${
                  dist.hasActiveAdmin
                    ? 'bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800/60 shadow-xs'
                    : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase">{dist.divisionName}</span>
                  <span
                    className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md border ${
                      dist.hasActiveAdmin
                        ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}
                  >
                    {dist.hasActiveAdmin ? '১/১ পূর্ণ (Occupied)' : 'আসন খালি (Vacant)'}
                  </span>
                </div>
                <h4 className="font-black text-sm text-neutral-900 dark:text-white">{dist.districtName} জেলা</h4>
                {dist.hasActiveAdmin ? (
                  <div className="mt-3 p-2.5 rounded-2xl bg-white dark:bg-neutral-800/80 border border-indigo-100 dark:border-indigo-900/50 space-y-1 text-xs">
                    <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold block">
                      সক্রিয় জেলা অ্যাডমিন:
                    </span>
                    <div className="font-bold text-neutral-900 dark:text-white">{dist.activeAdminName}</div>
                    <div className="text-[10px] text-neutral-500 font-mono">
                      আইডি: {dist.activeAdminMemberId || dist.activeAdminId}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 p-2.5 rounded-2xl bg-neutral-50 dark:bg-neutral-800/40 border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-1">
                    <span className="text-xs font-bold text-emerald-600 block">আসন খালি রয়েছে</span>
                    <span className="text-[10px] text-neutral-400 block">
                      {dist.pendingApplicationsCount > 0
                        ? `${dist.pendingApplicationsCount} টি আবেদন পর্যালোচনায়`
                        : 'কোনো আবেদন জমা পড়েনি'}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: UPAZILA OFFICER QUOTA */}
      {activeSubTab === 'upazila_quotas' && (
        <div className="space-y-4">
          <div className="p-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <span className="font-bold text-neutral-500">জেলা ফিল্টার:</span>
              <select
                value={upazilaDistrictFilter}
                onChange={(e) => setUpazilaDistrictFilter(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl outline-none font-bold cursor-pointer"
              >
                <option value="">সকল জেলা (All Districts)</option>
                {getAllDistrictQuotas().map((d) => (
                  <option key={d.districtName} value={d.districtName}>
                    {d.districtName} ({d.divisionName})
                  </option>
                ))}
              </select>
            </div>
            <span className="text-xs font-bold text-neutral-500">
              মোট উপজেলা কোটা: {upazilaQuotas.length} টি
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-[600px] overflow-y-auto pr-1">
            {upazilaQuotas.map((upz) => (
              <div
                key={`${upz.districtName}-${upz.upazilaName}`}
                className={`p-4 rounded-3xl border transition-all ${
                  upz.hasActiveOfficer
                    ? 'bg-teal-50/40 dark:bg-teal-950/20 border-teal-200 dark:border-teal-800/60 shadow-xs'
                    : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase">{upz.districtName}</span>
                  <span
                    className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md border ${
                      upz.hasActiveOfficer
                        ? 'bg-teal-100 text-teal-800 border-teal-300'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}
                  >
                    {upz.hasActiveOfficer ? '১/১ পূর্ণ' : 'আসন খালি'}
                  </span>
                </div>
                <h4 className="font-black text-sm text-neutral-900 dark:text-white">{upz.upazilaName} উপজেলা</h4>
                {upz.hasActiveOfficer ? (
                  <div className="mt-3 p-2.5 rounded-2xl bg-white dark:bg-neutral-800/80 border border-teal-100 space-y-1 text-xs">
                    <span className="text-[10px] text-teal-600 font-bold block">দায়িত্বপ্রাপ্ত অফিসার:</span>
                    <div className="font-bold text-neutral-900 dark:text-white">{upz.activeOfficerName}</div>
                    <div className="text-[10px] text-neutral-500 font-mono">
                      আইডি: {upz.activeOfficerMemberId || upz.activeOfficerId}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 p-2.5 rounded-2xl bg-neutral-50 dark:bg-neutral-800/40 border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-1">
                    <span className="text-xs font-bold text-emerald-600 block">আসন খালি রয়েছে</span>
                    <span className="text-[10px] text-neutral-400 block">
                      {upz.pendingApplicationsCount > 0
                        ? `${upz.pendingApplicationsCount} টি আবেদন জমা`
                        : 'আবেদন গ্রহণ করা হচ্ছে'}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: DELIVERY ZONE ADMIN QUOTA (STRICT 1 PER DELIVERY ZONE) */}
      {activeSubTab === 'delivery_admin_quotas' && (
        <div className="space-y-4">
          <div className="p-4 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <span className="font-bold text-neutral-500">জেলা ফিল্টার:</span>
              <select
                value={deliveryZoneDistrictFilter}
                onChange={(e) => setDeliveryZoneDistrictFilter(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl outline-none font-bold cursor-pointer"
              >
                <option value="">সকল জেলা (All Delivery Zones)</option>
                {getAllDistrictQuotas().map((d) => (
                  <option key={d.districtName} value={d.districtName}>
                    {d.districtName} ({d.divisionName})
                  </option>
                ))}
              </select>
            </div>
            <span className="text-xs font-bold text-neutral-500">
              মোট ডেলিভারি জোন: {deliveryAdminQuotas.length} টি (১ জোন = ১ ডেলিভারি অ্যাডমিন)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-[600px] overflow-y-auto pr-1">
            {deliveryAdminQuotas.map((zone) => (
              <div
                key={`${zone.zoneId}-${zone.upazilaName}`}
                className={`p-4 rounded-3xl border transition-all ${
                  zone.hasActiveDeliveryAdmin
                    ? 'bg-cyan-50/40 dark:bg-cyan-950/20 border-cyan-200 dark:border-cyan-800/60 shadow-xs'
                    : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase">{zone.districtName}</span>
                  <span
                    className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md border ${
                      zone.hasActiveDeliveryAdmin
                        ? 'bg-cyan-100 text-cyan-800 border-cyan-300'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}
                  >
                    {zone.hasActiveDeliveryAdmin ? '১/১ পূর্ণ' : 'জোন খালি'}
                  </span>
                </div>
                <h4 className="font-black text-sm text-neutral-900 dark:text-white">{zone.upazilaName} জোন</h4>
                <span className="text-[10px] font-mono text-neutral-400 block">{zone.zoneId}</span>
                {zone.hasActiveDeliveryAdmin ? (
                  <div className="mt-3 p-2.5 rounded-2xl bg-white dark:bg-neutral-800/80 border border-cyan-100 space-y-1 text-xs">
                    <span className="text-[10px] text-cyan-600 font-bold block">দায়িত্বপ্রাপ্ত ডেলিভারি অ্যাডমিন:</span>
                    <div className="font-bold text-neutral-900 dark:text-white">
                      {zone.activeDeliveryAdminName}
                    </div>
                    <div className="text-[10px] text-neutral-500 font-mono">
                      আইডি: {zone.activeDeliveryAdminMemberId || zone.activeDeliveryAdminId}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 p-2.5 rounded-2xl bg-neutral-50 dark:bg-neutral-800/40 border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-1">
                    <span className="text-xs font-bold text-emerald-600 block">ডেলিভারি জোন খালি রয়েছে</span>
                    <span className="text-[10px] text-neutral-400 block">
                      {zone.pendingApplicationsCount > 0
                        ? `${zone.pendingApplicationsCount} টি আবেদন জমা`
                        : 'আবেদন গ্রহণ করা হচ্ছে'}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: APPLICATION DETAIL VIEW */}
      {viewingApp && (() => {
        const viewRole = normalizeApplicationRoleType(viewingApp.roleType);
        const viewCfg = APPLICATION_ROLE_CONFIGS[viewRole];
        const st = normStatus(viewingApp.status);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto border border-neutral-200 dark:border-neutral-800 shadow-2xl p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
                <div>
                  <span className="text-[10px] font-mono font-bold text-neutral-400 block">
                    {viewingApp.trackingNumber}
                  </span>
                  <h3 className="text-base font-black text-neutral-900 dark:text-white">
                    {viewingApp.fullName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingApp(null)}
                  className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-2xl grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-neutral-500 font-bold block">আবেদনকৃত পদ:</span>
                    <span className="font-extrabold text-neutral-900 dark:text-white">
                      {viewCfg.labelBn} ({viewCfg.labelEn})
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-500 font-bold block">অনুমোদিত রোল ও বিভাগ:</span>
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {viewCfg.approvedRole} &bull; {viewCfg.departmentCode}
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-500 font-bold block">এলাকা / জোন:</span>
                    <span className="font-bold text-neutral-900 dark:text-white">
                      {viewingApp.zoneName || (viewingApp.upazila ? `${viewingApp.upazila}, ` : '')}
                      {viewingApp.district}, {viewingApp.division}
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-500 font-bold block">মোবাইল নম্বর:</span>
                    <span className="font-mono">{viewingApp.mobileNumber}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 font-bold block">NID নম্বর:</span>
                    <span className="font-mono">{viewingApp.nationalId}</span>
                  </div>
                  {viewingApp.email && (
                    <div>
                      <span className="text-neutral-500 font-bold block">ইমেইল:</span>
                      <span>{viewingApp.email}</span>
                    </div>
                  )}
                </div>

                {viewingApp.relevantSkillOrSoftware && (
                  <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-2xl">
                    <span className="text-neutral-500 font-bold block">বিশেষ দক্ষতা / সফটওয়্যার:</span>
                    <p>{viewingApp.relevantSkillOrSoftware}</p>
                  </div>
                )}

                {viewingApp.educationalQualification && (
                  <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-2xl">
                    <span className="text-neutral-500 font-bold block">শিক্ষাগত যোগ্যতা:</span>
                    <p>
                      {viewingApp.educationalQualification} (অভিজ্ঞতা: {viewingApp.experienceYears})
                    </p>
                  </div>
                )}

                {viewingApp.previousExperience && (
                  <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-2xl">
                    <span className="text-neutral-500 font-bold block">পূর্ব অভিজ্ঞতা:</span>
                    <p>{viewingApp.previousExperience}</p>
                  </div>
                )}

                {viewingApp.statementOfPurpose && (
                  <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-2xl">
                    <span className="text-neutral-500 font-bold block">আবেদনের উদ্দেশ্য:</span>
                    <p>{viewingApp.statementOfPurpose}</p>
                  </div>
                )}

                {viewingApp.vehicleType && (
                  <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-2xl grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-neutral-500 font-bold block">বাহনের ধরন:</span>
                      <span className="font-bold">{viewingApp.vehicleType}</span>
                    </div>
                    <div>
                      <span className="text-neutral-500 font-bold block">জরুরি যোগাযোগ:</span>
                      <span className="font-mono">
                        {viewingApp.emergencyContact} ({viewingApp.emergencyContactRelation})
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setViewingApp(null)}
                  className="px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-bold cursor-pointer"
                >
                  বন্ধ করুন
                </button>
                {st !== 'approved' && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleApprove(viewingApp.id);
                      setViewingApp(null);
                    }}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    অনুমোদন দিন
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL: REJECTION DIALOG */}
      {rejectingAppId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl max-w-md w-full border border-neutral-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h4 className="font-black text-sm text-neutral-900 dark:text-white">
                আবেদন বাতিলের কারণ উল্লেখ করুন
              </h4>
            </div>
            <p className="text-xs text-neutral-500">আবেদনকারী ট্র্যাকিং সিস্টেমে এই কারণটি দেখতে পারবেন।</p>
            <textarea
              rows={3}
              required
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="বাতিলের কারণ লিখুন..."
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl text-xs outline-none resize-none focus:ring-2 focus:ring-rose-500"
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectingAppId(null)}
                className="px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-bold cursor-pointer"
              >
                বাতিল করুন
              </button>
              <button
                type="button"
                onClick={() => void handleRejectConfirm()}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                নিশ্চিত করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

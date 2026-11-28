/**
 * Managing Director (MD) Executive Governance Dashboard
 * Project: APON BAZAR (আপন বাজার)
 *
 * Nationwide executive visibility & approval authority across all 7 Primary Departments.
 * Strictly separated from Super Admin technical security (All User ID CRUD / password resets)
 * and strictly isolated from Customer Dashboard / Affiliate MLM activation UI.
 * Zero dummy data: all counts and metrics derive directly from live backend & E-Commerce state.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Globe,
  Layers,
  MapPin,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Store,
  Truck,
  Users,
  XCircle
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useECommerce } from '../../context/ECommerceContext';
import { useLanguage } from '../../context/LanguageContext';
import { SEVEN_DEPARTMENTS } from '../../lib/departments';
import { canAccessExecutiveOverview, isRoleAuthorized, normalizeUserRole } from '../../lib/rbac';
import type {
  DepartmentCode,
  ExecutiveApprovalRequest,
  ManagingDirectorOverviewPayload
} from '../../types';
import { AccessDenied403 } from '../common/AccessDenied403';
import { DashboardHeader } from '../common/DashboardHeader';

type MdTabKey =
  | 'executive_overview'
  | 'seven_departments'
  | 'business_reports'
  | 'executive_approvals'
  | 'staff_admin'
  | 'activities_notifications';

const formatBdt = (value: number): string =>
  `৳${Math.round(Number(value) || 0).toLocaleString('en-US')}`;

export const ManagingDirectorDashboard: React.FC = () => {
  const { currentUser, activeRole, auditLogs } = useAuth();
  const { orders, products, supportTickets, returnRequests, brandRequests } = useECommerce();
  const { language } = useLanguage();

  const [activeTab, setActiveTab] = useState<MdTabKey>('executive_overview');
  const [selectedDepartment, setSelectedDepartment] = useState<DepartmentCode>('admin_marketing');
  const [overview, setOverview] = useState<ManagingDirectorOverviewPayload | null>(null);
  const [loadingOverview, setLoadingOverview] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [approvalFilter, setApprovalFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [approvalFeedback, setApprovalFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isAuthorizedMd = Boolean(
    currentUser &&
      (canAccessExecutiveOverview(currentUser) || isRoleAuthorized(currentUser.roles, 'managing_director'))
  );

  const loadExecutiveOverview = useCallback(async () => {
    if (!currentUser?.id || !isAuthorizedMd) return;
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const res = await fetch('/api/md/executive-overview', {
        headers: {
          'x-user-id': currentUser.id,
          'x-user-role': normalizeUserRole(currentUser.primaryRole || activeRole || 'managing_director')
        }
      });
      const payload = await res.json();
      if (!res.ok || !payload?.success || !payload?.overview) {
        setOverviewError(
          payload?.message ||
            (language === 'bn'
              ? 'এক্সিকিউটিভ ওভারভিউ লোড করা যায়নি।'
              : 'Unable to load Managing Director executive overview.')
        );
        return;
      }
      setOverview(payload.overview as ManagingDirectorOverviewPayload);
    } catch (err: any) {
      setOverviewError(
        err?.message ||
          (language === 'bn'
            ? 'সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি।'
            : 'Failed to reach executive overview API.')
      );
    } finally {
      setLoadingOverview(false);
    }
  }, [currentUser?.id, currentUser?.primaryRole, activeRole, isAuthorizedMd, language]);

  useEffect(() => {
    void loadExecutiveOverview();
  }, [loadExecutiveOverview]);

  // Real commerce & delivery analytics derived exclusively from persisted client orders (zero fake data)
  const commerceAnalytics = useMemo(() => {
    const safeOrders = Array.isArray(orders) ? orders : [];
    const totalOrders = safeOrders.length;
    const completedDeliveries = safeOrders.filter((o) => o.orderStatus === 'delivered').length;
    const pendingOrders = safeOrders.filter(
      (o) => o.orderStatus === 'pending' || o.orderStatus === 'placed' || o.orderStatus === 'confirmed'
    ).length;
    const cancelledOrders = safeOrders.filter((o) => o.orderStatus === 'cancelled').length;
    const grossSales = safeOrders
      .filter((o) => o.orderStatus !== 'cancelled')
      .reduce((sum, o) => sum + (Number(o.grandTotal) || 0), 0);
    const totalDeliveryRevenue = safeOrders
      .filter((o) => o.orderStatus !== 'cancelled')
      .reduce((sum, o) => sum + (Number(o.shippingCharge) || 0), 0);
    const withinZoneOrders = safeOrders.filter((o) => o.deliveryCategory === 'WITHIN_ZONE').length;
    const outOfZoneOrders = safeOrders.filter((o) => o.deliveryCategory === 'OUT_OF_ZONE').length;

    const divisionMap = new Map<string, { orders: number; sales: number }>();
    const sellerMap = new Map<string, { name: string; orders: number; sales: number }>();

    for (const o of safeOrders) {
      if (o.orderStatus === 'cancelled') continue;
      const divName = o.shippingAddress?.division || (language === 'bn' ? 'অনির্ধারিত বিভাগ' : 'Unspecified Division');
      const prevDiv = divisionMap.get(divName) || { orders: 0, sales: 0 };
      prevDiv.orders += 1;
      prevDiv.sales += Number(o.grandTotal) || 0;
      divisionMap.set(divName, prevDiv);

      const sellerKey = o.assignedDealerId || o.assignedDealerShopName || 'unassigned';
      const sellerName =
        o.assignedDealerName ||
        o.assignedDealerShopName ||
        (sellerKey === 'unassigned'
          ? language === 'bn'
            ? 'সরাসরি / অনির্ধারিত সেলার'
            : 'Direct / Unassigned Seller'
          : sellerKey);
      const prevSeller = sellerMap.get(sellerKey) || { name: sellerName, orders: 0, sales: 0 };
      prevSeller.orders += 1;
      prevSeller.sales += Number(o.grandTotal) || 0;
      sellerMap.set(sellerKey, prevSeller);
    }

    const byDivision = Array.from(divisionMap.entries())
      .map(([division, data]) => ({ division, ...data }))
      .sort((a, b) => b.sales - a.sales);

    const bySeller = Array.from(sellerMap.entries())
      .map(([sellerId, data]) => ({ sellerId, ...data }))
      .sort((a, b) => b.sales - a.sales);

    return {
      totalOrders,
      completedDeliveries,
      pendingOrders,
      cancelledOrders,
      grossSales,
      totalDeliveryRevenue,
      withinZoneOrders,
      outOfZoneOrders,
      byDivision,
      bySeller,
      totalCatalogProducts: Array.isArray(products) ? products.length : 0,
      openSupportTickets: Array.isArray(supportTickets)
        ? supportTickets.filter((t) => t.status !== 'resolved').length
        : 0,
      pendingReturnRequests: Array.isArray(returnRequests)
        ? returnRequests.filter((r) => r.status === 'pending').length
        : 0,
      pendingBrandRequests: Array.isArray(brandRequests)
        ? brandRequests.filter((b) => b.status === 'pending').length
        : 0
    };
  }, [orders, products, supportTickets, returnRequests, brandRequests, language]);

  const filteredApprovals = useMemo<ExecutiveApprovalRequest[]>(() => {
    const list = overview?.executiveApprovals || [];
    if (approvalFilter === 'all') return list;
    return list.filter((item) => item.status === approvalFilter);
  }, [overview?.executiveApprovals, approvalFilter]);

  const handleApprovalDecision = async (approvalId: string, decision: 'approved' | 'rejected') => {
    if (!currentUser?.id) return;
    if (decision === 'rejected' && !rejectReason.trim()) {
      setApprovalFeedback({
        type: 'error',
        text:
          language === 'bn'
            ? 'অনুরোধ বাতিল (Reject) করতে অবশ্যই সুনির্দিষ্ট কারণ লিখুন।'
            : 'Please provide a clear reason before rejecting an executive request.'
      });
      return;
    }

    setDecidingId(approvalId);
    setApprovalFeedback(null);
    try {
      const res = await fetch(`/api/md/approvals/${encodeURIComponent(approvalId)}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id,
          'x-user-role': normalizeUserRole(currentUser.primaryRole || activeRole || 'managing_director')
        },
        body: JSON.stringify({
          decision,
          reason: decision === 'rejected' ? rejectReason.trim() : 'Approved by Managing Director'
        })
      });
      const payload = await res.json();
      if (!res.ok || !payload?.success) {
        setApprovalFeedback({
          type: 'error',
          text: payload?.message || 'Failed to submit executive decision.'
        });
        return;
      }

      setApprovalFeedback({
        type: 'success',
        text:
          decision === 'approved'
            ? language === 'bn'
              ? `অনুরোধ ${approvalId} সফলভাবে অনুমোদিত হয়েছে।`
              : `Request ${approvalId} approved successfully.`
            : language === 'bn'
            ? `অনুরোধ ${approvalId} বাতিল করা হয়েছে।`
            : `Request ${approvalId} rejected successfully.`
      });
      setRejectingId(null);
      setRejectReason('');
      await loadExecutiveOverview();
    } catch (err: any) {
      setApprovalFeedback({
        type: 'error',
        text: err?.message || 'Network error submitting decision.'
      });
    } finally {
      setDecidingId(null);
    }
  };

  if (!isAuthorizedMd) {
    return <AccessDenied403 attemptedRole="managing_director" />;
  }

  const usersSummary = overview?.usersSummary;
  const geo = overview?.geography || { divisionsCount: 8, districtsCount: 64, upazilasZonesCount: 504 };
  const adminHierarchy = overview?.administrativeHierarchy;
  const selectedDeptObj =
    overview?.departmentsSummary.find((d) => d.code === selectedDepartment) ||
    overview?.departmentsSummary[0];
  const selectedDeptDef = SEVEN_DEPARTMENTS.find((d) => d.code === selectedDepartment) || SEVEN_DEPARTMENTS[0];

  const tabs: Array<{ key: MdTabKey; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      key: 'executive_overview',
      label: language === 'bn' ? 'নির্বাহী সারসংক্ষেপ (Executive Overview)' : 'Executive Overview',
      icon: <Briefcase className="w-4 h-4" />
    },
    {
      key: 'seven_departments',
      label: language === 'bn' ? '৭টি বিভাগীয় তদারকি (7 Departments)' : '7 Departments',
      icon: <Layers className="w-4 h-4" />
    },
    {
      key: 'business_reports',
      label: language === 'bn' ? 'দেশব্যাপী ব্যবসায়িক রিপোর্ট (Reports)' : 'Business Reports',
      icon: <BarChart3 className="w-4 h-4" />
    },
    {
      key: 'executive_approvals',
      label: language === 'bn' ? 'নির্বাহী অনুমোদন (Approvals)' : 'Executive Approvals',
      icon: <ClipboardCheck className="w-4 h-4" />,
      badge: overview?.pendingApprovalsCount || 0
    },
    {
      key: 'staff_admin',
      label: language === 'bn' ? 'স্টাফ ও প্রশাসনিক কাঠামো (Staff & Admin)' : 'Staff & Admin',
      icon: <Users className="w-4 h-4" />
    },
    {
      key: 'activities_notifications',
      label: language === 'bn' ? 'কার্যক্রম ও বিজ্ঞপ্তি (Activities)' : 'Activities & Alerts',
      icon: <Activity className="w-4 h-4" />
    }
  ];

  return (
    <div className="space-y-6 bg-[#E8F5E9] p-4 sm:p-6 rounded-3xl border border-[#C8E6C9] shadow-xs text-neutral-800">
      {/* Executive Header — Strictly hides customer affiliate/MLM cards and Super Admin role switcher */}
      <DashboardHeader
        title={
          language === 'bn'
            ? 'ম্যানেজিং ডিরেক্টর (MD) এক্সিকিউটিভ ড্যাশবোর্ড'
            : 'MANAGING DIRECTOR DASHBOARD'
        }
        subtitle={
          language === 'bn'
            ? 'দেশব্যাপী ৭টি বিভাগ, আঞ্চলিক অপারেশন, আর্থিক অনুমোদন ও নির্বাহী তদারকি প্যানেল'
            : 'Nationwide executive oversight across 7 primary departments, regional ops & executive approvals'
        }
        icon={<Briefcase className="w-6 h-6 text-[#157347]" />}
        hideNetworkMetrics={true}
        rightAction={
          <button
            type="button"
            onClick={() => void loadExecutiveOverview()}
            disabled={loadingOverview}
            className="px-3.5 py-2.5 bg-white hover:bg-emerald-50 text-[#157347] border border-[#A5D6A7] rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-60 min-h-[44px]"
          >
            <RefreshCw className={`w-4 h-4 ${loadingOverview ? 'animate-spin' : ''}`} />
            <span>{language === 'bn' ? 'রিফ্রেশ করুন' : 'Refresh Data'}</span>
          </button>
        }
      />

      {/* Governance Scope & Security Separation Banner */}
      <div className="bg-white border border-[#C8E6C9] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#E8F5E9] border border-[#A5D6A7] flex items-center justify-center text-[#157347] shrink-0">
            <Globe className="w-4 h-4" />
          </div>
          <div className="text-xs">
            <div className="font-black text-emerald-950">
              {language === 'bn'
                ? '🇧🇩 সমগ্র বাংলাদেশ নির্বাহী আওতা (৮ বিভাগ • ৬৪ জেলা • ৫০৪ উপজেলা/জোন)'
                : '🇧🇩 Nationwide Executive Scope (8 Divisions • 64 Districts • 504 Upazilas/Zones)'}
            </div>
            <p className="text-neutral-600 mt-0.5 leading-relaxed">
              {language === 'bn'
                ? overview?.permissionsSummary?.superAdminOnlyBoundaryNoteBn ||
                  'সুপার এডমিনের সিস্টেম সিকিউরিটি, ইউজার আইডি এডিট/ডিলিট ও পাসওয়ার্ড রিসেট ক্ষমতা ম্যানেজিং ডিরেক্টরের নির্বাহী ড্যাশবোর্ড থেকে সম্পূর্ণ আলাদা রাখা হয়েছে।'
                : overview?.permissionsSummary?.superAdminOnlyBoundaryNoteEn ||
                  'Super Admin technical security (All User ID CRUD, password resets, system architecture) remains isolated from Managing Director governance.'}
            </p>
          </div>
        </div>
        <div className="text-[11px] font-mono tabular-nums text-neutral-500 shrink-0">
          {overview?.generatedAt
            ? `${language === 'bn' ? 'সর্বশেষ আপডেট:' : 'Synced:'} ${new Date(overview.generatedAt).toLocaleTimeString()}`
            : ''}
        </div>
      </div>

      {overviewError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl p-4 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{overviewError}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-[#C8E6C9] pb-2 text-xs font-bold scrollbar-none">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2.5 rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#198754] text-white shadow-xs font-bold ring-2 ring-emerald-300'
                  : 'bg-white text-neutral-700 hover:bg-emerald-50 hover:text-[#157347] border border-[#C8E6C9]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black tabular-nums ${
                    isActive ? 'bg-white text-[#157347]' : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* SECTION A: EXECUTIVE OVERVIEW                                         */}
      {/* ===================================================================== */}
      {activeTab === 'executive_overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-[#C8E6C9] shadow-xs">
              <div className="flex items-center justify-between text-xs text-neutral-500 font-bold">
                <span>{language === 'bn' ? 'মোট বিক্রয় (Real Sales)' : 'Total Sales (Persisted)'}</span>
                <ShoppingBag className="w-4 h-4 text-[#157347]" />
              </div>
              <div className="text-2xl font-black text-emerald-950 mt-2 tabular-nums">
                {formatBdt(commerceAnalytics.grossSales)}
              </div>
              <p className="text-[11px] text-neutral-500 mt-1 tabular-nums">
                {language === 'bn'
                  ? `ডেলিভারি ফি: ${formatBdt(commerceAnalytics.totalDeliveryRevenue)} • পণ্য: ${commerceAnalytics.totalCatalogProducts}`
                  : `Delivery fees: ${formatBdt(commerceAnalytics.totalDeliveryRevenue)} • Catalog items: ${commerceAnalytics.totalCatalogProducts}`}
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-[#C8E6C9] shadow-xs">
              <div className="flex items-center justify-between text-xs text-neutral-500 font-bold">
                <span>{language === 'bn' ? 'মোট অর্ডার ও ডেলিভারি' : 'Total Orders & Deliveries'}</span>
                <PackageCheck className="w-4 h-4 text-[#157347]" />
              </div>
              <div className="text-2xl font-black text-emerald-950 mt-2 tabular-nums">
                {commerceAnalytics.totalOrders.toLocaleString('en-US')}
              </div>
              <p className="text-[11px] text-neutral-500 mt-1 tabular-nums">
                {language === 'bn'
                  ? `সম্পন্ন: ${commerceAnalytics.completedDeliveries} • অপেক্ষমাণ: ${commerceAnalytics.pendingOrders}`
                  : `Completed: ${commerceAnalytics.completedDeliveries} • Active/Pending: ${commerceAnalytics.pendingOrders}`}
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-[#C8E6C9] shadow-xs">
              <div className="flex items-center justify-between text-xs text-neutral-500 font-bold">
                <span>{language === 'bn' ? 'নিবন্ধিত কাস্টমার ও নেটওয়ার্ক' : 'Customers & Networkers'}</span>
                <Users className="w-4 h-4 text-[#157347]" />
              </div>
              <div className="text-2xl font-black text-emerald-950 mt-2 tabular-nums">
                {(usersSummary?.customersCount ?? 0).toLocaleString('en-US')}
              </div>
              <p className="text-[11px] text-neutral-500 mt-1 tabular-nums">
                {language === 'bn'
                  ? `নেটওয়ার্কার: ${usersSummary?.networkersCount ?? 0} • ট্রি সদস্য: ${overview?.networkSummary.activeTreeMembers ?? 0}`
                  : `Networkers: ${usersSummary?.networkersCount ?? 0} • Active Tree: ${overview?.networkSummary.activeTreeMembers ?? 0}`}
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-[#C8E6C9] shadow-xs">
              <div className="flex items-center justify-between text-xs text-neutral-500 font-bold">
                <span>{language === 'bn' ? 'সেলার, রাইডার ও স্টাফ' : 'Sellers, Riders & Staff'}</span>
                <Store className="w-4 h-4 text-[#157347]" />
              </div>
              <div className="text-2xl font-black text-emerald-950 mt-2 tabular-nums">
                {(
                  (usersSummary?.sellersCount ?? 0) +
                  (usersSummary?.deliveryRidersCount ?? 0) +
                  (usersSummary?.employeesAndAdminsCount ?? 0)
                ).toLocaleString('en-US')}
              </div>
              <p className="text-[11px] text-neutral-500 mt-1 tabular-nums">
                {language === 'bn'
                  ? `সেলার: ${usersSummary?.sellersCount ?? 0} • রাইডার: ${usersSummary?.deliveryRidersCount ?? 0} • স্টাফ/এডমিন: ${usersSummary?.employeesAndAdminsCount ?? 0}`
                  : `Sellers: ${usersSummary?.sellersCount ?? 0} • Riders: ${usersSummary?.deliveryRidersCount ?? 0} • Admins/Staff: ${usersSummary?.employeesAndAdminsCount ?? 0}`}
              </p>
            </div>
          </div>

          {/* Geographic Reach & Pending Executive Queue */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-[#C8E6C9] shadow-xs lg:col-span-2">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-black text-emerald-950 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#157347]" />
                  <span>
                    {language === 'bn'
                      ? 'প্রশাসনিক ও ডেলিভারি জোন কভারেজ (অফিসিয়াল ডেটাবেস)'
                      : 'Nationwide Administrative & Zone Coverage'}
                  </span>
                </h2>
                <span className="text-xs font-bold text-[#157347]">
                  {language === 'bn' ? 'সক্রিয় কভারেজ' : 'Verified Registry'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#F4FBF5] border border-[#C8E6C9] rounded-xl p-3.5">
                  <div className="text-[11px] text-neutral-600 font-bold">
                    {language === 'bn' ? 'বিভাগ (Divisions)' : 'Divisions'}
                  </div>
                  <div className="text-xl font-black text-[#157347] mt-1 tabular-nums">
                    {geo.divisionsCount}
                  </div>
                </div>
                <div className="bg-[#F4FBF5] border border-[#C8E6C9] rounded-xl p-3.5">
                  <div className="text-[11px] text-neutral-600 font-bold">
                    {language === 'bn' ? 'জেলা (Districts)' : 'Districts'}
                  </div>
                  <div className="text-xl font-black text-[#157347] mt-1 tabular-nums">
                    {geo.districtsCount}
                  </div>
                </div>
                <div className="bg-[#F4FBF5] border border-[#C8E6C9] rounded-xl p-3.5">
                  <div className="text-[11px] text-neutral-600 font-bold">
                    {language === 'bn' ? 'উপজেলা / জোন' : 'Upazilas / Zones'}
                  </div>
                  <div className="text-xl font-black text-[#157347] mt-1 tabular-nums">
                    {geo.upazilasZonesCount}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#C8E6C9] shadow-xs flex flex-col justify-between">
              <div>
                <h2 className="text-sm font-black text-emerald-950 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span>
                    {language === 'bn' ? 'নির্বাহী অনুমোদন অবস্থা' : 'Executive Approval Queue'}
                  </span>
                </h2>
                <div className="text-3xl font-black text-emerald-950 mt-3 tabular-nums">
                  {overview?.pendingApprovalsCount ?? 0}
                </div>
                <p className="text-xs text-neutral-600 mt-1">
                  {language === 'bn'
                    ? 'অপেক্ষমাণ নির্বাহী অনুমোদন অনুরোধ'
                    : 'Pending requests awaiting Managing Director decision'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('executive_approvals')}
                className="mt-4 w-full py-2.5 px-4 bg-[#198754] hover:bg-[#157347] text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                {language === 'bn' ? 'অনুমোদন তালিকা দেখুন' : 'Review Approvals'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION B: SEVEN DEPARTMENT OVERVIEW                                  */}
      {/* ===================================================================== */}
      {activeTab === 'seven_departments' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(overview?.departmentsSummary ||
              SEVEN_DEPARTMENTS.map((d) => ({
                code: d.code,
                order: d.order,
                nameEn: d.nameEn,
                nameBn: d.nameBn,
                descriptionEn: d.descriptionEn,
                descriptionBn: d.descriptionBn,
                assignedStaffCount: 0,
                pendingApprovalsCount: 0,
                primaryRoles: d.defaultRoles
              }))
            ).map((dept) => {
              const isSelected = dept.code === selectedDepartment;
              return (
                <button
                  key={dept.code}
                  type="button"
                  onClick={() => setSelectedDepartment(dept.code)}
                  className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#F4FBF5] border-[#157347] ring-2 ring-emerald-200 shadow-xs'
                      : 'bg-white border-[#C8E6C9] hover:border-[#198754]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold text-[#157347]">
                      DEPT 0{dept.order}
                    </span>
                    <span className="text-[11px] font-bold text-neutral-600 tabular-nums">
                      {language === 'bn'
                        ? `সদস্য: ${dept.assignedStaffCount}`
                        : `Members: ${dept.assignedStaffCount}`}
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-emerald-950 mt-1.5">
                    {language === 'bn' ? dept.nameBn : dept.nameEn}
                  </h3>
                  <p className="text-xs text-neutral-600 mt-1 line-clamp-2">
                    {language === 'bn' ? dept.descriptionBn : dept.descriptionEn}
                  </p>
                  <div className="mt-3 pt-2.5 border-t border-[#E8F5E9] flex items-center justify-between text-[11px]">
                    <span className="text-neutral-500">
                      {dept.primaryRoles.join(', ')}
                    </span>
                    {dept.pendingApprovalsCount > 0 && (
                      <span className="font-bold text-amber-800 tabular-nums">
                        {dept.pendingApprovalsCount} pending
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Department Executive Detail */}
          <div className="bg-white rounded-2xl border border-[#C8E6C9] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E8F5E9] pb-3">
              <div>
                <div className="text-xs font-mono font-bold text-[#157347]">
                  DEPARTMENT 0{selectedDeptDef.order} • {selectedDeptDef.code.toUpperCase()}
                </div>
                <h3 className="text-lg font-black text-emerald-950">
                  {language === 'bn' ? selectedDeptDef.nameBn : selectedDeptDef.nameEn}
                </h3>
              </div>
              <div className="text-xs font-bold text-neutral-700 tabular-nums">
                {language === 'bn'
                  ? `নিবন্ধিত বিভাগীয় জনবল: ${selectedDeptObj?.assignedStaffCount ?? 0}`
                  : `Assigned Personnel: ${selectedDeptObj?.assignedStaffCount ?? 0}`}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-[#F4FBF5] border border-[#C8E6C9] rounded-xl p-4">
                <div className="font-black text-emerald-950 mb-2">
                  {language === 'bn' ? 'প্রধান দায়িত্বসমূহ' : 'Core Responsibilities'}
                </div>
                <ul className="space-y-1.5 text-neutral-700 list-disc pl-4">
                  {selectedDeptDef.responsibilitiesEn.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4">
                <div className="font-black text-neutral-900 mb-2">
                  {language === 'bn' ? 'নিরাপত্তা ও নীতিমালা সীমারেখা' : 'Governance Guardrails'}
                </div>
                <ul className="space-y-1.5 text-neutral-700 list-disc pl-4">
                  {selectedDeptDef.guardrailsEn.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION C: NATIONWIDE BUSINESS REPORTS                                */}
      {/* ===================================================================== */}
      {activeTab === 'business_reports' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-[#C8E6C9]">
              <div className="text-xs font-bold text-neutral-500">
                {language === 'bn' ? 'উইদিন-জোন বনাম আউট-অব-জোন অর্ডার' : 'Within-Zone vs Out-of-Zone Orders'}
              </div>
              <div className="mt-2 flex items-baseline gap-4 tabular-nums">
                <div>
                  <span className="text-xl font-black text-[#157347]">{commerceAnalytics.withinZoneOrders}</span>
                  <span className="text-[11px] text-neutral-500 ml-1">Within Zone</span>
                </div>
                <div>
                  <span className="text-xl font-black text-neutral-800">{commerceAnalytics.outOfZoneOrders}</span>
                  <span className="text-[11px] text-neutral-500 ml-1">Out of Zone</span>
                </div>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-[#C8E6C9]">
              <div className="text-xs font-bold text-neutral-500">
                {language === 'bn' ? 'মোট টোকেন সার্কুলেশন (Persisted)' : 'Token Circulation (Persisted)'}
              </div>
              <div className="text-2xl font-black text-emerald-950 mt-2 tabular-nums">
                {(overview?.networkSummary.totalTokensInCirculation ?? 0).toLocaleString('en-US')}
              </div>
              <div className="text-[11px] text-neutral-500 mt-1 tabular-nums">
                {language === 'bn'
                  ? `মোট সক্রিয় একাউন্ট: ${usersSummary?.activeUsers ?? 0}`
                  : `Active Platform Accounts: ${usersSummary?.activeUsers ?? 0}`}
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-[#C8E6C9]">
              <div className="text-xs font-bold text-neutral-500">
                {language === 'bn' ? 'কাস্টমার কেয়ার ও রিফান্ড সারি' : 'Support & Refund Queue'}
              </div>
              <div className="mt-2 flex items-baseline gap-4 tabular-nums">
                <div>
                  <span className="text-xl font-black text-emerald-950">{commerceAnalytics.openSupportTickets}</span>
                  <span className="text-[11px] text-neutral-500 ml-1">Open Tickets</span>
                </div>
                <div>
                  <span className="text-xl font-black text-amber-700">{commerceAnalytics.pendingReturnRequests}</span>
                  <span className="text-[11px] text-neutral-500 ml-1">Returns</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-[#C8E6C9] p-5">
              <h3 className="text-sm font-black text-emerald-950 mb-3 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#157347]" />
                <span>
                  {language === 'bn'
                    ? 'বিভাগভিত্তিক বিক্রয় ও অর্ডার সারাংশ'
                    : 'Sales & Order Breakdown by Division'}
                </span>
              </h3>
              {commerceAnalytics.byDivision.length === 0 ? (
                <p className="text-xs text-neutral-500 py-6 text-center bg-[#F4FBF5] rounded-xl border border-[#E8F5E9]">
                  {language === 'bn'
                    ? 'এখনো কোনো প্রকৃত অর্ডার রেকর্ড পাওয়া যায়নি। প্রকৃত অর্ডার প্লেস হলে এখানে হিসাব প্রদর্শিত হবে।'
                    : 'No real orders have been recorded yet. Metrics update automatically as verified orders arrive.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E8F5E9] text-neutral-500 text-left">
                        <th className="py-2 font-bold">{language === 'bn' ? 'বিভাগ' : 'Division'}</th>
                        <th className="py-2 font-bold text-right">{language === 'bn' ? 'অর্ডার' : 'Orders'}</th>
                        <th className="py-2 font-bold text-right">{language === 'bn' ? 'বিক্রয়' : 'Sales'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8F5E9]">
                      {commerceAnalytics.byDivision.map((row) => (
                        <tr key={row.division}>
                          <td className="py-2.5 font-bold text-neutral-800">{row.division}</td>
                          <td className="py-2.5 text-right tabular-nums">{row.orders}</td>
                          <td className="py-2.5 text-right font-black text-[#157347] tabular-nums">
                            {formatBdt(row.sales)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#C8E6C9] p-5">
              <h3 className="text-sm font-black text-emerald-950 mb-3 flex items-center gap-2">
                <Store className="w-4 h-4 text-[#157347]" />
                <span>
                  {language === 'bn'
                    ? 'সেলার পারফরম্যান্স সারসংক্ষেপ'
                    : 'Seller Performance Summary'}
                </span>
              </h3>
              {commerceAnalytics.bySeller.length === 0 ? (
                <p className="text-xs text-neutral-500 py-6 text-center bg-[#F4FBF5] rounded-xl border border-[#E8F5E9]">
                  {language === 'bn'
                    ? 'এখনো কোনো সেলার অর্ডার রেকর্ড নেই।'
                    : 'No seller order transactions recorded yet.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E8F5E9] text-neutral-500 text-left">
                        <th className="py-2 font-bold">{language === 'bn' ? 'সেলার' : 'Seller'}</th>
                        <th className="py-2 font-bold text-right">{language === 'bn' ? 'অর্ডার' : 'Orders'}</th>
                        <th className="py-2 font-bold text-right">{language === 'bn' ? 'মোট বিক্রয়' : 'Revenue'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8F5E9]">
                      {commerceAnalytics.bySeller.map((row) => (
                        <tr key={row.sellerId}>
                          <td className="py-2.5 font-bold text-neutral-800">{row.name}</td>
                          <td className="py-2.5 text-right tabular-nums">{row.orders}</td>
                          <td className="py-2.5 text-right font-black text-[#157347] tabular-nums">
                            {formatBdt(row.sales)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION D: EXECUTIVE APPROVALS                                        */}
      {/* ===================================================================== */}
      {activeTab === 'executive_approvals' && (
        <div className="bg-white rounded-2xl border border-[#C8E6C9] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E8F5E9] pb-3">
            <div>
              <h2 className="text-base font-black text-emerald-950 flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-[#157347]" />
                <span>
                  {language === 'bn'
                    ? 'নির্বাহী অনুমোদন ব্যবস্থাপনা (Executive Approvals)'
                    : 'Executive Approvals Queue'}
                </span>
              </h2>
              <p className="text-xs text-neutral-600 mt-0.5">
                {language === 'bn'
                  ? 'বড় আর্থিক সেটেলমেন্ট, নীতিগত ব্যতিক্রম ও বিভাগীয় নির্বাহী অনুমোদনসমূহ শুধুমাত্র Managing Director অনুমোদন বা বাতিল করতে পারেন।'
                  : 'High-value settlements, territory exceptions & executive sign-offs strictly governed by Managing Director approval rules.'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-bold">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setApprovalFilter(statusKey)}
                  className={`px-3 py-1.5 rounded-lg border cursor-pointer capitalize ${
                    approvalFilter === statusKey
                      ? 'bg-[#198754] text-white border-[#198754]'
                      : 'bg-[#F4FBF5] text-neutral-700 border-[#C8E6C9] hover:bg-emerald-50'
                  }`}
                >
                  {statusKey}
                </button>
              ))}
            </div>
          </div>

          {approvalFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                approvalFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {approvalFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{approvalFeedback.text}</span>
            </div>
          )}

          {!overview?.permissionsSummary?.canApproveExecutiveItems && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {language === 'bn'
                  ? 'নিরাপত্তা নীতি: আপনি পঠনযোগ্য (View-Only) অবস্থায় আছেন। অনুমোদন বা বাতিল করার ক্ষমতা শুধুমাত্র Managing Director-এর জন্য নির্ধারিত।'
                  : 'Governance policy: View-only access. Decision authority on executive_approvals belongs exclusively to the Managing Director role.'}
              </span>
            </div>
          )}

          {filteredApprovals.length === 0 ? (
            <div className="py-10 text-center bg-[#F4FBF5] rounded-xl border border-[#E8F5E9] text-xs text-neutral-600">
              <FileText className="w-7 h-7 text-[#157347] mx-auto mb-2 opacity-75" />
              <div className="font-bold text-neutral-800">
                {language === 'bn'
                  ? 'এই মুহূর্তে কোনো অপেক্ষমাণ বা ফিল্টারকৃত নির্বাহী অনুরোধ নেই'
                  : 'No executive approval requests found for this filter'}
              </div>
              <p className="mt-1 text-neutral-500">
                {language === 'bn'
                  ? 'কোনো বিভাগ বা ফিন্যান্স টিম থেকে প্রকৃত অনুরোধ জমা হলে তা এখানে প্রদর্শিত হবে।'
                  : 'Real approval items submitted by Finance, HR, or Operations appear here automatically.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredApprovals.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-[#C8E6C9] bg-[#F4FBF5] flex flex-col gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-[#157347]">{item.id}</span>
                        <span className="text-[11px] font-bold text-neutral-600 uppercase">
                          {item.category.replace(/_/g, ' ')}
                        </span>
                        <span
                          className={`text-[11px] font-black uppercase ${
                            item.status === 'approved'
                              ? 'text-emerald-700'
                              : item.status === 'rejected'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <h4 className="text-sm font-black text-emerald-950 mt-1">{item.title}</h4>
                      <p className="text-xs text-neutral-700 mt-0.5">{item.description}</p>
                      <div className="text-[11px] text-neutral-500 mt-1.5">
                        Requested by <span className="font-bold text-neutral-800">{item.requestedByName}</span> ({item.requestedByRole})
                        {item.divisionName ? ` • ${item.divisionName}` : ''}
                        {item.districtName ? ` / ${item.districtName}` : ''}
                      </div>
                    </div>
                    {typeof item.amountBdt === 'number' && (
                      <div className="text-right shrink-0">
                        <div className="text-[10px] text-neutral-500 font-bold">Amount</div>
                        <div className="text-base font-black text-emerald-950 tabular-nums">
                          {formatBdt(item.amountBdt)}
                        </div>
                      </div>
                    )}
                  </div>

                  {item.status === 'pending' && overview?.permissionsSummary?.canApproveExecutiveItems && (
                    <div className="pt-2 border-t border-[#C8E6C9] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      {rejectingId === item.id ? (
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full">
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder={
                              language === 'bn' ? 'বাতিলের কারণ লিখুন...' : 'Enter rejection reason...'
                            }
                            className="flex-1 px-3 py-2 text-xs bg-white border border-rose-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-200"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={decidingId === item.id}
                              onClick={() => void handleApprovalDecision(item.id, 'rejected')}
                              className="px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {language === 'bn' ? 'বাতিল নিশ্চিত করুন' : 'Confirm Reject'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingId(null);
                                setRejectReason('');
                              }}
                              className="px-3 py-2 bg-white border border-neutral-300 text-neutral-700 rounded-lg text-xs font-bold cursor-pointer"
                            >
                              {language === 'bn' ? 'ফিরে যান' : 'Cancel'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={decidingId === item.id}
                            onClick={() => void handleApprovalDecision(item.id, 'approved')}
                            className="px-3.5 py-2 bg-[#198754] hover:bg-[#157347] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{language === 'bn' ? 'অনুমোদন দিন' : 'Approve'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={decidingId === item.id}
                            onClick={() => {
                              setRejectingId(item.id);
                              setRejectReason('');
                            }}
                            className="px-3.5 py-2 bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{language === 'bn' ? 'বাতিল করুন' : 'Reject'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {item.status !== 'pending' && item.decidedByName && (
                    <div className="text-[11px] text-neutral-600 border-t border-[#E8F5E9] pt-2">
                      Decided by <span className="font-bold">{item.decidedByName}</span>
                      {item.decisionReason ? ` — ${item.decisionReason}` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION E: STAFF & ADMINISTRATION OVERVIEW                            */}
      {/* ===================================================================== */}
      {activeTab === 'staff_admin' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#C8E6C9] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <h2 className="text-sm font-black text-emerald-950 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#157347]" />
                <span>
                  {language === 'bn'
                    ? 'প্রশাসনিক ও বিভাগীয় জনবল বিন্যাস (Read-Only Oversight)'
                    : 'Administrative Hierarchy & Functional Staff Distribution'}
                </span>
              </h2>
              <span className="text-[11px] font-bold text-neutral-500">
                {language === 'bn'
                  ? 'আইডি এডিট/পাসওয়ার্ড পরিবর্তন শুধুমাত্র সুপার এডমিন প্যানেলে সীমাবদ্ধ'
                  : 'User ID mutations & credential resets restricted to Super Admin'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { labelBn: 'ম্যানেজিং ডিরেক্টর', labelEn: 'Managing Director', val: adminHierarchy?.managingDirectors ?? 0 },
                { labelBn: 'সুপার এডমিন', labelEn: 'Super Admin', val: adminHierarchy?.superAdmins ?? 0 },
                { labelBn: 'বিভাগীয় এডমিন', labelEn: 'Divisional Admin', val: adminHierarchy?.divisionalAdmins ?? 0 },
                { labelBn: 'জেলা এডমিন', labelEn: 'District Admin', val: adminHierarchy?.districtAdmins ?? 0 },
                { labelBn: 'উপজেলা এডমিন / Ops', labelEn: 'Upazila Admin / Ops', val: adminHierarchy?.upazilaAdmins ?? 0 },
                { labelBn: 'এইচআর অফিসার', labelEn: 'HR Officer', val: adminHierarchy?.hrOfficers ?? 0 },
                { labelBn: 'অ্যাকাউন্ট অফিসার', labelEn: 'Account Officer', val: adminHierarchy?.accountOfficers ?? 0 },
                { labelBn: 'কাস্টমার কেয়ার', labelEn: 'Customer Care', val: adminHierarchy?.customerCareOfficers ?? 0 }
              ].map((item) => (
                <div key={item.labelEn} className="bg-[#F4FBF5] border border-[#C8E6C9] rounded-xl p-3.5">
                  <div className="text-[11px] text-neutral-600 font-bold">
                    {language === 'bn' ? item.labelBn : item.labelEn}
                  </div>
                  <div className="text-xl font-black text-emerald-950 mt-1 tabular-nums">{item.val}</div>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-[#E8F5E9] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between">
                <span className="font-bold text-neutral-700">
                  {language === 'bn' ? 'সক্রিয় টেরিটরি অ্যাসাইনমেন্ট' : 'Active Territory Assignments'}
                </span>
                <span className="font-black text-[#157347] tabular-nums">
                  {adminHierarchy?.territoryAssignmentsCount ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between">
                <span className="font-bold text-neutral-700">
                  {language === 'bn' ? 'নিবন্ধিত ডেলিভারি রাইডার' : 'Registered Delivery Riders'}
                </span>
                <span className="font-black text-[#157347] tabular-nums">
                  {usersSummary?.deliveryRidersCount ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between">
                <span className="font-bold text-neutral-700">
                  {language === 'bn' ? 'নিবন্ধিত সেলার / ডিলার' : 'Registered Sellers / Dealers'}
                </span>
                <span className="font-black text-[#157347] tabular-nums">
                  {usersSummary?.sellersCount ?? 0}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION F: RECENT ACTIVITIES & NOTIFICATIONS                          */}
      {/* ===================================================================== */}
      {activeTab === 'activities_notifications' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-[#C8E6C9] p-5 lg:col-span-2 space-y-3">
            <h2 className="text-sm font-black text-emerald-950 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#157347]" />
              <span>
                {language === 'bn'
                  ? 'অপরিবর্তনীয় গভর্ন্যান্স ও অপারেশন অডিট লগ'
                  : 'Immutable Governance & Operations Activity Feed'}
              </span>
            </h2>

            {(overview?.recentActivities?.length || 0) === 0 && auditLogs.length === 0 ? (
              <p className="text-xs text-neutral-500 py-6 text-center bg-[#F4FBF5] rounded-xl border border-[#E8F5E9]">
                {language === 'bn'
                  ? 'এখনো কোনো গভর্ন্যান্স অডিট ইভেন্ট রেকর্ড হয়নি।'
                  : 'No governance audit events recorded yet.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {(overview?.recentActivities || []).map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-[#F4FBF5] border border-[#C8E6C9] text-xs flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-[#157347]">{entry.action}</span>
                      <span className="text-[10px] font-mono text-neutral-500 tabular-nums">
                        {new Date(entry.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-neutral-700">{entry.details}</p>
                    <div className="text-[10px] text-neutral-500">
                      Actor: {entry.actorName} ({entry.actorRole})
                    </div>
                  </div>
                ))}
                {auditLogs.slice(0, 12).map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 text-xs flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-neutral-900">{log.action}</span>
                      <span className="text-[10px] font-mono text-neutral-500 tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-neutral-600">{log.details}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#C8E6C9] p-5 space-y-3">
            <h2 className="text-sm font-black text-emerald-950 flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#157347]" />
              <span>
                {language === 'bn' ? 'সিস্টেম নজরদারি সারসংক্ষেপ' : 'System Attention Summary'}
              </span>
            </h2>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#F4FBF5] border border-[#C8E6C9] flex items-center justify-between">
                <span className="font-bold text-neutral-700">
                  {language === 'bn' ? 'অপেক্ষমাণ নির্বাহী অনুমোদন' : 'Pending Executive Approvals'}
                </span>
                <span className="font-black text-amber-700 tabular-nums">
                  {overview?.pendingApprovalsCount ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F4FBF5] border border-[#C8E6C9] flex items-center justify-between">
                <span className="font-bold text-neutral-700">
                  {language === 'bn' ? 'খোলা সাপোর্ট টিকেট' : 'Open Support Tickets'}
                </span>
                <span className="font-black text-emerald-950 tabular-nums">
                  {commerceAnalytics.openSupportTickets}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F4FBF5] border border-[#C8E6C9] flex items-center justify-between">
                <span className="font-bold text-neutral-700">
                  {language === 'bn' ? 'রিটার্ন / রিফান্ড অনুরোধ' : 'Pending Return Requests'}
                </span>
                <span className="font-black text-emerald-950 tabular-nums">
                  {commerceAnalytics.pendingReturnRequests}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F4FBF5] border border-[#C8E6C9] flex items-center justify-between">
                <span className="font-bold text-neutral-700">
                  {language === 'bn' ? 'ব্র্যান্ড অনুমোদন অনুরোধ' : 'Pending Brand Requests'}
                </span>
                <span className="font-black text-emerald-950 tabular-nums">
                  {commerceAnalytics.pendingBrandRequests}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

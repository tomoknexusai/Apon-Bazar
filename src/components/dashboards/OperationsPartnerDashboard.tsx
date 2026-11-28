/**
 * Operations Partner & Scoped Delivery Admin Dashboard Component
 * Project: Apon Bazar (আপন বাজার)
 *
 * Strictly enforces role boundaries:
 * - Standard `upazila_admin` (Operational Officer): Full Upazila Operations + Ward Manager + Market/Dealer Ops.
 * - Scoped `Delivery Admin` (position mapped to `upazila_admin` in `delivery_rider` department):
 *   Receives ONLY authorized delivery-management modules (`ZoneOrderFulfillmentBoard`, zone-locked
 *   `OrderRoutingManagerHub`, and zone-locked `DeliveryChargeManagement`), strictly bound to their assigned delivery zone.
 *   Unrelated Upazila Admin / Market / Dealer / Network modules are hidden and blocked.
 */

import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { DashboardHeader } from '../common/DashboardHeader';
import { ZoneOrderFulfillmentBoard } from '../partner/ZoneOrderFulfillmentBoard';
import { OperationsPartnerWardManager } from '../partner/OperationsPartnerWardManager';
import { MarketDatabaseManager } from '../common/MarketDatabaseManager';
import { OrderRoutingManagerHub } from '../shop/OrderRoutingManagerHub';
import { DeliveryChargeManagement } from '../admin/DeliveryChargeManagement';
import { hasResourcePermission, isScopedDeliveryAdmin } from '../../lib/rbac';
import { resolveStrictUserZone } from '../../services/DeliveryZoneService';
import { MapPin, Zap, Compass, Truck } from 'lucide-react';
import { motion } from 'motion/react';

export const OperationsPartnerDashboard: React.FC = () => {
  const { language, t } = useLanguage();
  const { currentUser } = useAuth();

  const scopedDeliveryAdmin = isScopedDeliveryAdmin(currentUser);
  const canViewSellerDealerOps = hasResourcePermission(currentUser, 'seller_dealer_ops', 'VIEW');
  const strictZone = currentUser ? resolveStrictUserZone(currentUser) : null;

  const assignedArea = currentUser?.mandatoryAddress
    ? {
        division: currentUser.mandatoryAddress.division,
        district: currentUser.mandatoryAddress.district,
        upazila: currentUser.mandatoryAddress.upazila,
        unionName: currentUser.mandatoryAddress.unionName,
        ward: currentUser.mandatoryAddress.ward
      }
    : undefined;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Dashboard Header */}
      <DashboardHeader
        title={
          scopedDeliveryAdmin
            ? language === 'bn'
              ? 'ডেলিভারি অ্যাডমিন ড্যাশবোর্ড (Delivery Zone Operations)'
              : 'Delivery Admin Dashboard (Zone Scoped)'
            : language === 'bn'
            ? 'অপারেশন অফিস ও অফিসার ড্যাশবোর্ড'
            : t('partnerTitle')
        }
        subtitle={
          scopedDeliveryAdmin
            ? language === 'bn'
              ? `নির্ধারিত ডেলিভারি জোন: ${strictZone?.zone_name_bn || currentUser?.zoneName || currentUser?.mandatoryAddress?.upazila || 'Assigned Zone'} — শুধুমাত্র ডেলিভারি ও রাইডার পরিচালনা`
              : `Assigned Delivery Zone: ${strictZone?.zone_name || currentUser?.zoneName || 'Assigned Zone'} — Scoped Delivery Management`
            : language === 'bn'
            ? 'জোনভিত্তিক অপারেশন অফিস, অর্ডার ফুলফিলমেন্ট, রাইডার রি-অ্যাসাইনমেন্ট ও ডেলিভারি ব্যবস্থাপনা'
            : 'Zone operation office, order fulfillment, rider reassignment & delivery management'
        }
        icon={scopedDeliveryAdmin ? <Compass className="w-6 h-6 text-cyan-300" /> : <Zap className="w-6 h-6 text-emerald-300" />}
      />

      {scopedDeliveryAdmin && (
        <div className="p-4 rounded-2xl bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-cyan-900 dark:text-cyan-200">
          <div className="flex items-center gap-2 font-bold">
            <Truck className="w-4 h-4 text-cyan-600 shrink-0" />
            <span>
              ডেলিভারি অ্যাডমিন (upazila_admin — ডেলিভারি স্কোপ): আপনার এক্সেস শুধুমাত্র নির্ধারিত ডেলিভারি জোন (
              <span className="font-mono">{strictZone?.zone_id || currentUser?.zoneId || 'ZONE'}</span> —{' '}
              {strictZone?.zone_name_bn || currentUser?.zoneName || currentUser?.mandatoryAddress?.upazila}
              )-এর ডেলিভারি ও রাইডার ব্যবস্থাপনায় সীমাবদ্ধ।
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-cyan-100 dark:bg-cyan-900 font-black text-[10px] shrink-0">
            DELIVERY ZONE SCOPED
          </span>
        </div>
      )}

      {/* Main Zone Order Fulfillment & Rider Reassignment Board (Locked strictly to user's assigned zone) */}
      <ZoneOrderFulfillmentBoard />

      {/* Zone-Locked Order Routing Hub */}
      <OrderRoutingManagerHub
        role="upazila_admin"
        title={
          scopedDeliveryAdmin
            ? 'ডেলিভারি অ্যাডমিন জোন রাউটিং ও রাইডার ডিসপ্যাচ মডিউল'
            : 'উপজেলা এডমিন / অপারেশনাল অফিসার রাউটিং মডিউল'
        }
      />

      {/* Zone-Scoped Delivery Charge Management for Delivery Admin */}
      {scopedDeliveryAdmin && <DeliveryChargeManagement />}

      {/* Unrelated Upazila Admin / Market / Dealer modules are strictly blocked for Scoped Delivery Admins */}
      {!scopedDeliveryAdmin && canViewSellerDealerOps && (
        <>
          <OperationsPartnerWardManager />

          <MarketDatabaseManager
            userRole="upazila_admin"
            currentUserId={currentUser?.id}
            currentUserName={currentUser?.fullName}
            assignedArea={assignedArea}
          />

          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold text-base">
                <MapPin className="w-5 h-5" />
                <h3>{t('coverageMatrix')}</h3>
              </div>
            </div>

            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-neutral-50 dark:bg-neutral-800/80 text-neutral-600 dark:text-neutral-300 font-semibold">
                  <tr>
                    <th className="p-3 rounded-l-lg">উপজেলা</th>
                    <th className="p-3">ইউনিয়ন / ওয়ার্ড</th>
                    <th className="p-3">পোস্টাল কোড</th>
                    <th className="p-3">দায়িত্বপ্রাপ্ত সাব-ডিলার</th>
                    <th className="p-3 rounded-r-lg">স্ট্যাটাস</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {[
                    { upazila: 'বোয়ালিয়া', union: 'সাহেব বাজার', code: '6000', dealer: 'মোঃ শরিফুল ইসলাম', status: 'সক্রিয়' },
                    { upazila: 'বোয়ালিয়া', union: 'কাজলা', code: '6204', dealer: 'আলমগীর হোসেন', status: 'সক্রিয়' },
                    { upazila: 'পবা', union: 'হরিপুর', code: '6201', dealer: 'রাজশাহী লোকাল এক্সপ্রেস', status: 'সক্রিয়' },
                    { upazila: 'পবা', union: 'দামকুড়া', code: '6202', dealer: 'নূরে আলম ডিলারশিপ', status: 'প্রক্রিয়াধীন' }
                  ].map((row, idx) => (
                    <tr key={idx} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="p-3 font-semibold text-neutral-900 dark:text-white">{row.upazila}</td>
                      <td className="p-3">{row.union}</td>
                      <td className="p-3 font-mono">{row.code}</td>
                      <td className="p-3">{row.dealer}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            row.status === 'সক্রিয়'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </motion.div>
  );
};

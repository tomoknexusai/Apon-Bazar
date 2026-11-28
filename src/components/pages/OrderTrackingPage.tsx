import React, { useMemo, useState } from 'react';
import { useECommerce } from '../../context/ECommerceContext';
import { useAuth, normalizeBDMobileNumber } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { OrderStatus } from '../../types';
import { formatPV } from '../../lib/ecommerce-data';
import { calculatePaymentCharge, formatPrice } from '../../lib/pricing';
import { downloadInvoicePDF } from '../../lib/invoicePdfGenerator';
import { InvoiceViewerModal } from '../common/InvoiceViewerModal';
import { AppLink } from '../common/AppLink';
import { normalizeUserRole } from '../../lib/rbac';
import {
  ArrowLeft,
  Search,
  Truck,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  MessageSquare,
  Package,
  Calendar,
  Tag,
  User,
  Printer,
  FileText,
  Download,
  LogIn
} from 'lucide-react';

export const OrderTrackingPage: React.FC = () => {
  const { orders, createSupportTicket, respondToAdditionalDeliveryCharge } = useECommerce();
  const { currentUser, isLoggedIn } = useAuth();
  const { language } = useLanguage();

  const initialQueryOrderId = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('orderId')?.trim() || '';
  }, []);

  const [orderSearchInput, setOrderSearchInput] = useState(initialQueryOrderId);
  const [searchedOrderId, setSearchedOrderId] = useState(initialQueryOrderId);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [supportMsg, setSupportMsg] = useState('');
  const [showSupportForm, setShowSupportForm] = useState(false);
  const [supportSubmitted, setSupportSubmitted] = useState(false);
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [consentResult, setConsentResult] = useState<{ success: boolean; message: string } | null>(null);

  const userOrders = useMemo(() => {
    if (!isLoggedIn || !currentUser) return [];
    const nr = normalizeUserRole(currentUser.primaryRole);
    if (
      nr === 'super_admin' ||
      nr === 'managing_director' ||
      nr === 'divisional_admin' ||
      nr === 'district_admin' ||
      nr === 'customer_care'
    ) {
      return orders;
    }
    return orders.filter((o) => {
      if (o.userId === currentUser.id) return true;
      if (currentUser.mobileNumber && o.customerPhone) {
        const uNorm = normalizeBDMobileNumber(currentUser.mobileNumber);
        const oNorm = normalizeBDMobileNumber(o.customerPhone);
        if (uNorm && oNorm && uNorm === oNorm) return true;
      }
      return false;
    });
  }, [orders, isLoggedIn, currentUser]);

  const searchedMatch = useMemo(() => {
    const q = searchedOrderId.trim().toLowerCase();
    if (!q) return undefined;
    return orders.find((o) => o.id.toLowerCase() === q);
  }, [orders, searchedOrderId]);

  const activeOrder = useMemo(() => {
    if (searchedMatch) return searchedMatch;
    if (selectedOrderId) {
      const found = userOrders.find((o) => o.id === selectedOrderId);
      if (found) return found;
    }
    return userOrders[0];
  }, [searchedMatch, selectedOrderId, userOrders]);

  const handleTrackSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchedOrderId(orderSearchInput.trim());
    setConsentResult(null);
  };

  const getStatusBadge = (status?: OrderStatus) => {
    switch (status) {
      case 'delivered':
      case 'completed':
        return (
          <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 rounded-lg text-xs font-black flex items-center gap-1 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5" /> ডেলিভারি সম্পন্ন (Delivered)
          </span>
        );
      case 'in_transit':
      case 'out_for_delivery':
      case 'picked':
      case 'picked_up':
      case 'assigned':
      case 'delivery_assigned':
      case 'rider_assigned':
        return (
          <span className="px-2.5 py-1 bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-300 dark:border-amber-800 rounded-lg text-xs font-black flex items-center gap-1 whitespace-nowrap">
            <Truck className="w-3.5 h-3.5" /> ডেলিভারির পথে (In Transit)
          </span>
        );
      case 'packed':
      case 'confirmed':
      case 'product_ready':
      case 'dealer_assigned':
      case 'vendor_accepted':
        return (
          <span className="px-2.5 py-1 bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-300 dark:border-blue-800 rounded-lg text-xs font-black flex items-center gap-1 whitespace-nowrap">
            <Package className="w-3.5 h-3.5" /> কনফার্মড ও প্রসেসিং (Confirmed)
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800 rounded-lg text-xs font-black flex items-center gap-1 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5" /> অর্ডারের অনুরোধ (Order Placed)
          </span>
        );
    }
  };

  const steps: { status: OrderStatus; label: string }[] = [
    { status: 'placed', label: '1. ORDER PLACED' },
    { status: 'op_assigned', label: '2. OP PARTNER' },
    { status: 'dealer_assigned', label: '3. DEALER ASSIGNED' },
    { status: 'product_ready', label: '4. PRODUCT READY' },
    { status: 'delivery_assigned', label: '5. DELIVERY MAN' },
    { status: 'picked_up', label: '6. PICKED UP' },
    { status: 'out_for_delivery', label: '7. OUT FOR DELIVERY' },
    { status: 'delivered', label: '8. DELIVERED' },
    { status: 'completed', label: '9. COMPLETED' }
  ];

  const statusHierarchy: OrderStatus[] = [
    'pending',
    'placed',
    'op_assigned',
    'confirmed',
    'dealer_assigned',
    'vendor_accepted',
    'product_ready',
    'packed',
    'delivery_assigned',
    'assigned',
    'rider_assigned',
    'picked_up',
    'picked',
    'out_for_delivery',
    'in_transit',
    'delivered',
    'completed'
  ];

  const currentStepIndex = Math.max(0, statusHierarchy.indexOf(activeOrder?.orderStatus || 'pending'));
  const rawItems = activeOrder?.items || [];
  const sellingTotal =
    activeOrder?.subtotal ??
    rawItems.reduce((acc, item) => acc + (item.totalPrice || item.unitPrice * (item.quantity || 1)), 0);
  const totalPv =
    activeOrder?.pvEarned ??
    rawItems.reduce((sum, item) => sum + (item.product?.pvValue || 0) * (item.quantity || 1), 0);
  const couponDiscount = activeOrder?.couponDiscount || 0;
  const deliveryCharge = activeOrder?.shippingCharge ?? 50;
  const vatTax = activeOrder?.tax ?? activeOrder?.totalVatTax ?? 0;
  const hasExcludedVat = activeOrder?.taxMode === 'excluded';
  const subtotalForCharge = sellingTotal + deliveryCharge + (hasExcludedVat ? vatTax : 0);
  const payResult = calculatePaymentCharge(subtotalForCharge, activeOrder?.paymentMethod);
  const paymentCharge = activeOrder?.paymentCharge ?? payResult.charge;
  const totalPayable =
    activeOrder?.grandTotal ??
    Number((subtotalForCharge + paymentCharge - couponDiscount).toFixed(2));

  const handleSupportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportMsg.trim() || !activeOrder) return;
    createSupportTicket(`অর্ডার ${activeOrder.id} সংক্রান্ত সাহায্য`, supportMsg, 'delivery');
    setSupportMsg('');
    setShowSupportForm(false);
    setSupportSubmitted(true);
  };

  return (
    <div id="order-tracking-page" className="max-w-4xl mx-auto py-4 sm:py-6 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <AppLink
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{language === 'bn' ? 'হোমপেজে ফিরে যান' : 'Back to Storefront'}</span>
        </AppLink>
      </div>

      {/* Header & Search Bar */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 sm:p-7 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">
                অর্ডার ট্র্যাকিং (Order Tracking)
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                আপনার অর্ডার নম্বর দিয়ে রিয়েল-টাইম ডেলিভারি স্ট্যাটাস, রাইডার তথ্য এবং ইনভয়েস দেখুন
              </p>
            </div>
          </div>

          {!isLoggedIn && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-login-modal'))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'লগইন করে নিজের অর্ডার দেখুন' : 'Sign In for My Orders'}</span>
            </button>
          )}
        </div>

        <form onSubmit={handleTrackSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={orderSearchInput}
              onChange={(e) => setOrderSearchInput(e.target.value)}
              placeholder="অর্ডার আইডি লিখুন (যেমন: ORD-2026-001)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-sm text-neutral-900 dark:text-white outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            অর্ডার খুঁজুন (Track Order)
          </button>
        </form>

        {userOrders.length > 1 && (
          <div className="p-3 bg-neutral-50 dark:bg-neutral-800/70 rounded-2xl border border-neutral-200 dark:border-neutral-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
              আপনার অর্ডার নির্বাচন করুন ({userOrders.length}):
            </label>
            <select
              value={activeOrder?.id || ''}
              onChange={(e) => {
                setSearchedOrderId('');
                setSelectedOrderId(e.target.value);
              }}
              className="bg-white dark:bg-neutral-900 font-bold font-mono text-xs px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-emerald-700 dark:text-emerald-400 outline-none cursor-pointer"
            >
              {userOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} — {o.createdAt} (৳{o.grandTotal})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Results Area */}
      {searchedOrderId && !searchedMatch ? (
        <div className="bg-white dark:bg-neutral-900 border border-rose-200 dark:border-rose-900/60 rounded-3xl p-8 text-center space-y-2">
          <Package className="w-10 h-10 text-rose-500 mx-auto" />
          <h2 className="font-bold text-base text-neutral-900 dark:text-white">
            অর্ডার আইডি "{searchedOrderId}" পাওয়া যায়নি
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            সঠিক অর্ডার নম্বর দিয়ে আবার চেষ্টা করুন অথবা সাহায্যের জন্য সাপোর্ট পেজে যোগাযোগ করুন।
          </p>
        </div>
      ) : !activeOrder ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-8 text-center space-y-3">
          <Package className="w-10 h-10 text-emerald-600 mx-auto" />
          <h2 className="font-bold text-base text-neutral-900 dark:text-white">
            {isLoggedIn
              ? 'আপনার কোনো সক্রিয় অর্ডার এখনো পাওয়া যায়নি'
              : 'উপরের সার্চ বক্সে আপনার অর্ডার আইডি দিন অথবা লগইন করুন'}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
            {isLoggedIn
              ? 'কেনাকাটা সম্পন্ন করলে এখানে প্রতিটি অর্ডারের লাইভ ট্র্যাকিং এবং ইনভয়েস দেখতে পাবেন।'
              : 'অর্ডার কনফার্মেশনের পর প্রাপ্ত Order ID দিয়ে সরাসরি ট্র্যাক করুন অথবা একাউন্টে লগইন করুন।'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 sm:p-7 shadow-sm space-y-6 text-xs sm:text-sm">
          {/* Overview */}
          <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-neutral-100 dark:from-emerald-950/40 dark:to-neutral-800/60 rounded-2xl border border-emerald-500/20 dark:border-neutral-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 rounded">
                    Order ID
                  </span>
                  <h2 className="text-base sm:text-lg font-black font-mono text-neutral-900 dark:text-white">
                    {activeOrder.id}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600 dark:text-neutral-400 font-medium">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                    <strong>Order Date:</strong>{' '}
                    {activeOrder.createdAt
                      ? new Date(activeOrder.createdAt).toLocaleDateString('bn-BD', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric'
                        })
                      : 'N/A'}
                  </span>
                  <span className="flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-neutral-400" />
                    <strong>Customer:</strong> {activeOrder.customerName || 'গ্রাহক'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div>
                  <span className="text-[10px] text-neutral-400 block font-semibold mb-0.5">Order Status</span>
                  {getStatusBadge(activeOrder.orderStatus || 'pending')}
                </div>

                <button
                  type="button"
                  onClick={() => setIsInvoiceOpen(true)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-amber-300" />
                  <span>ইনভয়েস দেখুন</span>
                </button>

                <button
                  type="button"
                  onClick={() => downloadInvoicePDF(activeOrder)}
                  className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-neutral-700 dark:text-neutral-300">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-neutral-900 dark:text-white">ডেলিভারি ঠিকানা:</strong>{' '}
                  {activeOrder.shippingAddress?.fullServiceAddress || 'বাংলাদেশ'}
                </div>
              </div>
              <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                {(activeOrder.deliveryCategory || activeOrder.deliverySnapshot?.deliveryCategory) === 'OUT_OF_ZONE'
                  ? 'Out-of-Zone'
                  : 'Within-Zone'}
                {activeOrder.deliverySnapshot?.distanceKm ? ` · ${activeOrder.deliverySnapshot.distanceKm} km` : ''}
              </span>
            </div>
          </div>

          {/* Out-of-Zone Extra Delivery Charge Consent Section */}
          {activeOrder.outOfZoneDeliveryRequest?.status === 'approved_pending_customer_consent' && (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-2xl space-y-3 text-xs">
              <div className="font-bold text-amber-950 dark:text-amber-200 text-sm">
                অতিরিক্ত ডেলিভারি চার্জ সম্মতি প্রয়োজন (Out-of-Zone Fallback Rider)
              </div>
              <p className="text-amber-800 dark:text-amber-300 leading-relaxed tabular-nums">
                আপনার জোনে ফ্রি রাইডার না থাকায় অপারেশন অফিসার বিকল্প জোন (
                {activeOrder.outOfZoneDeliveryRequest.candidateRiderZoneName}) থেকে রাইডার{' '}
                <strong>{activeOrder.outOfZoneDeliveryRequest.candidateRiderName}</strong> কে অনুমোদন করেছেন।
                স্ট্যান্ডার্ড চার্জ <strong>৳{activeOrder.outOfZoneDeliveryRequest.standardWithinZoneCharge}</strong> এর পরিবর্তে
                মোট Out-of-Zone চার্জ <strong>৳{activeOrder.outOfZoneDeliveryRequest.outOfZoneCharge}</strong>।
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const res = respondToAdditionalDeliveryCharge(activeOrder.id, true);
                    setConsentResult({ success: res.success, message: res.message });
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition cursor-pointer"
                >
                  অতিরিক্ত চার্জ অনুমোদন করুন (+৳{activeOrder.outOfZoneDeliveryRequest.additionalChargeAmount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = respondToAdditionalDeliveryCharge(activeOrder.id, false);
                    setConsentResult({ success: res.success, message: res.message });
                  }}
                  className="px-4 py-2 bg-white dark:bg-neutral-900 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-bold rounded-xl transition cursor-pointer"
                >
                  সম্মতি বাতিল করুন
                </button>
              </div>
            </div>
          )}

          {consentResult && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold border ${
                consentResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {consentResult.message}
            </div>
          )}

          {/* Live Tracking Progress */}
          <div className="p-4 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-3">
            <h3 className="font-bold text-neutral-900 dark:text-white text-xs sm:text-sm">
              অর্ডার লাইভ স্ট্যাটাস ট্র্যাকিং:
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {steps.map((step, idx) => {
                const isDone = idx <= currentStepIndex;
                const isCurrent = idx === currentStepIndex;
                return (
                  <div
                    key={step.status}
                    className={`p-2.5 rounded-xl border text-center flex flex-col items-center justify-center space-y-1 ${
                      isCurrent
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/80 shadow-xs font-bold text-emerald-700 dark:text-emerald-300'
                        : isDone
                        ? 'border-emerald-300 dark:border-emerald-900 bg-white dark:bg-neutral-800 text-emerald-600'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-400 bg-neutral-50 dark:bg-neutral-900/40 opacity-60'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Clock className="w-4 h-4 text-neutral-400" />
                    )}
                    <span className="text-[10px] leading-tight">{step.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* PoD OTP + Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/60 rounded-2xl border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-7 h-7 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <h4 className="font-bold text-emerald-900 dark:text-emerald-200 text-xs sm:text-sm">
                    নিরাপদ ডেলিভারি ওটিপি (PoD OTP Code)
                  </h4>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    পণ্য গ্রহণের সময় রাইডারকে এই ওটিপি কোডটি দিন।
                  </p>
                </div>
              </div>
              <div className="px-3.5 py-2 bg-white dark:bg-neutral-900 rounded-xl border border-emerald-400 text-center shrink-0">
                <span className="text-[9px] text-neutral-400 block uppercase font-mono">OTP</span>
                <span className="font-black text-rose-600 font-mono text-base tracking-widest">
                  {activeOrder.otpCode || '2026'}
                </span>
              </div>
            </div>

            <div className="p-4 bg-neutral-50 dark:bg-neutral-800/60 rounded-2xl border border-neutral-200 dark:border-neutral-700 space-y-2 text-xs">
              <div className="flex justify-between">
                <span>Selling Price</span>
                <span className="font-bold font-mono">{formatPrice(sellingTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery Cost</span>
                <span className="font-bold font-mono">{formatPrice(deliveryCharge)}</span>
              </div>
              <div className="flex justify-between">
                <span>PV Earned</span>
                <span className="font-bold font-mono text-amber-600">{formatPV(totalPv)} PV</span>
              </div>
              {couponDiscount > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span className="flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5" /> Coupon Discount
                  </span>
                  <span className="font-bold font-mono">- {formatPrice(couponDiscount)}</span>
                </div>
              )}
              <div className="border-t border-neutral-200 dark:border-neutral-700 pt-2 flex justify-between font-black text-sm text-emerald-700 dark:text-emerald-400">
                <span>Total Amount</span>
                <span className="font-mono">{formatPrice(totalPayable)}</span>
              </div>
            </div>
          </div>

          {/* Support Ticket & Print Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 dark:border-neutral-800 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSupportForm((prev) => !prev)}
                className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                <span>সাপোর্ট টিকেট খুলুন</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4 text-indigo-600" />
                <span>ইনভয়েস প্রিন্ট করুন</span>
              </button>
            </div>
          </div>

          {supportSubmitted && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              আপনার অর্ডার সংক্রান্ত সাপোর্ট টিকেট সফলভাবে জমা দেওয়া হয়েছে।
            </div>
          )}

          {showSupportForm && (
            <form onSubmit={handleSupportSubmit} className="p-4 bg-neutral-100 dark:bg-neutral-800 rounded-2xl space-y-3">
              <h4 className="font-bold text-neutral-900 dark:text-white text-xs">সাপোর্ট টিমকে বার্তা পাঠান</h4>
              <textarea
                value={supportMsg}
                onChange={(e) => setSupportMsg(e.target.value)}
                placeholder="আপনার সমস্যা বা প্রশ্নের বিস্তারিত লিখুন..."
                rows={2}
                required
                className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl p-2.5 text-xs text-neutral-900 dark:text-white outline-none"
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowSupportForm(false)}
                  className="px-3 py-1.5 text-neutral-500 text-xs font-semibold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-emerald-600 text-white rounded-xl font-bold text-xs cursor-pointer"
                >
                  জমা দিন
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {activeOrder && (
        <InvoiceViewerModal
          order={activeOrder}
          isOpen={isInvoiceOpen}
          onClose={() => setIsInvoiceOpen(false)}
        />
      )}
    </div>
  );
};

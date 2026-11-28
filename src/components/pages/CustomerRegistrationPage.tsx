import React, { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { getDashboardPathForRole, getRoleVisibleName, resolveUserHighestRole } from '../../lib/rbac';
import { CustomerRegistrationForm } from '../auth/CustomerRegistrationForm';
import { AppLink } from '../common/AppLink';
import {
  ArrowLeft,
  CheckCircle2,
  LayoutDashboard,
  UserPlus,
  ShoppingBag
} from 'lucide-react';

export const CustomerRegistrationPage: React.FC = () => {
  const { isLoggedIn, currentUser } = useAuth();
  const { language } = useLanguage();
  const [showReferralFormWhenLoggedIn, setShowReferralFormWhenLoggedIn] = useState(false);

  const urlParams = useMemo(() => {
    if (typeof window === 'undefined') return {};
    const params = new URLSearchParams(window.location.search);
    const ref = (params.get('ref') || params.get('sponsor') || params.get('refer') || '').trim() || undefined;
    const placement = (params.get('placement') || '').trim() || undefined;
    const rawLeg = (params.get('pos') || params.get('leg') || '').trim().toLowerCase();
    const leg: 'left' | 'right' | undefined =
      rawLeg === 'right' ? 'right' : rawLeg === 'left' ? 'left' : undefined;
    return { ref, placement, leg };
  }, []);

  const handleSwitchToLogin = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open-login-modal'));
    }
  };

  const highestRole = currentUser
    ? resolveUserHighestRole(currentUser.roles, currentUser.primaryRole, currentUser.id)
    : 'customer';
  const dashboardPath = highestRole === 'customer' ? '/customer/dashboard' : getDashboardPathForRole(highestRole);

  return (
    <div id="customer-registration-page" className="max-w-3xl mx-auto py-4 sm:py-6 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <AppLink
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{language === 'bn' ? 'হোমপেজে ফিরে যান' : 'Back to Storefront'}</span>
        </AppLink>
      </div>

      {isLoggedIn && currentUser ? (
        <div className="space-y-5">
          <div className="bg-white dark:bg-neutral-900 border border-emerald-200 dark:border-emerald-800/70 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="p-3 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h1 className="text-lg sm:text-xl font-black text-neutral-900 dark:text-white">
                  {language === 'bn'
                    ? 'আপনি ইতিমধ্যেই একটি সক্রিয় একাউন্টে লগইন করা আছেন'
                    : 'You are already signed in'}
                </h1>
                <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-300">
                  {currentUser.fullName} ({currentUser.permanentMemberId || currentUser.customerId || currentUser.id}) —{' '}
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    {getRoleVisibleName(highestRole, language)}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <AppLink
                to={dashboardPath}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-xs transition-colors"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>
                  {language === 'bn' ? 'আমার ড্যাশবোর্ডে যান' : 'Go to My Dashboard'}
                </span>
              </AppLink>

              <AppLink
                to="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold text-xs sm:text-sm transition-colors"
              >
                <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{language === 'bn' ? 'শপিং চালিয়ে যান' : 'Continue Shopping'}</span>
              </AppLink>

              <button
                type="button"
                onClick={() => setShowReferralFormWhenLoggedIn((prev) => !prev)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-950/30 hover:bg-orange-100 dark:hover:bg-orange-950/50 text-orange-700 dark:text-orange-300 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {showReferralFormWhenLoggedIn
                    ? language === 'bn'
                      ? 'নিবন্ধন ফরম লুকান'
                      : 'Hide Registration Form'
                    : language === 'bn'
                    ? 'নতুন রেফারেল / পরিবারের কাস্টমার নিবন্ধন করুন'
                    : 'Register a New Referred Customer'}
                </span>
              </button>
            </div>
          </div>

          {showReferralFormWhenLoggedIn && (
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 sm:p-7 shadow-sm">
              <CustomerRegistrationForm
                source="dashboard"
                title="নতুন কাস্টমার নিবন্ধন (Apon Bazar)"
                subtitle="আপনার রেফারেল আইডি ব্যবহার করে নতুন কাস্টমার বা পরিবারের সদস্য নিবন্ধন করুন"
                initialReferralId={
                  urlParams.ref ||
                  currentUser.binaryCompanyId ||
                  currentUser.customerId ||
                  currentUser.permanentMemberId
                }
                initialPlacementId={urlParams.placement}
                initialPlacementPosition={urlParams.leg}
                showTabs={false}
                isModal={false}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 sm:p-7 shadow-sm">
          <CustomerRegistrationForm
            source="dashboard"
            title="কাস্টমার নিবন্ধন (Customer Registration)"
            subtitle="আপন বাজার (Apon Bazar)-এ নতুন কাস্টমার একাউন্ট তৈরি করুন এবং কেনাকাটা শুরু করুন"
            initialReferralId={urlParams.ref}
            initialPlacementId={urlParams.placement}
            initialPlacementPosition={urlParams.leg}
            showTabs={true}
            isModal={false}
            onSwitchToLogin={handleSwitchToLogin}
          />
        </div>
      )}
    </div>
  );
};

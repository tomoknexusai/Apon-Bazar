import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { AppLink } from '../common/AppLink';
import { Lock, LogIn, UserPlus, Store, ShoppingBag, ShieldCheck } from 'lucide-react';

export const CustomerAuthRequiredPage: React.FC = () => {
  const { language } = useLanguage();

  const handleOpenLogin = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open-login-modal'));
    }
  };

  return (
    <div id="customer-auth-required-page" className="min-h-[65vh] flex items-center justify-center py-8 px-2">
      <div className="max-w-lg w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-sm text-center space-y-6">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
          <Lock className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            {language === 'bn' ? 'কাস্টমার একাউন্ট ভেরিফিকেশন' : 'Customer Authentication Required'}
          </p>
          <h1 className="text-2xl font-black text-neutral-900 dark:text-white">
            {language === 'bn'
              ? 'কাস্টমার ড্যাশবোর্ডে প্রবেশ করতে লগইন করুন'
              : 'Sign in to access Customer Dashboard'}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            {language === 'bn'
              ? 'আপনার অর্ডার ইতিহাস, ওয়ালেট ব্যালেন্স, রেফারেল লিংক এবং প্রোফাইল তথ্য সুরক্ষিত রাখতে অনুগ্রহ করে আপনার কাস্টমার একাউন্টে লগইন করুন।'
              : 'Please sign in to your customer account to view your orders, wallet balance, referral details, and profile settings.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-neutral-600 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-3.5">
          <span className="flex items-center gap-1.5">
            <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{language === 'bn' ? 'আমার অর্ডার ও ইনভয়েস' : 'Orders & Invoices'}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{language === 'bn' ? 'নিরাপদ একাউন্ট সুরক্ষা' : 'Protected Account Access'}</span>
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            id="customer-dashboard-login-btn"
            type="button"
            onClick={handleOpenLogin}
            className="w-full sm:w-auto px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>{language === 'bn' ? 'লগইন করুন (Sign In)' : 'Sign In'}</span>
          </button>

          <AppLink
            to="/register"
            className="w-full sm:w-auto px-5 py-3 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs sm:text-sm rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>{language === 'bn' ? 'কাস্টমার নিবন্ধন' : 'Customer Registration'}</span>
          </AppLink>
        </div>

        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800">
          <AppLink
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
          >
            <Store className="w-4 h-4" />
            <span>{language === 'bn' ? 'শপিং হোমপেজে ফিরে যান' : 'Back to Storefront'}</span>
          </AppLink>
        </div>
      </div>
    </div>
  );
};

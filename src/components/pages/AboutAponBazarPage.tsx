import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { BrandLogo } from '../common/BrandLogo';
import { AppLink } from '../common/AppLink';
import {
  ArrowLeft,
  ShieldCheck,
  Truck,
  CheckCircle2,
  MapPin,
  Phone,
  Mail,
  ShoppingBag,
  HelpCircle
} from 'lucide-react';

export const AboutAponBazarPage: React.FC = () => {
  const { systemSettings } = useAuth();
  const { language } = useLanguage();

  const companyEn = (systemSettings?.companyName || 'APON BAZAR').trim();
  const companyBn = (systemSettings?.companyNameBn || 'আপন বাজার').trim();
  const officialPhone = (systemSettings?.officialPhone || '').trim();
  const officialEmail = (systemSettings?.supportEmail || systemSettings?.customerServiceEmail || '').trim();
  const officialAddress = (systemSettings?.companyAddress || '').trim();

  return (
    <div id="about-apon-bazar-page" className="max-w-4xl mx-auto py-4 sm:py-6 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <AppLink
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{language === 'bn' ? 'হোমপেজে ফিরে যান' : 'Back to Storefront'}</span>
        </AppLink>
      </div>

      <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-6">
          <BrandLogo
            size="lg"
            iconOnly={true}
            logoSrc={systemSettings?.companyLogoUrl}
            brandTitle={companyEn}
            brandTitleBn={companyBn}
            className="shrink-0"
          />
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {language === 'bn' ? 'আপন বাজার সম্পর্কে' : 'About Apon Bazar'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-black text-neutral-900 dark:text-white">
              {companyBn} ({companyEn})
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-orange-600 dark:text-orange-400">
              Shop Smart • Live Better — আপনার প্রয়োজন, আমাদের প্রতিশ্রুতি
            </p>
          </div>
        </div>

        <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
          <strong className="text-neutral-900 dark:text-white">আপন বাজার (Apon Bazar)</strong> হলো বাংলাদেশের একটি অত্যাধুনিক ও বিশ্বস্ত ই-কমার্স এবং ডিজিটাল নেটওয়ার্ক প্ল্যাটফর্ম। আমাদের মূল লক্ষ্য সারাদেশে প্রতিটি উপজেলা ও স্থানীয় জোনে ন্যায্য মূল্যে গুণগত মানের পণ্য ও খাঁটি নিত্যপ্রয়োজনীয় সামগ্রী দ্রুততম সময়ে গ্রাহকদের দোরগোড়ায় পৌঁছে দেওয়া।
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 space-y-1.5">
            <h2 className="font-bold text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>১০০% খাঁটি ও গুণগত মান</span>
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
              ন্যায্য মূল্যে নির্ভরযোগ্য উৎপাদক, ভেন্ডর ও অনুমোদিত ডিলার হাব থেকে সংগৃহীত মানসম্মত পণ্য।
            </p>
          </div>

          <div className="p-4 bg-orange-50/70 dark:bg-orange-950/20 rounded-2xl border border-orange-200 dark:border-orange-800/70 space-y-1.5">
            <h2 className="font-bold text-sm text-orange-800 dark:text-orange-300 flex items-center gap-2">
              <Truck className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              <span>স্মার্ট লোকাল ডেলিভারি নেটওয়ার্ক</span>
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
              উপজেলা-ভিত্তিক ডিলার হাব ও প্রশিক্ষিত ডেলিভারি পার্টনারদের মাধ্যমে কাস্টমার অ্যাড্রেস পর্যন্ত দ্রুত ও রিয়েল-টাইম ট্র্যাকিং সুবিধা।
            </p>
          </div>

          <div className="p-4 bg-neutral-50 dark:bg-neutral-800/60 rounded-2xl border border-neutral-200 dark:border-neutral-700 space-y-1.5">
            <h2 className="font-bold text-sm text-neutral-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>নিরাপদ পেমেন্ট ও PoD OTP সুরক্ষা</span>
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
              ক্যাশ অন ডেলিভারি (COD), বিকাশ, নগদ, রকেট এবং ওটিপি-ভিত্তিক ডেলিভারি নিশ্চিতকরণ সুবিধা।
            </p>
          </div>

          <div className="p-4 bg-neutral-50 dark:bg-neutral-800/60 rounded-2xl border border-neutral-200 dark:border-neutral-700 space-y-1.5">
            <h2 className="font-bold text-sm text-neutral-900 dark:text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>যোগাযোগ ও অফিসিয়াল তথ্য</span>
            </h2>
            <div className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1">
              {officialPhone && (
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{officialPhone}</span>
                </div>
              )}
              {officialEmail && (
                <div className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{officialEmail}</span>
                </div>
              )}
              {officialAddress && (
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{officialAddress}</span>
                </div>
              )}
              {!officialPhone && !officialEmail && !officialAddress && (
                <span>বাংলাদেশব্যাপী অনলাইন ই-কমার্স ও ডেলিভারি সেবা</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
          <AppLink
            to="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{language === 'bn' ? 'কেনাকাটা শুরু করুন' : 'Browse Storefront'}</span>
          </AppLink>

          <AppLink
            to="/support"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold text-xs sm:text-sm transition-colors"
          >
            <HelpCircle className="w-4 h-4 text-orange-500" />
            <span>{language === 'bn' ? 'সাহায্য ও সাপোর্ট' : 'Help & Support'}</span>
          </AppLink>
        </div>
      </section>
    </div>
  );
};

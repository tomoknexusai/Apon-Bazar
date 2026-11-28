/**
 * Apon Bazar APPLICATION SECTION (Storefront / Global Section)
 * Exposes all 7 approved recruitment & administrative application positions:
 * 1. Delivery Rider (`delivery_rider` -> AponR-)
 * 2. Divisional Admin (`divisional_admin` -> AponDA-)
 * 3. District Admin (`district_admin` -> AponDTA-, 1/District)
 * 4. Upazila Admin / Operational Officer (`upazila_admin` -> AponOO-, 1/Upazila)
 * 5. Delivery Admin (`delivery_admin` -> `upazila_admin` Delivery Zone scoped -> AponOO-, 1/Zone)
 * 6. HR (`hr` -> `hr_officer` -> AponHR-)
 * 7. Accounting (`accounting` -> `account_officer` -> AponAO-)
 *
 * Project: Apon Bazar
 */

import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useRoleApplications } from '../../context/RoleApplicationContext';
import { ApplicationRoleType } from '../../types';
import {
  Building2,
  Briefcase,
  Truck,
  ArrowRight,
  CheckCircle2,
  Search,
  Sparkles,
  Compass,
  Users,
  Calculator,
  Globe2
} from 'lucide-react';

interface ApplicationBannerSectionProps {
  onOpenApplicationModal: (role?: ApplicationRoleType | 'tracker') => void;
}

export const ApplicationBannerSection: React.FC<ApplicationBannerSectionProps> = ({
  onOpenApplicationModal
}) => {
  const { language } = useLanguage();
  const { getOverallStats } = useRoleApplications();
  const stats = getOverallStats();

  const roleCards: Array<{
    roleType: ApplicationRoleType;
    titleBn: string;
    titleEn: string;
    badgeBn: string;
    descriptionBn: string;
    highlights: string[];
    ctaLabel: string;
    borderClass: string;
    iconBgClass: string;
    accentTextClass: string;
    badgeClass: string;
    buttonClass: string;
    icon: React.ReactNode;
  }> = [
    {
      roleType: 'delivery_rider',
      titleBn: '১. ডেলিভারি রাইডার',
      titleEn: 'Delivery Rider (Unlimited)',
      badgeBn: 'আনলিমিটেড আসন',
      descriptionBn:
        'পণ্য পিকআপ থেকে কাস্টমারের দরজায় হোম ডেলিভারি দিয়ে নিয়মিত কমিশন ও টিপস উপার্জন করুন।',
      highlights: [
        'যেকোনো জেলা বা উপজেলায় আনলিমিটেড আবেদন',
        'অ্যাপ্রুভালের পর AponR- আইডি ও রাইডার ড্যাশবোর্ড'
      ],
      ctaLabel: 'APPLY FOR DELIVERY RIDER',
      borderClass: 'border-emerald-500/40 hover:border-emerald-400',
      iconBgClass: 'bg-emerald-600',
      accentTextClass: 'text-emerald-400',
      badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
      buttonClass: 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-900/30',
      icon: <Truck className="w-6 h-6" />
    },
    {
      roleType: 'divisional_admin',
      titleBn: '২. বিভাগীয় অ্যাডমিন',
      titleEn: 'Divisional Admin (Division Scope)',
      badgeBn: 'বিভাগীয় পর্যায়',
      descriptionBn:
        'নির্ধারিত বিভাগের সকল জেলা অ্যাডমিন, মার্চেন্ট গ্রোথ ও আঞ্চলিক ডেলিভারি অপারেশন তদারকি।',
      highlights: [
        'বিভাগ নির্বাচন বাধ্যতামূলক (৮ বিভাগ)',
        'অনুমোদনের পর AponDA- আইডি ও বিভাগীয় ড্যাশবোর্ড'
      ],
      ctaLabel: 'APPLY FOR DIVISIONAL ADMIN',
      borderClass: 'border-violet-500/40 hover:border-violet-400',
      iconBgClass: 'bg-violet-600',
      accentTextClass: 'text-violet-400',
      badgeClass: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
      buttonClass: 'bg-violet-600 hover:bg-violet-500 shadow-violet-900/30',
      icon: <Globe2 className="w-6 h-6" />
    },
    {
      roleType: 'district_admin',
      titleBn: '৩. জেলা অ্যাডমিন',
      titleEn: 'District Admin (1 Per District)',
      badgeBn: '১ জেলা = ১ অ্যাডমিন',
      descriptionBn:
        'নির্ধারিত জেলার সামগ্রিক অপারেশন, বাজার ডাটাবেজ, ডিলার অনবোর্ডিং ও অর্ডার মনিটরিং।',
      highlights: [
        '৬৪ জেলায় প্রতি জেলায় ১ জন সক্রিয় অ্যাডমিন',
        'অনুমোদনের পর AponDTA- আইডি ও জেলা ড্যাশবোর্ড'
      ],
      ctaLabel: 'APPLY FOR DISTRICT ADMIN',
      borderClass: 'border-indigo-500/40 hover:border-indigo-400',
      iconBgClass: 'bg-indigo-600',
      accentTextClass: 'text-indigo-400',
      badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
      buttonClass: 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-900/30',
      icon: <Building2 className="w-6 h-6" />
    },
    {
      roleType: 'upazila_admin',
      titleBn: '৪. উপজেলা অ্যাডমিন / অফিসার',
      titleEn: 'Upazila Admin / Operational Officer',
      badgeBn: '১ উপজেলা = ১ অফিসার',
      descriptionBn:
        'উপজেলা পর্যায়ে গ্রোসারি কালেকশন হাব, বাজার ডাটা এন্ট্রি, ডিলার ও অর্ডার রাউটিং পরিচালনা।',
      highlights: [
        'প্রতি উপজেলায় ১ জন অপারেশনাল অফিসার',
        'অনুমোদনের পর AponOO- আইডি ও অপারেশন হাব'
      ],
      ctaLabel: 'APPLY FOR UPAZILA ADMIN',
      borderClass: 'border-teal-500/40 hover:border-teal-400',
      iconBgClass: 'bg-teal-600',
      accentTextClass: 'text-teal-400',
      badgeClass: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
      buttonClass: 'bg-teal-600 hover:bg-teal-500 shadow-teal-900/30',
      icon: <Briefcase className="w-6 h-6" />
    },
    {
      roleType: 'delivery_admin',
      titleBn: '৫. ডেলিভারি অ্যাডমিন (জোন)',
      titleEn: 'Delivery Admin (Zone Scoped)',
      badgeBn: '১ জোন = ১ ডেলিভারি অ্যাডমিন',
      descriptionBn:
        'নির্ধারিত ডেলিভারি জোনে রাইডার পরিচালনা, অর্ডার ফুলফিলমেন্ট ও জোন-ভিত্তিক ডেলিভারি রেট তদারকি।',
      highlights: [
        'শুধুমাত্র নির্ধারিত ডেলিভারি জোনের অনুমতি',
        'অনুমোদিত AponOO- (Delivery Zone Scope)'
      ],
      ctaLabel: 'APPLY FOR DELIVERY ADMIN',
      borderClass: 'border-cyan-500/40 hover:border-cyan-400',
      iconBgClass: 'bg-cyan-600',
      accentTextClass: 'text-cyan-400',
      badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
      buttonClass: 'bg-cyan-600 hover:bg-cyan-500 shadow-cyan-900/30',
      icon: <Compass className="w-6 h-6" />
    },
    {
      roleType: 'hr',
      titleBn: '৬. হিউম্যান রিসোর্সেস (HR)',
      titleEn: 'Human Resources Officer',
      badgeBn: 'HR বিভাগ',
      descriptionBn:
        'টিম অনবোর্ডিং, রোল ডিরেক্টরি সমন্বয়, কর্মী উপস্থিতি, পারফরম্যান্স ও HR প্রোফাইল ব্যবস্থাপনা।',
      highlights: [
        'সুপার অ্যাডমিন দ্বারা সরাসরি অনুমোদন',
        'অনুমোদনের পর AponHR- আইডি ও HR ড্যাশবোর্ড'
      ],
      ctaLabel: 'APPLY FOR HR OFFICER',
      borderClass: 'border-pink-500/40 hover:border-pink-400',
      iconBgClass: 'bg-pink-600',
      accentTextClass: 'text-pink-400',
      badgeClass: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
      buttonClass: 'bg-pink-600 hover:bg-pink-500 shadow-pink-900/30',
      icon: <Users className="w-6 h-6" />
    },
    {
      roleType: 'accounting',
      titleBn: '৭. অ্যাকাউন্টিং ও ফিন্যান্স',
      titleEn: 'Accounting & Finance Officer',
      badgeBn: 'ফিন্যান্স বিভাগ',
      descriptionBn:
        'অ্যাকাউন্টস লেজার, ভ্যাট/ট্যাক্স রিপোর্টিং, সেটেলমেন্ট ও রিকনসিলিয়েশন পরিচালনা।',
      highlights: [
        'সুপার অ্যাডমিন দ্বারা চূড়ান্ত অনুমোদন',
        'অনুমোদনের পর AponAO- আইডি ও ফিন্যান্স ড্যাশবোর্ড'
      ],
      ctaLabel: 'APPLY FOR ACCOUNTING',
      borderClass: 'border-amber-500/40 hover:border-amber-400',
      iconBgClass: 'bg-amber-600',
      accentTextClass: 'text-amber-400',
      badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
      buttonClass: 'bg-amber-600 hover:bg-amber-500 shadow-amber-900/30',
      icon: <Calculator className="w-6 h-6" />
    }
  ];

  return (
    <section className="w-full py-12 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-neutral-900 via-neutral-950 to-neutral-900 text-white relative overflow-hidden my-8 rounded-3xl border border-neutral-800 shadow-2xl">
      {/* Background Glows */}
      <div className="absolute left-1/4 top-0 -translate-y-1/2 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute right-1/4 bottom-0 translate-y-1/2 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-6xl mx-auto relative z-10 space-y-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-neutral-800 pb-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-black tracking-wider uppercase">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Apon Bazar APPLICATION ROLE SYSTEM</span>
            </div>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-white">
              {language === 'bn'
                ? 'Apon Bazar দায়িত্বপ্রাপ্ত পদে আবেদন'
                : 'Official Career & Leadership Applications'}
            </h2>
            <p className="text-xs sm:text-sm text-neutral-400 max-w-2xl leading-relaxed">
              {language === 'bn'
                ? 'বিভাগ, জেলা, উপজেলা, ডেলিভারি জোন, HR ও অ্যাকাউন্টিং বিভাগে অনুমোদিত ৭টি পদের যেকোনোটিতে আবেদন করুন। সকল আবেদন সুপার অ্যাডমিনের যাচাই-বাছাই ও অনুমোদনের মাধ্যমে সক্রিয় হয়।'
                : 'Apply across 7 approved organizational positions covering regional leadership, zone delivery management, HR, Accounting, and Delivery Riders.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenApplicationModal('tracker')}
            className="self-start md:self-auto px-4 py-2.5 rounded-2xl bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-amber-500/30 text-xs font-black transition-all flex items-center gap-2 cursor-pointer shrink-0 shadow-xs"
          >
            <Search className="w-4 h-4" />
            <span>{language === 'bn' ? 'আবেদন স্ট্যাটাস ও পাসওয়ার্ড সেটআপ' : 'Track Status & Setup'}</span>
          </button>
        </div>

        {/* Live Area Network Indicators */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="p-3.5 bg-neutral-800/60 rounded-2xl border border-neutral-700/60 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center font-black tabular-nums shrink-0">
              {stats.districtsOccupied}
            </div>
            <div>
              <span className="text-[10px] text-neutral-400 font-bold block uppercase">জেলা অ্যাডমিন</span>
              <span className="text-xs font-black text-neutral-200 tabular-nums">
                {stats.totalDistricts} জেলার মধ্যে
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-neutral-800/60 rounded-2xl border border-neutral-700/60 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center font-black tabular-nums shrink-0">
              {stats.upazilasOccupied}
            </div>
            <div>
              <span className="text-[10px] text-neutral-400 font-bold block uppercase">উপজেলা অফিসার</span>
              <span className="text-xs font-black text-neutral-200 tabular-nums">
                {stats.totalUpazilas} উপজেলার মধ্যে
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-neutral-800/60 rounded-2xl border border-neutral-700/60 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-black tabular-nums shrink-0">
              {stats.deliveryZonesOccupied}
            </div>
            <div>
              <span className="text-[10px] text-neutral-400 font-bold block uppercase">ডেলিভারি জোন</span>
              <span className="text-xs font-black text-neutral-200 tabular-nums">
                {stats.totalDeliveryZones} জোনের মধ্যে
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-neutral-800/60 rounded-2xl border border-neutral-700/60 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-black tabular-nums shrink-0">
              {stats.totalDeliveryMen}
            </div>
            <div>
              <span className="text-[10px] text-neutral-400 font-bold block uppercase">ডেলিভারি রাইডার</span>
              <span className="text-xs font-black text-neutral-200">দেশব্যাপী আনলিমিটেড</span>
            </div>
          </div>

          <div className="p-3.5 bg-neutral-800/60 rounded-2xl border border-neutral-700/60 flex items-center gap-3 col-span-2 sm:col-span-1">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-black tabular-nums shrink-0">
              {stats.pendingApplications}
            </div>
            <div>
              <span className="text-[10px] text-neutral-400 font-bold block uppercase">অপেক্ষমাণ আবেদন</span>
              <span className="text-xs font-black text-neutral-200">যাচাই-বাছাই চলছে</span>
            </div>
          </div>
        </div>

        {/* 7 ROLE APPLICATION ACTION CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-2">
          {roleCards.map((card) => (
            <div
              key={card.roleType}
              className={`relative p-5 rounded-3xl bg-neutral-800/80 hover:bg-neutral-800 border-2 ${card.borderClass} transition-all duration-300 flex flex-col justify-between space-y-5 group shadow-lg`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-11 h-11 rounded-2xl ${card.iconBgClass} text-white flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform shrink-0`}
                  >
                    {card.icon}
                  </div>
                  <span
                    className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-md border ${card.badgeClass}`}
                  >
                    {card.badgeBn}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-black text-white">{card.titleBn}</h3>
                  <span className={`text-xs font-bold block mb-1 ${card.accentTextClass}`}>
                    {card.titleEn}
                  </span>
                  <p className="text-xs text-neutral-400 leading-relaxed">{card.descriptionBn}</p>
                </div>

                <div className="space-y-1.5 text-xs text-neutral-300 pt-1">
                  {card.highlights.map((hl, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <CheckCircle2 className={`w-4 h-4 shrink-0 ${card.accentTextClass}`} />
                      <span>{hl}</span>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenApplicationModal(card.roleType)}
                className={`w-full py-2.5 px-4 ${card.buttonClass} active:scale-95 text-white rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg cursor-pointer whitespace-nowrap`}
              >
                <span>{card.ctaLabel}</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

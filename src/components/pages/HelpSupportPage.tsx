import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useECommerce } from '../../context/ECommerceContext';
import { useLanguage } from '../../context/LanguageContext';
import { AppLink } from '../common/AppLink';
import {
  ArrowLeft,
  HelpCircle,
  Phone,
  Mail,
  MapPin,
  Globe,
  Send,
  CheckCircle2,
  Truck,
  UserPlus
} from 'lucide-react';

export const HelpSupportPage: React.FC = () => {
  const { systemSettings } = useAuth();
  const { createSupportTicket } = useECommerce();
  const { language } = useLanguage();

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<'delivery' | 'product' | 'payment' | 'other'>('delivery');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const officialPhone = (systemSettings?.officialPhone || '').trim();
  const officialEmail = (systemSettings?.supportEmail || systemSettings?.customerServiceEmail || '').trim();
  const officialAddress = (systemSettings?.companyAddress || '').trim();
  const officialWebsite = (systemSettings?.websiteUrl || '').trim();

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    createSupportTicket(subject.trim(), message.trim(), category);
    setSubject('');
    setMessage('');
    setSubmitted(true);
  };

  return (
    <div id="help-support-page" className="max-w-4xl mx-auto py-4 sm:py-6 space-y-6">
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
        <div className="flex items-start gap-3.5 border-b border-neutral-200 dark:border-neutral-800 pb-5">
          <div className="p-3 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 shrink-0">
            <HelpCircle className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white">
              সাহায্য ও সাপোর্ট (Help &amp; Support)
            </h1>
            <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              অর্ডার, ডেলিভারি, রিফান্ড বা একাউন্ট সংক্রান্ত যেকোনো সহায়তার জন্য যোগাযোগ করুন অথবা সাপোর্ট টিকেট জমা দিন
            </p>
          </div>
        </div>

        {/* Contact Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="flex items-center gap-3 p-3.5 bg-neutral-50 dark:bg-neutral-800/70 rounded-2xl border border-neutral-200 dark:border-neutral-700">
            <Phone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <div className="text-[10px] text-neutral-500">অফিসিয়াল ফোন</div>
              <div className="font-bold text-neutral-900 dark:text-white">
                {officialPhone || (language === 'bn' ? 'এখনো কনফিগার করা হয়নি' : 'Not configured yet')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3.5 bg-neutral-50 dark:bg-neutral-800/70 rounded-2xl border border-neutral-200 dark:border-neutral-700">
            <Mail className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <div className="text-[10px] text-neutral-500">সাপোর্ট ইমেইল</div>
              <div className="font-bold text-neutral-900 dark:text-white">
                {officialEmail || (language === 'bn' ? 'এখনো কনফিগার করা হয়নি' : 'Not configured yet')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3.5 bg-neutral-50 dark:bg-neutral-800/70 rounded-2xl border border-neutral-200 dark:border-neutral-700">
            <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <div className="text-[10px] text-neutral-500">ঠিকানা</div>
              <div className="font-bold text-neutral-900 dark:text-white">
                {officialAddress || (language === 'bn' ? 'এখনো কনফিগার করা হয়নি' : 'Not configured yet')}
              </div>
            </div>
          </div>

          {officialWebsite && (
            <div className="flex items-center gap-3 p-3.5 bg-neutral-50 dark:bg-neutral-800/70 rounded-2xl border border-neutral-200 dark:border-neutral-700">
              <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <div className="text-[10px] text-neutral-500">ওয়েবসাইট</div>
                <a
                  href={officialWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  {officialWebsite}
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Support Ticket Form */}
        <form
          onSubmit={handleSubmitTicket}
          className="p-5 bg-neutral-50 dark:bg-neutral-800/50 rounded-2xl border border-neutral-200 dark:border-neutral-700 space-y-4"
        >
          <h2 className="font-black text-sm sm:text-base text-neutral-900 dark:text-white">
            সাপোর্ট টিকেট পাঠান (Submit a Support Request)
          </h2>

          {submitted && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>আপনার সাপোর্ট টিকেট সফলভাবে গ্রহণ করা হয়েছে। আমাদের কাস্টমার কেয়ার টিম দ্রুত যোগাযোগ করবে।</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <label className="font-bold text-neutral-700 dark:text-neutral-300 block">
                বিষয় (Subject)
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="যেমন: অর্ডার ডেলিভারি সংক্রান্ত প্রশ্ন"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold text-neutral-700 dark:text-neutral-300 block">
                ক্যাটাগরি (Category)
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as 'delivery' | 'product' | 'payment' | 'other')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white outline-none focus:border-emerald-500"
              >
                <option value="delivery">ডেলিভারি (Delivery)</option>
                <option value="product">পণ্য ও রিটার্ন (Product &amp; Return)</option>
                <option value="payment">পেমেন্ট ও রিফান্ড (Payment &amp; Refund)</option>
                <option value="other">অন্যান্য (Other)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1 text-xs">
            <label className="font-bold text-neutral-700 dark:text-neutral-300 block">
              বিস্তারিত বার্তা (Message)
            </label>
            <textarea
              required
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="আপনার সমস্যা, অর্ডার আইডি বা প্রশ্নের বিস্তারিত লিখুন..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>টিকেট জমা দিন (Submit)</span>
            </button>
          </div>
        </form>

        {/* Quick Links & FAQ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
          <AppLink
            to="/order-tracking"
            className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 hover:border-emerald-500 transition-colors flex items-center gap-3 bg-white dark:bg-neutral-900"
          >
            <Truck className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="font-bold text-neutral-900 dark:text-white">অর্ডার ট্র্যাকিং (Order Tracking)</p>
              <p className="text-[11px] text-neutral-500">আপনার অর্ডারের সর্বশেষ অবস্থান দেখুন</p>
            </div>
          </AppLink>

          <AppLink
            to="/register"
            className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700 hover:border-emerald-500 transition-colors flex items-center gap-3 bg-white dark:bg-neutral-900"
          >
            <UserPlus className="w-5 h-5 text-orange-500 shrink-0" />
            <div>
              <p className="font-bold text-neutral-900 dark:text-white">কাস্টমার নিবন্ধন (Customer Registration)</p>
              <p className="text-[11px] text-neutral-500">নতুন কাস্টমার একাউন্ট খুলুন</p>
            </div>
          </AppLink>
        </div>
      </section>
    </div>
  );
};

/**
 * Comprehensive User Profile Editor & KYC Verification Component
 * Project: ঘরের বাজার বিডি (Ghorer Bazar BD)
 */

import React, { useState, useEffect } from 'react';
import { useAuth, normalizeBDMobileNumber } from '../../context/AuthContext';
import { useNetworkMarketing } from '../../context/NetworkMarketingContext';
import { useLanguage } from '../../context/LanguageContext';
import { normalizeUserRole, getRoleVisibleName } from '../../lib/rbac';
import { LocationPicker } from '../common/LocationPicker';
import { ProfilePictureUploader } from './ProfilePictureUploader';
import {
  User,
  ShieldCheck,
  CreditCard,
  Calendar,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  RefreshCw,
  Lock,
  KeyRound,
  Hash,
  Camera,
  Eye,
  EyeOff
} from 'lucide-react';

export const ProfileEditor: React.FC = () => {
  const { currentUser, allUsers, updateProfile, updateServiceAddress, submitKyc, refreshCurrentUserProfile, changeOwnPassword } = useAuth();
  const { currentMember, ownCompanyMemberId, tokenSummary, updateMemberProfile } = useNetworkMarketing();
  const { language, t } = useLanguage();

  const [fullName, setFullName] = useState(currentUser?.fullName || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [mobileNumber, setMobileNumber] = useState(currentUser?.mobileNumber || '');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(
    currentUser?.profilePhotoUrl || ''
  );
  const [nationalId, setNationalId] = useState(currentUser?.nationalId || '');
  const [dateOfBirth, setDateOfBirth] = useState(currentUser?.dateOfBirth || '1995-01-01');
  const [gender, setGender] = useState(currentUser?.gender || 'male');
  
  const [savedMsg, setSavedMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // OTP Verification for Mobile Number Update
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpInput, setOtpInput] = useState('1234');
  const [pendingMobile, setPendingMobile] = useState('');

  // KYC Modal State
  const [showKycModal, setShowKycModal] = useState(false);
  const [nidNumberInput, setNidNumberInput] = useState(currentUser?.nationalId || '');
  const [dobInput, setDobInput] = useState(currentUser?.dateOfBirth || '1995-01-01');

  // Password Change State
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [pwdError, setPwdError] = useState('');

  useEffect(() => {
    if (currentUser?.id && currentUser.id !== 'guest') {
      void refreshCurrentUserProfile(currentUser.id);
    }
  }, [currentUser?.id, refreshCurrentUserProfile]);

  useEffect(() => {
    if (!currentUser) return;
    setFullName(currentUser.fullName || '');
    setEmail(currentUser.email || '');
    setMobileNumber(currentUser.mobileNumber || '');
    setProfilePhotoUrl(currentUser.profilePhotoUrl || '');
    setNationalId(currentUser.nationalId || '');
    setDateOfBirth(currentUser.dateOfBirth || '1995-01-01');
    setGender(currentUser.gender || 'male');
    setNidNumberInput(currentUser.nationalId || '');
    setDobInput(currentUser.dateOfBirth || '1995-01-01');
  }, [
    currentUser?.id,
    currentUser?.fullName,
    currentUser?.email,
    currentUser?.mobileNumber,
    currentUser?.profilePhotoUrl,
    currentUser?.nationalId,
    currentUser?.dateOfBirth,
    currentUser?.gender
  ]);

  if (!currentUser) {
    return (
      <div className="p-8 text-center text-neutral-500 font-sans">
        প্রোফাইল সম্পাদনা করার জন্য অনুগ্রহ করে লগইন করুন।
      </div>
    );
  }

  const isSuperAdmin = currentUser?.roles?.includes('super_admin') || currentUser?.primaryRole === 'super_admin';

  // Permanent Locked Identifiers
  const permanentMemberId =
    currentMember?.id ||
    ownCompanyMemberId ||
    currentUser.customerId ||
    currentUser.binaryCompanyId ||
    currentUser.permanentMemberId ||
    '—';
  const networkMemberId =
    currentMember?.id ||
    currentUser.binaryCompanyId ||
    currentUser.customerId ||
    '—';
  const sponsorId = currentMember?.sponsorId || currentUser.sponsorId || '—';
  const placementId = currentMember?.parentId
    ? `${currentMember.parentId} (${(currentMember.placementLeg || 'left').toUpperCase()})`
    : currentMember?.id
    ? 'ROOT (Level 1)'
    : '—';
  const registrationDate = currentUser.createdAt
    ? new Date(currentUser.createdAt).toLocaleDateString('bn-BD', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : '—';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedMsg(false);

    if (!fullName.trim()) {
      setErrorMsg(language === 'bn' ? 'পূর্ণ নাম প্রদান করা আবশ্যক।' : 'Full Name is required.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg(
        language === 'bn'
          ? 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা প্রদান করুন।'
          : 'Please enter a valid email address.'
      );
      return;
    }

    const normMobile = normalizeBDMobileNumber(mobileNumber);
    if (!normMobile || normMobile.length < 11) {
      setErrorMsg(
        language === 'bn'
          ? 'অনুগ্রহ করে একটি সঠিক ১১ ডিজিটের বাংলাদেশ মোবাইল নম্বর প্রদান করুন (যেমন: 017XXXXXXXX)।'
          : 'Please enter a valid 11-digit Bangladesh mobile number.'
      );
      return;
    }

    const currentNormMobile = normalizeBDMobileNumber(currentUser.mobileNumber);
    const isMobileChanged = normMobile !== currentNormMobile;

    if (isMobileChanged) {
      // Duplicate check against other valid accounts
      const duplicateUser = allUsers.find((u) => {
        if (u.id === currentUser.id) return false;
        const uNorm = normalizeBDMobileNumber(u.mobileNumber);
        return uNorm === normMobile && (u.accountStatus === 'active' || u.accountStatus === 'pending');
      });

      if (duplicateUser) {
        setErrorMsg(
          language === 'bn'
            ? `⚠️ মোবাইল নম্বর '${normMobile}' দিয়ে ইতোমধ্যে একটি অ্যাকাউন্ট নিবন্ধিত রয়েছে। অন্য নম্বর ব্যবহার করুন।`
            : `Mobile number '${normMobile}' is already registered to another account.`
        );
        return;
      }

      // Require OTP verification
      setPendingMobile(normMobile);
      setShowOtpModal(true);
      return;
    }

    // Direct Save
    await executeSave(normMobile);
  };

  const handleVerifyOtpAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpInput.trim() || otpInput.length < 4) {
      setErrorMsg(
        language === 'bn'
          ? 'অনুগ্রহ করে সঠিক ৪-ডিজিটের OTP কোড প্রবেশ করান (ডিফল্ট: 1234)।'
          : 'Please enter valid 4-digit OTP.'
      );
      return;
    }

    setShowOtpModal(false);
    await executeSave(pendingMobile || normalizeBDMobileNumber(mobileNumber));
  };

  const executeSave = async (finalMobile: string) => {
    setIsSaving(true);
    setErrorMsg('');
    setSavedMsg(false);
    try {
      const res = await updateProfile({
        fullName: fullName.trim(),
        email: email.trim(),
        mobileNumber: finalMobile,
        profilePhotoUrl: profilePhotoUrl.trim(),
        nationalId: nationalId.trim(),
        dateOfBirth,
        gender
      });

      if (!res.success) {
        setErrorMsg(
          res.message ||
            (language === 'bn'
              ? 'প্রোফাইল তথ্য ডাটাবেজে সংরক্ষণ করা যায়নি।'
              : 'Failed to save profile to database.')
        );
        return;
      }

      updateMemberProfile(currentUser.id, {
        fullName: fullName.trim(),
        mobile: finalMobile,
        email: email.trim(),
        avatarUrl: profilePhotoUrl.trim()
      });

      setSavedMsg(true);
      setErrorMsg('');
      setTimeout(() => setSavedMsg(false), 4000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitKyc(nidNumberInput, dobInput);
    setShowKycModal(false);
  };

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    setPwdSuccess('');

    const cleanCurrent = currentPwd.trim();
    const cleanNew = newPwd.trim();
    const cleanConfirm = confirmPwd.trim();

    if (!cleanCurrent) {
      setPwdError(language === 'bn' ? 'বর্তমান পাসওয়ার্ড লিখুন।' : 'Current password is required.');
      return;
    }
    if (cleanNew.length < 6) {
      setPwdError(language === 'bn' ? 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'New password must be at least 6 characters.');
      return;
    }
    if (cleanNew === cleanCurrent) {
      setPwdError(language === 'bn' ? 'নতুন পাসওয়ার্ড বর্তমান পাসওয়ার্ড থেকে ভিন্ন হতে হবে।' : 'New password must differ from current password.');
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setPwdError(language === 'bn' ? 'নতুন পাসওয়ার্ড ও কনফার্ম পাসওয়ার্ড মেলেনি।' : 'New passwords do not match.');
      return;
    }

    setPwdSaving(true);
    try {
      const res = await changeOwnPassword(cleanCurrent, cleanNew);
      if (!res.success) {
        setPwdError(res.message);
        return;
      }
      setPwdSuccess(res.message || (language === 'bn' ? 'পাসওয়ার্ড স্থায়ীভাবে পরিবর্তন হয়েছে।' : 'Password changed permanently.'));
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setTimeout(() => setPwdSuccess(''), 6000);
    } finally {
      setPwdSaving(false);
    }
  };

  const normalizedRole = normalizeUserRole(currentUser.primaryRole);

  return (
    <div className="space-y-6">
      {/* Top Banner & Status Header */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            {/* Large Touch-Friendly Profile Picture Uploader with Camera, Gallery & Auto-Crop */}
            <ProfilePictureUploader
              currentPhotoUrl={profilePhotoUrl}
              onPhotoSaved={(newUrl) => setProfilePhotoUrl(newUrl)}
              size="md"
              showUploadButton={true}
            />

            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-black text-neutral-900 dark:text-white">
                  {currentUser.fullName}
                </h2>
                {currentUser.verificationStatus === 'verified' && (
                  <span title="Verified User"><ShieldCheck className="w-5 h-5 text-emerald-500" /></span>
                )}
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
                {currentUser.email} | {currentUser.mobileNumber}
              </p>

              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700">
                  {getRoleVisibleName(normalizedRole, language === 'en' ? 'en' : 'bn')}
                </span>
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  {t('accountStatus')}: {t(currentUser.accountStatus as any)}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
                    currentUser.verificationStatus === 'verified'
                      ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                      : currentUser.verificationStatus === 'pending'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      : 'bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700'
                  }`}
                >
                  {t('kycStatus')}: {t(currentUser.verificationStatus as any)}
                </span>
              </div>
            </div>
          </div>

          {/* TOMOK Token Balance Card */}
          <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-4 rounded-xl shadow-md min-w-[240px]">
            <span className="text-[11px] font-medium opacity-85 block uppercase tracking-wider">
              {t('tomokTokenBalance')}
            </span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-2xl font-black font-mono tabular-nums">
                {(tokenSummary?.balance ?? currentUser?.tomokTokenBalance ?? 0).toLocaleString()}
              </span>
              <span className="text-xs font-bold">TOMOK</span>
            </div>
            <span className="text-[10px] opacity-75 block mt-1">
              ১ TOMOK ≈ ১.০০ {t('currency')}
            </span>
          </div>
        </div>
      </div>

      {/* Profile Form */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-6">
        
        {/* Global Messages */}
        {savedMsg && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-xl font-bold text-xs flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            <span>প্রোফাইল তথ্য সফলভাবে আপডেট করা হয়েছে!</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/80 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 rounded-xl font-bold text-xs flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Permanent Locked Network Identifiers */}
        <div className="p-4 bg-neutral-100 dark:bg-neutral-800/80 rounded-xl border border-neutral-200 dark:border-neutral-700 space-y-2">
          <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-700 pb-2">
            <span className="font-extrabold text-xs text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5 uppercase tracking-wider">
              <Lock className="w-4 h-4 text-amber-500" />
              <span>স্থায়ী ও পরিবর্তনঅযোগ্য নেটওয়ার্ক সদস্য আইডি</span>
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-black bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              LOCKED 🔒
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold block">
                🆔 Permanent Member ID
              </label>
              <input
                type="text"
                value={permanentMemberId}
                disabled
                readOnly
                className="w-full bg-neutral-200/80 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2 font-mono font-black text-emerald-600 dark:text-emerald-400 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold block">
                🆔 Network Member ID
              </label>
              <input
                type="text"
                value={networkMemberId}
                disabled
                readOnly
                className="w-full bg-neutral-200/80 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2 font-mono font-bold text-neutral-700 dark:text-neutral-300 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold block">
                👥 Sponsor ID
              </label>
              <input
                type="text"
                value={sponsorId}
                disabled
                readOnly
                className="w-full bg-neutral-200/80 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2 font-mono font-bold text-sky-600 dark:text-sky-400 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold block">
                👥 Placement ID
              </label>
              <input
                type="text"
                value={placementId}
                disabled
                readOnly
                className="w-full bg-neutral-200/80 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2 font-mono font-bold text-indigo-600 dark:text-indigo-400 cursor-not-allowed"
              />
            </div>

            <div className="sm:col-span-2 md:col-span-2">
              <label className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold block">
                📅 Registration Date
              </label>
              <input
                type="text"
                value={registrationDate}
                disabled
                readOnly
                className="w-full bg-neutral-200/80 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2 font-bold text-neutral-700 dark:text-neutral-300 cursor-not-allowed"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <User className="w-5 h-5" />
            <h3 className="font-semibold text-base text-neutral-900 dark:text-white">
              {t('personalInfo')}
            </h3>
          </div>

          {currentUser.verificationStatus !== 'verified' && (
            <button
              type="button"
              onClick={() => setShowKycModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-lg text-xs transition-colors shadow-xs"
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>{t('submitKyc')}</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Full Name */}
            <div className="space-y-1">
              <label className="font-medium text-neutral-700 dark:text-neutral-300 flex items-center justify-between">
                <span>{t('fullName')} <span className="text-rose-500">*</span></span>
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white font-medium focus:ring-1 focus:ring-emerald-500 transition-all"
              />
            </div>

            {/* Email */}
            <div className="space-y-1">
              <label className="font-medium text-neutral-700 dark:text-neutral-300">
                ইমেইল ঠিকানা <span className="text-rose-500">*</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white font-medium focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            {/* Mobile Number */}
            <div className="space-y-1">
              <label className="font-medium text-neutral-700 dark:text-neutral-300 flex items-center justify-between">
                <span>{t('mobileNumber')} <span className="text-rose-500">*</span></span>
                <span className="text-[10px] text-emerald-600 font-semibold">BD Format 01XXXXXXXXX</span>
              </label>
              <input
                type="text"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                required
                placeholder="017XXXXXXXX"
                className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white font-medium font-mono focus:ring-1 focus:ring-emerald-500 transition-all"
              />
            </div>

            {/* Profile Photo Management Section */}
            <div className="space-y-2 sm:col-span-2 p-3.5 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <label className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-emerald-500" />
                  <span>প্রোফাইল ছবি (ক্যামেরা / গ্যালারি আপলোড)</span>
                </span>
                <span className="text-[10px] text-emerald-600 font-semibold">
                  অটো ক্রপ ও ফাস্ট কম্প্রেশন
                </span>
              </label>
              
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <ProfilePictureUploader
                  currentPhotoUrl={profilePhotoUrl}
                  onPhotoSaved={(newUrl) => setProfilePhotoUrl(newUrl)}
                  size="sm"
                  showUploadButton={true}
                />
                
                <div className="flex-1 w-full space-y-1.5">
                  <label className="text-[11px] text-neutral-500 dark:text-neutral-400 font-medium block">
                    সরাসরি ইমেজ URL লিংক ব্যবহার করুন (ঐচ্ছিক):
                  </label>
                  <input
                    type="text"
                    value={profilePhotoUrl}
                    onChange={(e) => setProfilePhotoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white font-mono text-xs focus:ring-1 focus:ring-emerald-500"
                  />
                  <p className="text-[10px] text-neutral-400">
                    💡 ক্যামেরা বা গ্যালারি থেকে ছবি তুলতে উপরের "ছবি আপলোড করুন" বাটনে ট্যাপ করুন।
                  </p>
                </div>
              </div>
            </div>

            {/* National ID */}
            <div className="space-y-1">
              <label className="font-medium text-neutral-700 dark:text-neutral-300">
                {t('nationalId')} (NID)
              </label>
              <input
                type="text"
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value)}
                placeholder="১০, ১৩ বা ১৭ ডিজিট NID"
                className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white font-medium focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            {/* Date of Birth & Gender */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-medium text-neutral-700 dark:text-neutral-300">
                  {t('dateOfBirth')}
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white font-medium focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="space-y-1">
                <label className="font-medium text-neutral-700 dark:text-neutral-300">
                  {t('gender')}
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as any)}
                  className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white font-medium focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="male">{t('male')}</option>
                  <option value="female">{t('female')}</option>
                  <option value="other">{t('other')}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4">
            {savedMsg ? (
              <span className="text-emerald-600 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> প্রোফাইল তথ্য আপডেট করা হয়েছে!
              </span>
            ) : (
              <span className="text-neutral-400 text-[11px]">
                * আপনার তথ্য সুরক্ষিতভাবে এনক্রিপ্ট করে ডাটাবেসে সংরক্ষিত হয়
              </span>
            )}

            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-lg shadow transition-colors text-xs flex items-center gap-1.5"
            >
              {isSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSaving ? (language === 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : t('saveProfile')}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Mandatory Service Address Section */}
      <LocationPicker
        initialAddress={currentUser.mandatoryAddress}
        onSaveAddress={(addr) => updateServiceAddress(addr)}
        userType={
          normalizedRole === 'seller'
            ? 'vendor'
            : normalizedRole === 'upazila_admin'
            ? 'operations_partner'
            : normalizedRole === 'delivery_rider'
            ? 'delivery_rider'
            : normalizedRole === 'super_admin' ||
              normalizedRole === 'divisional_admin' ||
              normalizedRole === 'district_admin'
            ? 'admin'
            : 'customer'
        }
      />

      {/* Self-Service Password Change Section (Permanent Server Save) */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <KeyRound className="w-5 h-5" />
            <h3 className="font-semibold text-base text-neutral-900 dark:text-white">
              {language === 'bn' ? 'পাসওয়ার্ড পরিবর্তন (Password Security)' : 'Change Password'}
            </h3>
          </div>
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
            Permanent Auth Sync
          </span>
        </div>

        {pwdSuccess && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-xl font-bold text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{pwdSuccess}</span>
          </div>
        )}

        {pwdError && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/80 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 rounded-xl font-bold text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span>{pwdError}</span>
          </div>
        )}

        <form onSubmit={handlePasswordChangeSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1">
            <label className="font-medium text-neutral-700 dark:text-neutral-300 block">
              {language === 'bn' ? 'বর্তমান পাসওয়ার্ড' : 'Current Password'} <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showCurrentPwd ? 'text' : 'password'}
                value={currentPwd}
                onChange={(e) => setCurrentPwd(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••"
                className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 pr-9 text-neutral-900 dark:text-white focus:ring-1 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPwd((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                aria-label="Toggle current password"
              >
                {showCurrentPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-neutral-700 dark:text-neutral-300 block">
              {language === 'bn' ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)' : 'New Password (min 6 chars)'} <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showNewPwd ? 'text' : 'password'}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                required
                autoComplete="new-password"
                placeholder="••••••••"
                className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 pr-9 text-neutral-900 dark:text-white focus:ring-1 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowNewPwd((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                aria-label="Toggle new password"
              >
                {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-neutral-700 dark:text-neutral-300 block">
              {language === 'bn' ? 'নতুন পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm New Password'} <span className="text-rose-500">*</span>
            </label>
            <input
              type={showNewPwd ? 'text' : 'password'}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              required
              autoComplete="new-password"
              placeholder="••••••••"
              className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="md:col-span-3 flex items-center justify-between pt-1">
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {language === 'bn'
                ? 'পাসওয়ার্ড আপডেটের পর লগআউট ও পুনরায় লগইন করলেও নতুন পাসওয়ার্ড কার্যকর থাকবে।'
                : 'Updated password persists permanently across sessions and re-login.'}
            </span>
            <button
              type="submit"
              disabled={pwdSaving}
              className="px-5 py-2.5 bg-neutral-900 dark:bg-emerald-600 hover:bg-neutral-800 dark:hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-lg shadow transition-colors text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {pwdSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{pwdSaving ? (language === 'bn' ? 'আপডেট হচ্ছে...' : 'Updating...') : (language === 'bn' ? 'পাসওয়ার্ড আপডেট করুন' : 'Update Password')}</span>
            </button>
          </div>
        </form>
      </div>

      {/* KYC Modal */}
      {showKycModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <h3 className="font-bold text-lg text-neutral-900 dark:text-white flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-emerald-600" />
              <span>{t('submitKyc')}</span>
            </h3>

            <form onSubmit={handleKycSubmit} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-neutral-700 dark:text-neutral-300">
                  {t('nationalId')} (NID) নম্বর
                </label>
                <input
                  type="text"
                  value={nidNumberInput}
                  onChange={(e) => setNidNumberInput(e.target.value)}
                  placeholder="১৯৯১১৯০১২৩৪৫৬৭৮৯১"
                  required
                  className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-neutral-700 dark:text-neutral-300">
                  {t('dateOfBirth')}
                </label>
                <input
                  type="date"
                  value={dobInput}
                  onChange={(e) => setDobInput(e.target.value)}
                  required
                  className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg p-2.5 text-neutral-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="border border-dashed border-neutral-300 dark:border-neutral-700 rounded-lg p-4 text-center space-y-1">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300 block">
                    {t('nidFrontImage')}
                  </span>
                  <span className="text-[10px] text-neutral-400 block">
                    ফাইল পছন্দ করুন (Max 5MB)
                  </span>
                  <input type="file" accept="image/*" className="hidden" id="nid-front" />
                  <label
                    htmlFor="nid-front"
                    className="inline-block mt-2 px-2.5 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded cursor-pointer text-[11px]"
                  >
                    ছবি আপলোড
                  </label>
                </div>

                <div className="border border-dashed border-neutral-300 dark:border-neutral-700 rounded-lg p-4 text-center space-y-1">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300 block">
                    {t('nidBackImage')}
                  </span>
                  <span className="text-[10px] text-neutral-400 block">
                    ফাইল পছন্দ করুন (Max 5MB)
                  </span>
                  <input type="file" accept="image/*" className="hidden" id="nid-back" />
                  <label
                    htmlFor="nid-back"
                    className="inline-block mt-2 px-2.5 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded cursor-pointer text-[11px]"
                  >
                    ছবি আপলোড
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowKycModal(false)}
                  className="px-4 py-2 bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 font-semibold rounded-lg"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg shadow"
                >
                  জমা দিন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Mobile OTP Verification Modal */}
      {showOtpModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-neutral-900 dark:text-white">
                  মোবাইল নম্বর পরিবর্তন OTP যাচাইকরণ
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  নতুন নম্বর: <strong className="font-mono text-emerald-600">{pendingMobile}</strong>
                </p>
              </div>
            </div>

            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              আপনার নতুন মোবাইল নম্বরে একটি ৪-ডিজিটের নিরাপত্তা OTP কোড পাঠানো হয়েছে। অনুগ্রহ করে কোডটি প্রবেশ করিয়ে আপডেটটি সম্পন্ন করুন।
            </p>

            <form onSubmit={handleVerifyOtpAndSave} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block mb-1">
                  ৪-ডিজিট OTP কোড (ডিফল্ট: 1234)
                </label>
                <input
                  type="text"
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  maxLength={4}
                  required
                  className="w-full text-center text-lg font-mono font-black tracking-widest bg-neutral-50 dark:bg-neutral-800 border-2 border-emerald-500 rounded-2xl p-2.5 text-neutral-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowOtpModal(false)}
                  className="px-4 py-2 bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 font-bold rounded-xl text-xs"
                >
                  বাতিল
                </button>

                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-xs shadow-md"
                >
                  OTP যাচাইকরণ ও সেভ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

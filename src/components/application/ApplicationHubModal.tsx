/**
 * Apon Bazar APPLICATION HUB & ROLE ONBOARDING MODAL
 * Dedicated Forms for all 7 approved recruitment positions:
 * 1. delivery_rider   (Unlimited, AponR-)
 * 2. divisional_admin (Division Scoped, AponDA-)
 * 3. district_admin   (1 per District, AponDTA-)
 * 4. upazila_admin    (1 per Upazila, AponOO-)
 * 5. delivery_admin   (1 per Delivery Zone, scoped upazila_admin -> AponOO-)
 * 6. hr               (hr_officer -> AponHR-)
 * 7. accounting       (account_officer -> AponAO-)
 * Plus Public Status Tracker & Secure One-Time Credential Setup
 */

import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import {
  useRoleApplications,
  PublicApplicationTrackingView
} from '../../context/RoleApplicationContext';
import { useAuth } from '../../context/AuthContext';
import {
  ApplicationRoleType,
  RoleApplication,
  Gender
} from '../../types';
import {
  BD_DIVISIONS,
  getDistrictsList,
  getUpazilasList,
  getUnionsList
} from '../../lib/bd-locations';
import {
  findBDDivisionByIdOrName,
  findBDDistrictByIdOrName,
  findBDUpazilaByIdOrName
} from '../../lib/adminTerritory';
import { getZoneById, tryResolveZoneFromUpazila } from '../../services/DeliveryZoneService';
import { APPLICATION_ROLE_CONFIGS, normalizeApplicationRoleType } from '../../lib/rbac';
import {
  X,
  ShieldCheck,
  Building2,
  Truck,
  CheckCircle2,
  AlertCircle,
  Clock,
  Search,
  User,
  MapPin,
  Briefcase,
  GraduationCap,
  CheckCircle,
  XCircle,
  Copy,
  ArrowRight,
  Navigation,
  Key,
  Compass,
  Users,
  Calculator,
  Globe2,
  Lock
} from 'lucide-react';

interface ApplicationHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialRole?: ApplicationRoleType | 'tracker';
}

const ROLE_ORDER: ApplicationRoleType[] = [
  'delivery_rider',
  'divisional_admin',
  'district_admin',
  'upazila_admin',
  'delivery_admin',
  'hr',
  'accounting'
];

const ROLE_META: Record<
  ApplicationRoleType,
  {
    shortTabBn: string;
    shortTabEn: string;
    formTitleBn: string;
    formSubtitleBn: string;
    quotaBadgeBn: string;
    bgClass: string;
    buttonClass: string;
    borderClass: string;
    accentText: string;
  }
> = {
  delivery_rider: {
    shortTabBn: 'ডেলিভারি রাইডার',
    shortTabEn: 'Delivery Rider',
    formTitleBn: 'ডেলিভারি রাইডার আবেদন ফরম (Delivery Rider)',
    formSubtitleBn: 'সংশ্লিষ্ট বিভাগ, জেলা ও উপজেলায় আনলিমিটেড ডেলিভারি রাইডার আবেদন।',
    quotaBadgeBn: 'আনলিমিটেড আসন',
    bgClass: 'bg-emerald-600',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700',
    borderClass: 'border-emerald-200 dark:border-emerald-800/60',
    accentText: 'text-emerald-600 dark:text-emerald-400'
  },
  divisional_admin: {
    shortTabBn: 'বিভাগীয় অ্যাডমিন',
    shortTabEn: 'Divisional Admin',
    formTitleBn: 'বিভাগীয় অ্যাডমিন আবেদন ফরম (Divisional Admin)',
    formSubtitleBn: 'বিভাগ নির্বাচন বাধ্যতামূলক — অনুমোদনের পর AponDA- আইডি ও বিভাগীয় ড্যাশবোর্ড।',
    quotaBadgeBn: 'বিভাগীয় তদারকি',
    bgClass: 'bg-violet-600',
    buttonClass: 'bg-violet-600 hover:bg-violet-700',
    borderClass: 'border-violet-200 dark:border-violet-800/60',
    accentText: 'text-violet-600 dark:text-violet-400'
  },
  district_admin: {
    shortTabBn: 'জেলা অ্যাডমিন',
    shortTabEn: 'District Admin',
    formTitleBn: 'জেলা অ্যাডমিন আবেদন ফরম (District Admin)',
    formSubtitleBn: 'প্রতি জেলায় সর্বোচ্চ ১ জন অনুমোদিত জেলা অ্যাডমিন (AponDTA-)।',
    quotaBadgeBn: '১ জেলা = ১ অ্যাডমিন',
    bgClass: 'bg-indigo-600',
    buttonClass: 'bg-indigo-600 hover:bg-indigo-700',
    borderClass: 'border-indigo-200 dark:border-indigo-800/60',
    accentText: 'text-indigo-600 dark:text-indigo-400'
  },
  upazila_admin: {
    shortTabBn: 'উপজেলা অ্যাডমিন',
    shortTabEn: 'Upazila Admin',
    formTitleBn: 'উপজেলা অ্যাডমিন / অপারেশনাল অফিসার আবেদন ফরম',
    formSubtitleBn: 'প্রতি উপজেলায় সর্বোচ্চ ১ জন অপারেশনাল অফিসার (AponOO-)।',
    quotaBadgeBn: '১ উপজেলা = ১ অফিসার',
    bgClass: 'bg-teal-600',
    buttonClass: 'bg-teal-600 hover:bg-teal-700',
    borderClass: 'border-teal-200 dark:border-teal-800/60',
    accentText: 'text-teal-600 dark:text-teal-400'
  },
  delivery_admin: {
    shortTabBn: 'ডেলিভারি অ্যাডমিন',
    shortTabEn: 'Delivery Admin',
    formTitleBn: 'ডেলিভারি অ্যাডমিন আবেদন ফরম (Delivery Zone Admin)',
    formSubtitleBn:
      'নির্ধারিত ডেলিভারি জোনে (১ জোন = ১ জন) শুধুমাত্র ডেলিভারি-সংক্রান্ত কার্যক্রম পরিচালনার জন্য অনুমোদিত পদ (AponOO-)।',
    quotaBadgeBn: '১ জোন = ১ ডেলিভারি অ্যাডমিন',
    bgClass: 'bg-cyan-600',
    buttonClass: 'bg-cyan-600 hover:bg-cyan-700',
    borderClass: 'border-cyan-200 dark:border-cyan-800/60',
    accentText: 'text-cyan-600 dark:text-cyan-400'
  },
  hr: {
    shortTabBn: 'HR অফিসার',
    shortTabEn: 'HR Officer',
    formTitleBn: 'হিউম্যান রিসোর্সেস (HR) অফিসার আবেদন ফরম',
    formSubtitleBn: 'কর্মী ব্যবস্থাপনা, টিম ডিরেক্টরি ও HR অপারেশনস বিভাগ (AponHR-)।',
    quotaBadgeBn: 'HR বিভাগ',
    bgClass: 'bg-pink-600',
    buttonClass: 'bg-pink-600 hover:bg-pink-700',
    borderClass: 'border-pink-200 dark:border-pink-800/60',
    accentText: 'text-pink-600 dark:text-pink-400'
  },
  accounting: {
    shortTabBn: 'অ্যাকাউন্টিং',
    shortTabEn: 'Accounting',
    formTitleBn: 'অ্যাকাউন্টিং ও ফিন্যান্স অফিসার আবেদন ফরম',
    formSubtitleBn: 'আর্থিক হিসাব, লেজার, ভ্যাট/ট্যাক্স ও সেটেলমেন্ট বিভাগ (AponAO-)।',
    quotaBadgeBn: 'ফিন্যান্স বিভাগ',
    bgClass: 'bg-amber-600',
    buttonClass: 'bg-amber-600 hover:bg-amber-700',
    borderClass: 'border-amber-200 dark:border-amber-800/60',
    accentText: 'text-amber-600 dark:text-amber-400'
  }
};

function renderRoleIcon(role: ApplicationRoleType, className = 'w-5 h-5') {
  switch (role) {
    case 'divisional_admin':
      return <Globe2 className={className} />;
    case 'district_admin':
      return <Building2 className={className} />;
    case 'upazila_admin':
      return <Briefcase className={className} />;
    case 'delivery_admin':
      return <Compass className={className} />;
    case 'hr':
      return <Users className={className} />;
    case 'accounting':
      return <Calculator className={className} />;
    case 'delivery_rider':
    default:
      return <Truck className={className} />;
  }
}

export const ApplicationHubModal: React.FC<ApplicationHubModalProps> = ({
  isOpen,
  onClose,
  initialRole
}) => {
  const { language } = useLanguage();
  const { currentUser } = useAuth();
  const {
    submitRoleApplication,
    checkDivisionalAdminVacancy,
    checkDistrictAdminVacancy,
    checkUpazilaOfficerVacancy,
    checkDeliveryAdminVacancy,
    getDeliveryMenCountForArea,
    trackApplicationPublic,
    requestCredentialSetup,
    completePasswordSetup
  } = useRoleApplications();

  const [activeTab, setActiveTab] = useState<'roles' | ApplicationRoleType | 'tracker'>(
    initialRole ? (initialRole === 'tracker' ? 'tracker' : normalizeApplicationRoleType(initialRole)) : 'roles'
  );

  useEffect(() => {
    if (initialRole) {
      setActiveTab(initialRole === 'tracker' ? 'tracker' : normalizeApplicationRoleType(initialRole));
    } else {
      setActiveTab('roles');
    }
    setSubmittedApp(null);
    setSubmitError(null);
  }, [initialRole, isOpen]);

  // Personal & Contact Form State
  const [fullName, setFullName] = useState(currentUser?.fullName || '');
  const [mobileNumber, setMobileNumber] = useState(currentUser?.mobileNumber || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [nationalId, setNationalId] = useState(currentUser?.nationalId || '');
  const [dateOfBirth, setDateOfBirth] = useState(currentUser?.dateOfBirth || '');
  const [gender, setGender] = useState<Gender>(currentUser?.gender || 'male');

  // Location Hierarchy
  const [division, setDivision] = useState(currentUser?.mandatoryAddress?.division || 'ঢাকা');
  const [district, setDistrict] = useState(currentUser?.mandatoryAddress?.district || 'ঢাকা');
  const [upazila, setUpazila] = useState(currentUser?.mandatoryAddress?.upazila || '');
  const [unionName, setUnionName] = useState(currentUser?.mandatoryAddress?.unionName || '');
  const [villagePara] = useState(currentUser?.mandatoryAddress?.area || '');
  const [fullAddress, setFullAddress] = useState(currentUser?.mandatoryAddress?.fullServiceAddress || '');

  // Qualifications & Experience
  const [educationalQualification, setEducationalQualification] = useState('');
  const [experienceYears, setExperienceYears] = useState('1-3 Years');
  const [previousExperience, setPreviousExperience] = useState('');
  const [statementOfPurpose, setStatementOfPurpose] = useState('');
  const [relevantSkillOrSoftware, setRelevantSkillOrSoftware] = useState('');

  // Delivery Rider Specific
  const [vehicleType, setVehicleType] = useState<
    'Motorcycle' | 'Bicycle' | 'Electric Scooter' | 'Van/Easybike' | 'Foot/Walking' | 'Other'
  >('Motorcycle');
  const [vehicleRegNumber, setVehicleRegNumber] = useState('');
  const [drivingLicenseNumber, setDrivingLicenseNumber] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [emergencyContactRelation, setEmergencyContactRelation] = useState('Father / Guardian');

  // Tracking & Credential Setup State
  const [trackingQuery, setTrackingQuery] = useState('');
  const [searchedApplication, setSearchedApplication] = useState<PublicApplicationTrackingView | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);

  // One-Time Secure Password Setup State
  const [setupMobile, setSetupMobile] = useState('');
  const [setupOtp, setSetupOtp] = useState('1234');
  const [setupToken, setSetupToken] = useState<string | null>(null);
  const [setupNewPassword, setSetupNewPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [setupLoading, setSetupLoading] = useState(false);
  const [setupFeedback, setSetupFeedback] = useState<{ success: boolean; text: string } | null>(null);

  // Submission Status
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedApp, setSubmittedApp] = useState<RoleApplication | null>(null);
  const [copiedTracking, setCopiedTracking] = useState(false);

  const availableDistricts = getDistrictsList(division);
  const availableUpazilas = getUpazilasList(division, district);
  const availableUnions = getUnionsList(division, district, upazila);

  const handleDivisionChange = (newDiv: string) => {
    setDivision(newDiv);
    const distList = getDistrictsList(newDiv);
    if (distList.length > 0) {
      setDistrict(distList[0].nameBn);
      const upzList = getUpazilasList(newDiv, distList[0].nameBn);
      setUpazila(upzList.length > 0 ? upzList[0].nameBn : '');
    } else {
      setDistrict('');
      setUpazila('');
    }
    setUnionName('');
  };

  const handleDistrictChange = (newDist: string) => {
    setDistrict(newDist);
    const upzList = getUpazilasList(division, newDist);
    setUpazila(upzList.length > 0 ? upzList[0].nameBn : '');
    setUnionName('');
  };

  // Real-time Vacancy Checks
  const divisionalVacancy = checkDivisionalAdminVacancy(division);
  const districtAdminVacancy = checkDistrictAdminVacancy(district);
  const upazilaOfficerVacancy = checkUpazilaOfficerVacancy(district, upazila);
  const deliveryAdminVacancy = checkDeliveryAdminVacancy(district, upazila);
  const deliveryMenStats = getDeliveryMenCountForArea(district, upazila);

  const isRoleTab = activeTab !== 'roles' && activeTab !== 'tracker';
  const activeRoleConfig = isRoleTab ? APPLICATION_ROLE_CONFIGS[activeTab] : null;

  const isQuotaBlocked =
    (activeTab === 'district_admin' && !districtAdminVacancy.isVacant) ||
    (activeTab === 'upazila_admin' && !upazilaOfficerVacancy.isVacant) ||
    (activeTab === 'delivery_admin' && !deliveryAdminVacancy.isVacant);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRoleTab || !activeRoleConfig) return;
    setSubmitError(null);

    const roleType = activeTab;
    const cleanName = fullName.trim();
    const cleanMobile = mobileNumber.trim();
    const cleanNid = nationalId.trim();

    if (!cleanName) {
      setSubmitError('অনুগ্রহ করে আপনার পুরো নাম প্রদান করুন।');
      return;
    }
    if (!cleanMobile || cleanMobile.replace(/\D/g, '').length < 11) {
      setSubmitError('সঠিক ১১ ডিজিটের মোবাইল নম্বর প্রদান করুন (যেমন: 017XXXXXXXX)।');
      return;
    }
    if (!cleanNid || cleanNid.replace(/\D/g, '').length < 10) {
      setSubmitError('বৈধ জাতীয় পরিচয়পত্র (NID) নম্বর আবশ্যক (কমপক্ষে ১০ ডিজিট)।');
      return;
    }

    if (activeRoleConfig.requiresDivision && !division) {
      setSubmitError('বিভাগ নির্বাচন করা আবশ্যক।');
      return;
    }
    if (activeRoleConfig.requiresDistrict && !district) {
      setSubmitError('জেলা নির্বাচন করা আবশ্যক।');
      return;
    }
    if (activeRoleConfig.requiresUpazilaOrZone && !upazila) {
      setSubmitError(
        roleType === 'delivery_admin'
          ? 'ডেলিভারি অ্যাডমিন পদের জন্য ডেলিভারি জোন / উপজেলা নির্বাচন আবশ্যক।'
          : 'উপজেলা / ডেলিভারি এলাকা নির্বাচন করা আবশ্যক।'
      );
      return;
    }

    if (roleType === 'delivery_rider' && !emergencyContact.trim()) {
      setSubmitError('ডেলিভারি রাইডারের জন্য জরুরি যোগাযোগ নম্বর আবশ্যক।');
      return;
    }

    const useOptionalDivision =
      activeRoleConfig.requiresDivision || Boolean(division && division !== '__head_office__');
    const divRec = useOptionalDivision ? findBDDivisionByIdOrName(division) : undefined;
    const distRec =
      activeRoleConfig.requiresDistrict || (useOptionalDivision && district)
        ? findBDDistrictByIdOrName(district, divRec?.id)
        : undefined;
    const upzRec =
      activeRoleConfig.requiresUpazilaOrZone && upazila
        ? findBDUpazilaByIdOrName(upazila, distRec?.id)
        : undefined;
    const zoneRec = upzRec
      ? getZoneById(upzRec.id)
      : upazila
      ? tryResolveZoneFromUpazila(upazila, district, division)
      : undefined;

    try {
      setIsSubmitting(true);
      const res = await submitRoleApplication({
        roleType,
        approvedRole: activeRoleConfig.approvedRole,
        departmentCode: activeRoleConfig.departmentCode,
        appliedPosition: activeRoleConfig.labelEn,
        fullName: cleanName,
        mobileNumber: cleanMobile,
        email: email.trim() || undefined,
        nationalId: cleanNid,
        dateOfBirth: dateOfBirth || undefined,
        gender,
        divisionId: divRec?.id,
        division: divRec?.nameBn || (useOptionalDivision ? division : 'সদর দপ্তর / কেন্দ্রীয়'),
        districtId: distRec?.id,
        district:
          distRec?.nameBn ||
          (activeRoleConfig.requiresDistrict ? district : divRec?.nameBn || 'ঢাকা (Head Office)'),
        upazilaId: upzRec?.id,
        upazila: activeRoleConfig.requiresUpazilaOrZone ? upzRec?.nameBn || upazila : undefined,
        zoneId: activeRoleConfig.requiresUpazilaOrZone ? zoneRec?.zone_id || upzRec?.id : undefined,
        zoneName: activeRoleConfig.requiresUpazilaOrZone
          ? zoneRec
            ? `${zoneRec.zone_name_bn} (${zoneRec.zone_name})`
            : upzRec?.nameBn || upazila
          : undefined,
        unionName: roleType === 'delivery_rider' ? unionName || undefined : undefined,
        villagePara: villagePara || undefined,
        fullAddress:
          fullAddress.trim() ||
          [villagePara, upazila, distRec?.nameBn || district, divRec?.nameBn || division]
            .filter(Boolean)
            .join(', '),
        educationalQualification: educationalQualification.trim() || undefined,
        experienceYears,
        previousExperience: previousExperience.trim() || undefined,
        statementOfPurpose: statementOfPurpose.trim() || undefined,
        relevantSkillOrSoftware: relevantSkillOrSoftware.trim() || undefined,
        vehicleType: roleType === 'delivery_rider' ? vehicleType : undefined,
        vehicleRegNumber: roleType === 'delivery_rider' ? vehicleRegNumber.trim() || undefined : undefined,
        drivingLicenseNumber:
          roleType === 'delivery_rider' ? drivingLicenseNumber.trim() || undefined : undefined,
        emergencyContact: roleType === 'delivery_rider' ? emergencyContact.trim() || undefined : undefined,
        emergencyContactRelation:
          roleType === 'delivery_rider' ? emergencyContactRelation.trim() || undefined : undefined
      });

      if (!res.success) {
        setSubmitError(res.message);
        return;
      }

      setSubmittedApp(res.application || null);
    } catch (err: any) {
      setSubmitError(err?.message || 'আবেদন জমা দিতে সমস্যা হয়েছে।');
    } finally {
      setIsSubmitting(false);
    }
  };

  const executeTrackLookup = async (queryStr: string) => {
    const clean = queryStr.trim();
    if (!clean) return;
    setHasSearched(true);
    setIsTracking(true);
    setTrackError(null);
    setSetupToken(null);
    setSetupFeedback(null);

    const res = await trackApplicationPublic(clean);
    setIsTracking(false);
    if (!res.success || !res.data) {
      setSearchedApplication(null);
      setTrackError(res.message || 'কোনো আবেদন খুঁজে পাওয়া যায়নি।');
      return;
    }
    setSearchedApplication(res.data);
  };

  const handleTrackSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeTrackLookup(trackingQuery);
  };

  const handleRequestSetupToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchedApplication) return;
    setSetupLoading(true);
    setSetupFeedback(null);
    const res = await requestCredentialSetup({
      trackingNumber: searchedApplication.trackingNumber,
      applicationId: searchedApplication.applicationId,
      mobileNumber: setupMobile,
      otp: setupOtp
    });
    setSetupLoading(false);
    if (!res.success || !res.setupToken) {
      setSetupFeedback({ success: false, text: res.message });
      return;
    }
    setSetupToken(res.setupToken);
    setSetupFeedback({ success: true, text: res.message });
  };

  const handleCompletePasswordSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupToken) return;
    if (setupNewPassword !== setupConfirmPassword) {
      setSetupFeedback({ success: false, text: 'নতুন পাসওয়ার্ড ও নিশ্চিত পাসওয়ার্ড মেলেনি।' });
      return;
    }
    setSetupLoading(true);
    const res = await completePasswordSetup({
      setupToken,
      newPassword: setupNewPassword
    });
    setSetupLoading(false);
    setSetupFeedback({ success: res.success, text: res.message });
    if (res.success) {
      setSetupToken(null);
      setSetupNewPassword('');
      setSetupConfirmPassword('');
      if (searchedApplication) {
        await executeTrackLookup(searchedApplication.trackingNumber);
      }
    }
  };

  const copyTrackingToClipboard = (trackNo: string) => {
    navigator.clipboard.writeText(trackNo);
    setCopiedTracking(true);
    setTimeout(() => setCopiedTracking(false), 2500);
  };

  if (!isOpen) return null;

  const normStatus = (st?: string) => String(st || '').trim().toLowerCase().replace(/\s+/g, '_');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-4xl bg-white dark:bg-neutral-900 rounded-3xl shadow-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Banner */}
        <div className="relative bg-gradient-to-r from-emerald-800 via-teal-700 to-neutral-900 p-5 sm:p-6 text-white overflow-hidden shrink-0">
          <div className="absolute right-0 top-0 translate-x-6 -translate-y-6 w-48 h-48 bg-white/10 rounded-full blur-3xl pointer-events-none" />

          <div className="flex items-center justify-between relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 text-white shadow-xs">
                <ShieldCheck className="w-6 h-6 text-emerald-300" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-400/20 text-emerald-200 border border-emerald-300/30 px-2 py-0.5 rounded-md">
                    Apon Bazar 7-ROLE PORTAL
                  </span>
                  <span className="text-[10px] bg-amber-400/20 text-amber-300 border border-amber-300/30 px-2 py-0.5 rounded-md font-bold">
                    Super Admin Verified
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-black tracking-tight mt-1">
                  {language === 'bn' ? 'Apon Bazar অ্যাপ্লিকেশন সিস্টেম' : 'Apon Bazar Application Portal'}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-white/80 hover:text-white hover:bg-white/20 rounded-xl transition-all cursor-pointer"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Sub-Navigation Bar for Overview + All 7 Roles + Tracker */}
          <div className="flex items-center gap-1.5 mt-4 overflow-x-auto pb-1 text-xs no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setActiveTab('roles');
                setSubmittedApp(null);
                setSubmitError(null);
              }}
              className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer ${
                activeTab === 'roles'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              {language === 'bn' ? 'সকল পদ (৭টি)' : 'All 7 Roles'}
            </button>

            {ROLE_ORDER.map((rKey, index) => (
              <button
                key={rKey}
                type="button"
                onClick={() => {
                  setActiveTab(rKey);
                  setSubmittedApp(null);
                  setSubmitError(null);
                }}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer whitespace-nowrap ${
                  activeTab === rKey
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {index + 1}. {language === 'bn' ? ROLE_META[rKey].shortTabBn : ROLE_META[rKey].shortTabEn}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                setActiveTab('tracker');
                setSubmittedApp(null);
                setSubmitError(null);
              }}
              className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1 ${
                activeTab === 'tracker'
                  ? 'bg-amber-400 text-neutral-900 shadow-xs'
                  : 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/30'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'ট্র্যাক ও পাসওয়ার্ড সেটআপ' : 'Track & Setup'}</span>
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* VIEW 1: ALL 7 ROLES OVERVIEW */}
          {activeTab === 'roles' && (
            <div className="space-y-6 animate-in fade-in">
              <div className="text-center max-w-xl mx-auto space-y-1">
                <h4 className="text-base sm:text-lg font-black text-neutral-900 dark:text-white">
                  {language === 'bn' ? 'অনুমোদিত ৭টি দায়িত্বপ্রাপ্ত পদের তালিকা' : 'Select Your Desired Position'}
                </h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {language === 'bn'
                    ? 'প্রতিটি আবেদন প্রথমে Pending হিসেবে জমা হয় এবং সুপার অ্যাডমিন অনুমোদনের পর নির্ধারিত রোল ও ইউনিক আইডি সক্রিয় হয়।'
                    : 'Every application starts in Pending status and activates upon Super Admin approval.'}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700/80 text-xs">
                <div className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5 mb-1.5">
                  <Navigation className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{language === 'bn' ? 'এলাকা ও ডিপার্টমেন্ট কাঠামো:' : 'Territory & Department Governance:'}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                  <div className="p-2 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <strong>বিভাগীয় অ্যাডমিন:</strong> বিভাগ নির্বাচন আবশ্যক (AponDA-)
                  </div>
                  <div className="p-2 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <strong>জেলা/উপজেলা:</strong> ১ জেলা=১ অ্যাডমিন, ১ উপজেলা=১ অফিসার
                  </div>
                  <div className="p-2 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <strong>ডেলিভারি অ্যাডমিন:</strong> ১ ডেলিভারি জোন = ১ জন (ডেলিভারি স্কোপ)
                  </div>
                  <div className="p-2 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <strong>HR / Accounting:</strong> নিজ নিজ বিভাগীয় অনুমতি (AponHR- / AponAO-)
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {ROLE_ORDER.map((rKey, idx) => {
                  const meta = ROLE_META[rKey];
                  const cfg = APPLICATION_ROLE_CONFIGS[rKey];
                  return (
                    <div
                      key={rKey}
                      className={`p-4 rounded-3xl border-2 ${meta.borderClass} bg-white dark:bg-neutral-900 flex flex-col justify-between space-y-4 shadow-xs`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={`w-10 h-10 rounded-2xl ${meta.bgClass} text-white flex items-center justify-center shadow-sm`}
                          >
                            {renderRoleIcon(rKey, 'w-5 h-5')}
                          </div>
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
                            {meta.quotaBadgeBn}
                          </span>
                        </div>
                        <div>
                          <h5 className="font-black text-sm text-neutral-900 dark:text-white">
                            {idx + 1}. {cfg.labelBn}
                          </h5>
                          <span className={`text-[11px] font-bold block ${meta.accentText}`}>
                            {cfg.labelEn} &bull; {cfg.prefix}
                          </span>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
                            {meta.formSubtitleBn}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab(rKey);
                          setSubmittedApp(null);
                        }}
                        className={`w-full py-2 px-3 ${meta.buttonClass} text-white rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer`}
                      >
                        <span>আবেদন করুন</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* VIEW 2: SUBMISSION CONFIRMATION SCREEN */}
          {submittedApp && (
            <div className="p-6 rounded-3xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 text-center space-y-4 animate-in zoom-in-95">
              <div className="w-16 h-16 rounded-3xl bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-lg">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 px-2.5 py-1 rounded-md border border-emerald-300">
                  আবেদন সফলভাবে গৃহীত হয়েছে (Pending)
                </span>
                <h4 className="text-lg font-black text-emerald-900 dark:text-emerald-100 mt-2">
                  ধন্যবাদ, {submittedApp.fullName}!
                </h4>
                <p className="text-xs text-emerald-700 dark:text-emerald-300 max-w-md mx-auto">
                  আপনার{' '}
                  <strong>
                    {APPLICATION_ROLE_CONFIGS[normalizeApplicationRoleType(submittedApp.roleType)].labelBn}
                  </strong>{' '}
                  পদের আবেদনটি সুপার অ্যাডমিনের অনুমোদনের জন্য জমা হয়েছে। অনুমোদনের পর ট্র্যাকিং আইডি দিয়ে পাসওয়ার্ড সেটআপ করতে পারবেন।
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-emerald-300 dark:border-emerald-700 max-w-sm mx-auto shadow-xs flex items-center justify-between">
                <div className="text-left">
                  <span className="text-[10px] text-neutral-400 uppercase font-bold block">
                    আপনার ট্র্যাকিং আইডি
                  </span>
                  <span className="font-mono font-black text-base text-neutral-900 dark:text-white">
                    {submittedApp.trackingNumber}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copyTrackingToClipboard(submittedApp.trackingNumber)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedTracking ? 'কপি হয়েছে!' : 'কপি করুন'}</span>
                </button>
              </div>

              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const tn = submittedApp.trackingNumber;
                    setTrackingQuery(tn);
                    setActiveTab('tracker');
                    setSubmittedApp(null);
                    void executeTrackLookup(tn);
                  }}
                  className="px-4 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 rounded-xl text-xs font-bold cursor-pointer"
                >
                  স্ট্যাটাস দেখুন
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-xl text-xs font-bold cursor-pointer"
                >
                  বন্ধ করুন
                </button>
              </div>
            </div>
          )}

          {/* VIEW 3: DYNAMIC ROLE APPLICATION FORM FOR ALL 7 ROLES */}
          {isRoleTab && activeRoleConfig && !submittedApp && (
            <form onSubmit={handleSubmit} className="space-y-5 animate-in fade-in">
              <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3 gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0 ${ROLE_META[activeTab].bgClass}`}
                  >
                    {renderRoleIcon(activeTab)}
                  </div>
                  <div>
                    <h4 className="font-black text-sm sm:text-base text-neutral-900 dark:text-white">
                      {ROLE_META[activeTab].formTitleBn}
                    </h4>
                    <p className="text-[11px] text-neutral-500">{ROLE_META[activeTab].formSubtitleBn}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('roles')}
                  className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white underline cursor-pointer shrink-0"
                >
                  পদ পরিবর্তন করুন
                </button>
              </div>

              {/* LIVE VACANCY / SCOPE BANNER */}
              {activeTab === 'divisional_admin' && (
                <div className="p-3.5 rounded-2xl border bg-violet-50 dark:bg-violet-950/30 border-violet-200 dark:border-violet-800 text-xs flex items-start gap-3 text-violet-900 dark:text-violet-200">
                  <CheckCircle2 className="w-5 h-5 text-violet-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-black block">বিভাগীয় অ্যাডমিন স্কোপ ({division})</span>
                    <p className="text-[11px] opacity-90">{divisionalVacancy.message}</p>
                  </div>
                </div>
              )}

              {activeTab === 'district_admin' && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs flex items-start gap-3 ${
                    districtAdminVacancy.isVacant
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  {districtAdminVacancy.isVacant ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <span className="font-black text-xs block">
                      {districtAdminVacancy.isVacant ? 'আসন খালি রয়েছে (Seat Vacant)' : 'আসন পূর্ণ (Seat Occupied)'}
                    </span>
                    <p className="text-[11px] leading-relaxed opacity-90">{districtAdminVacancy.message}</p>
                  </div>
                </div>
              )}

              {activeTab === 'upazila_admin' && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs flex items-start gap-3 ${
                    upazilaOfficerVacancy.isVacant
                      ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  {upazilaOfficerVacancy.isVacant ? (
                    <CheckCircle2 className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <span className="font-black text-xs block">
                      {upazilaOfficerVacancy.isVacant
                        ? 'উপজেলা আসন খালি রয়েছে (Seat Vacant)'
                        : 'উপজেলা আসন পূর্ণ (Seat Occupied)'}
                    </span>
                    <p className="text-[11px] leading-relaxed opacity-90">{upazilaOfficerVacancy.message}</p>
                  </div>
                </div>
              )}

              {activeTab === 'delivery_admin' && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs flex items-start gap-3 ${
                    deliveryAdminVacancy.isVacant
                      ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-300 dark:border-cyan-700 text-cyan-900 dark:text-cyan-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  {deliveryAdminVacancy.isVacant ? (
                    <CheckCircle2 className="w-5 h-5 text-cyan-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <span className="font-black text-xs block">
                      {deliveryAdminVacancy.isVacant
                        ? 'ডেলিভারি জোন আসন খালি রয়েছে (Zone Vacant)'
                        : 'ডেলিভারি জোন আসন পূর্ণ (Zone Occupied)'}
                    </span>
                    <p className="text-[11px] leading-relaxed opacity-90">{deliveryAdminVacancy.message}</p>
                    <p className="text-[10px] font-bold opacity-80">
                      নোট: ডেলিভারি অ্যাডমিন পদটি upazila_admin রোলের অধীনে শুধুমাত্র নির্ধারিত ডেলিভারি জোন পরিচালনা করবে।
                    </p>
                  </div>
                </div>
              )}

              {activeTab === 'delivery_rider' && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{district} জেলায় আনলিমিটেড ডেলিভারি রাইডার যুক্ত হতে পারেন।</span>
                  </div>
                  <span className="text-[10px] font-bold bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100 px-2 py-0.5 rounded-md tabular-nums shrink-0">
                    সক্রিয় রাইডার: {deliveryMenStats.activeCount} জন
                  </span>
                </div>
              )}

              {(activeTab === 'hr' || activeTab === 'accounting') && (
                <div className="p-3.5 rounded-2xl bg-neutral-100 dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700 text-xs flex items-start gap-2.5 text-neutral-800 dark:text-neutral-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">
                      {activeTab === 'hr'
                        ? 'HR বিভাগ (hr_officer) — অনুমোদনের পর AponHR- আইডি বরাদ্দ হবে'
                        : 'অ্যাকাউন্টিং বিভাগ (account_officer) — অনুমোদনের পর AponAO- আইডি বরাদ্দ হবে'}
                    </span>
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      সুপার অ্যাডমিন চূড়ান্ত অনুমোদনের পর আপনার নিজ নিজ ডিপার্টমেন্ট পারমিশন স্বয়ংক্রিয়ভাবে সক্রিয় হবে।
                    </span>
                  </div>
                </div>
              )}

              {/* SECTION 1: Personal & Contact Information */}
              <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-800 space-y-3">
                <h5 className="font-bold text-xs text-neutral-900 dark:text-white flex items-center gap-2">
                  <User className="w-4 h-4 text-emerald-600" />
                  <span>১. ব্যক্তিগত ও যোগাযোগ তথ্য (Personal Details)</span>
                </h5>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                      পুরো নাম (Full Name) *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="আপনার পূর্ণ নাম"
                      className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                      মোবাইল নম্বর (Mobile Number) *
                    </label>
                    <input
                      type="tel"
                      required
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                      জাতীয় পরিচয়পত্র নম্বর (NID Number) *
                    </label>
                    <input
                      type="text"
                      required
                      value={nationalId}
                      onChange={(e) => setNationalId(e.target.value)}
                      placeholder="10, 13 বা 17 ডিজিটের NID"
                      className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                      ইমেইল ঠিকানা (Email - Optional)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="example@gmail.com"
                      className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                      জন্ম তারিখ (Date of Birth)
                    </label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                      লিঙ্গ (Gender)
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as Gender)}
                      className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                    >
                      <option value="male">পুরুষ (Male)</option>
                      <option value="female">মহিলা (Female)</option>
                      <option value="other">অন্যান্য (Other)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* SECTION 2: Territory / Work Location Assignment */}
              <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-800 space-y-3">
                <h5 className="font-bold text-xs text-neutral-900 dark:text-white flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  <span>
                    ২. দায়িত্বের এলাকা ও ঠিকানা (
                    {activeTab === 'divisional_admin'
                      ? 'Division Required'
                      : activeTab === 'district_admin'
                      ? 'Division + District Required'
                      : activeTab === 'delivery_admin'
                      ? 'Delivery Zone (Division + District + Zone) Required'
                      : activeTab === 'upazila_admin' || activeTab === 'delivery_rider'
                      ? 'Division + District + Upazila Required'
                      : 'Office Location (Optional)'}
                    )
                  </span>
                </h5>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                      বিভাগ (Division) {activeRoleConfig.requiresDivision ? '*' : '(Optional)'}
                    </label>
                    <select
                      value={division}
                      onChange={(e) => handleDivisionChange(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                    >
                      {!activeRoleConfig.requiresDivision && (
                        <option value="__head_office__">সদর দপ্তর / কেন্দ্রীয় অফিস</option>
                      )}
                      {BD_DIVISIONS.map((d) => (
                        <option key={d.nameBn} value={d.nameBn}>
                          {d.nameBn} ({d.nameEn})
                        </option>
                      ))}
                    </select>
                  </div>

                  {(activeRoleConfig.requiresDistrict ||
                    (division !== '__head_office__' && activeTab !== 'divisional_admin')) && (
                    <div>
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        জেলা (District) {activeRoleConfig.requiresDistrict ? '*' : '(Optional)'}
                      </label>
                      <select
                        value={district}
                        onChange={(e) => handleDistrictChange(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer font-bold text-neutral-900 dark:text-white"
                      >
                        {availableDistricts.map((dist) => (
                          <option key={dist.nameBn} value={dist.nameBn}>
                            {dist.nameBn} ({dist.nameEn})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {activeRoleConfig.requiresUpazilaOrZone && (
                    <div>
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        {activeTab === 'delivery_admin'
                          ? 'ডেলিভারি জোন / উপজেলা (Delivery Zone) *'
                          : 'উপজেলা (Upazila) *'}
                      </label>
                      <select
                        required
                        value={upazila}
                        onChange={(e) => setUpazila(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer font-bold text-neutral-900 dark:text-white"
                      >
                        <option value="">
                          {activeTab === 'delivery_admin' ? 'ডেলিভারি জোন নির্বাচন করুন' : 'উপজেলা নির্বাচন করুন'}
                        </option>
                        {availableUpazilas.map((upz) => (
                          <option key={upz.nameBn} value={upz.nameBn}>
                            {upz.nameBn} ({upz.nameEn})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {activeTab === 'delivery_rider' && (
                    <div>
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        ইউনিয়ন / এলাকা (Union / Area)
                      </label>
                      <select
                        value={unionName}
                        onChange={(e) => setUnionName(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                      >
                        <option value="">ইউনিয়ন নির্বাচন করুন (Optional)</option>
                        {availableUnions.map((u) => (
                          <option key={u.nameBn} value={u.nameBn}>
                            {u.nameBn}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                      বিস্তারিত ঠিকানা / অফিস লোকেশন (Full Address)
                    </label>
                    <input
                      type="text"
                      value={fullAddress}
                      onChange={(e) => setFullAddress(e.target.value)}
                      placeholder="রোড নং, বাড়ি নং, বাজার বা ল্যান্ডমার্ক"
                      className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 3: Role Specific Details */}
              {activeTab === 'delivery_rider' ? (
                <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-800 space-y-3">
                  <h5 className="font-bold text-xs text-neutral-900 dark:text-white flex items-center gap-2">
                    <Truck className="w-4 h-4 text-emerald-600" />
                    <span>৩. বাহন ও জরুরি যোগাযোগ (Vehicle & Emergency)</span>
                  </h5>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        বাহনের ধরন (Vehicle Type) *
                      </label>
                      <select
                        value={vehicleType}
                        onChange={(e: any) => setVehicleType(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                      >
                        <option value="Motorcycle">মোটরসাইকেল (Motorcycle)</option>
                        <option value="Bicycle">সাইকেল (Bicycle)</option>
                        <option value="Electric Scooter">ইলেকট্রিক স্কুটার (E-Bike)</option>
                        <option value="Van/Easybike">ভ্যান / ইজিবাইক</option>
                        <option value="Foot/Walking">হেঁটে ডেলিভারি (Walking)</option>
                        <option value="Other">অন্যান্য</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        গাড়ির রেজিস্ট্রেশন নং (Optional)
                      </label>
                      <input
                        type="text"
                        value={vehicleRegNumber}
                        onChange={(e) => setVehicleRegNumber(e.target.value)}
                        placeholder="ঢাকা মেট্রো-হ-..."
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        ড্রাইভিং লাইসেন্স নং (Optional)
                      </label>
                      <input
                        type="text"
                        value={drivingLicenseNumber}
                        onChange={(e) => setDrivingLicenseNumber(e.target.value)}
                        placeholder="লাইসেন্স নম্বর"
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        জরুরি যোগাযোগের নম্বর (Emergency Contact) *
                      </label>
                      <input
                        type="tel"
                        required
                        value={emergencyContact}
                        onChange={(e) => setEmergencyContact(e.target.value)}
                        placeholder="অভিভাবকের মোবাইল নম্বর"
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        সম্পর্ক (Relation)
                      </label>
                      <input
                        type="text"
                        value={emergencyContactRelation}
                        onChange={(e) => setEmergencyContactRelation(e.target.value)}
                        placeholder="বাবা / ভাই / অভিভাবক"
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-800 space-y-3">
                  <h5 className="font-bold text-xs text-neutral-900 dark:text-white flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-emerald-600" />
                    <span>৩. শিক্ষাগত যোগ্যতা ও পেশাগত অভিজ্ঞতা (Qualifications & Experience)</span>
                  </h5>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        সর্বোচ্চ শিক্ষাগত যোগ্যতা (Education Qualification)
                      </label>
                      <input
                        type="text"
                        value={educationalQualification}
                        onChange={(e) => setEducationalQualification(e.target.value)}
                        placeholder={
                          activeTab === 'accounting'
                            ? 'উদাঃ BBA / MBA (Accounting / Finance) / CA-CC'
                            : activeTab === 'hr'
                            ? 'উদাঃ BBA / MBA (HRM) / PGDHRM'
                            : 'উদাঃ BBA / MBA / স্নাতক / মাস্টার্স'
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        কাজের অভিজ্ঞতা (Experience Years)
                      </label>
                      <select
                        value={experienceYears}
                        onChange={(e) => setExperienceYears(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                      >
                        <option value="Fresh / 0-1 Year">নতুন / ০-১ বছর</option>
                        <option value="1-3 Years">১-৩ বছর</option>
                        <option value="3-5 Years">৩-৫ বছর</option>
                        <option value="5+ Years">৫ বছরের অধিক</option>
                      </select>
                    </div>

                    {(activeTab === 'hr' || activeTab === 'accounting' || activeTab === 'delivery_admin') && (
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                          {activeTab === 'accounting'
                            ? 'অ্যাকাউন্টিং সফটওয়্যার ও দক্ষতা (Tally / QuickBooks / Excel / VAT)'
                            : activeTab === 'hr'
                            ? 'HR দক্ষতা ও সফটওয়্যার (Payroll / Recruitment / Compliance)'
                            : 'ডেলিভারি জোন পরিচালনা ও টিম ম্যানেজমেন্ট দক্ষতা'}
                        </label>
                        <input
                          type="text"
                          value={relevantSkillOrSoftware}
                          onChange={(e) => setRelevantSkillOrSoftware(e.target.value)}
                          placeholder={
                            activeTab === 'accounting'
                              ? 'উদাঃ Tally Prime, Excel, Ledger Reconciliation'
                              : activeTab === 'hr'
                              ? 'উদাঃ HRIS, Attendance, Onboarding'
                              : 'উদাঃ Zone Dispatch, Rider Roster Management'
                          }
                          className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                        />
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        পূর্ববর্তী অভিজ্ঞতা ও কাজের বিবরণ (Past Experience)
                      </label>
                      <textarea
                        rows={2}
                        value={previousExperience}
                        onChange={(e) => setPreviousExperience(e.target.value)}
                        placeholder="আপনার পূর্ববর্তী কাজের অভিজ্ঞতা ও দায়িত্ব সংক্রান্ত তথ্য..."
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                        আবেদনের উদ্দেশ্য ও প্রতিশ্রুতি (Statement of Purpose)
                      </label>
                      <textarea
                        rows={2}
                        value={statementOfPurpose}
                        onChange={(e) => setStatementOfPurpose(e.target.value)}
                        placeholder="আপনি কেন এই পদের জন্য যোগ্য?"
                        className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {submitError && (
                <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('roles')}
                  className="px-4 py-2.5 rounded-2xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold text-xs transition-colors cursor-pointer"
                >
                  ফিরে যান
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting || isQuotaBlocked}
                  className={`px-6 py-2.5 rounded-2xl font-black text-xs text-white transition-all shadow-md flex items-center gap-2 cursor-pointer ${
                    isQuotaBlocked
                      ? 'bg-neutral-400 dark:bg-neutral-700 cursor-not-allowed'
                      : ROLE_META[activeTab].buttonClass
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>জমা দেওয়া হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      <span>{activeRoleConfig.labelBn} আবেদন জমা দিন</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* VIEW 4: PUBLIC APPLICATION STATUS TRACKER & SECURE CREDENTIAL SETUP */}
          {activeTab === 'tracker' && (
            <div className="space-y-5 animate-in fade-in">
              <div className="text-center max-w-md mx-auto space-y-1">
                <h4 className="text-base font-black text-neutral-900 dark:text-white">
                  আবেদন স্ট্যাটাস ট্র্যাকার ও পাসওয়ার্ড সেটআপ
                </h4>
                <p className="text-xs text-neutral-500">
                  আপনার ট্র্যাকিং আইডি (উদাঃ APP-DTA-...) বা নিবন্ধিত মোবাইল নম্বর দিয়ে বর্তমান অবস্থা যাচাই করুন।
                </p>
              </div>

              <form onSubmit={handleTrackSearch} className="max-w-md mx-auto flex gap-2">
                <input
                  type="text"
                  required
                  value={trackingQuery}
                  onChange={(e) => setTrackingQuery(e.target.value)}
                  placeholder="ট্র্যাকিং আইডি অথবা মোবাইল নম্বর"
                  className="flex-1 px-4 py-2.5 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl text-xs font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={isTracking}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Search className="w-4 h-4" />
                  <span>{isTracking ? 'খুঁজছি...' : 'খুঁজুন'}</span>
                </button>
              </form>

              {hasSearched && searchedApplication && (() => {
                const st = normStatus(searchedApplication.status);
                return (
                  <div className="max-w-lg mx-auto p-5 rounded-3xl bg-white dark:bg-neutral-900 border-2 border-neutral-200 dark:border-neutral-800 shadow-lg space-y-4">
                    <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3 gap-2">
                      <div>
                        <span className="text-[10px] font-mono font-bold text-neutral-400 uppercase">
                          ট্র্যাকিং আইডি: {searchedApplication.trackingNumber}
                        </span>
                        <h5 className="font-black text-sm text-neutral-900 dark:text-white mt-0.5">
                          {searchedApplication.fullName}
                        </h5>
                      </div>

                      <span
                        className={`text-xs font-extrabold px-3 py-1 rounded-md uppercase tracking-tight flex items-center gap-1.5 ${
                          st === 'approved'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 border border-emerald-300'
                            : st === 'under_review'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200 border border-amber-300'
                            : st === 'rejected' || st === 'cancelled'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200 border border-rose-300'
                            : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200 border border-blue-300'
                        }`}
                      >
                        {st === 'approved' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                        {st === 'under_review' && <Clock className="w-3.5 h-3.5 text-amber-600" />}
                        {(st === 'rejected' || st === 'cancelled') && <XCircle className="w-3.5 h-3.5 text-rose-600" />}
                        {st === 'pending' && <Clock className="w-3.5 h-3.5 text-blue-600" />}
                        <span>
                          {st === 'approved'
                            ? 'অনুমোদিত (Approved)'
                            : st === 'under_review'
                            ? 'পর্যালোচনাধীন (Under Review)'
                            : st === 'rejected'
                            ? 'বাতিলকৃত (Rejected)'
                            : st === 'cancelled'
                            ? 'বাতিল (Cancelled)'
                            : 'অপেক্ষমাণ (Pending)'}
                        </span>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                      <div>
                        <span className="font-bold block text-neutral-800 dark:text-neutral-200">আবেদনকৃত পদ:</span>
                        <span>
                          {APPLICATION_ROLE_CONFIGS[normalizeApplicationRoleType(searchedApplication.roleType)].labelBn}{' '}
                          ({searchedApplication.appliedPosition})
                        </span>
                      </div>
                      <div>
                        <span className="font-bold block text-neutral-800 dark:text-neutral-200">এলাকা:</span>
                        <span>
                          {searchedApplication.upazila ? `${searchedApplication.upazila}, ` : ''}
                          {searchedApplication.district}, {searchedApplication.division}
                        </span>
                      </div>
                      <div>
                        <span className="font-bold block text-neutral-800 dark:text-neutral-200">অনুমোদিত RBAC রোল:</span>
                        <span className="font-mono">{searchedApplication.approvedRole}</span>
                      </div>
                      <div>
                        <span className="font-bold block text-neutral-800 dark:text-neutral-200">আবেদনের তারিখ:</span>
                        <span>{new Date(searchedApplication.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>

                    {st === 'approved' && (
                      <div className="space-y-3">
                        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                          <div className="font-black flex items-center gap-1.5">
                            <Key className="w-4 h-4 text-emerald-600" />
                            <span>অনুমোদিত রোল আইডি: {searchedApplication.assignedRoleUniqueId}</span>
                          </div>
                          <p className="text-[11px]">
                            আপনার অ্যাকাউন্টটি সক্রিয় করা হয়েছে। নিরাপত্তার স্বার্থে নিচে মোবাইল ও ওটিপি যাচাইয়ের মাধ্যমে আপনার নিজস্ব লগইন পাসওয়ার্ড সেট করুন।
                          </p>
                        </div>

                        {searchedApplication.passwordSetupRequired && !setupToken && (
                          <form
                            onSubmit={handleRequestSetupToken}
                            className="p-3.5 rounded-2xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 space-y-2.5 text-xs"
                          >
                            <div className="font-black text-neutral-900 dark:text-white flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5 text-indigo-600" />
                              <span>ধাপ ১: মোবাইল যাচাই করে পাসওয়ার্ড সেটআপ টোকেন নিন</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="tel"
                                required
                                value={setupMobile}
                                onChange={(e) => setSetupMobile(e.target.value)}
                                placeholder="নিবন্ধিত মোবাইল (01XXXXXXXXX)"
                                className="px-3 py-2 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 font-mono"
                              />
                              <input
                                type="text"
                                required
                                value={setupOtp}
                                onChange={(e) => setSetupOtp(e.target.value)}
                                placeholder="৪-ডিজিট ওটিপি (1234)"
                                className="px-3 py-2 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 font-mono"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={setupLoading}
                              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold cursor-pointer"
                            >
                              {setupLoading ? 'যাচাই হচ্ছে...' : 'ভেরিফিকেশন টোকেন অনুরোধ করুন'}
                            </button>
                          </form>
                        )}

                        {setupToken && (
                          <form
                            onSubmit={handleCompletePasswordSetup}
                            className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2.5 text-xs"
                          >
                            <div className="font-black text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                              <Key className="w-3.5 h-3.5 text-indigo-600" />
                              <span>ধাপ ২: আপনার নতুন পাসওয়ার্ড সেট করুন (কমপক্ষে ৮ অক্ষর + সংখ্যা)</span>
                            </div>
                            <input
                              type="password"
                              required
                              minLength={8}
                              value={setupNewPassword}
                              onChange={(e) => setSetupNewPassword(e.target.value)}
                              placeholder="নতুন পাসওয়ার্ড লিখুন"
                              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-neutral-900 border border-indigo-300 dark:border-indigo-700"
                            />
                            <input
                              type="password"
                              required
                              minLength={8}
                              value={setupConfirmPassword}
                              onChange={(e) => setSetupConfirmPassword(e.target.value)}
                              placeholder="পাসওয়ার্ড পুনরায় লিখুন"
                              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-neutral-900 border border-indigo-300 dark:border-indigo-700"
                            />
                            <button
                              type="submit"
                              disabled={setupLoading}
                              className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black cursor-pointer"
                            >
                              {setupLoading ? 'সংরক্ষণ হচ্ছে...' : 'পাসওয়ার্ড সংরক্ষণ ও সক্রিয় করুন'}
                            </button>
                          </form>
                        )}

                        {setupFeedback && (
                          <div
                            className={`p-2.5 rounded-xl text-[11px] font-bold ${
                              setupFeedback.success
                                ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                : 'bg-rose-100 text-rose-900 border border-rose-300'
                            }`}
                          >
                            {setupFeedback.text}
                          </div>
                        )}
                      </div>
                    )}

                    {st === 'rejected' && searchedApplication.rejectionReason && (
                      <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 space-y-0.5">
                        <span className="font-bold block">বাতিলের কারণ:</span>
                        <p className="text-[11px]">{searchedApplication.rejectionReason}</p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {hasSearched && !isTracking && !searchedApplication && (
                <div className="max-w-md mx-auto p-6 rounded-3xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-800 text-center space-y-2">
                  <AlertCircle className="w-8 h-8 text-neutral-400 mx-auto" />
                  <h6 className="font-bold text-xs text-neutral-900 dark:text-white">
                    {trackError || 'কোনো আবেদন খুঁজে পাওয়া যায়নি'}
                  </h6>
                  <p className="text-[11px] text-neutral-500">
                    অনুগ্রহ করে ট্র্যাকিং আইডি বা মোবাইল নম্বরটি সঠিক কিনা যাচাই করুন।
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

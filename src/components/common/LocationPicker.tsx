/**
 * Bangladesh Administrative Location & Service Address Selector Wrapper Component
 * Integrates official 10-level cascading address hierarchy
 * Project: ঘরের বাজার বিডি (Ghorer Bazar BD)
 */

import React, { useState, useEffect, useRef } from 'react';
import { BDAddressPicker, BDAddressFields, UserTypeCategory } from './BDAddressPicker';
import { buildFullServiceAddressString } from '../../lib/bd-locations';
import { ServiceAddress } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

interface LocationPickerProps {
  initialAddress?: Partial<ServiceAddress>;
  onSaveAddress: (
    address: Partial<ServiceAddress>
  ) => Promise<{ success?: boolean; message?: string } | void> | void;
  onAddressChange?: (address: Partial<ServiceAddress>, isValid: boolean) => void;
  title?: string;
  userType?: UserTypeCategory;
  syncTrigger?: string | number;
}

const toUserTypeCategory = (val?: string): UserTypeCategory => {
  if (val === 'vendor' || val === 'seller') return 'vendor';
  if (val === 'operations_partner' || val === 'upazila_admin') return 'operations_partner';
  if (val === 'delivery_rider') return 'delivery_rider';
  if (val === 'admin' || val === 'super_admin' || val === 'district_admin' || val === 'divisional_admin') return 'admin';
  return 'customer';
};

const buildAddressFields = (
  initialAddress: Partial<ServiceAddress> | undefined,
  userType: UserTypeCategory
): BDAddressFields => {
  const division = initialAddress?.division || 'ঢাকা';
  const district = initialAddress?.district || 'ঢাকা';
  const upazila = initialAddress?.upazila || (district === 'ঢাকা' ? 'ধানমন্ডি' : '');
  const isDefaultDhanmondi =
    division === 'ঢাকা' && district === 'ঢাকা' && upazila === 'ধানমন্ডি';
  const unionName =
    initialAddress?.unionName || (isDefaultDhanmondi ? 'ধানমন্ডি আ/এ' : '');
  const ward = initialAddress?.ward || 'ওয়ার্ড ০১';
  const area = initialAddress?.area ?? (userType === 'vendor' ? '' : 'সোবহানবাগ রোড');
  const marketName = initialAddress?.marketName || initialAddress?.marketBazar || '';
  const postalCode = initialAddress?.postalCode || (isDefaultDhanmondi ? '1209' : '');
  const computedFallback = buildFullServiceAddressString(
    area,
    marketName,
    ward,
    unionName,
    upazila,
    district,
    division,
    postalCode,
    undefined,
    undefined,
    initialAddress?.landmark || '',
    initialAddress?.postOffice || '',
    {
      userType,
      houseNo: initialAddress?.houseNo || '',
      roadNo: initialAddress?.roadNo || '',
      shopName: initialAddress?.shopName || '',
      shopNo: initialAddress?.shopNo || '',
      marketName,
      motorcycleModel: initialAddress?.motorcycleModel || '',
      vehicleRegNumber: initialAddress?.vehicleRegNumber || ''
    }
  );

  return {
    division,
    district,
    upazila,
    unionName,
    ward,
    userType: userType || toUserTypeCategory(initialAddress?.userType),
    houseNo: initialAddress?.houseNo || '',
    area,
    roadNo: initialAddress?.roadNo || '',
    landmark: initialAddress?.landmark || '',
    shopName: initialAddress?.shopName || '',
    shopNo: initialAddress?.shopNo || '',
    marketName,
    marketBazar: initialAddress?.marketBazar || initialAddress?.marketName || '',
    businessOfficeName: initialAddress?.businessOfficeName || '',
    shopOfficeName: initialAddress?.shopOfficeName || '',
    motorcycleModel: initialAddress?.motorcycleModel || '',
    vehicleRegNumber: initialAddress?.vehicleRegNumber || '',
    drivingLicenseNumber: initialAddress?.drivingLicenseNumber || '',
    postOffice: initialAddress?.postOffice || '',
    postalCode,
    fullServiceAddress:
      initialAddress?.fullServiceAddress !== undefined
        ? initialAddress.fullServiceAddress
        : computedFallback,
    latitude: initialAddress?.latitude || 23.7461,
    longitude: initialAddress?.longitude || 90.3742
  };
};

export const LocationPicker: React.FC<LocationPickerProps> = ({
  initialAddress,
  onSaveAddress,
  onAddressChange,
  title,
  userType = 'customer',
  syncTrigger
}) => {
  const { language, t } = useLanguage();
  const [addressData, setAddressData] = useState<BDAddressFields>(() =>
    buildAddressFields(initialAddress, userType)
  );
  const [pickerSyncKey, setPickerSyncKey] = useState(0);
  const didMountRef = useRef(false);
  const lastSyncTriggerRef = useRef(syncTrigger);
  const lastUserTypeRef = useRef(userType);
  const lastUpdatedAtRef = useRef(initialAddress?.updatedAt);
  const lastEmittedGeoRef = useRef<string>(
    `${initialAddress?.division || 'ঢাকা'}|${initialAddress?.district || 'ঢাকা'}|${initialAddress?.upazila || ''}`
  );
  const [isValid, setIsValid] = useState<boolean>(() =>
    Boolean(buildAddressFields(initialAddress, userType).fullServiceAddress?.trim())
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string>('');

  // Re-hydrate cascading address picker ONLY on explicit external syncTrigger,
  // userType switch, server updatedAt hydration, or external geo change —
  // never remount during local typing in fullServiceAddress or other fields.
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (!initialAddress) return;

    const triggerChanged = lastSyncTriggerRef.current !== syncTrigger;
    const userTypeChanged = lastUserTypeRef.current !== userType;
    const serverHydrated =
      Boolean(initialAddress.updatedAt) &&
      initialAddress.updatedAt !== lastUpdatedAtRef.current;

    const incomingGeo = `${initialAddress.division || 'ঢাকা'}|${initialAddress.district || 'ঢাকা'}|${initialAddress.upazila || ''}`;
    const externalGeoChanged = incomingGeo !== lastEmittedGeoRef.current;

    if (!triggerChanged && !userTypeChanged && !serverHydrated && !externalGeoChanged) {
      return;
    }

    lastSyncTriggerRef.current = syncTrigger;
    lastUserTypeRef.current = userType;
    lastUpdatedAtRef.current = initialAddress.updatedAt;
    lastEmittedGeoRef.current = incomingGeo;

    const next = buildAddressFields(initialAddress, userType);
    setAddressData(next);
    setPickerSyncKey((prev) => prev + 1);
  }, [
    syncTrigger,
    userType,
    initialAddress?.updatedAt,
    initialAddress?.division,
    initialAddress?.district,
    initialAddress?.upazila
  ]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!addressData.fullServiceAddress || !addressData.fullServiceAddress.trim()) {
      setSaveError(
        language === 'bn'
          ? 'পূর্ণাঙ্গ ডেলিভারি ও সার্ভিস ঠিকানা প্রদান করা আবশ্যক। (Full Service Address is required.)'
          : 'Full Service Address is required.'
      );
      return;
    }

    if (!isValid) {
      setSaveError(
        language === 'bn'
          ? 'অনুগ্রহ করে সকল বাধ্যতামূলক ঠিকানা তথ্য সঠিকভাবে পূরণ করুন।'
          : 'Please complete all required address fields.'
      );
      return;
    }

    setIsSaving(true);
    setSaveError('');
    setSavedSuccess(false);

    try {
      const result = await onSaveAddress({
        ...addressData,
        fullServiceAddress: addressData.fullServiceAddress.trim(),
        userType: userType || addressData.userType,
        isMandatoryServiceAddress: true
      });

      if (result && typeof result === 'object' && 'success' in result && result.success === false) {
        setSaveError(
          result.message ||
            (language === 'bn' ? 'ঠিকানা সংরক্ষণ করতে ব্যর্থ হয়েছে।' : 'Failed to save service address.')
        );
        return;
      }

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
    } catch (err) {
      console.error('LocationPicker save failed:', err);
      setSaveError(
        language === 'bn' ? 'ঠিকানা সংরক্ষণ করতে ব্যর্থ হয়েছে।' : 'Failed to save service address.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} noValidate className="space-y-4">
      <BDAddressPicker
        key={pickerSyncKey}
        initialAddress={addressData}
        userType={userType}
        onChange={(data, valid) => {
          lastEmittedGeoRef.current = `${data.division}|${data.district}|${data.upazila}`;
          setAddressData(data);
          setIsValid(valid);
          if (data.fullServiceAddress?.trim() && saveError) {
            setSaveError('');
          }
          onAddressChange?.(
            {
              ...data,
              userType: userType || data.userType,
              isMandatoryServiceAddress: true
            },
            valid
          );
        }}
        lang={language}
        title={title}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4 rounded-2xl">
        {saveError ? (
          <div role="alert" className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-xs">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{saveError}</span>
          </div>
        ) : savedSuccess ? (
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-black text-xs">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>
              {language === 'bn'
                ? 'সার্ভিস ঠিকানা সফলভাবে ডাটাবেজে সংরক্ষিত হয়েছে!'
                : 'Service address saved to database!'}
            </span>
          </div>
        ) : (
          <span className="text-neutral-500 dark:text-neutral-400 text-xs">
            *{' '}
            {language === 'bn'
              ? 'বাংলাদেশ সরকারের প্রশাসনিক কাঠামো অনুযায়ী সঠিক তথ্য সংরক্ষিত হবে'
              : 'Address saved per BD Administrative Hierarchy'}
          </span>
        )}

        <button
          type="submit"
          disabled={isSaving}
          className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-1.5 shrink-0"
        >
          {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{isSaving ? (language === 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : t('save')}</span>
        </button>
      </div>
    </form>
  );
};

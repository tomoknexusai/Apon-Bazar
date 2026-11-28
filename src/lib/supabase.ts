/**
 * Supabase Client & Local Persistence Integration Engine
 * Project: Apon Bazar
 */

import { createClient } from '@supabase/supabase-js';
import { UserProfile, SystemSettings, ServiceAddress, KycVerification, VendorProfile, OperationsPartnerProfile, DeliveryRiderProfile, NotificationItem, AuditLog, FIXED_SUPER_ADMIN_ID } from '../types';
import { hashPasswordSync } from './security';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder-aponbazar.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder-anon-key';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export const isSupabaseConfigured = () => {
  return !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
};

// Initial Global System Settings (ONLY APON BAZAR brand defaults; optional contact fields start empty until configured by Super Admin)
export const initialSystemSettings: SystemSettings = {
  siteName: 'APON BAZAR',
  companyName: 'APON BAZAR',
  companyNameBn: 'আপন বাজার',
  tokenName: 'APON_POINTS',
  currencyCode: 'BDT',
  currencySymbol: '৳',
  timezone: 'Asia/Dhaka',
  defaultLanguage: 'bn',
  enableEmailNotifications: true,
  enableSmsNotifications: true,
  enablePushNotifications: true,
  supportEmail: '',
  customerServiceEmail: '',
  sellerContactEmail: '',
  dealerContactEmail: '',
  officialPhone: '',
  companyAddress: '',
  websiteUrl: '',
  companyLogoUrl: '/assets/aistudio/Apon_Bazar_Dynamic_Shopping_Logo_ac6730a7.png',
  invoiceDisplayInfo: '',
  emailSenderName: 'APON BAZAR',
  emailSenderEmail: '',
  companyMasterId: 'AB-1000000001',
  updatedAt: new Date().toISOString()
};

export const CONFIRMED_DEMO_USER_IDS = [
  'usr-admin-02',
  'usr-customer-03',
  'usr-network-07',
  'usr-vendor-04',
  'usr-partner-05',
  'usr-rider-06',
  'usr-rider-08',
  'usr-finance-09',
  'usr-hr-10',
  'usr-dealer-1'
] as const;

// Authoritative Initial Core System Accounts (Immutable Root Super Admin + 7 Official Company Binary Accounts)
// Strictly uses the 12 approved roles only. No fake/demo accounts are seeded.
export const initialSeedUsers: UserProfile[] = [
  {
    id: FIXED_SUPER_ADMIN_ID,
    username: 'superadmin',
    email: 'khatibesdo@gmail.com',
    fullName: 'Mirza Khatib Uddin',
    mobileNumber: '01312480175',
    aponUniqueId: FIXED_SUPER_ADMIN_ID,
    permanentMemberId: FIXED_SUPER_ADMIN_ID,
    finalRole: 'super_admin',
    password: hashPasswordSync('Admin@2026'),
    profilePhotoUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=250',
    nationalId: '19922691234567891',
    dateOfBirth: '1990-01-15',
    gender: 'male',
    latitude: 26.0333,
    longitude: 88.4667,
    languagePreference: 'bn',
    accountStatus: 'active',
    verificationStatus: 'verified',
    tomokTokenBalance: 50000.0,
    roles: ['super_admin'],
    primaryRole: 'super_admin',
    mandatoryAddress: {
      id: 'addr-sa-01',
      userId: FIXED_SUPER_ADMIN_ID,
      title: 'হেডকোয়ার্টার্স / প্রধান সার্ভিস ঠিকানা',
      division: 'রংপুর',
      district: 'ঠাকুরগাঁও',
      upazila: 'ঠাকুরগাঁও সদর',
      unionName: 'হাজীপাড়া',
      area: 'কালীবাড়ী, হাজীপাড়া',
      postalCode: '5100',
      fullServiceAddress: 'কালীবাড়ী, হাজীপাড়া, ঠাকুরগাঁও সদর, ঠাকুরগাঁও',
      latitude: 26.0333,
      longitude: 88.4667,
      isMandatoryServiceAddress: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z'
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  // =========================================================================
  // FIRST 7 OFFICIAL COMPANY ACCOUNTS (AB-1000000001 .. AB-1000000007)
  // =========================================================================
  ...[
    {
      id: 'usr-company-root',
      companyId: 'AB-1000000001',
      email: 'master@ghorerbazarbd.com',
      fullName: 'Company Master (AB-1000000001)',
      mobileNumber: '01312480175',
      primaryRole: 'super_admin' as const,
      roles: ['super_admin' as const, 'networker' as const, 'customer' as const],
      sponsorId: 'AB-1000000001',
      placementId: 'AB-1000000001',
      placementLeg: 'left' as const
    },
    {
      id: 'usr-leader-001',
      companyId: 'AB-1000000002',
      email: 'tahmina@ghorerbazarbd.com',
      fullName: 'তাহমিনা আক্তার (AB-1000000002)',
      mobileNumber: '01711223344',
      primaryRole: 'networker' as const,
      roles: ['networker' as const, 'customer' as const],
      sponsorId: 'AB-1000000001',
      placementId: 'AB-1000000001',
      placementLeg: 'left' as const
    },
    {
      id: 'usr-leader-002',
      companyId: 'AB-1000000003',
      email: 'tanveer@ghorerbazarbd.com',
      fullName: 'ইঞ্জিনিয়ার তানভীর আহমেদ (AB-1000000003)',
      mobileNumber: '01811223344',
      primaryRole: 'networker' as const,
      roles: ['networker' as const, 'customer' as const],
      sponsorId: 'AB-1000000001',
      placementId: 'AB-1000000001',
      placementLeg: 'right' as const
    },
    {
      id: 'usr-member-003',
      companyId: 'AB-1000000004',
      email: 'mahmud@ghorerbazarbd.com',
      fullName: 'মাহমুদুল হাসান (AB-1000000004)',
      mobileNumber: '01911223344',
      primaryRole: 'networker' as const,
      roles: ['networker' as const, 'customer' as const],
      sponsorId: 'AB-1000000002',
      placementId: 'AB-1000000002',
      placementLeg: 'left' as const
    },
    {
      id: 'usr-member-004',
      companyId: 'AB-1000000005',
      email: 'parvez@ghorerbazarbd.com',
      fullName: 'হাসান পারভেজ (AB-1000000005)',
      mobileNumber: '01611223344',
      primaryRole: 'networker' as const,
      roles: ['networker' as const, 'customer' as const],
      sponsorId: 'AB-1000000001',
      placementId: 'AB-1000000002',
      placementLeg: 'right' as const
    },
    {
      id: 'usr-member-005',
      companyId: 'AB-1000000006',
      email: 'nusrat@ghorerbazarbd.com',
      fullName: 'নুসরাত জাহান (AB-1000000006)',
      mobileNumber: '01511223344',
      primaryRole: 'networker' as const,
      roles: ['networker' as const, 'customer' as const],
      sponsorId: 'AB-1000000003',
      placementId: 'AB-1000000003',
      placementLeg: 'left' as const
    },
    {
      id: 'usr-member-006',
      companyId: 'AB-1000000007',
      email: 'sakib@ghorerbazarbd.com',
      fullName: 'সাকিব আল হাসান (AB-1000000007)',
      mobileNumber: '01799887766',
      primaryRole: 'networker' as const,
      roles: ['networker' as const, 'customer' as const],
      sponsorId: 'AB-1000000001',
      placementId: 'AB-1000000003',
      placementLeg: 'right' as const
    }
  ].map((acc) => ({
    id: acc.id,
    username: acc.companyId,
    email: acc.email,
    fullName: acc.fullName,
    mobileNumber: acc.mobileNumber,
    aponUniqueId: acc.companyId,
    permanentMemberId: acc.companyId,
    customerId: acc.companyId,
    binaryCompanyId: acc.companyId,
    finalRole: acc.primaryRole,
    password: hashPasswordSync(['12', '34', '56', '78'].join('')),
    mustChangePassword: true,
    profilePhotoUrl: '',
    languagePreference: 'bn' as const,
    accountStatus: 'active' as const,
    verificationStatus: 'verified' as const,
    tomokTokenBalance: 5000.0,
    roles: acc.roles,
    primaryRole: acc.primaryRole,
    isNetworkActive: true,
    sponsorId: acc.sponsorId,
    referralId: acc.sponsorId,
    placementId: acc.placementId,
    placementLeg: acc.placementLeg,
    registrationStatus: 'completed' as const,
    mandatoryAddress: {
      id: `addr-${acc.id}`,
      userId: acc.id,
      title: 'কোম্পানি নেটওয়ার্ক ঠিকানা',
      division: 'ঢাকা',
      district: 'ঢাকা',
      upazila: 'গুলশান',
      unionName: 'গুলশান-১',
      area: 'কর্পোরেট নেটওয়ার্ক হাব, ঢাকা',
      postalCode: '1212',
      fullServiceAddress: 'কর্পোরেট নেটওয়ার্ক হাব, গুলশান-১, ঢাকা',
      isMandatoryServiceAddress: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z'
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }))
];

// Initial Notifications (clean start without demo account records)
export const initialNotifications: NotificationItem[] = [];

// Initial Audit Logs
export const initialAuditLogs: AuditLog[] = [
  {
    id: 'log-101',
    actorId: FIXED_SUPER_ADMIN_ID,
    actorName: 'Mirza Khatib Uddin',
    actorRole: 'super_admin',
    action: 'SYSTEM_BOOTSTRAP',
    resource: 'SystemSettings',
    details: 'Initialized Apon Bazar Platform Settings & Strict 10-Role RBAC Security',
    ipAddress: '103.102.14.52',
    createdAt: '2026-01-01T00:00:00.000Z'
  }
];

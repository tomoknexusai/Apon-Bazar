/**
 * Canonical 7 Primary Departments & 8 Structure Dashboards Registry
 * Project: APON BAZAR (আপন বাজার)
 *
 * Strictly enforces:
 * - Exactly 7 primary departments (no 8th primary department).
 * - Exactly 8 dashboards under the Administration & Marketing Structure
 *   (5 Administrative Hierarchy + 3 Functional Department Dashboards).
 */

import type {
  ApprovedRole,
  DashboardDefinition,
  DashboardKey,
  DepartmentCode,
  DepartmentDefinition,
  StructureDashboardKey
} from '../types';

export const SEVEN_DEPARTMENT_CODES: readonly DepartmentCode[] = [
  'admin_marketing',
  'customer_network',
  'seller',
  'delivery_rider',
  'accounts_finance',
  'hr',
  'customer_care'
] as const;

export const EIGHT_STRUCTURE_DASHBOARD_KEYS: readonly StructureDashboardKey[] = [
  'managing_director_dashboard',
  'super_admin_dashboard',
  'divisional_admin_dashboard',
  'district_admin_dashboard',
  'upazila_admin_dashboard',
  'hr_dashboard',
  'accounting_dashboard',
  'customer_care_dashboard'
] as const;

export const SEVEN_DEPARTMENTS: readonly DepartmentDefinition[] = [
  {
    code: 'admin_marketing',
    order: 1,
    nameEn: 'Administration & Marketing Department',
    nameBn: 'প্রশাসন ও মার্কেটিং বিভাগ',
    descriptionEn:
      'Company-wide administration, executive oversight, Super Admin & regional hierarchy (Divisional/District/Upazila-Zone), role/permission governance, territory management, policies, marketing campaigns, brand promotion, seller/customer acquisition, business development, and promotional analytics.',
    descriptionBn:
      'কোম্পানি পরিচালনা, এমডি ও সুপার এডমিন তদারকি, বিভাগীয়/জেলা/উপজেলা-জোন প্রশাসন, রোল ও অনুমতি নিয়ন্ত্রণ, টেরিটরি ম্যানেজমেন্ট, নীতিমালা, মার্কেটিং ক্যাম্পেইন, ব্র্যান্ড প্রচার ও বিজনেস ডেভেলপমেন্ট।',
    defaultRoles: ['managing_director', 'super_admin', 'divisional_admin', 'district_admin', 'upazila_admin'],
    primaryDashboards: [
      'managing_director_dashboard',
      'super_admin_dashboard',
      'divisional_admin_dashboard',
      'district_admin_dashboard',
      'upazila_admin_dashboard'
    ],
    responsibilitiesEn: [
      'Company-wide administration and executive oversight',
      'Managing Director & Super Admin operations',
      'Divisional, District & Upazila/Zone administration',
      'User roles, permissions, system policies & territory management',
      'Marketing campaigns, brand promotion, acquisition & promotional analytics'
    ],
    guardrailsEn: [
      'Managing Director and Super Admin remain separate roles with distinct responsibility boundaries',
      'Regional Admins are strictly bounded to their assigned geographic hierarchy IDs'
    ]
  },
  {
    code: 'customer_network',
    order: 2,
    nameEn: 'Customer & Network Department',
    nameBn: 'কাস্টমার ও নেটওয়ার্ক বিভাগ',
    descriptionEn:
      'Customer registration & membership, customer profiles, binary & referral network tree, binary matching bonus calculation, generation income, rank & rewards management, and network reports.',
    descriptionBn:
      'কাস্টমার রেজিস্ট্রেশন ও মেম্বারশিপ, প্রোফাইল ব্যবস্থাপনা, বাইনারি ও রেফারেল নেটওয়ার্ক ট্রি, বাইনারি ম্যাচিং বোনাস, জেনারেশন ইনকাম, র‍্যাঙ্ক ও রিওয়ার্ডস এবং নেটওয়ার্ক রিপোর্ট।',
    defaultRoles: ['customer', 'networker'],
    primaryDashboards: ['customer_dashboard', 'networker_dashboard'],
    responsibilitiesEn: [
      'Customer registration, membership & profile management',
      'Binary & referral network tree management',
      'Binary matching bonus & generation income calculation',
      'Rank qualification & rewards management'
    ],
    guardrailsEn: [
      'All commissions & bonuses strictly funded by real product sales margins or authorized marketing budget',
      'Existing referral links, binary placement & AB- ID sequence integrity preserved'
    ]
  },
  {
    code: 'seller',
    order: 3,
    nameEn: 'Seller Department',
    nameBn: 'সেলার বিভাগ',
    descriptionEn:
      'Seller registration & verification, store/dealer/distributor management, product & category management, quality control, inventory & stock booking, pricing, wholesale/bulk orders, order processing, and sales/purchase/income/expense/P&L reports.',
    descriptionBn:
      'সেলার ও ডিলার রেজিস্ট্রেশন ও ভেরিফিকেশন, স্টোর ও ডিস্ট্রিবিউটর ব্যবস্থাপনা, পণ্য ও ক্যাটাগরি, মান নিয়ন্ত্রণ, ইনভেন্টরি ও স্টক বুকিং, মূল্য নির্ধারণ, হোলসেল অর্ডার এবং বিক্রয়/ক্রয়/লাভ-ক্ষতি রিপোর্ট।',
    defaultRoles: ['seller'],
    primaryDashboards: ['seller_dashboard'],
    responsibilitiesEn: [
      'Seller registration, verification & dealer/distributor management',
      'Product catalog, quality control & inventory management',
      'Wholesale/bulk order processing & 15-minute stock booking enforcement',
      'Seller sales, purchase, income, expense & P&L reporting'
    ],
    guardrailsEn: [
      'Preserve 15-minute stock booking reservation & automatic expiration after dealer confirmation',
      'Enforce strict zone isolation for dealer stock & order fulfillment'
    ]
  },
  {
    code: 'delivery_rider',
    order: 4,
    nameEn: 'Delivery Rider Department',
    nameBn: 'ডেলিভারি রাইডার বিভাগ',
    descriptionEn:
      'Delivery rider registration & profiles, duty & availability status, delivery assignment, pickup & delivery confirmation, tracking, COD collection & reconciliation, failed delivery handling, lost/damaged/stolen parcel investigation, rider earnings/payouts, and returns.',
    descriptionBn:
      'ডেলিভারি রাইডার রেজিস্ট্রেশন, ডিউটি ও অ্যাভেইলেবিলিটি, ডেলিভারি অ্যাসাইনমেন্ট, পিকআপ ও ডেলিভারি কনফার্মেশন, সিওডি কালেকশন, ব্যর্থ/হারানো/ক্ষতিগ্রস্ত পার্সেল তদন্ত ও রাইডার পে-আউট।',
    defaultRoles: ['delivery_rider'],
    primaryDashboards: ['delivery_rider_dashboard'],
    responsibilitiesEn: [
      'Rider registration, duty & live zone availability',
      'Order pickup, OTP delivery confirmation & COD reconciliation',
      'Failed delivery, return handoff & lost/damaged/stolen parcel investigation',
      'Rider earnings, incentives, payouts & performance reports'
    ],
    guardrailsEn: [
      'Same-zone rider priority enforced before Out-of-Zone fallback',
      'Out-of-Zone fallback requires Operational Officer approval & customer charge consent'
    ]
  },
  {
    code: 'accounts_finance',
    order: 5,
    nameEn: 'Accounts & Finance Department',
    nameBn: 'অ্যাকাউন্টস ও ফাইন্যান্স বিভাগ',
    descriptionEn:
      'Customer payments, seller/rider settlements, company income & expenses, wallet transactions, refunds, commission settlement, withdrawals, Bank/bKash/Nagad/Rocket tracking, reconciliation, P&L, balance sheet, cash flow, and daily/monthly/annual financial statements.',
    descriptionBn:
      'গ্রাহক পেমেন্ট, সেলার ও রাইডার সেটেলমেন্ট, কোম্পানির আয়-ব্যয়, ওয়ালেট লেনদেন, রিফান্ড, কমিশন ও উইথড্রয়াল, ব্যাংক/বিকাশ/নগদ/রকেট রেকর্ড, রিকনসিলিয়েশন ও আর্থিক বিবরণী (P&L, ব্যালেন্স শীট, ক্যাশ ফ্লো)।',
    defaultRoles: ['account_officer'],
    primaryDashboards: ['accounting_dashboard'],
    responsibilitiesEn: [
      'Auditable ledger preventing duplicate payments and unbalanced entries',
      'Seller, rider & commission settlements, refunds and withdrawals',
      'Bank, bKash, Nagad & Rocket reconciliation',
      'P&L, balance sheet, cash flow & daily/monthly/annual statements'
    ],
    guardrailsEn: [
      'Maker-checker policy: transaction creators cannot self-approve sensitive disbursements',
      'HR Officers and Customer Care Officers cannot mutate company financial ledger entries'
    ]
  },
  {
    code: 'hr',
    order: 6,
    nameEn: 'HR Department',
    nameBn: 'এইচআর বিভাগ',
    descriptionEn:
      'Staff recruitment, employee registration & profiles, department-wise staff assignment, admin & staff info management, attendance & leave, salary & payroll, performance evaluation, training, promotion/transfer, disciplinary management, and resignation/termination.',
    descriptionBn:
      'কর্মী নিয়োগ, এমপ্লয়ি প্রোফাইল ও বিভাগীয় দায়িত্ব বণ্টন, উপস্থিতি ও ছুটি, বেতন ও পে-রোল ব্যবস্থাপনা, পারফরম্যান্স মূল্যায়ন, প্রশিক্ষণ, পদোন্নতি/বদলি, শৃঙ্খলা ও পদত্যাগ/টার্মিনেশন ব্যবস্থাপনা।',
    defaultRoles: ['hr_officer'],
    primaryDashboards: ['hr_dashboard'],
    responsibilitiesEn: [
      'Recruitment, employee registration, profiles & department staff assignment',
      'Attendance, leave tracking & salary/payroll management',
      'Performance evaluation, training, promotion, transfer & disciplinary records',
      'Resignation, termination & comprehensive HR analytics'
    ],
    guardrailsEn: [
      'HR Officers are blocked from full company treasury/financial ledger transaction details',
      'Payroll approvals follow separated authorization controls'
    ]
  },
  {
    code: 'customer_care',
    order: 7,
    nameEn: 'Customer Care Department',
    nameBn: 'কাস্টমার কেয়ার বিভাগ',
    descriptionEn:
      'Customer support, live chat & call center integration, complaint management, order problem resolution, refund & return coordination, seller-customer & rider-customer dispute handling, payment/product quality complaints, feedback/reviews, support tickets, and satisfaction monitoring.',
    descriptionBn:
      'কাস্টমার সাপোর্ট, লাইভ চ্যাট ও কল সেন্টার সমন্বয়, অভিযোগ ব্যবস্থাপনা, অর্ডার সমস্যা সমাধান, রিফান্ড ও রিটার্ন সমন্বয়, সেলার-কাস্টমার ও রাইডার-কাস্টমার বিরোধ নিষ্পত্তি, টিকেট ও CSAT পর্যবেক্ষণ।',
    defaultRoles: ['customer_care'],
    primaryDashboards: ['customer_care_dashboard'],
    responsibilitiesEn: [
      'Support tickets, live chat & SMS/call center issue triage',
      'Order problem resolution, return & refund coordination',
      'Seller-customer & rider-customer dispute investigation',
      'Product quality complaints, reviews & CSAT satisfaction monitoring'
    ],
    guardrailsEn: [
      'Customer Care can view read-only payment status for ticket handling, never edit financial ledgers',
      'Refund disbursement execution requires Accounts & Finance authorization'
    ]
  }
] as const;

export const EIGHT_STRUCTURE_DASHBOARDS: readonly DashboardDefinition[] = [
  {
    key: 'managing_director_dashboard',
    order: 1,
    category: 'administrative_hierarchy',
    departmentCode: 'admin_marketing',
    defaultRole: 'managing_director',
    titleEn: 'Managing Director Dashboard',
    titleBn: 'ম্যানেজিং ডিরেক্টর (MD) ড্যাশবোর্ড',
    path: '/md/dashboard'
  },
  {
    key: 'super_admin_dashboard',
    order: 2,
    category: 'administrative_hierarchy',
    departmentCode: 'admin_marketing',
    defaultRole: 'super_admin',
    titleEn: 'Super Admin Dashboard',
    titleBn: 'সুপার এডমিন ড্যাশবোর্ড',
    path: '/super-admin/dashboard'
  },
  {
    key: 'divisional_admin_dashboard',
    order: 3,
    category: 'administrative_hierarchy',
    departmentCode: 'admin_marketing',
    defaultRole: 'divisional_admin',
    titleEn: 'Divisional Admin Dashboard',
    titleBn: 'বিভাগীয় এডমিন ড্যাশবোর্ড',
    path: '/divisional-admin/dashboard'
  },
  {
    key: 'district_admin_dashboard',
    order: 4,
    category: 'administrative_hierarchy',
    departmentCode: 'admin_marketing',
    defaultRole: 'district_admin',
    titleEn: 'District Admin Dashboard',
    titleBn: 'জেলা এডমিন ড্যাশবোর্ড',
    path: '/district-admin/dashboard'
  },
  {
    key: 'upazila_admin_dashboard',
    order: 5,
    category: 'administrative_hierarchy',
    departmentCode: 'admin_marketing',
    defaultRole: 'upazila_admin',
    titleEn: 'Upazila / Zone Admin Dashboard',
    titleBn: 'উপজেলা / জোন এডমিন ড্যাশবোর্ড',
    path: '/upazila-admin/dashboard'
  },
  {
    key: 'hr_dashboard',
    order: 6,
    category: 'functional',
    departmentCode: 'hr',
    defaultRole: 'hr_officer',
    titleEn: 'HR Dashboard',
    titleBn: 'এইচআর (HR) ড্যাশবোর্ড',
    path: '/hr/dashboard'
  },
  {
    key: 'accounting_dashboard',
    order: 7,
    category: 'functional',
    departmentCode: 'accounts_finance',
    defaultRole: 'account_officer',
    titleEn: 'Accounting Dashboard',
    titleBn: 'অ্যাকাউন্টিং ও ফাইন্যান্স ড্যাশবোর্ড',
    path: '/account-officer/dashboard'
  },
  {
    key: 'customer_care_dashboard',
    order: 8,
    category: 'functional',
    departmentCode: 'customer_care',
    defaultRole: 'customer_care',
    titleEn: 'Customer Care Dashboard',
    titleBn: 'কাস্টমার কেয়ার ড্যাশবোর্ড',
    path: '/customer-care/dashboard'
  }
] as const;

export function isValidDepartmentCode(code: unknown): code is DepartmentCode {
  return typeof code === 'string' && (SEVEN_DEPARTMENT_CODES as readonly string[]).includes(code);
}

export function isValidStructureDashboardKey(key: unknown): key is StructureDashboardKey {
  return typeof key === 'string' && (EIGHT_STRUCTURE_DASHBOARD_KEYS as readonly string[]).includes(key);
}

export function getDepartmentDefinition(code: DepartmentCode): DepartmentDefinition {
  const found = SEVEN_DEPARTMENTS.find((d) => d.code === code);
  if (!found) {
    throw new Error(`Invalid primary department code: ${code}`);
  }
  return found;
}

export function getDefaultDepartmentForRole(role: ApprovedRole): DepartmentCode {
  switch (role) {
    case 'managing_director':
    case 'super_admin':
    case 'divisional_admin':
    case 'district_admin':
    case 'upazila_admin':
      return 'admin_marketing';
    case 'customer':
    case 'networker':
      return 'customer_network';
    case 'seller':
      return 'seller';
    case 'delivery_rider':
      return 'delivery_rider';
    case 'account_officer':
      return 'accounts_finance';
    case 'hr_officer':
      return 'hr';
    case 'customer_care':
      return 'customer_care';
    default:
      return 'customer_network';
  }
}

export function getDefaultDashboardForRole(role: ApprovedRole): DashboardKey {
  switch (role) {
    case 'managing_director':
      return 'managing_director_dashboard';
    case 'super_admin':
      return 'super_admin_dashboard';
    case 'divisional_admin':
      return 'divisional_admin_dashboard';
    case 'district_admin':
      return 'district_admin_dashboard';
    case 'upazila_admin':
      return 'upazila_admin_dashboard';
    case 'hr_officer':
      return 'hr_dashboard';
    case 'account_officer':
      return 'accounting_dashboard';
    case 'customer_care':
      return 'customer_care_dashboard';
    case 'seller':
      return 'seller_dashboard';
    case 'delivery_rider':
      return 'delivery_rider_dashboard';
    case 'networker':
      return 'networker_dashboard';
    case 'customer':
    default:
      return 'customer_dashboard';
  }
}

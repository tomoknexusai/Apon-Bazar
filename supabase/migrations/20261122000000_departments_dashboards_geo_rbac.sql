-- ==============================================================================
-- Migration: 12 Approved Roles, 7 Primary Departments, 8 Structure Dashboards &
--            Geographic Territory / Granular RBAC Governance
-- File: 20261122000000_departments_dashboards_geo_rbac.sql
-- Project: APON BAZAR (আপন বাজার)
--
-- Strictly additive & idempotent migration:
-- 1. Preserves all existing users, AANO-SADMIN-001 root, AB- IDs, referrals,
--    binary tree, wallets, orders, seller/rider records, and booking logic.
-- 2. Never converts super_admin to managing_director or vice versa.
-- 3. Enforces ONLY 12 Approved Roles & ONLY 7 Primary Departments.
-- 4. Enforces immutable append-only audit logs and hierarchical territory scoping.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Update role normalization function to 12 Approved Roles
--    CRITICAL: managing_director and super_admin are strictly separated.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_apon_approved_role(raw_role TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  cleaned TEXT := LOWER(TRIM(COALESCE(raw_role, 'customer')));
BEGIN
  IF cleaned IN ('managing_director', 'managing-director', 'managing director', 'md') THEN
    RETURN 'managing_director';
  ELSIF cleaned IN ('super_admin', 'super-admin', 'superadmin', 'super admin', 'sadmin', 'founder', 'owner') THEN
    RETURN 'super_admin';
  ELSIF cleaned IN ('divisional_admin', 'divisional-admin', 'divisional admin', 'division_admin') THEN
    RETURN 'divisional_admin';
  ELSIF cleaned IN ('district_admin', 'district-admin', 'district admin', 'admin', 'administrator', 'system_admin', 'sysadmin', 'sub_admin') THEN
    RETURN 'district_admin';
  ELSIF cleaned IN (
    'upazila_admin', 'upazila-admin', 'upazila admin', 'upazila admin / operational officer',
    'operations_partner', 'operations-partner', 'operations_officer', 'operations-officer',
    'operations officer', 'operation_officer', 'operation officer', 'operational_officer',
    'operational officer', 'partner', 'operations', 'ops'
  ) THEN
    RETURN 'upazila_admin';
  ELSIF cleaned IN ('hr_officer', 'hr-officer', 'hr officer', 'hr', 'hr_manager', 'human_resources', 'human-resources') THEN
    RETURN 'hr_officer';
  ELSIF cleaned IN (
    'account_officer', 'account-officer', 'account officer', 'accounts_officer',
    'finance', 'finance_officer', 'finance-officer', 'accounts', 'finance_manager',
    'accountant', 'cfo', 'finance & accounts officer'
  ) THEN
    RETURN 'account_officer';
  ELSIF cleaned IN (
    'customer_care', 'customer-care', 'customer care', 'customer_care_officer',
    'customer-care-officer', 'customer care officer', 'support', 'support_agent',
    'customer_support', 'call_center'
  ) THEN
    RETURN 'customer_care';
  ELSIF cleaned IN ('delivery_rider', 'delivery-rider', 'delivery rider', 'rider', 'delivery_man', 'delivery-man', 'delivery man', 'deliveryman', 'courier') THEN
    RETURN 'delivery_rider';
  ELSIF cleaned IN ('seller', 'vendor_dealer_shop', 'vendor-dealer-shop', 'vds', 'shop', 'dealer', 'distributor', 'wholesaler', 'vendor', 'merchant', 'shopkeeper', 'store_owner') THEN
    RETURN 'seller';
  ELSIF cleaned IN ('networker', 'network_member', 'network-member', 'network', 'member', 'affiliate') THEN
    RETURN 'networker';
  ELSE
    RETURN 'customer';
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Extend existing enum types safely & update role CHECK constraints (12 Roles)
--    Existing rows keep their exact current role; zero super_admin <-> MD swaps.
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role_type_approved_v2') THEN
    ALTER TYPE public.user_role_type_approved_v2 ADD VALUE IF NOT EXISTS 'managing_director';
    ALTER TYPE public.user_role_type_approved_v2 ADD VALUE IF NOT EXISTS 'customer_care';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role_type') THEN
    ALTER TYPE public.user_role_type ADD VALUE IF NOT EXISTS 'managing_director';
    ALTER TYPE public.user_role_type ADD VALUE IF NOT EXISTS 'customer_care';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_approved_primary_role;
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_approved_primary_role
      CHECK (primary_role::TEXT IN (
        'managing_director', 'super_admin', 'divisional_admin', 'district_admin', 'upazila_admin',
        'hr_officer', 'account_officer', 'customer_care', 'delivery_rider', 'seller', 'customer', 'networker'
      ));
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user_roles') THEN
    ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS chk_user_roles_approved_role;
    ALTER TABLE public.user_roles
      ADD CONSTRAINT chk_user_roles_approved_role
      CHECK (role::TEXT IN (
        'managing_director', 'super_admin', 'divisional_admin', 'district_admin', 'upazila_admin',
        'hr_officer', 'account_officer', 'customer_care', 'delivery_rider', 'seller', 'customer', 'networker'
      ));
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users') THEN
    ALTER TABLE public.users DROP CONSTRAINT IF EXISTS chk_users_approved_primary_role;
    ALTER TABLE public.users
      ADD CONSTRAINT chk_users_approved_primary_role
      CHECK (primary_role::TEXT IN (
        'managing_director', 'super_admin', 'divisional_admin', 'district_admin', 'upazila_admin',
        'hr_officer', 'account_officer', 'customer_care', 'delivery_rider', 'seller', 'customer', 'networker'
      ));
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. Canonical 7 Primary Departments Table (Strictly locked to 7 rows)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.departments (
  code TEXT PRIMARY KEY CHECK (
    code IN (
      'admin_marketing',
      'customer_network',
      'seller',
      'delivery_rider',
      'accounts_finance',
      'hr',
      'customer_care'
    )
  ),
  display_order INTEGER NOT NULL UNIQUE CHECK (display_order BETWEEN 1 AND 7),
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  description_en TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.departments (code, display_order, name_en, name_bn, description_en)
VALUES
  ('admin_marketing', 1, 'Administration & Marketing Department', 'প্রশাসন ও মার্কেটিং বিভাগ', 'Company-wide administration, executive oversight, regional hierarchy, RBAC governance, territory policies, and marketing campaigns.'),
  ('customer_network', 2, 'Customer & Network Department', 'কাস্টমার ও নেটওয়ার্ক বিভাগ', 'Customer membership, profiles, binary & referral network tree, binary matching bonuses, generation income, and rank rewards.'),
  ('seller', 3, 'Seller Department', 'সেলার বিভাগ', 'Seller/dealer onboarding, catalog, quality control, inventory & 15-minute stock booking, wholesale orders, and seller P&L.'),
  ('delivery_rider', 4, 'Delivery Rider Department', 'ডেলিভারি রাইডার বিভাগ', 'Rider duty/availability, same-zone & approved out-of-zone dispatch, COD reconciliation, lost/damaged parcel investigation, and payouts.'),
  ('accounts_finance', 5, 'Accounts & Finance Department', 'অ্যাকাউন্টস ও ফাইন্যান্স বিভাগ', 'Customer payments, seller/rider settlements, company income/expenses, reconciliation, withdrawals, refunds, and financial statements.'),
  ('hr', 6, 'HR Department', 'এইচআর বিভাগ', 'Recruitment, staff directory, department assignments, attendance, leave, payroll summaries, evaluations, and disciplinary lifecycle.'),
  ('customer_care', 7, 'Customer Care Department', 'কাস্টমার কেয়ার বিভাগ', 'Support tickets, complaints, order resolution, return/refund coordination, seller/rider disputes, and CSAT tracking.')
ON CONFLICT (code) DO UPDATE SET
  display_order = EXCLUDED.display_order,
  name_en = EXCLUDED.name_en,
  name_bn = EXCLUDED.name_bn,
  description_en = EXCLUDED.description_en,
  updated_at = NOW();

-- ------------------------------------------------------------------------------
-- 4. Canonical 12 Administrative & Platform Roles Catalog
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.administrative_roles (
  code TEXT PRIMARY KEY CHECK (
    code IN (
      'managing_director', 'super_admin', 'divisional_admin', 'district_admin', 'upazila_admin',
      'hr_officer', 'account_officer', 'customer_care', 'delivery_rider', 'seller', 'customer', 'networker'
    )
  ),
  hierarchy_tier INTEGER NOT NULL,
  default_department_code TEXT NOT NULL REFERENCES public.departments(code),
  default_scope_level TEXT NOT NULL CHECK (default_scope_level IN ('national', 'division', 'district', 'upazila_zone')),
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  id_prefix TEXT NOT NULL,
  is_executive BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.administrative_roles (
  code, hierarchy_tier, default_department_code, default_scope_level, name_en, name_bn, id_prefix, is_executive
) VALUES
  ('super_admin', 1, 'admin_marketing', 'national', 'Super Admin', 'সুপার এডমিন', 'AponSA-', TRUE),
  ('managing_director', 1, 'admin_marketing', 'national', 'Managing Director', 'ম্যানেজিং ডিরেক্টর (MD)', 'AponMD-', TRUE),
  ('divisional_admin', 2, 'admin_marketing', 'division', 'Divisional Admin', 'বিভাগীয় এডমিন', 'AponDA-', FALSE),
  ('district_admin', 3, 'admin_marketing', 'district', 'District Admin', 'জেলা এডমিন', 'AponDTA-', FALSE),
  ('upazila_admin', 4, 'admin_marketing', 'upazila_zone', 'Upazila Admin / Operational Officer', 'উপজেলা এডমিন / অপারেশনাল অফিসার', 'AponOO-', FALSE),
  ('hr_officer', 5, 'hr', 'national', 'HR Officer', 'এইচআর অফিসার', 'AponHR-', FALSE),
  ('account_officer', 5, 'accounts_finance', 'national', 'Account Officer', 'অ্যাকাউন্ট অফিসার', 'AponAO-', FALSE),
  ('customer_care', 5, 'customer_care', 'national', 'Customer Care Officer', 'কাস্টমার কেয়ার অফিসার', 'AponCC-', FALSE),
  ('delivery_rider', 6, 'delivery_rider', 'upazila_zone', 'Delivery Rider', 'ডেলিভারি রাইডার', 'AponR-', FALSE),
  ('seller', 6, 'seller', 'upazila_zone', 'Seller', 'সেলার', 'AponVDS-', FALSE),
  ('networker', 7, 'customer_network', 'national', 'Networker', 'নেটওয়ার্কার', 'AponNW-', FALSE),
  ('customer', 8, 'customer_network', 'national', 'Customer', 'কাস্টমার', 'AponCN-', FALSE)
ON CONFLICT (code) DO UPDATE SET
  hierarchy_tier = EXCLUDED.hierarchy_tier,
  default_department_code = EXCLUDED.default_department_code,
  default_scope_level = EXCLUDED.default_scope_level,
  name_en = EXCLUDED.name_en,
  name_bn = EXCLUDED.name_bn,
  id_prefix = EXCLUDED.id_prefix,
  is_executive = EXCLUDED.is_executive,
  updated_at = NOW();

-- ------------------------------------------------------------------------------
-- 5. Geographic Territories Hierarchy Table (Country -> Division -> District -> Upazila -> Zone)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.geographic_territories (
  id TEXT PRIMARY KEY,
  level TEXT NOT NULL CHECK (level IN ('country', 'division', 'district', 'upazila', 'zone')),
  parent_id TEXT REFERENCES public.geographic_territories(id) ON DELETE RESTRICT,
  division_id TEXT,
  district_id TEXT,
  upazila_id TEXT,
  zone_id TEXT,
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.geographic_territories (id, level, parent_id, name_en, name_bn)
VALUES ('BD', 'country', NULL, 'Bangladesh', 'বাংলাদেশ')
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_geo_territories_level_parent
  ON public.geographic_territories (level, parent_id);
CREATE INDEX IF NOT EXISTS idx_geo_territories_hierarchy_ids
  ON public.geographic_territories (division_id, district_id, upazila_id, zone_id);

-- ------------------------------------------------------------------------------
-- 6. User Department Assignments & User Territory Assignments
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_department_assignments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  department_code TEXT NOT NULL REFERENCES public.departments(code),
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_by TEXT NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, department_code)
);

CREATE INDEX IF NOT EXISTS idx_user_dept_user_id
  ON public.user_department_assignments (user_id, is_primary);

CREATE TABLE IF NOT EXISTS public.user_territory_assignments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  role_code TEXT NOT NULL REFERENCES public.administrative_roles(code),
  scope_level TEXT NOT NULL CHECK (scope_level IN ('national', 'division', 'district', 'upazila_zone')),
  division_id TEXT,
  division_name TEXT,
  district_id TEXT,
  district_name TEXT,
  upazila_id TEXT,
  upazila_name TEXT,
  zone_id TEXT,
  zone_name TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_by TEXT NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_territory_scope_consistency CHECK (
    (scope_level = 'national')
    OR (scope_level = 'division' AND division_id IS NOT NULL)
    OR (scope_level = 'district' AND division_id IS NOT NULL AND district_id IS NOT NULL)
    OR (scope_level = 'upazila_zone' AND division_id IS NOT NULL AND district_id IS NOT NULL AND (upazila_id IS NOT NULL OR zone_id IS NOT NULL))
  )
);

CREATE INDEX IF NOT EXISTS idx_user_territory_scope
  ON public.user_territory_assignments (scope_level, division_id, district_id, upazila_id, zone_id)
  WHERE is_active = TRUE;

-- ------------------------------------------------------------------------------
-- 7. Granular Role Permissions, 8-Dashboard Access & Per-User Overrides
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_code TEXT NOT NULL REFERENCES public.administrative_roles(code) ON DELETE CASCADE,
  resource_key TEXT NOT NULL,
  can_view BOOLEAN NOT NULL DEFAULT FALSE,
  can_manage BOOLEAN NOT NULL DEFAULT FALSE,
  can_approve BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT NOT NULL DEFAULT 'SYSTEM_MIGRATION',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role_code, resource_key),
  CONSTRAINT chk_audit_logs_immutable_perm CHECK (resource_key <> 'audit_logs' OR (can_manage = FALSE AND can_approve = FALSE)),
  CONSTRAINT chk_hr_blocked_company_ledger CHECK (role_code <> 'hr_officer' OR resource_key <> 'finance_company_ledger' OR (can_view = FALSE AND can_manage = FALSE AND can_approve = FALSE)),
  CONSTRAINT chk_cc_blocked_ledger_mutation CHECK (role_code <> 'customer_care' OR resource_key NOT IN ('finance_company_ledger', 'finance_settlements_withdrawals') OR (can_manage = FALSE AND can_approve = FALSE))
);

CREATE TABLE IF NOT EXISTS public.dashboard_access_permissions (
  dashboard_key TEXT NOT NULL CHECK (
    dashboard_key IN (
      'managing_director_dashboard',
      'super_admin_dashboard',
      'divisional_admin_dashboard',
      'district_admin_dashboard',
      'upazila_admin_dashboard',
      'hr_dashboard',
      'accounting_dashboard',
      'customer_care_dashboard'
    )
  ),
  category TEXT NOT NULL CHECK (category IN ('administrative_hierarchy', 'functional')),
  department_code TEXT NOT NULL REFERENCES public.departments(code),
  role_code TEXT NOT NULL REFERENCES public.administrative_roles(code) ON DELETE CASCADE,
  can_view BOOLEAN NOT NULL DEFAULT FALSE,
  can_manage BOOLEAN NOT NULL DEFAULT FALSE,
  can_approve BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (dashboard_key, role_code)
);

CREATE TABLE IF NOT EXISTS public.user_permission_overrides (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  resource_key TEXT NOT NULL,
  can_view BOOLEAN NOT NULL DEFAULT FALSE,
  can_manage BOOLEAN NOT NULL DEFAULT FALSE,
  can_approve BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, resource_key),
  CONSTRAINT chk_override_audit_logs_immutable CHECK (resource_key <> 'audit_logs' OR (can_manage = FALSE AND can_approve = FALSE))
);

-- Seed baseline 8 structure dashboard permissions (preserving separate MD vs Super Admin)
INSERT INTO public.dashboard_access_permissions (dashboard_key, category, department_code, role_code, can_view, can_manage, can_approve)
VALUES
  ('managing_director_dashboard', 'administrative_hierarchy', 'admin_marketing', 'managing_director', TRUE, TRUE, TRUE),
  ('super_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'super_admin', TRUE, TRUE, TRUE),
  ('divisional_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'divisional_admin', TRUE, TRUE, FALSE),
  ('divisional_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'super_admin', TRUE, TRUE, FALSE),
  ('divisional_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'managing_director', TRUE, FALSE, TRUE),
  ('district_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'district_admin', TRUE, TRUE, FALSE),
  ('district_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'super_admin', TRUE, TRUE, FALSE),
  ('district_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'managing_director', TRUE, FALSE, TRUE),
  ('upazila_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'upazila_admin', TRUE, TRUE, TRUE),
  ('upazila_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'super_admin', TRUE, TRUE, FALSE),
  ('upazila_admin_dashboard', 'administrative_hierarchy', 'admin_marketing', 'managing_director', TRUE, FALSE, TRUE),
  ('hr_dashboard', 'functional', 'hr', 'hr_officer', TRUE, TRUE, FALSE),
  ('hr_dashboard', 'functional', 'hr', 'super_admin', TRUE, TRUE, FALSE),
  ('hr_dashboard', 'functional', 'hr', 'managing_director', TRUE, FALSE, TRUE),
  ('accounting_dashboard', 'functional', 'accounts_finance', 'account_officer', TRUE, TRUE, TRUE),
  ('accounting_dashboard', 'functional', 'accounts_finance', 'super_admin', TRUE, FALSE, TRUE),
  ('accounting_dashboard', 'functional', 'accounts_finance', 'managing_director', TRUE, FALSE, TRUE),
  ('customer_care_dashboard', 'functional', 'customer_care', 'customer_care', TRUE, TRUE, FALSE),
  ('customer_care_dashboard', 'functional', 'customer_care', 'super_admin', TRUE, TRUE, FALSE),
  ('customer_care_dashboard', 'functional', 'customer_care', 'managing_director', TRUE, FALSE, TRUE)
ON CONFLICT (dashboard_key, role_code) DO UPDATE SET
  can_view = EXCLUDED.can_view,
  can_manage = EXCLUDED.can_manage,
  can_approve = EXCLUDED.can_approve;

-- Seed default granular role permissions
INSERT INTO public.role_permissions (role_code, resource_key, can_view, can_manage, can_approve)
VALUES
  -- Managing Director (nationwide executive visibility & approvals across all 7 departments)
  ('managing_director', 'department_overview', TRUE, FALSE, TRUE),
  ('managing_director', 'executive_reports', TRUE, FALSE, TRUE),
  ('managing_director', 'executive_approvals', TRUE, FALSE, TRUE),
  ('managing_director', 'user_identity_management', TRUE, FALSE, FALSE),
  ('managing_director', 'role_permission_matrix', TRUE, FALSE, FALSE),
  ('managing_director', 'system_security_settings', TRUE, FALSE, FALSE),
  ('managing_director', 'territory_management', TRUE, FALSE, TRUE),
  ('managing_director', 'marketing_campaigns', TRUE, TRUE, TRUE),
  ('managing_director', 'customer_network_ops', TRUE, FALSE, TRUE),
  ('managing_director', 'seller_dealer_ops', TRUE, FALSE, TRUE),
  ('managing_director', 'delivery_rider_ops', TRUE, FALSE, TRUE),
  ('managing_director', 'finance_company_ledger', TRUE, FALSE, TRUE),
  ('managing_director', 'finance_settlements_withdrawals', TRUE, FALSE, TRUE),
  ('managing_director', 'finance_regional_summary', TRUE, FALSE, TRUE),
  ('managing_director', 'hr_employees_attendance', TRUE, FALSE, TRUE),
  ('managing_director', 'hr_payroll_management', TRUE, FALSE, TRUE),
  ('managing_director', 'customer_care_tickets', TRUE, FALSE, TRUE),
  ('managing_director', 'customer_care_disputes_refunds', TRUE, FALSE, TRUE),
  ('managing_director', 'audit_logs', TRUE, FALSE, FALSE),
  -- Super Admin (system configuration, user IDs, RBAC matrix, territories, governance)
  ('super_admin', 'department_overview', TRUE, TRUE, FALSE),
  ('super_admin', 'executive_reports', TRUE, FALSE, FALSE),
  ('super_admin', 'executive_approvals', TRUE, FALSE, FALSE),
  ('super_admin', 'user_identity_management', TRUE, TRUE, TRUE),
  ('super_admin', 'role_permission_matrix', TRUE, TRUE, TRUE),
  ('super_admin', 'system_security_settings', TRUE, TRUE, TRUE),
  ('super_admin', 'territory_management', TRUE, TRUE, TRUE),
  ('super_admin', 'marketing_campaigns', TRUE, TRUE, FALSE),
  ('super_admin', 'customer_network_ops', TRUE, TRUE, TRUE),
  ('super_admin', 'seller_dealer_ops', TRUE, TRUE, TRUE),
  ('super_admin', 'delivery_rider_ops', TRUE, TRUE, TRUE),
  ('super_admin', 'finance_company_ledger', TRUE, FALSE, FALSE),
  ('super_admin', 'finance_settlements_withdrawals', TRUE, FALSE, TRUE),
  ('super_admin', 'finance_regional_summary', TRUE, FALSE, FALSE),
  ('super_admin', 'hr_employees_attendance', TRUE, TRUE, FALSE),
  ('super_admin', 'hr_payroll_management', TRUE, FALSE, FALSE),
  ('super_admin', 'customer_care_tickets', TRUE, TRUE, FALSE),
  ('super_admin', 'customer_care_disputes_refunds', TRUE, TRUE, FALSE),
  ('super_admin', 'audit_logs', TRUE, FALSE, FALSE),
  -- HR Officer (blocked from full company financial ledger)
  ('hr_officer', 'hr_employees_attendance', TRUE, TRUE, TRUE),
  ('hr_officer', 'hr_payroll_management', TRUE, TRUE, FALSE),
  ('hr_officer', 'finance_company_ledger', FALSE, FALSE, FALSE),
  ('hr_officer', 'finance_settlements_withdrawals', FALSE, FALSE, FALSE),
  ('hr_officer', 'finance_regional_summary', FALSE, FALSE, FALSE),
  -- Account Officer
  ('account_officer', 'finance_company_ledger', TRUE, TRUE, FALSE),
  ('account_officer', 'finance_settlements_withdrawals', TRUE, TRUE, TRUE),
  ('account_officer', 'finance_regional_summary', TRUE, TRUE, TRUE),
  ('account_officer', 'hr_payroll_management', TRUE, FALSE, TRUE),
  ('account_officer', 'customer_care_disputes_refunds', TRUE, FALSE, TRUE),
  ('account_officer', 'audit_logs', TRUE, FALSE, FALSE),
  -- Customer Care (read-only payment visibility only, financial ledger mutations blocked)
  ('customer_care', 'customer_care_tickets', TRUE, TRUE, TRUE),
  ('customer_care', 'customer_care_disputes_refunds', TRUE, TRUE, FALSE),
  ('customer_care', 'customer_network_ops', TRUE, FALSE, FALSE),
  ('customer_care', 'seller_dealer_ops', TRUE, FALSE, FALSE),
  ('customer_care', 'delivery_rider_ops', TRUE, FALSE, FALSE),
  ('customer_care', 'finance_company_ledger', FALSE, FALSE, FALSE),
  ('customer_care', 'finance_settlements_withdrawals', FALSE, FALSE, FALSE)
ON CONFLICT (role_code, resource_key) DO UPDATE SET
  can_view = EXCLUDED.can_view,
  can_manage = EXCLUDED.can_manage,
  can_approve = EXCLUDED.can_approve,
  updated_at = NOW();

-- ------------------------------------------------------------------------------
-- 8. Additive Geographic & Department Metadata Columns on Existing Profiles & Addresses
-- ------------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS division_id TEXT,
  ADD COLUMN IF NOT EXISTS district_id TEXT,
  ADD COLUMN IF NOT EXISTS upazila_id TEXT,
  ADD COLUMN IF NOT EXISTS department_code TEXT REFERENCES public.departments(code),
  ADD COLUMN IF NOT EXISTS territory_scope_level TEXT CHECK (territory_scope_level IN ('national', 'division', 'district', 'upazila_zone'));

ALTER TABLE IF EXISTS public.addresses
  ADD COLUMN IF NOT EXISTS division_id TEXT,
  ADD COLUMN IF NOT EXISTS district_id TEXT,
  ADD COLUMN IF NOT EXISTS upazila_id TEXT,
  ADD COLUMN IF NOT EXISTS zone_id TEXT;

-- ------------------------------------------------------------------------------
-- 9. Immutable Governance Audit Logs & Append-Only Enforcement Triggers
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.governance_audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_user_id TEXT,
  department_code TEXT,
  territory_scope_level TEXT,
  previous_value JSONB,
  new_value JSONB,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_governance_audit_created
  ON public.governance_audit_logs (created_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '403 Security Policy Violation: Audit logs in table "%" are strictly append-only and immutable. Operation "%" is prohibited.', TG_TABLE_NAME, TG_OP;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
    DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON public.audit_logs;
    CREATE TRIGGER trg_immutable_audit_logs
      BEFORE UPDATE OR DELETE ON public.audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.prevent_audit_log_mutation();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'credential_audit_logs') THEN
    DROP TRIGGER IF EXISTS trg_immutable_credential_audit_logs ON public.credential_audit_logs;
    CREATE TRIGGER trg_immutable_credential_audit_logs
      BEFORE UPDATE OR DELETE ON public.credential_audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.prevent_audit_log_mutation();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'governance_audit_logs') THEN
    DROP TRIGGER IF EXISTS trg_immutable_governance_audit_logs ON public.governance_audit_logs;
    CREATE TRIGGER trg_immutable_governance_audit_logs
      BEFORE UPDATE OR DELETE ON public.governance_audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.prevent_audit_log_mutation();
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 10. Helper RLS Security Functions & Policies for Governance Tables
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_apon_super_admin_or_md(p_user_id TEXT DEFAULT COALESCE(auth.uid()::TEXT, ''))
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
BEGIN
  IF p_user_id = 'AANO-SADMIN-001' OR (auth.jwt() ->> 'user_id') = 'AANO-SADMIN-001' THEN
    RETURN TRUE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles'
  ) AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id::TEXT = p_user_id
      AND p.primary_role::TEXT IN ('super_admin', 'managing_director')
      AND p.account_status::TEXT = 'active'
  ) THEN
    RETURN TRUE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users'
  ) AND EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = p_user_id
      AND u.primary_role IN ('super_admin', 'managing_director')
      AND u.account_status = 'active'
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_apon_territory_within_scope(
  p_actor_id TEXT,
  p_target_division_id TEXT DEFAULT NULL,
  p_target_district_id TEXT DEFAULT NULL,
  p_target_upazila_id TEXT DEFAULT NULL,
  p_target_zone_id TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
  v_scope public.user_territory_assignments%ROWTYPE;
BEGIN
  IF public.is_apon_super_admin_or_md(p_actor_id) THEN
    RETURN TRUE;
  END IF;

  SELECT * INTO v_scope
  FROM public.user_territory_assignments
  WHERE user_id = p_actor_id AND is_active = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF v_scope.scope_level = 'national' THEN
    RETURN TRUE;
  ELSIF v_scope.scope_level = 'division' THEN
    RETURN v_scope.division_id IS NOT NULL AND v_scope.division_id = p_target_division_id;
  ELSIF v_scope.scope_level = 'district' THEN
    RETURN v_scope.district_id IS NOT NULL AND v_scope.district_id = p_target_district_id;
  ELSIF v_scope.scope_level = 'upazila_zone' THEN
    RETURN (
      (v_scope.zone_id IS NOT NULL AND v_scope.zone_id = COALESCE(p_target_zone_id, p_target_upazila_id))
      OR (v_scope.upazila_id IS NOT NULL AND v_scope.upazila_id = COALESCE(p_target_upazila_id, p_target_zone_id))
    );
  END IF;

  RETURN FALSE;
END;
$$;

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.administrative_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.geographic_territories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_department_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_territory_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dashboard_access_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.governance_audit_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'departments' AND policyname = 'departments_read_all') THEN
    CREATE POLICY departments_read_all ON public.departments FOR SELECT USING (TRUE);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'administrative_roles' AND policyname = 'administrative_roles_read_all') THEN
    CREATE POLICY administrative_roles_read_all ON public.administrative_roles FOR SELECT USING (TRUE);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'geographic_territories' AND policyname = 'geographic_territories_read_all') THEN
    CREATE POLICY geographic_territories_read_all ON public.geographic_territories FOR SELECT USING (TRUE);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_department_assignments' AND policyname = 'user_dept_self_or_exec') THEN
    CREATE POLICY user_dept_self_or_exec ON public.user_department_assignments
      FOR SELECT USING (user_id = COALESCE(auth.uid()::TEXT, '') OR public.is_apon_super_admin_or_md());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_territory_assignments' AND policyname = 'user_territory_self_or_exec') THEN
    CREATE POLICY user_territory_self_or_exec ON public.user_territory_assignments
      FOR SELECT USING (user_id = COALESCE(auth.uid()::TEXT, '') OR public.is_apon_super_admin_or_md());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'governance_audit_logs' AND policyname = 'governance_audit_read_exec') THEN
    CREATE POLICY governance_audit_read_exec ON public.governance_audit_logs
      FOR SELECT USING (public.is_apon_super_admin_or_md());
  END IF;
END $$;

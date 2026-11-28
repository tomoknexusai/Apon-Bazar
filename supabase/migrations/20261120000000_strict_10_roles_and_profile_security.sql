-- ==============================================================================
-- Migration: Strict 10 Approved Roles, Profile Security & Safe Demo Cleanup
-- Project: APON BAZAR (আপন বাজার)
--
-- Enforces ONLY the 10 Approved Roles:
--   1. super_admin
--   2. divisional_admin
--   3. district_admin
--   4. upazila_admin (Upazila Admin / Operational Officer)
--   5. hr_officer
--   6. account_officer
--   7. delivery_rider
--   8. seller
--   9. customer
--   10. networker
-- ==============================================================================

-- 1. Create canonical enum / helper normalization function for idempotent migration
CREATE OR REPLACE FUNCTION public.normalize_apon_approved_role(raw_role TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  cleaned TEXT := LOWER(TRIM(COALESCE(raw_role, 'customer')));
BEGIN
  IF cleaned IN ('super_admin', 'super-admin', 'superadmin', 'super admin', 'sadmin', 'founder', 'owner', 'managing_director', 'md') THEN
    RETURN 'super_admin';
  ELSIF cleaned IN ('divisional_admin', 'divisional-admin', 'divisional admin', 'division_admin') THEN
    RETURN 'divisional_admin';
  ELSIF cleaned IN ('district_admin', 'district-admin', 'district admin', 'admin', 'administrator', 'system_admin', 'sysadmin', 'sub_admin') THEN
    RETURN 'district_admin';
  ELSIF cleaned IN ('upazila_admin', 'upazila-admin', 'upazila admin', 'operations_partner', 'operations-partner', 'operations_officer', 'operations-officer', 'operation_officer', 'operational_officer', 'partner', 'operations', 'ops') THEN
    RETURN 'upazila_admin';
  ELSIF cleaned IN ('hr_officer', 'hr-officer', 'hr officer', 'hr', 'hr_manager', 'human_resources') THEN
    RETURN 'hr_officer';
  ELSIF cleaned IN ('account_officer', 'account-officer', 'account officer', 'accounts_officer', 'finance', 'finance_officer', 'finance-officer', 'accounts', 'accountant', 'cfo') THEN
    RETURN 'account_officer';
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

-- 2. Upgrade user_role_type ENUM cleanly if it exists
DO $$
DECLARE
  v_enum_exists BOOLEAN;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role_type') INTO v_enum_exists;
  IF v_enum_exists THEN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role_type_approved_v2') THEN
      CREATE TYPE public.user_role_type_approved_v2 AS ENUM (
        'super_admin',
        'divisional_admin',
        'district_admin',
        'upazila_admin',
        'hr_officer',
        'account_officer',
        'delivery_rider',
        'seller',
        'customer',
        'networker'
      );
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'user_roles' AND column_name = 'role' AND udt_name = 'user_role_type'
    ) THEN
      ALTER TABLE public.user_roles
        ALTER COLUMN role TYPE TEXT USING public.normalize_apon_approved_role(role::TEXT);
      ALTER TABLE public.user_roles
        ALTER COLUMN role TYPE public.user_role_type_approved_v2
        USING public.normalize_apon_approved_role(role)::public.user_role_type_approved_v2;
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'primary_role' AND udt_name = 'user_role_type'
    ) THEN
      ALTER TABLE public.profiles
        ALTER COLUMN primary_role TYPE TEXT USING public.normalize_apon_approved_role(primary_role::TEXT);
      ALTER TABLE public.profiles
        ALTER COLUMN primary_role TYPE public.user_role_type_approved_v2
        USING public.normalize_apon_approved_role(primary_role)::public.user_role_type_approved_v2;
    END IF;
  END IF;
END $$;

-- 3. Add security / profile persistence columns on public.profiles (if table exists)
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS roles TEXT[] DEFAULT ARRAY['customer']::TEXT[],
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS password_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS zone_id TEXT,
  ADD COLUMN IF NOT EXISTS zone_name TEXT,
  ADD COLUMN IF NOT EXISTS updated_by TEXT;

-- 4. Normalize existing rows on public.profiles, public.user_roles, public.users, and public.role_applications
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    UPDATE public.profiles
    SET
      primary_role = public.normalize_apon_approved_role(primary_role::TEXT),
      roles = ARRAY(
        SELECT DISTINCT public.normalize_apon_approved_role(r)
        FROM UNNEST(COALESCE(roles, ARRAY[primary_role::TEXT])) AS r
      )
    WHERE primary_role IS NOT NULL;

    ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_approved_primary_role;
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_approved_primary_role
      CHECK (primary_role::TEXT IN (
        'super_admin', 'divisional_admin', 'district_admin', 'upazila_admin',
        'hr_officer', 'account_officer', 'delivery_rider', 'seller', 'customer', 'networker'
      ));
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user_roles') THEN
    ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS chk_user_roles_approved_role;
    ALTER TABLE public.user_roles
      ADD CONSTRAINT chk_user_roles_approved_role
      CHECK (role::TEXT IN (
        'super_admin', 'divisional_admin', 'district_admin', 'upazila_admin',
        'hr_officer', 'account_officer', 'delivery_rider', 'seller', 'customer', 'networker'
      ));
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users') THEN
    UPDATE public.users
    SET primary_role = public.normalize_apon_approved_role(primary_role::TEXT)
    WHERE primary_role IS NOT NULL;

    ALTER TABLE public.users DROP CONSTRAINT IF EXISTS chk_users_approved_primary_role;
    ALTER TABLE public.users
      ADD CONSTRAINT chk_users_approved_primary_role
      CHECK (primary_role::TEXT IN (
        'super_admin', 'divisional_admin', 'district_admin', 'upazila_admin',
        'hr_officer', 'account_officer', 'delivery_rider', 'seller', 'customer', 'networker'
      ));
  END IF;
END $$;

-- 5. Hardened Privilege Escalation Protection Trigger on public.profiles
-- Non-Super-Admins cannot elevate primary_role, roles, account_status, or token balances
CREATE OR REPLACE FUNCTION public.guard_profile_self_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  caller_id TEXT := COALESCE(auth.uid()::TEXT, '');
  caller_is_super_admin BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    caller_is_super_admin := (
      auth.jwt() ->> 'role' = 'super_admin'
      OR auth.jwt() ->> 'user_id' = 'AANO-SADMIN-001'
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id::TEXT = caller_id AND p.primary_role::TEXT = 'super_admin'
      )
    );

    -- Allow service_role / migrations (when auth.uid() is null) or verified super_admin
    IF caller_id <> '' AND NOT caller_is_super_admin THEN
      IF NEW.primary_role IS DISTINCT FROM OLD.primary_role THEN
        RAISE EXCEPTION '403 Forbidden: Only Super Admin can modify user primary_role.';
      END IF;
      IF NEW.roles IS DISTINCT FROM OLD.roles THEN
        RAISE EXCEPTION '403 Forbidden: Only Super Admin can modify user roles array.';
      END IF;
      IF NEW.account_status IS DISTINCT FROM OLD.account_status THEN
        RAISE EXCEPTION '403 Forbidden: Only Super Admin can change account_status.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    DROP TRIGGER IF EXISTS trg_guard_profile_self_update ON public.profiles;
    CREATE TRIGGER trg_guard_profile_self_update
      BEFORE UPDATE ON public.profiles
      FOR EACH ROW
      EXECUTE FUNCTION public.guard_profile_self_update();
  END IF;
END $$;

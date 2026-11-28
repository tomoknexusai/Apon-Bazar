-- Additive Idempotent Migration: Zone-Based Delivery Pricing, Out-of-Zone Approval Requests, Atomic Assignment Lock & Audit Trail
-- Project: APON BAZAR (আপন বাজার)

-- 1. Zone Delivery Rate Configuration (Within-Zone & Out-of-Zone independent policies per Zone or Global)
CREATE TABLE IF NOT EXISTS public.zone_delivery_rate_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id VARCHAR(64) NOT NULL UNIQUE,
  zone_name VARCHAR(255),
  within_zone_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  out_of_zone_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  within_zone_base_rate NUMERIC(10, 2) NOT NULL DEFAULT 50,
  out_of_zone_base_rate NUMERIC(10, 2) NOT NULL DEFAULT 100,
  local_heavy_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  local_heavy_slabs JSONB DEFAULT '[]'::jsonb,
  courier_slabs JSONB DEFAULT '[]'::jsonb,
  road_cargo_config JSONB DEFAULT '{}'::jsonb,
  special_emergency_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  special_emergency_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  special_emergency_label VARCHAR(255),
  rate_version INTEGER NOT NULL DEFAULT 1,
  updated_by VARCHAR(128),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_zone_delivery_rate_configs_zone_id
  ON public.zone_delivery_rate_configs (zone_id);

-- 2. Out-of-Zone Delivery Fallback Requests (Officer Approval + Customer Consent Gating)
CREATE TABLE IF NOT EXISTS public.out_of_zone_delivery_requests (
  id VARCHAR(128) PRIMARY KEY,
  order_id VARCHAR(128) NOT NULL,
  status VARCHAR(64) NOT NULL DEFAULT 'pending_officer_approval',
  customer_zone_id VARCHAR(64) NOT NULL,
  customer_zone_name VARCHAR(255),
  dealer_zone_id VARCHAR(64) NOT NULL,
  dealer_zone_name VARCHAR(255),
  same_zone_unavailable_reason TEXT,
  candidate_rider_id VARCHAR(128),
  candidate_rider_name VARCHAR(255),
  candidate_rider_phone VARCHAR(64),
  candidate_rider_vehicle VARCHAR(128),
  candidate_rider_zone_id VARCHAR(64),
  candidate_rider_zone_name VARCHAR(255),
  candidate_rider_distance_km NUMERIC(10, 2),
  standard_within_zone_charge NUMERIC(10, 2) NOT NULL DEFAULT 0,
  out_of_zone_charge NUMERIC(10, 2) NOT NULL DEFAULT 0,
  additional_charge_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  pricing_category VARCHAR(32) NOT NULL DEFAULT 'OUT_OF_ZONE',
  rate_breakdown TEXT,
  officer_decision_by VARCHAR(255),
  officer_decision_by_id VARCHAR(128),
  officer_decision_at TIMESTAMPTZ,
  officer_notes TEXT,
  customer_consent_status VARCHAR(32) DEFAULT 'pending',
  customer_consent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ooz_requests_order_id
  ON public.out_of_zone_delivery_requests (order_id);

CREATE INDEX IF NOT EXISTS idx_ooz_requests_customer_zone_status
  ON public.out_of_zone_delivery_requests (customer_zone_id, status);

-- 3. Delivery Routing & Assignment Audit Logs
CREATE TABLE IF NOT EXISTS public.delivery_routing_audit_logs (
  id VARCHAR(128) PRIMARY KEY,
  order_id VARCHAR(128) NOT NULL,
  action VARCHAR(64) NOT NULL,
  actor_id VARCHAR(128) NOT NULL,
  actor_name VARCHAR(255),
  actor_role VARCHAR(64),
  zone_id VARCHAR(64),
  rider_id VARCHAR(128),
  previous_status VARCHAR(64),
  new_status VARCHAR(64),
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_routing_audit_logs_order_id
  ON public.delivery_routing_audit_logs (order_id);

CREATE INDEX IF NOT EXISTS idx_routing_audit_logs_zone_id
  ON public.delivery_routing_audit_logs (zone_id);

-- 4. Additive Columns on public.orders (if table exists) for atomic lock & historical immutability
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'orders'
  ) THEN
    ALTER TABLE public.orders
      ADD COLUMN IF NOT EXISTS delivery_category VARCHAR(32) DEFAULT 'WITHIN_ZONE',
      ADD COLUMN IF NOT EXISTS assignment_lock_rider_id VARCHAR(128),
      ADD COLUMN IF NOT EXISTS assignment_lock_version INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS assignment_locked_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS out_of_zone_request JSONB,
      ADD COLUMN IF NOT EXISTS delivery_snapshot JSONB,
      ADD COLUMN IF NOT EXISTS zone_snapshot JSONB;
  END IF;
END $$;

-- 5. Enable Row Level Security & Permissive Safe Policies for App Roles
ALTER TABLE public.zone_delivery_rate_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.out_of_zone_delivery_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_routing_audit_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'zone_delivery_rate_configs' AND policyname = 'Allow authenticated read zone rates'
  ) THEN
    CREATE POLICY "Allow authenticated read zone rates"
      ON public.zone_delivery_rate_configs FOR SELECT USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'zone_delivery_rate_configs' AND policyname = 'Allow admin manage zone rates'
  ) THEN
    CREATE POLICY "Allow admin manage zone rates"
      ON public.zone_delivery_rate_configs FOR ALL
      USING (auth.role() = 'authenticated' OR auth.role() = 'service_role')
      WITH CHECK (auth.role() = 'authenticated' OR auth.role() = 'service_role');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'out_of_zone_delivery_requests' AND policyname = 'Allow authenticated read ooz requests'
  ) THEN
    CREATE POLICY "Allow authenticated read ooz requests"
      ON public.out_of_zone_delivery_requests FOR SELECT
      USING (auth.role() = 'authenticated' OR auth.role() = 'service_role');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'out_of_zone_delivery_requests' AND policyname = 'Allow authenticated write ooz requests'
  ) THEN
    CREATE POLICY "Allow authenticated write ooz requests"
      ON public.out_of_zone_delivery_requests FOR ALL
      USING (auth.role() = 'authenticated' OR auth.role() = 'service_role')
      WITH CHECK (auth.role() = 'authenticated' OR auth.role() = 'service_role');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'delivery_routing_audit_logs' AND policyname = 'Allow authenticated read routing audit logs'
  ) THEN
    CREATE POLICY "Allow authenticated read routing audit logs"
      ON public.delivery_routing_audit_logs FOR SELECT
      USING (auth.role() = 'authenticated' OR auth.role() = 'service_role');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'delivery_routing_audit_logs' AND policyname = 'Allow authenticated insert routing audit logs'
  ) THEN
    CREATE POLICY "Allow authenticated insert routing audit logs"
      ON public.delivery_routing_audit_logs FOR INSERT
      WITH CHECK (auth.role() = 'authenticated' OR auth.role() = 'service_role');
  END IF;
END $$;

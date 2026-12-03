-- FADE Phase 1 Schema (Task 1)
-- Apply via Supabase Dashboard -> SQL Editor -> New query.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Volume-filtered active pool watchlist (service-role only)
CREATE TABLE IF NOT EXISTS public.pool_watchlist (
  pool_address text PRIMARY KEY,
  token_address text NOT NULL,
  token_symbol text,
  pool_name text,
  dex_name text,
  pool_created_at timestamptz NOT NULL,
  latest_volume_h1_usd numeric NOT NULL DEFAULT 0,
  reserve_in_usd numeric,
  last_carded_at timestamptz,
  last_polled_at timestamptz,
  last_trade_cursor text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pool_watchlist_active_rank
  ON public.pool_watchlist (pool_created_at DESC, latest_volume_h1_usd DESC);

CREATE INDEX IF NOT EXISTS idx_pool_watchlist_last_carded
  ON public.pool_watchlist (last_carded_at);

-- 2. Live feed cards (public SELECT via anon; writes service-role only)
-- Outcome fields remain NULL at card insertion (TEST-03).
CREATE TABLE IF NOT EXISTS public.feed_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_address text NOT NULL,
  token_address text NOT NULL,
  token_symbol text,
  pool_name text,
  buyer_wallet text NOT NULL,
  tx_hash text NOT NULL,
  buy_timestamp timestamptz NOT NULL,
  buy_size_usd numeric NOT NULL CHECK (buy_size_usd >= 250),
  card_time timestamptz NOT NULL DEFAULT now(),
  lock_time timestamptz NOT NULL,
  detection_delay_sec integer NOT NULL CHECK (detection_delay_sec >= 0),
  detection_price_usd numeric NOT NULL CHECK (detection_price_usd > 0),
  pre_buy_1h_change_pct numeric,
  prior_1h_volume_usd numeric NOT NULL CHECK (prior_1h_volume_usd >= 5000),
  pool_created_at timestamptz NOT NULL,
  pool_age_bucket text NOT NULL CHECK (pool_age_bucket IN ('le_3h', '3_to_24h')),
  live_price_usd numeric,
  live_price_updated_at timestamptz,
  api_evidence_json jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (octet_length(api_evidence_json::text) <= 2048),
  lock_price_usd numeric,
  lock_candle_ts timestamptz,
  lock_status text NOT NULL DEFAULT 'pending'
    CHECK (lock_status IN ('pending', 'resolved', 'voided')),
  price_15m_usd numeric,
  change_15m_pct numeric,
  outcome_15m text CHECK (outcome_15m IN ('up', 'down', 'flat', 'void')),
  resolved_15m_at timestamptz,
  price_1h_usd numeric,
  change_1h_pct numeric,
  outcome_1h text CHECK (outcome_1h IN ('up', 'down', 'flat', 'void')),
  resolved_1h_at timestamptz,
  price_4h_usd numeric,
  change_4h_pct numeric,
  outcome_4h text CHECK (outcome_4h IN ('up', 'down', 'flat', 'void')),
  resolved_4h_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feed_cards_card_time
  ON public.feed_cards (card_time DESC);

CREATE INDEX IF NOT EXISTS idx_feed_cards_pool_card_time
  ON public.feed_cards (pool_address, card_time DESC);

CREATE INDEX IF NOT EXISTS idx_feed_cards_pending_lock
  ON public.feed_cards (lock_status, lock_time);

CREATE INDEX IF NOT EXISTS idx_feed_cards_bucket_resolved_1h
  ON public.feed_cards (pool_age_bucket, resolved_1h_at DESC);

-- Enforce rolling 24-hour card uniqueness per pool (TEST-15)
CREATE OR REPLACE FUNCTION public.prevent_duplicate_card_24h()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.feed_cards
    WHERE pool_address = NEW.pool_address
      AND card_time > NEW.card_time - interval '24 hours'
  ) THEN
    RAISE EXCEPTION 'Duplicate card within 24 hours for pool %', NEW.pool_address;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_feed_cards_unique_24h ON public.feed_cards;
CREATE TRIGGER trg_feed_cards_unique_24h
  BEFORE INSERT ON public.feed_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_duplicate_card_24h();

-- 3. Matched control pools for pre-registered forward test (service-role only now; anon SELECT added later in Phase 5)
CREATE TABLE IF NOT EXISTS public.control_pools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL UNIQUE REFERENCES public.feed_cards(id) ON DELETE CASCADE,
  control_pool_address text NOT NULL,
  pool_age_bucket text NOT NULL CHECK (pool_age_bucket IN ('le_3h', '3_to_24h')),
  card_prior_1h_volume_usd numeric NOT NULL,
  matched_prior_1h_volume_usd numeric NOT NULL,
  matched_at timestamptz NOT NULL DEFAULT now(),
  lock_price_usd numeric,
  lock_candle_ts timestamptz,
  lock_status text NOT NULL DEFAULT 'pending'
    CHECK (lock_status IN ('pending', 'resolved', 'voided')),
  price_15m_usd numeric,
  change_15m_pct numeric,
  outcome_15m text CHECK (outcome_15m IN ('up', 'down', 'flat', 'void')),
  resolved_15m_at timestamptz,
  price_1h_usd numeric,
  change_1h_pct numeric,
  outcome_1h text CHECK (outcome_1h IN ('up', 'down', 'flat', 'void')),
  resolved_1h_at timestamptz,
  price_4h_usd numeric,
  change_4h_pct numeric,
  outcome_4h text CHECK (outcome_4h IN ('up', 'down', 'flat', 'void')),
  resolved_4h_at timestamptz,
  disqualified_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_control_pools_lock_status
  ON public.control_pools (lock_status, matched_at);

-- 4. Poller cycle audit & credit spend log (service-role only)
CREATE TABLE IF NOT EXISTS public.poller_cycles (
  id bigserial PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL CHECK (status IN ('ok', 'throttled', 'stopped_low_reserve', 'dry_run', 'error')),
  cadence_mode text NOT NULL CHECK (cadence_mode IN ('normal_5m', 'slowdown_10m', 'stopped')),
  discovery_pages_fetched integer NOT NULL DEFAULT 0,
  watchlist_added_count integer NOT NULL DEFAULT 0,
  pools_polled_count integer NOT NULL DEFAULT 0,
  cards_created_count integer NOT NULL DEFAULT 0,
  controls_matched_count integer NOT NULL DEFAULT 0,
  resolutions_processed_count integer NOT NULL DEFAULT 0,
  credits_used_this_cycle integer NOT NULL DEFAULT 0,
  credits_remaining_key_api integer,
  http_429_count integer NOT NULL DEFAULT 0,
  error_summary text
);

CREATE INDEX IF NOT EXISTS idx_poller_cycles_started_at
  ON public.poller_cycles (started_at DESC);

-- 5. Cached fallback payloads for CoinGecko resilience (service-role only)
CREATE TABLE IF NOT EXISTS public.api_cache (
  cache_key text PRIMARY KEY,
  endpoint text NOT NULL,
  payload_json jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Wallet Report Card 10-minute cache (service-role only)
CREATE TABLE IF NOT EXISTS public.wallet_pnl_cache (
  wallet_address text PRIMARY KEY,
  payload_json jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

-- Row-Level Security & explicit role privileges
ALTER TABLE public.pool_watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.control_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poller_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_pnl_cache ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pool_watchlist FROM anon, authenticated;
REVOKE ALL ON public.feed_cards FROM anon, authenticated;
REVOKE ALL ON public.control_pools FROM anon, authenticated;
REVOKE ALL ON public.poller_cycles FROM anon, authenticated;
REVOKE ALL ON public.api_cache FROM anon, authenticated;
REVOKE ALL ON public.wallet_pnl_cache FROM anon, authenticated;

-- Public anon read access is strictly limited to SELECT on feed_cards.
-- (Phase 5 will add SELECT on control_pools when the Evidence panel ships.)
GRANT SELECT ON public.feed_cards TO anon, authenticated;

DROP POLICY IF EXISTS "Public read feed_cards" ON public.feed_cards;
CREATE POLICY "Public read feed_cards"
  ON public.feed_cards
  FOR SELECT
  TO anon, authenticated
  USING (true);

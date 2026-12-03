export const FADE_CONFIG = Object.freeze({
  // Discovery & watchlist
  WATCHLIST_DISCOVERY_PAGES: 5,
  WATCHLIST_MIN_H1_VOL_USD: 4000,
  POOL_MAX_AGE_HOURS: 24,
  FRESH_POOL_MAX_AGE_HOURS: 3,

  // Polling & card caps
  POLL_CAP_NORMAL_N: 60,
  POLL_CAP_SLOWDOWN_N: 25,
  MAX_CARDS_NORMAL_M: 3,
  MAX_CARDS_SLOWDOWN_M: 2,

  // Qualifying buy & liquidity gates
  BUY_MIN_USD: 250,
  OHLCV_PRIOR_1H_MIN_USD: 5000,
  CARD_DEDUPE_HOURS: 24,

  // Credit budget & automatic safety thresholds
  CYCLE_CREDITS_TARGET: 100,
  CYCLE_CREDITS_HARD_CAP: 130,
  CREDIT_SLOWDOWN_THRESHOLD: 120000,
  CREDIT_STOP_RESERVE: 20000,
  HOURLY_KEY_CHECK_INTERVAL_MINUTES: 60,

  // Scoring, horizons (from lock_time = card_time + 5m), & leaderboard
  PICK_WINDOW_MINUTES: 5,
  HORIZON_MINUTES: Object.freeze({
    '+15m': 15,
    '+1h': 60,
    '+4h': 240,
  }),
  FLAT_ZONE_PCT: 0.5,
  MISSING_CANDLE_LOOKBACK_MINUTES: 3,
  LEADERBOARD_MIN_RESOLVED_PICKS: 10,

  // API evidence & Wallet Report Card cache
  MAX_EVIDENCE_JSON_BYTES: 2048,
  WALLET_CACHE_TTL_MINUTES: 10,
});

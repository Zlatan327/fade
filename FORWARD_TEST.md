# Pre-Registered Forward Test Rule (FADE)

**Status:** Locked prior to live data collection  
**Registered Date:** 2026-12-03  
**Reference:** `SPEC.md` Sections 3.D, 4, 7 (Phase 0), and Decisions (Dec 3)

## Pre-Registered Rule (Verbatim)

Primary rule: any buy of at least $250 that passes the liquidity gate on a pool aged 3 hours or less. Outcome: price change from the lock price (card time + 5 minutes) to +15m, +1h and +4h, from 1-minute OHLCV, with missing-data voiding as in 3.D. Controls: for each buy, a pool of the same age bracket with no qualifying buy in the window, matched on volume in the previous hour, measured over the same clock window as the matched buy. Verdict 'supported' only if the +1h difference interval, clustered by pool and by wallet, excludes zero. No rule changes after data arrives.

## Operational Definitions Locked Before Data Collection

- **Liquidity gate:** At least $5,000 trading volume in the hour prior to the buy, computed from 1-minute OHLCV.
- **Uniqueness:** At most one card/qualifying buy recorded per pool per 24 hours.
- **Lock and horizon timestamps (`Decisions (Dec 3)`):** `lock_time = card_time + 5 minutes` (where `card_time` equals detection time). Resolution outcomes at `+15m`, `+1h`, and `+4h` are measured from `lock_time` (`lock_time + 15m`, `lock_time + 1h`, `lock_time + 4h`).
- **OHLCV candle lookup and voiding (Section 3.D):** Lock and resolution prices use the close of the 1-minute candle at the target minute, or the last candle at or before it within 3 minutes before the target. If no candle exists within 3 minutes before the target, the observation is voided and excluded.
- **Decisive vs. flat zone (`Decisions (Dec 3)`):** Moves with `|change| <= 0.5%` are flat (score `0`, excluded from base rate `p`); decisive moves mean `|change| > 0.5%`.
- **Integrity rule:** Outcome fields remain `null` at card insertion (`TEST-03`), matched control pools are logged from day one, and no rule changes are permitted once forward-test data begins arriving.

# Project Status: FADE

## Current Phase
- **Phase 0 — Lock the Foundation** (Task 1 completed; ready for Task 2 upon approval)

## What's Done
- Reviewed master product brief (`SPEC.md`) and locked Dec 3 decisions:
  - Horizons (`+15m`, `+1h`, `+4h`) measured from `lock_time` (`card_time + 5 minutes`).
  - Base rate `p` computed per pool-age bucket (`≤3h`, `3–24h`) and horizon over trailing 7 days using resolved qualifying buy cards (one count per card); flat zone `|change| <= 0.5%` scores `0` and is excluded from `p`; decisive means `|change| > 0.5%`.
  - Leaderboard minimum resolved picks set to `10` (single configurable constant); `"beats the base rate"` = average points per resolved pick `> 0` (edge per pick); display total points, resolved pick count, and edge per pick.
  - Env template standardized as `.env.example` with `.gitignore` ignoring `.env*` while allowing `.env.example`.
- Initialized local Git repository (`main` branch, no remote) with foundation docs:
  - `SPEC.md` (with `Decisions (Dec 3)`)
  - `FORWARD_TEST.md` (pre-registered rule locked)
  - `ACCEPTANCE.md` (Definition of Done, Phase 0–7 gates, `TEST-01`–`TEST-21`)
  - `.gitignore` & `.env.example`
  - `STATUS.md`

## What's Next
- **Phase 0 — Task 2:** Add CI secret scanner workflow and automated verification tests for environment/repository configuration.
- **Phase 0 — Task 3:** Probe CoinGecko API rate limits/credit budget (`new_pools` + `pools/{pool}/trades` + `ohlcv/minute`), GitHub Actions cron reliability, and Vercel Free Plan constraints.
- **Phase 0 — Task 4:** Re-run backtest for `≤3h` and `3–24h` buckets at 10-minute entry delay (`$5,000` volume gate, max 1 buy/pool/day, decisive outcomes only) and record seed `p` values.
- **Phase 0 — Task 5:** Scaffold minimal Phase 0 Next.js baseline, run tests and production build, and deploy Phase 0 baseline to Vercel.

## Decisions Needed From Me
_None right now._

## Known Risks
- GitHub Actions cron timing unverified
- CoinGecko credit budget unverified

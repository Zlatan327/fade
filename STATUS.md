# Project Status: FADE

## Current Phase
- **Phase 1 — Data Logging Engine & Poller** (Task 1 completed locally; Task 3b GitHub cron probe collecting data in parallel; Phase 0 Tasks 4–5 remain queued)

## What's Done
- **Phase 0 — Tasks 1–3b:**
  - Initialized repo, CI secret scanner (`gitleaks`), local secret scanner (`npm run secret-scan`), repo/env Vitest checks, CoinGecko API feasibility probe (`481,423` real remaining credits; `N=60`/`M=3`/`100` target/`130` hard cap/`120,000` slowdown/`20,000` stop reserve), rewritten noreply commit history pushed to `https://github.com/Zlatan327/fade`, and active `cron-timing-probe.yml` workflow + `scripts/probe-gh-cron.mjs`.
- **Phase 1 — Task 1 (Supabase Schema & Poller Skeleton):**
  - Added `supabase/migrations/0001_phase1_schema.sql` with all 6 tables (`pool_watchlist`, `feed_cards`, `control_pools`, `poller_cycles`, `api_cache`, `wallet_pnl_cache`), NULL outcome defaults (`TEST-03`), 24h rolling card-uniqueness trigger (`TEST-15`), `<= 2048` byte `api_evidence_json` check, and strict RLS (`anon` gets `SELECT`-only on `feed_cards`; all other 5 tables service-role only; zero `INSERT`/`UPDATE`/`DELETE` for `anon`).
  - Added `supabase/SETUP.md` (project creation, `.env.local` instructions, SQL migration guide, and free-tier daily row/storage estimate: `~11–35 MB` over 10 days vs `500 MB` limit).
  - Added `lib/config.mjs`, `lib/env.mjs`, `lib/coingecko-client.mjs` (130-credit hard cap, 429 backoff, key-free trimmed evidence builder), `lib/supabase-admin.mjs`, `scripts/check-supabase.mjs` (prints only `connected` or sanitized error, verifies live RLS denial), and `scripts/poller.mjs` skeleton (`detectAndCreateCards` and `resolvePendingHorizons` kept as thin stubs).
  - Added `tests/phase1-schema.test.mjs` covering schema/RLS SQL invariants, config constants, budgeted client/evidence trimming, mocked RLS connection checks, and poller dry-run stubs.

## What's Next
- **User Action (Supabase):** Create Supabase project, save the 3 keys in `.env.local`, apply `supabase/migrations/0001_phase1_schema.sql`, and run `npm run check:supabase`.
- **Phase 0 — Task 3b measurement & Tasks 4–5:** Inspect `node scripts/probe-gh-cron.mjs` once 6+ scheduled runs accumulate (`median < 7m`, `>15m` rare); run backtest re-run (`Task 4`) and minimal Next.js Vercel deploy (`Task 5`) when ready.
- **Phase 1 — Task 2:** Implement live `new_pools` watchlist refresh, `/trades` detection, 1m OHLCV `$5,000` gate, 24h dedupe, control-pool matching, and `+5m`/`+15m`/`+1h`/`+4h` resolution job.

## Decisions Needed From Me
_None right now._

## Known Risks
- GitHub Actions cron timing probe deployed; real delay/skip distribution collecting (PASS = median `< 7m`, gaps `> 15m` `<= 5%`)
- High Solana pool creation rate (`~34,515/day`) prevents scanning all `≤24h` pools; mitigated by `N = 60` / `M = 3` watchlist + `120,000` slowdown / `20,000` stop guards (audit real 24h Supabase credit log in Phase 1)

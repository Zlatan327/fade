# Project Status: FADE

## Current Phase
- **Phase 0 — Lock the Foundation** (Task 3b deployed: cron timing probe live on `main`; ready to review Phase 1 Task 1 plan)

## What's Done
- **Task 1 — Repo Foundation:**
  - Reviewed master product brief (`SPEC.md`) and locked Dec 3 decisions (`lock_time` horizon anchor, card-level `p` with `|change| <= 0.5%` flat zone, leaderboard min `10` resolved picks & edge per pick, `.env.example` template).
  - Initialized local Git repository (`main` branch, no remote) with `SPEC.md`, `FORWARD_TEST.md`, `ACCEPTANCE.md`, `.gitignore`, `.env.example`, and `STATUS.md`.
- **Task 2 — CI Secret Scanner & Repo/Env Tests:**
  - Added `.github/workflows/secret-scan.yml` running `gitleaks/gitleaks-action@v2` on every `push` and `pull_request` (`fetch-depth: 0`).
  - Added local Node secret scanner `scripts/secret-scan.mjs` (`npm run secret-scan`) scanning tracked/staged files and git history for key patterns and disallowed `.env*` files (and running `gitleaks` automatically if installed).
  - Added minimal `package.json` (`vitest` only, `package-lock.json` committed, `node_modules/` ignored) and `tests/repo-config.test.mjs` verifying foundation docs, `.env.example`, `.gitignore`, zero repo/history secret leaks, and runtime-built synthetic secret detection.
- **Task 3a — CoinGecko API Feasibility Probe & Watchlist Budget Decision:**
  - Added and committed `scripts/probe-coingecko.mjs` (capped at 200 requests, 429 backoff, early error abort, zero key output).
  - Live probe results (`GET /key` + `new_pools` + `/trades` + `/ohlcv/minute` + `simple/token_price`):
    - Real credits remaining at end of probe: `481,423` (of `500,000` Analyst monthly plan, `500` RPM).
    - Requests made: `144` (`2` `/key` calls at `0` credits + `142` `/onchain/...` calls consuming `141` credits via `/key` delta; per-request credit headers `unknown`/absent; `0` errors; `0` HTTP 429s at `91.2` RPM).
    - Pool & gate metrics: `100` `new_pools` pages (`1,979` pools) only reached `1.38h` back (`~4,314` est `≤3h`, `~34,515` est `≤24h`; `248` had `volume_usd.h1 >= $5,000`, `276 >= $4,000`; `links.next` omitted so pagination uses `?page=N`). On the 20 newest pools: `1,178` trades (`cursor` pagination verified), `132` buys `>= $250`, `82` passed the `$5,000` prior-hour 1m OHLCV gate across `3` unique pools, `simple/token_price` returned `19/20` tokens in 1 call.
  - Locked Dec 3 watchlist & credit budget decision in `SPEC.md`: `N = 60` watchlist pools/cycle, `M = 3` new cards/cycle, `100` target / `130` hard cap credits/cycle (`~81–90` est including resolutions & controls), `120,000` remaining slowdown threshold, `20,000` demo/Wallet Report Card stop reserve, per-cycle Supabase credit logging, visitor CoinGecko isolation (10m-cached/rate-limited Wallet Report Card exception), and `"watching the most active new Solana pools"` UI copy.
- **Task 3b — Pre-Push Audit, GitHub Push & Cron Timing Probe:**
  - Rewrote commit history to GitHub noreply identity (`Zlatan327 <140548986+Zlatan327@users.noreply.github.com>`), scanned all tracked files and commit messages for PII/hostnames/secrets (0 findings), and pushed `main` to `https://github.com/Zlatan327/fade`.
  - Added read-only `.github/workflows/cron-timing-probe.yml` (zero secrets, no `pull_request_target`, `permissions: contents: read`, no commits) and `scripts/probe-gh-cron.mjs` (`PASS` criteria: median gap `< 7` min and gaps `> 15` min rare `<= 5%`), plus unit tests in `tests/cron-probe.test.mjs`.

## What's Next
- **Phase 0 — Task 3b measurement:** Let `cron-timing-probe.yml` accumulate scheduled runs and run `node scripts/probe-gh-cron.mjs` to inspect real gap metrics (`median < 7m`, `>15m` rare).
- **Phase 0 — Task 4:** Re-run backtest for `≤3h` and `3–24h` buckets at 10-minute entry delay (`$5,000` volume gate, max 1 buy/pool/day, decisive outcomes only) and record seed `p` values.
- **Phase 0 — Task 5:** Scaffold minimal Phase 0 Next.js baseline, run tests and production build, and deploy Phase 0 baseline to Vercel.
- **Phase 1 — Task 1 (Plan Ready):** Supabase PostgreSQL schema and poller skeleton.

## Decisions Needed From Me
_None right now._

## Known Risks
- GitHub Actions cron timing probe deployed; real delay/skip distribution collecting (PASS = median `< 7m`, gaps `> 15m` `<= 5%`)
- High Solana pool creation rate (`~34,515/day`) prevents scanning all `≤24h` pools; mitigated by `N = 60` / `M = 3` watchlist + `120,000` slowdown / `20,000` stop guards (audit real 24h Supabase credit log in Phase 1)

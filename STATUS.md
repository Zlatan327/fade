# Project Status: FADE

## Current Phase
- **Phase 0 — Lock the Foundation** (Task 2 completed; ready for Task 3 upon approval)

## What's Done
- **Task 1 — Repo Foundation:**
  - Reviewed master product brief (`SPEC.md`) and locked Dec 3 decisions (`lock_time` horizon anchor, card-level `p` with `|change| <= 0.5%` flat zone, leaderboard min `10` resolved picks & edge per pick, `.env.example` template).
  - Initialized local Git repository (`main` branch, no remote) with `SPEC.md`, `FORWARD_TEST.md`, `ACCEPTANCE.md`, `.gitignore`, `.env.example`, and `STATUS.md`.
- **Task 2 — CI Secret Scanner & Repo/Env Tests:**
  - Added `.github/workflows/secret-scan.yml` running `gitleaks/gitleaks-action@v2` on every `push` and `pull_request` (`fetch-depth: 0`).
  - Added local Node secret scanner `scripts/secret-scan.mjs` (`npm run secret-scan`) scanning tracked/staged files and git history for key patterns and disallowed `.env*` files (and running `gitleaks` automatically if installed).
  - Added minimal `package.json` (`vitest` only, `package-lock.json` committed, `node_modules/` ignored) and `tests/repo-config.test.mjs` verifying foundation docs, `.env.example`, `.gitignore`, zero repo/history secret leaks, and runtime-built synthetic secret detection.

## What's Next
- **Phase 0 — Task 3:** Probe CoinGecko API rate limits/credit budget (`new_pools` + `pools/{pool}/trades` + `ohlcv/minute`), GitHub Actions cron reliability, and Vercel Free Plan constraints.
- **Phase 0 — Task 4:** Re-run backtest for `≤3h` and `3–24h` buckets at 10-minute entry delay (`$5,000` volume gate, max 1 buy/pool/day, decisive outcomes only) and record seed `p` values.
- **Phase 0 — Task 5:** Scaffold minimal Phase 0 Next.js baseline, run tests and production build, and deploy Phase 0 baseline to Vercel.

## Decisions Needed From Me
_None right now._

## Known Risks
- GitHub Actions cron timing unverified
- CoinGecko credit budget unverified

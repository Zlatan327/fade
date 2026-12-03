MASTER PRODUCT BRIEF: FADE

Ride or Fade Live Solana Launches

# Document Metadata

| Parameter | Specification |
| --- | --- |
| **Target Event** | CoinGecko x Superteam Long Tail Hackathon (Dec 1 – Dec 15, 2026; submit on Superteam Earn before Dec 15, 2026, 23:59 UTC) |
| **Target Track** | Consumer Apps |
| **Form Factor** | Mobile-First Web App (Next.js) on Vercel Free Plan |
| **Core Stack** | Next.js 15, Solana Wallet Adapter, Supabase, Solana Memo Program, CoinGecko API |
| **Team** | 1 builder; code written with AI assistance and verified by automated tests |

# 1. Executive Summary & Core Thesis

FADE is a paper-trading social game built on live Solana DEX buys. FADE programmatically posts a live card whenever any wallet executes a buy of at least $250 on a Solana pool aged 24 hours or less (pools aged 3 hours or less labeled "FRESH POOL", pools aged 3 to 24 hours labeled otherwise; older pools are out of scope for v1). To prevent card spam, at most one card is posted per pool per 24 hours (first qualifying buy of at least $250). A buy qualifies only if the pool had at least $5,000 trading volume in the hour before the buy (computed from 1-minute OHLCV). Users choose RIDE or FADE within 5 minutes of card posting with one tap, using simulated points. Picks are signed with the user's Solana wallet and recorded on-chain as Memo receipts, serving as a timestamped on-chain commitment to the signed pick. Entry prices (at lock: detection + 5 minutes) and resolution prices (+15 minutes, +1 hour, +4 hours) are read from 1-minute pool OHLCV data. Results are scored from 1-minute pool OHLCV data at +15 minutes, +1 hour, and +4 hours, weighted by trailing base rates (seeded from backtest results at 10-minute entry delay until live data accumulates) so users score by beating expectations, and a leaderboard ranks users with a minimum resolved pick threshold.

Built for the CoinGecko x Superteam Long Tail Hackathon (Dec 1 – Dec 15, 2026; submission via Superteam Earn before Dec 15, 2026, 23:59 UTC) under the Consumer Apps track, FADE runs on Solana and mandates "Data by CoinGecko API" attribution across all feeds.

# Definition of Done

- **Hard rules: **working Solana product on a public Vercel URL; no API keys in the repo, git history or client bundle; 'Data by CoinGecko API' on every data screen and inside every generated image; not a reskin of the Consumer Apps recipe; submitted on Superteam Earn before Dec 15, 23:59 UTC (target: the morning of Dec 15).

- **Quality bar: **works on mobile; clean loading, empty and error states; a cached fallback so the demo still works after the free API key expires on Dec 31; a 'Show the API' toggle on every number.

- **Honesty bar: **every claim in the app traces to the backtest results file or the live forward test; no wording that implies prediction, profit or financial advice; simulated points only.

- **Process bar: **every phase ends deployed to production; each module has passing tests before it counts as done; one builder, code written with AI assistance and verified by tests; keys are never pasted into any AI chat or document.

Differentiation from the Consumer Apps recipe: while standard wallet viewers provide passive telemetry, FADE's core is the live feed of wallet-agnostic DEX buys, signed picks, on-chain receipts, and base-rate-weighted outcomes. An optional Wallet Report Card showing neutral, unranked historical stats (loss rate, trade counts, realized PnL as reported by CoinGecko) for any pasted Solana wallet serves as a secondary feature with no scores or labels.

# 2. User & Core Loop

Target Users: Solana traders, meme coin enthusiasts, and crypto social media followers watching decentralized exchange activity and new token pool launches.

- **1. Spot Buy:** FADE detects a buy of at least $250 on a Solana pool aged 24 hours or less via CoinGecko pool trades endpoints, provided the pool had at least $5,000 trading volume in the hour before the buy (from 1-minute OHLCV) and no card has been posted for that pool in the last 24 hours.

- **2. Post Card:** A live feed card is posted automatically with pool age ("FRESH POOL" for ≤3h), buy size, pre-buy 1h price change (if available), detection price, and detection delay.

- **3. Make Pick:** The user taps RIDE or FADE and chooses a horizon (+15m, +1h or +4h) within a 5-minute window of card posting using simulated points.

- **4. Sign Receipt:** The pick is signed via Solana Wallet Adapter and recorded as a timestamped on-chain commitment to the signed pick on the Solana Memo program.

- **5. Resolution ****&**** Leaderboard:** Outcome is evaluated at +15m, +1h, and +4h horizons via 1-minute pool OHLCV data; points are weighted by trailing 7-day pool-age base rates (seeded at 10-minute entry delay), updating the leaderboard for users meeting minimum resolved pick counts.

# 3. Core Mechanics

## A. Live Buy Feed

The backend monitors new Solana pools aged 24 hours or less and fetches cursor-paginated pool trades on a scheduled 5-minute poller running exclusively on GitHub Actions in production. When any wallet executes a buy of at least $250, FADE verifies liquidity ($5,000+ volume in prior hour from 1-minute OHLCV) and 24-hour card uniqueness before generating a live card. Cards display time, pool, token, shortened wallet address, pool age ("FRESH POOL" for ≤3h, 3-24h otherwise), buy size, pre-buy 1h price move (if available), detection price, and detection delay. Users submit paper-trading picks (RIDE or FADE) within a 5-minute window of card posting.

## B. On-Chain Receipts (Solana Memo Program)

Every pick requires 1-tap wallet signing where the user signs a message (with no network fee). The server fee-payer key (stored in Vercel environment variables) posts the Memo transaction on-chain (Network: devnet). This serves as a timestamped on-chain commitment to the signed pick. Entry prices (at lock: detection + 5 minutes) and resolution prices (+15m, +1h, +4h) are read from 1-minute pool OHLCV data. Entry prices, base rates, and scores are computed by the app from CoinGecko data and are not on-chain. Generated receipt images include "Data by CoinGecko API" attribution and a shareable link.

### Pick Payload

The signed message string posted to the Memo program follows a structured format containing: app identifier ("FADE"), card ID, pool address, token address, side (RIDE or FADE), horizon (+15m, +1h, or +4h), nonce, expiry (card_time + 5 minutes), pick timestamp (ISO 8601), and user wallet address. The server rejects expired payloads and reused nonces, and the horizon cannot be changed after signing. Card time equals detection time; lock = card time + 5 minutes.

## C. Wallet Report Card

Users can paste any public Solana address to generate an optional neutral historical lookup displaying raw loss rate, trade counts, and realized PnL as reported by CoinGecko, without assigned scores, labels, or predictive claims.

## D. Scoring

**Goal: **The game cannot be won by always picking the common side.

**Definition: **Pick window is 5 minutes. Entry price is the lock price snapshot (detection + 5 mins) read from 1-minute pool OHLCV data. User chooses the horizon (+15m, +1h, or +4h). p is the trailing 7-day fraction of decisive outcomes (moves outside ±0.5%) lower than the lock price in the same pool-age bucket (≤3h or 3-24h), clamped to 0.05 to 0.95. A correct FADE earns 100 x (1 - p) points and a wrong FADE loses 100 x p. RIDE is the mirror image: a correct RIDE earns 100 x p and a wrong RIDE loses 100 x (1 - p). This is calibrated so that always picking the same side has about zero expected score at the base rate. Price moves within ±0.5% score 0. Lock and resolution prices use the close of the 1-minute candle at the target minute, or the last candle at or before it. If no candle exists within 3 minutes before the target, the pick is voided: it scores 0 and is excluded from the base rate. Pools that stop trading are therefore excluded, so displayed base rates understate how often prices fall. Until at least 200 live resolved buys exist per pool-age bucket and horizon, seed p from backtest results at 10-minute entry delay. Leaderboards enforce a minimum number of resolved picks. Leaderboard also shows picks that beat the base rate, not only raw points.

## E. Cached Fallback

To ensure system availability and uninterrupted demo capability even if API rate limits or credit limits are hit (such as after free API key expiration), the application caches feed cards, price snapshots, and base rates. Fallback cached data seamlessly fills empty UI states when live endpoint calls fail.

## F. Show the API

A global UI toggle exposes raw CoinGecko API request URLs, response payloads, and cached timestamps directly on feed cards for complete data transparency. Note: API keys are strictly removed from displayed request URLs, request headers are never shown, and response payloads display trimmed fields relevant to the data card.

# 4. Evidence Panel & Forward Logger

The Evidence panel presents strictly empirical findings from results.md in the backtest repository [TBD: final confirmed numbers after re-run]:

- **Wallet Loss Score Predictiveness:** Not supported as a predictor (Spearman rho 0.17, p 0.24, ~49 wallets).

- **Tracked-Wallet Buys vs Random Controls:** Raw difference of ~13 to 16 points at +1h on the same pool, shrinking to ~1 to 3 points (interval includes zero) after excluding the 5 busiest wallets, and reversing to ~ -5 points (interval includes zero) when controls were matched on pre-buy 1h price move.

- **Wallet-Agnostic Pool Base Rates:** Buys by ~1,370 untracked wallets on proxy-filtered pools were followed by lower prices at +1h in ~86% of cases (~95% on pools ≤3h, ~72% on older pools); random-time controls on the same pools were ~61% overall and ~70% on young pools. Tracked wallets did not behave differently from untracked ones.

- **Analytical Limits ****&**** Caveats:** Momentum matching could not be run on the youngest pools due to lack of price history, so the young-pool figure is a descriptive base rate, not a proven edge from buying. Alternative explanations include general decay of new memecoin pools, reversal of a buy's own price impact, and unexitable rugs. Sample spans 10 days. High win rate does not equal profit (many tokens cannot be shorted).

**Pre-Registered Forward Test: **Primary rule: any buy of at least $250 that passes the liquidity gate on a pool aged 3 hours or less. Outcome: price change from the lock price (card time + 5 minutes) to +15m, +1h and +4h, from 1-minute OHLCV, with missing-data voiding as in 3.D. Controls: for each buy, a pool of the same age bracket with no qualifying buy in the window, matched on volume in the previous hour, measured over the same clock window as the matched buy. Verdict 'supported' only if the +1h difference interval, clustered by pool and by wallet, excludes zero. No rule changes after data arrives.

**Control Sampling: **Each poller cycle records, for every card, one matched control pool and its lock-equivalent price; control data is logged from the first day.

# 5. CoinGecko Integration Map

FADE leverages the CoinGecko Analyst API key to discover new Solana network pools, poll cursor-paginated pool trades for ≥$250 buys, fetch 1-minute OHLCV candles, and serve optional wallet lookups. Polling executes every 5 minutes on GitHub Actions in production with API credit usage monitoring and strict rate-limit caps.

| Feature | CoinGecko Endpoint | Purpose |
| --- | --- | --- |
| **New Pool Discovery** | GET /onchain/networks/solana/new_pools | Discovers newly created Solana liquidity pools programmatically. |
| **Pool Trade Polling** | GET /onchain/networks/solana/pools/{pool_address}/trades | Fetches cursor-paginated trades per pool to detect buys ≥$250 and record buy metadata. |
| **Wallet Report Card** | GET /onchain/wallets/{address}/pnl?networks=solana | Queries raw historical PnL, loss rate, and trade counts for optional neutral lookup. |
| **Pool 1-Minute OHLCV** | GET /onchain/networks/solana/pools/{pool_address}/ohlcv/minute | Used for the liquidity gate, lock price, resolution and control sampling. |
| **Live Price Snapshot** | GET /onchain/simple/networks/solana/token_price/{addresses} | Used only for the price shown live on cards, not for scoring. |
| **Token Liquidity Filter** | GET /onchain/networks/solana/tokens/{address} | Optional metadata lookup [VERIFY]. |

# 6. Architecture & Guardrails

## A. Technical Stack

- **Frontend ****&**** Deployment:** Next.js 15 (App Router), Tailwind CSS, Framer Motion, deployment on Vercel free tier.

- **Wallet ****&**** On-Chain Logging: **Solana Wallet Adapter for 1-tap message signing (no user fee). Server fee-payer key in Vercel env vars posts Memo transactions to Solana devnet, creating timestamped on-chain commitments to signed picks. Entry prices, base rates, and scores are calculated off-chain using CoinGecko data. Receipt images feature "Data by CoinGecko API" attribution and share links.

- **Backend, Storage ****&**** Scheduler: **Supabase PostgreSQL database paired with GitHub Actions running a scheduled 5-minute poller in production (local scheduler for development only) [VERIFY reliability and credit use] to fetch new pools and pool trades.

## B. Data Integrity Guardrails

- **Data Logging Schema:** For each qualified buy (≥$250), stores timestamp, pool, token, shortened wallet, pool age, buy size, pre-buy 1h price change (if available), detection price, and detection delay.

- **On-Chain Memo Verification: **User picks are signed and posted via the Solana Memo program, serving as a timestamped on-chain commitment to the signed pick.

- **Neutral Framing:** UI focuses strictly on empirical data and simulated point performance with zero legal accusations or provocative language.

# 7. Execution Plan (Dec 2-15 Solo Builder)

| Phase | Dates | Deliverables | Gate |
| --- | --- | --- | --- |
| **Phase 0** | **Dec 3** | **Lock the Foundation**• Foundation items plus backtest re-run with 3-to-24h bucket at 10-minute entry delay, $5,000 volume gate, max 1 buy per pool per day, decisive outcomes only; record seed values for p per bucket and horizon. • Write the pre-registered forward-test rule into the repo as FORWARD_TEST.md: Primary rule: any buy of at least $250 that passes the liquidity gate on a pool aged 3 hours or less. Outcome: price change from the lock price (card time + 5 minutes) to +15m, +1h and +4h, from 1-minute OHLCV, with missing-data voiding as in 3.D. Controls: for each buy, a pool of the same age bracket with no qualifying buy in the window, matched on volume in the previous hour, measured over the same clock window as the matched buy. Verdict 'supported' only if the +1h difference interval, clustered by pool and by wallet, excludes zero. No rule changes after data arrives. • Probe [VERIFY]: whether new pools plus pool trades can detect buys within the plan's rate limit and monthly credits; reliability of GitHub Actions scheduled runs; Vercel free-plan limits (cron is limited, no continuous workers). • Create a fresh repository with .gitignore, env.example, a secret scanner in CI, SPEC.md and ACCEPTANCE.md. • Run tests: automated verification of environment and repo configuration. | detection works inside the credit budget; if not, reduce pools or slow the cycle before building more |
| **Phase 1** | **Dec 4 – Dec 5** | **Data Logging Engine ****&**** Poller**• Build poller, gate, dedupe, schema, resolution job from 1-minute OHLCV with missing-data rule, control-pool sampling each cycle, minimal deployed read-only live feed on Vercel. • Run tests: poller unit tests and schema integration tests. | 24 hours of buys, controls, resolved outcomes; feed live; no unhandled API errors |
| **Phase 2** | **Dec 6 – Dec 7** | **Base-Rate Scoring ****&**** Pick Logic**• Implement base-rate calculator, scoring service, pick API with signature verification, nonce replay protection, expiry and window enforcement, one pick per card, leaderboard logic. • Run tests: unit and integration tests for scoring engine and pick API validation. | all unit and integration tests for base-rate scoring and pick verification pass successfully |
| **Phase 3** | **Dec 8 – Dec 9** | **On-Chain Receipts (Solana Memo)**• Implement wallet connect, signed picks end-to-end, server fee-payer Memo to devnet, receipt images with attribution. • Run tests: signature verification and Memo transaction end-to-end tests. | signed pick creates valid on-chain Memo transaction verified on Solana devnet explorer |
| **Phase 4** | **Dec 10 – Dec 11** | **Frontend ****&**** Transparency UI**• Build mobile UI polish, pick timer, leaderboard UI, Show the API toggle, cached fallback. • Run tests: UI component, timer, and fallback data integration tests. | feed updates seamlessly in mobile UI; API toggle and cached fallback operate without errors |
| **Phase 5** | **Dec 12** | **Evidence Panel ****&**** Wallet Lookup**• Build Evidence panel with live forward-test counter, optional Wallet Report Card. Feature freeze end of Dec 12. • Run tests: evidence panel data rendering and wallet lookup input validation tests. | Evidence panel reflects verified results file; wallet lookup renders without predictive language |
| **Phase 6** | **Dec 13 – Dec 14** | **Testing, Resiliency ****&**** Production Prep**• Hardening, secret scan, README, env.example, failure drill with API disabled, record 2-minute demo video on Dec 14. • Run tests: complete regression test suite TEST-01 to TEST-21. | 100% test suite pass rate; secret scanner confirms zero key leaks in repo or build |
| **Phase 7** | **Dec 15 morning** | **Submission**• Checklist, final deploy, submit. • Run tests: final production sanity check tests on live URL. | submission confirmed on Superteam Earn platform |

**Cut Order (if behind schedule):**

- 1. Optional Wallet Report Card (secondary lookup feature).

- 2. Dynamic 7-day base rates (fall back to static seed values from backtest).

- 3. Multiple time horizons (+4h horizon; keep +15m and +1h).

- 4. Dynamic receipt share image generation (fall back to text receipt link).

**Never Cut:**

- 1. Live feed of DEX buys (≥$250) on pools ≤24h.

- 2. 5-minute pick window timer for RIDE / FADE.

- 3. On-chain Memo commitment signed via wallet adapter.

- 4. Base-rate-weighted scoring centered at zero.

- 5. "Show the API" transparency toggle.

- 6. Cached fallback for demo resilience.

- 7. "Data by CoinGecko API" attribution.

# 8. Testing Suite

The testing suite ensures robustness against real-world failure modes such as API rate limits, extreme price volatility, invalid wallet address inputs, and on-chain receipt verification delays.

## A. Unit & Integration Tests

Run automated unit tests on the point-calculation service before connecting the UI.

| Test ID | Scenario | Input / Mock Data | Expected Outcome |
| --- | --- | --- | --- |
| **TEST-01** | Centered Scoring Zero Expectation | p = 0.80; Pick = majority side (FADE); Outcome = correct | Earns 100 x (1 - 0.80) = +20 points; expected score at base rate = (0.80 x 20) + (0.20 x -80) = 0 points |
| **TEST-02** | Lookback Isolation | Pick timestamp = T0; trailing base rate calculation | Uses only historical data recorded before T0 |
| **TEST-03** | Forward Logger Integrity | New card insertion in forward test DB | Outcome fields null at creation; no future data stored |
| **TEST-04** | Control Pool Volume Matching | Control pool candidate selection for forward test | Excludes pools containing a qualifying buy during window; matches control pools on volume in the hour before window |
| **TEST-05** | Signature Verification | Pick payload and user signature | Validates cryptographic signature matches wallet address before accepting pick |
| **TEST-06** | Pick Window Enforcement | Pick submission attempt at T = card_time + 5m 01s | Rejects pick as window expired |
| **TEST-07** | One Pick Per Card Limit | Second pick attempt on same card by same wallet | Rejects duplicate pick submission |
| **TEST-08** | Uniform Entry Price | Multiple user picks on same card | All picks use identical lock price snapshot (detection + 5m) from 1-minute OHLCV |
| **TEST-09** | Memo Hash Determinism | Identical pick details and wallet | Produces expected deterministic memo payload structure for verification |
| **TEST-10** | Common-Side Zero Expected Score | Base rate p = 0.85; 100 RIDE picks and 100 FADE picks at base rate | Expected score sums to 0 for both RIDE and FADE strategies |
| **TEST-11** | Flat-Zone Zero Scoring | Price change at horizon = +0.3% (within ±0.5%) | Scores 0 points for both RIDE and FADE |
| **TEST-12** | Attribution Text Presence | Rendered feed card and generated receipt image | Contains 'Data by CoinGecko API' string |
| **TEST-13** | No Secret Key Leakage | Client bundle scan and git repository history | Zero occurrences of private keys or API credentials |
| **TEST-14** | Fallback Data Load | Simulated API 429 / offline network state | Loads cached fallback data without crash or broken UI |
| **TEST-15** | 24-Hour Card Uniqueness Limit | Second qualifying buy on pool P within 24h of card creation | Card creation suppressed; no duplicate card posted |
| **TEST-16** | Liquidity Volume Gate | Buy on pool with $4,200 trading volume in prior hour from 1m OHLCV | Rejected for low liquidity volume (<$5,000 threshold) |
| **TEST-17** | OHLCV Lock & Resolution Pricing | 1-minute OHLCV candles for lock and resolution timestamps | Price snapshots match exact close price of target minute candle |
| **TEST-18** | Nonce Replay Protection | Second pick submission attempt using an already processed nonce | Server rejects pick payload due to reused nonce |
| **TEST-19** | Expired Payload Rejection | Pick submission attempt where timestamp exceeds expiry (card_time + 5m) | Server rejects pick payload as expired |
| **TEST-20** | Horizon Immutability | Attempt to modify selected horizon (+15m, +1h, +4h) after message signing | Rejects modification; signed horizon remains locked |
| **TEST-21** | Missing Candle Data Voiding | Target minute pricing query where no 1m OHLCV candle exists within 3m before target | Pick is voided (scores 0 points) and excluded from base rate calculations |

## B. Resiliency & Fallback Tests

- **API Rate-Limit Handling:** Worker handles HTTP 429 backoff gracefully and serves cached price snapshots without interrupting UI feed.

- **Low Liquidity Token Gate:** Poller rejects buys on pools below minimum liquidity filters [VERIFY].

- **Non-Solana Address Fallback:** Cleanly handles cross-chain or invalid wallet lookups without unhandled exceptions.

# 9. Risks & Open Questions

- **Base-Rate Dominance:** Unweighted scoring causes an "always-fade" strategy to dominate; scoring must enforce trailing base-rate weighting.

- **Memecoin Liquidity ****&**** Execution:** High paper win rates on new pools do not imply real trading profit due to unexitable rugs, slippage, and the fact that many tokens cannot be shorted.

- **Descriptive Backtest Evidence:** Backtest figures reflect descriptive base rates rather than proven edge from buying, as momentum matching cannot be run on brand-new pools.

- **Solo Builder Bandwidth:** Executing poller setup, base-rate scoring, and forward-test logging within the 14-day hackathon window.

- **Vercel ****&**** API Limits:** Polling must execute off Vercel (e.g. GitHub Actions) with strict API credit caps to stay within free-tier resource limits [VERIFY].

- **Leaderboard Farming: **Risk of users creating multiple wallets to farm score positions on opposite picks.

- **Detection ****&**** Poller Latency: **Detection delays or poller lateness could shift the effective lock price and alter empirical base rates.

# 10. Submission Checklist

- **Working Product on Vercel URL: **Mobile-first Next.js web application deployed live on public Vercel URL.

- **Secrets ****&**** Key Safety: **No API keys or private keys in repo, git history, or client bundle; env.example provided.

- **CoinGecko API Attribution: **'Data by CoinGecko API' clearly displayed across all live screens, feed cards, and generated receipt images.

- **Originality ****&**** Documentation: **Not a reskin of standard consumer app templates; README lists endpoints; cached fallback verified; Evidence panel included.

**Demo Video ****&**** Submission: **Demo video attached and submitted on Superteam Earn before Dec 15, 2026, 23:59 UTC deadline.

# Decisions (Dec 3)

1. **Backtest Repository:** Location of the backtest repository and `results.md` will be provided when reaching the backtest re-run task; do not block earlier foundation tasks on it.
2. **Horizon Anchor:** Horizons (`+15m`, `+1h`, `+4h`) are measured from `lock_time` (`card_time + 5 minutes`), not from `card_time`. Entry price is the lock price, and `+15m`, `+1h`, and `+4h` are counted from that same moment (`lock_time + 15m`, `lock_time + 1h`, `lock_time + 4h`), so every pick on a card shares one entry price and one resolution price per horizon.
3. **Base Rate (`p`) Unit & Flat Zone:** `p` is computed over resolved qualifying buy cards (one count per card, never weighted by number of picks), separately per pool-age bucket (`≤3h` and `3–24h`) and per horizon (`+15m`, `+1h`, `+4h`), using trailing 7 days. Flat zone: `|change| <= 0.5%` scores `0` and is excluded from `p`. Decisive outcomes mean `|change| > 0.5%`.
4. **Leaderboard & Env Template:** Leaderboard minimum resolved picks is `10`, stored as a single configurable constant. `"Beats the base rate"` equals average points per resolved pick above `0` (edge per pick, since scoring is centered at zero). The leaderboard displays total points, resolved pick count, and edge per pick. The environment template filename is `.env.example` (standard), and `.gitignore` ignores `.env*` while explicitly allowing `.env.example`.
5. **Volume-Filtered Watchlist, Credit Budget & Visitor Isolation (Post-Probe):** FADE watches a volume-filtered watchlist of active new Solana pools, not every pool aged `≤24h` (live probe measured `1,979` new pools in `1.38h`, `~34,515/day`).
   - **Per-cycle discovery & polling caps:** Scan the newest `5` pages of `new_pools` (`5` credits), add pools with `volume_usd.h1 >= $4,000` to a Supabase watchlist, and retain them on the watchlist as they age through the `≤3h` and `3–24h` buckets. Poll `/trades` only for watchlist pools ranked by recent volume, capped at **`N = 60` pools per cycle**. Stop polling a pool for `24` hours after it gets a card.
   - **Card cap & multi-horizon OHLCV batching:** Cap new cards at **`M = 3` per cycle** (`864`/day max). Fetch `/ohlcv/minute` only when a buy `>= $250` is found, and reuse one OHLCV call across multiple horizons where possible (`+15m` covers lock `+5m` & `+15m`, `+1h`, `+4h`; batched `limit=300` control OHLCV at `+4h`).
   - **Budget, hourly `/key` throttling & reserve floor:** Target **`100` credits/cycle** and enforce a **`130` credits/cycle hard cap** through Dec 15 (`3,500` cycles), explicitly covering **both** detection and resolution (`+15m`, `+1h`, `+4h`) + control-pool sampling. Read `GET /key` (`0` credits) hourly: automatically slow down (e.g., 10-minute cadence, `N = 25`, `M = 2`) if `current_remaining_monthly_calls` drops below **`120,000`** (configurable constant), and keep **`~20,000` credits in reserve** for demo day and the Wallet Report Card (the poller must stop itself if remaining credits fall below this reserve). Log credits spent per cycle in a Supabase table to audit real spend against estimates after the first 24 hours and adjust `N` / `M` if needed.
   - **Visitor isolation:** Website visitors never trigger CoinGecko calls; every page and API route served by the app reads only from Supabase, and only the poller talks to CoinGecko. The single exception is the optional Wallet Report Card, which must be rate-limited per visitor and cached for `10` minutes per address.
   - **UI wording:** State `"watching the most active new Solana pools"`, never `"every pool"`.



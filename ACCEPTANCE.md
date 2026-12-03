# Acceptance Criteria: FADE

**Source of Truth:** `SPEC.md` (including `Decisions (Dec 3)`)

## 1. Definition of Done

- **Hard rules:**
  - Working Solana product on a public Vercel URL.
  - Zero API keys or private keys in the repository, git history, or client bundle.
  - `'Data by CoinGecko API'` displayed on every data screen and inside every generated receipt image.
  - Not a reskin of the Consumer Apps recipe.
  - Submitted on Superteam Earn before Dec 15, 2026, 23:59 UTC (target: morning of Dec 15).
- **Quality bar:**
  - Works on mobile.
  - Clean loading, empty, and error states.
  - Cached fallback so the demo still works after the free API key expires on Dec 31.
  - `'Show the API'` toggle on every number (API keys stripped from displayed URLs, headers never shown).
- **Honesty bar:**
  - Every claim in the app traces to the verified backtest `results.md` or the live forward test.
  - No wording that implies prediction, profit, or financial advice.
  - Simulated points only.
- **Process bar:**
  - Every phase ends deployed to production.
  - Each module has passing tests before it counts as done.
  - One builder, code written with AI assistance and verified by tests.
  - Keys are never pasted into any AI chat or document; real keys live only in `.env.local` (or Vercel/GitHub secret stores).

## 2. Phase Gates

| Phase | Target Dates | Gate Criteria |
| --- | --- | --- |
| **Phase 0** | Dec 3 | Repo initialized (`SPEC.md`, `FORWARD_TEST.md`, `ACCEPTANCE.md`, `.gitignore`, `.env.example`), CI secret scanner + repo config checks pass, backtest re-run seed values locked, and detection probe confirms operation inside the CoinGecko credit budget (otherwise reduce pools or slow cycle before building more). |
| **Phase 1** | Dec 4 – Dec 5 | 24 hours of buys, controls, and resolved outcomes; minimal read-only feed live on Vercel; no unhandled API errors; poller unit + schema integration tests pass. |
| **Phase 2** | Dec 6 – Dec 7 | All unit and integration tests for base-rate scoring (`|change| <= 0.5%` flat, `p` over resolved qualifying cards), pick validation (signature, nonce replay, expiry, 1 pick/card), and leaderboard (`min = 10` configurable constant, edge per pick) pass. |
| **Phase 3** | Dec 8 – Dec 9 | Signed pick creates valid on-chain Memo transaction verified on Solana devnet explorer; receipt image includes `'Data by CoinGecko API'`; E2E tests pass. |
| **Phase 4** | Dec 10 – Dec 11 | Mobile UI updates seamlessly; 5-minute pick timer, leaderboard UI, `'Show the API'` toggle, and cached fallback pass component and integration tests without errors. |
| **Phase 5** | Dec 12 | Evidence panel reflects verified backtest `results.md` and live forward-test counter; optional Wallet Report Card renders neutrally without predictive language; feature freeze end of Dec 12. |
| **Phase 6** | Dec 13 – Dec 14 | 100% pass rate on regression suite `TEST-01` to `TEST-21` plus resiliency checks; secret scanner confirms zero leaks in repo or build; API-disabled failure drill passes; 2-minute demo video recorded Dec 14. |
| **Phase 7** | Dec 15 morning | Submission checklist complete, final production sanity checks pass on live Vercel URL, and submission confirmed on Superteam Earn. |

## 3. Scope Guardrails (Cut Order & Never Cut)

- **Cut Order (only if behind schedule):**
  1. Optional Wallet Report Card (secondary lookup feature).
  2. Dynamic 7-day base rates (fall back to static backtest seed values).
  3. Multiple time horizons (`+4h` horizon; keep `+15m` and `+1h`).
  4. Dynamic receipt share image generation (fall back to text receipt link).
- **Never Cut:**
  1. Live feed of DEX buys (`≥$250`) on pools `≤24h`.
  2. 5-minute pick window timer for `RIDE` / `FADE`.
  3. On-chain Memo commitment signed via Solana Wallet Adapter.
  4. Base-rate-weighted scoring centered at zero.
  5. `"Show the API"` transparency toggle.
  6. Cached fallback for demo resilience.
  7. `"Data by CoinGecko API"` attribution.

## 4. Verification Suite (`TEST-01` – `TEST-21` & Resiliency)

- **TEST-01:** Centered scoring zero expectation (`p = 0.80`, FADE win = `+20`, loss = `-80`, expected = `0`).
- **TEST-02:** Lookback isolation (base rate for pick at `T0` uses only historical data recorded before `T0`).
- **TEST-03:** Forward logger integrity (outcome fields `null` at card creation; no future data stored).
- **TEST-04:** Control pool volume matching (excludes pools with qualifying buy during window; matches on prior-hour volume).
- **TEST-05:** Signature verification (cryptographic signature matches user wallet address).
- **TEST-06:** Pick window enforcement (rejects submission at `card_time + 5m 01s`).
- **TEST-07:** One pick per card limit (rejects second pick on same card by same wallet).
- **TEST-08:** Uniform entry price (all picks on a card share lock price at `card_time + 5m` from 1-minute OHLCV).
- **TEST-09:** Memo hash determinism (identical pick payload details produce deterministic memo payload structure).
- **TEST-10:** Common-side zero expected score (`p = 0.85`, 100 RIDE and 100 FADE picks at base rate sum to `0`).
- **TEST-11:** Flat-zone zero scoring (`|change| <= 0.5%`, e.g., `+0.3%`, scores `0` for both RIDE and FADE and is excluded from `p`).
- **TEST-12:** Attribution text presence (`'Data by CoinGecko API'` present on feed cards and generated receipt images).
- **TEST-13:** No secret key leakage (zero private keys or API credentials in client bundle or git history).
- **TEST-14:** Fallback data load (simulated API `429` / offline state renders cached fallback cleanly).
- **TEST-15:** 24-hour card uniqueness limit (suppresses duplicate card on same pool within 24h).
- **TEST-16:** Liquidity volume gate (`<$5,000` prior-hour 1m OHLCV volume rejected).
- **TEST-17:** OHLCV lock & resolution pricing (matches exact close of target minute candle, or last candle within 3m before target per Section 3.D).
- **TEST-18:** Nonce replay protection (rejects reused nonce).
- **TEST-19:** Expired payload rejection (rejects timestamp past `card_time + 5m`).
- **TEST-20:** Horizon immutability (rejects horizon modification after signing).
- **TEST-21:** Missing candle data voiding (no 1m OHLCV candle within 3m before target voids pick/outcome as `0` and excludes from `p`).
- **Resiliency (Section 8.B):** HTTP 429 backoff without breaking UI feed; low-liquidity pool rejection; invalid/non-Solana wallet address fallback without unhandled exceptions.

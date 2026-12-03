# Supabase Setup & Free-Tier Storage Estimate

## 1. Create the Supabase Project

1. Sign in at Supabase and click **New project** under your organization.
2. Name the project `fade`, choose the **Free** plan, generate a strong database password (stored in your password manager), and select a region close to your Vercel deployment (e.g. US East or EU West).
3. Wait ~1–2 minutes for the PostgreSQL database to finish provisioning.

## 2. Add the Three Keys to `.env.local` (Never Paste in Chat or Git)

1. In Supabase Dashboard, open **Project Settings -> API** (or **Data API / API Keys**).
2. Copy these three values locally:
   - **Project URL** -> `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** -> `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role secret key** -> `SUPABASE_SERVICE_ROLE_KEY`
3. Open `.env.local` locally on your machine (for example, `notepad .env.local` inside the repo root) and fill in those three lines:
   - `NEXT_PUBLIC_SUPABASE_URL=...`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY=...`
   - `SUPABASE_SERVICE_ROLE_KEY=...`
4. Save and close `.env.local`. Never paste these values into chat, docs, or `.env.example`.

## 3. Apply the Migration in the SQL Editor

1. In Supabase Dashboard, click **SQL Editor -> New query**.
2. Open [0001_phase1_schema.sql](./migrations/0001_phase1_schema.sql) locally, copy its full SQL contents, and paste into the SQL Editor.
3. Click **Run** and verify it completes with success.

## 4. Verify Connection & RLS Enforcement Locally

Run:

```bash
npm run check:supabase
```

The script checks `service_role` connectivity and verifies `anon` can `SELECT` `feed_cards` while being denied access to `pool_watchlist`, `control_pools`, `poller_cycles`, `api_cache`, and `wallet_pnl_cache`. It prints only `connected` on success or a sanitized `error: ...` message on failure (never any key).

## 5. Estimated Rows/Day & Storage vs. Supabase Free Tier (500 MB)

Assuming 5-minute cycles (`288` cycles/day) over the Dec 5–15 run (~10 days):

| Table | Est. Rows / Day | Est. 10-Day Rows | Est. Size / Row (incl. indexes) | Est. 10-Day Total |
| --- | --- | --- | --- | --- |
| `poller_cycles` | `288` | `~2,880` | `~350 B` | `~1.0 MB` |
| `pool_watchlist` | `~2,000–4,800` active (prune `>24h` old) | `~4,800` live (`~48,000` unpruned) | `~500 B` | `~2.4 MB` (`~24 MB` unpruned) |
| `feed_cards` | `≤ 864` (`M = 3` max/cycle; typically `~200–600`) | `~2,000–8,640` | `~3 KB` (`api_evidence_json <= 2 KB`) | `~6–26 MB` |
| `control_pools` | `≤ 864` (1:1 with `feed_cards`) | `~2,000–8,640` | `~550 B` | `~1.1–4.8 MB` |
| `api_cache` & `wallet_pnl_cache` | `~50–300` upserts | `~500` live | `~2 KB` | `~1.0 MB` |
| **Total** | — | — | — | **`~11–35 MB` (< 7% of 500 MB)** |

Pruning expired `pool_watchlist` rows (`pool_created_at < now() - interval '24 hours'`) in Phase 1 keeps total database storage comfortably around **15–35 MB** through Dec 15, well below the **500 MB** Supabase Free Tier limit.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FADE_CONFIG } from '../lib/config.mjs';
import {
  buildTrimmedApiEvidence,
  createCoinGeckoClient,
  sanitizeApiUrl,
} from '../lib/coingecko-client.mjs';
import { checkSupabaseConnection, SERVICE_ONLY_TABLES } from '../scripts/check-supabase.mjs';
import {
  detectAndCreateCards,
  evaluateBudgetPolicy,
  resolvePendingHorizons,
  runPollerCycle,
} from '../scripts/poller.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

describe('Phase 1 Task 1: Supabase schema, RLS, config & poller skeleton', () => {
  it('migration defines all 6 tables, NULL outcomes, 24h uniqueness trigger, and 2KB evidence cap', () => {
    const sqlPath = path.join(REPO_ROOT, 'supabase', 'migrations', '0001_phase1_schema.sql');
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, 'utf8');

    for (const table of [
      'pool_watchlist',
      'feed_cards',
      'control_pools',
      'poller_cycles',
      'api_cache',
      'wallet_pnl_cache',
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
    }

    // Outcome columns stay NULL at creation (TEST-03) and evidence JSON is capped at 2048 bytes.
    expect(sql).toContain('octet_length(api_evidence_json::text) <= 2048');
    expect(sql).toContain('outcome_15m text CHECK');
    expect(sql).toContain('outcome_1h text CHECK');
    expect(sql).toContain('outcome_4h text CHECK');
    expect(sql).toContain('prevent_duplicate_card_24h');
    expect(sql).toContain('trg_feed_cards_unique_24h');
  });

  it('migration restricts anon to SELECT-only on feed_cards and locks down service-only tables via RLS', () => {
    const sql = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase', 'migrations', '0001_phase1_schema.sql'),
      'utf8',
    );

    const allTables = ['feed_cards', ...SERVICE_ONLY_TABLES];
    for (const table of allTables) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
      expect(sql).toContain(`REVOKE ALL ON public.${table} FROM anon, authenticated;`);
    }

    // Only feed_cards receives anon SELECT grant and policy.
    expect(sql).toContain('GRANT SELECT ON public.feed_cards TO anon, authenticated;');
    expect(sql).toMatch(/CREATE POLICY "Public read feed_cards"\s+ON public\.feed_cards\s+FOR SELECT\s+TO anon, authenticated\s+USING \(true\);/);

    for (const restricted of SERVICE_ONLY_TABLES) {
      expect(sql).not.toContain(`GRANT SELECT ON public.${restricted}`);
      expect(sql).not.toContain(`ON public.${restricted}\n`);
    }
    expect(sql).not.toMatch(/GRANT\s+(?:INSERT|UPDATE|DELETE)\s+ON/i);
  });

  it('locks Dec 3 budget, watchlist, and leaderboard constants in FADE_CONFIG', () => {
    expect(FADE_CONFIG.WATCHLIST_DISCOVERY_PAGES).toBe(5);
    expect(FADE_CONFIG.WATCHLIST_MIN_H1_VOL_USD).toBe(4000);
    expect(FADE_CONFIG.POLL_CAP_NORMAL_N).toBe(60);
    expect(FADE_CONFIG.POLL_CAP_SLOWDOWN_N).toBe(25);
    expect(FADE_CONFIG.MAX_CARDS_NORMAL_M).toBe(3);
    expect(FADE_CONFIG.MAX_CARDS_SLOWDOWN_M).toBe(2);
    expect(FADE_CONFIG.CYCLE_CREDITS_TARGET).toBe(100);
    expect(FADE_CONFIG.CYCLE_CREDITS_HARD_CAP).toBe(130);
    expect(FADE_CONFIG.CREDIT_SLOWDOWN_THRESHOLD).toBe(120000);
    expect(FADE_CONFIG.CREDIT_STOP_RESERVE).toBe(20000);
    expect(FADE_CONFIG.LEADERBOARD_MIN_RESOLVED_PICKS).toBe(10);
    expect(FADE_CONFIG.MAX_EVIDENCE_JSON_BYTES).toBe(2048);
  });

  it('builds trimmed key-free api_evidence_json within the 2KB cap', () => {
    const cleanUrl = sanitizeApiUrl(
      'https://pro-api.coingecko.com/api/v3/onchain/networks/solana/new_pools?page=1&x_cg_pro_api_key=redacted',
    );
    expect(cleanUrl).toBe('https://pro-api.coingecko.com/api/v3/onchain/networks/solana/new_pools?page=1');

    const hugeEvidence = buildTrimmedApiEvidence(
      Array.from({ length: 8 }, (_, idx) => ({
        url: `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/pool_${idx}/ohlcv/minute?limit=100`,
        fetchedAt: '2026-12-03T12:00:00Z',
        summary: {
          pool: `pool_${idx}`,
          longNote: 'x'.repeat(500),
          ignoredNestedArray: [1, 2, 3, 4, 5],
        },
      })),
    );

    expect(hugeEvidence.attribution).toBe('Data by CoinGecko API');
    expect(Buffer.byteLength(JSON.stringify(hugeEvidence), 'utf8')).toBeLessThanOrEqual(2048);
    expect(JSON.stringify(hugeEvidence)).not.toContain('ignoredNestedArray');
  });

  it('CoinGecko client enforces 130-credit hard cap, 0-cost /key, and 429 backoff', async () => {
    let callCount = 0;
    const fakeFetch = vi.fn(async (url) => {
      callCount += 1;
      if (url.endsWith('/key')) {
        return new Response(JSON.stringify({ current_remaining_monthly_calls: 480000 }), { status: 200 });
      }
      if (callCount === 2) {
        return new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const client = createCoinGeckoClient({
      apiKey: 'test-key-in-memory',
      cycleHardCap: 2,
      fetchImpl: fakeFetch,
      sleepFn: async () => {},
    });

    const keyInfo = await client.getKeyStatus();
    expect(keyInfo.current_remaining_monthly_calls).toBe(480000);
    expect(client.getStats().creditsUsed).toBe(0);

    await client.request('/onchain/networks/solana/new_pools?page=1');
    expect(client.getStats().http429Count).toBe(1);
    expect(client.getStats().creditsUsed).toBe(1);

    await client.request('/onchain/networks/solana/new_pools?page=2');
    expect(client.getStats().creditsUsed).toBe(2);

    await expect(client.request('/onchain/networks/solana/new_pools?page=3')).rejects.toThrow(
      /hard credit cap reached/,
    );
  });

  it('checkSupabaseConnection enforces anon read denial on service-only tables (mocked HTTP)', async () => {
    const anonKey = 'anon-role-token';
    const serviceKey = 'service-role-token';
    const fakeFetchAllowingProperRls = vi.fn(async (url, init) => {
      const auth = init.headers.apikey;
      const table = new URL(url).pathname.split('/').pop();
      if (auth === serviceKey) {
        return new Response('[]', { status: 200 });
      }
      if (auth === anonKey && table === 'feed_cards') {
        return new Response('[]', { status: 200 });
      }
      return new Response(JSON.stringify({ message: 'permission denied' }), { status: 403 });
    });

    const okResult = await checkSupabaseConnection({
      url: 'https://example.supabase.co',
      serviceRoleKey: serviceKey,
      anonKey,
      fetchImpl: fakeFetchAllowingProperRls,
    });
    expect(okResult).toEqual({ ok: true });

    // Simulate misconfigured RLS where anon can read poller_cycles.
    const fakeFetchLeakyRls = vi.fn(async (url) => {
      const table = new URL(url).pathname.split('/').pop();
      if (table === 'poller_cycles') {
        return new Response('[]', { status: 200 });
      }
      return new Response('[]', { status: 200 });
    });

    const failResult = await checkSupabaseConnection({
      url: 'https://example.supabase.co',
      serviceRoleKey: serviceKey,
      anonKey,
      fetchImpl: fakeFetchLeakyRls,
    });
    expect(failResult.ok).toBe(false);
    expect(failResult.error).toContain('RLS check failed');
  });

  it('poller skeleton evaluates reserve/slowdown thresholds and keeps detection/resolution as stubs', async () => {
    expect(evaluateBudgetPolicy(200000)).toEqual({
      shouldStop: false,
      cadenceMode: 'normal_5m',
      poolCapN: 60,
      maxCardsM: 3,
    });
    expect(evaluateBudgetPolicy(119999)).toEqual({
      shouldStop: false,
      cadenceMode: 'slowdown_10m',
      poolCapN: 25,
      maxCardsM: 2,
    });
    expect(evaluateBudgetPolicy(19999)).toEqual({
      shouldStop: true,
      cadenceMode: 'stopped',
      poolCapN: 0,
      maxCardsM: 0,
    });

    expect((await detectAndCreateCards()).stub).toBe(true);
    expect((await resolvePendingHorizons()).stub).toBe(true);

    const dryRunRes = await runPollerCycle({ dryRun: true, remainingCreditsOverride: 450000 });
    expect(dryRunRes.cycleRecord.status).toBe('dry_run');
    expect(dryRunRes.budget.poolCapN).toBe(60);

    const stoppedRes = await runPollerCycle({ dryRun: true, remainingCreditsOverride: 15000 });
    expect(stoppedRes.cycleRecord.status).toBe('stopped_low_reserve');
    expect(stoppedRes.cycleRecord.cadence_mode).toBe('stopped');
  });
});

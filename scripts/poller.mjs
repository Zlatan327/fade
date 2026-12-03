import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FADE_CONFIG } from '../lib/config.mjs';
import { createCoinGeckoClient } from '../lib/coingecko-client.mjs';
import { getEnvValue } from '../lib/env.mjs';
import { createSupabaseClient } from '../lib/supabase-admin.mjs';

export function evaluateBudgetPolicy(remainingCredits, config = FADE_CONFIG) {
  if (remainingCredits === null || remainingCredits === undefined || !Number.isFinite(Number(remainingCredits))) {
    return {
      shouldStop: false,
      cadenceMode: 'normal_5m',
      poolCapN: config.POLL_CAP_NORMAL_N,
      maxCardsM: config.MAX_CARDS_NORMAL_M,
    };
  }

  const remaining = Number(remainingCredits);
  if (remaining < config.CREDIT_STOP_RESERVE) {
    return {
      shouldStop: true,
      cadenceMode: 'stopped',
      poolCapN: 0,
      maxCardsM: 0,
    };
  }

  if (remaining < config.CREDIT_SLOWDOWN_THRESHOLD) {
    return {
      shouldStop: false,
      cadenceMode: 'slowdown_10m',
      poolCapN: config.POLL_CAP_SLOWDOWN_N,
      maxCardsM: config.MAX_CARDS_SLOWDOWN_M,
    };
  }

  return {
    shouldStop: false,
    cadenceMode: 'normal_5m',
    poolCapN: config.POLL_CAP_NORMAL_N,
    maxCardsM: config.MAX_CARDS_NORMAL_M,
  };
}

export async function discoverAndRefreshWatchlist() {
  // Phase 1 Task 2: implement 5-page new_pools scan and pool_watchlist upsert.
  return { pagesFetched: 0, watchlistAdded: 0, stub: true };
}

export async function selectCandidatePools() {
  // Phase 1 Task 2: query top N un-carded <=24h watchlist pools ranked by volume.
  return [];
}

export async function detectAndCreateCards() {
  // Thin stub for Phase 1 Task 1; implemented in Phase 1 Task 2.
  return { cardsCreated: 0, controlsMatched: 0, stub: true };
}

export async function resolvePendingHorizons() {
  // Thin stub for Phase 1 Task 1; implemented in Phase 1 Task 2.
  return { resolutionsProcessed: 0, stub: true };
}

export async function runPollerCycle({
  dryRun = false,
  config = FADE_CONFIG,
  coinGeckoClient = null,
  supabaseClient = null,
  remainingCreditsOverride = null,
} = {}) {
  const startedAt = new Date().toISOString();

  let remainingCredits = remainingCreditsOverride;
  if (remainingCredits === null && coinGeckoClient) {
    const keyStatus = await coinGeckoClient.getKeyStatus();
    remainingCredits = Number(keyStatus?.current_remaining_monthly_calls);
  }

  const budget = evaluateBudgetPolicy(remainingCredits, config);
  if (budget.shouldStop) {
    const cycleRecord = {
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      status: 'stopped_low_reserve',
      cadence_mode: budget.cadenceMode,
      discovery_pages_fetched: 0,
      watchlist_added_count: 0,
      pools_polled_count: 0,
      cards_created_count: 0,
      controls_matched_count: 0,
      resolutions_processed_count: 0,
      credits_used_this_cycle: coinGeckoClient ? coinGeckoClient.getStats().creditsUsed : 0,
      credits_remaining_key_api: Number.isFinite(remainingCredits) ? remainingCredits : null,
      http_429_count: coinGeckoClient ? coinGeckoClient.getStats().http429Count : 0,
      error_summary: `Stopped: remaining credits below ${config.CREDIT_STOP_RESERVE} reserve`,
    };
    if (!dryRun && supabaseClient) {
      await supabaseClient.insert('poller_cycles', [cycleRecord]);
    }
    return { budget, cycleRecord, dryRun };
  }

  const discovery = await discoverAndRefreshWatchlist({ budget, coinGeckoClient, supabaseClient, dryRun });
  const candidates = await selectCandidatePools({ budget, supabaseClient, dryRun });
  const detection = await detectAndCreateCards({ budget, candidates, coinGeckoClient, supabaseClient, dryRun });
  const resolution = await resolvePendingHorizons({ budget, coinGeckoClient, supabaseClient, dryRun });

  const cgStats = coinGeckoClient ? coinGeckoClient.getStats() : { creditsUsed: 0, http429Count: 0 };
  const cycleRecord = {
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    status: dryRun ? 'dry_run' : budget.cadenceMode === 'slowdown_10m' ? 'throttled' : 'ok',
    cadence_mode: budget.cadenceMode,
    discovery_pages_fetched: discovery.pagesFetched,
    watchlist_added_count: discovery.watchlistAdded,
    pools_polled_count: candidates.length,
    cards_created_count: detection.cardsCreated,
    controls_matched_count: detection.controlsMatched,
    resolutions_processed_count: resolution.resolutionsProcessed,
    credits_used_this_cycle: cgStats.creditsUsed,
    credits_remaining_key_api: Number.isFinite(remainingCredits) ? remainingCredits : null,
    http_429_count: cgStats.http429Count,
    error_summary: null,
  };

  if (!dryRun && supabaseClient) {
    await supabaseClient.insert('poller_cycles', [cycleRecord]);
  }

  return {
    budget,
    discovery,
    detection,
    resolution,
    cycleRecord,
    dryRun,
  };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const repoRoot = process.cwd();

  let coinGeckoClient = null;
  let supabaseClient = null;

  if (!dryRun) {
    coinGeckoClient = createCoinGeckoClient({
      apiKey: getEnvValue('COINGECKO_API_KEY', repoRoot),
    });
    supabaseClient = createSupabaseClient({
      url: getEnvValue('NEXT_PUBLIC_SUPABASE_URL', repoRoot),
      apiKey: getEnvValue('SUPABASE_SERVICE_ROLE_KEY', repoRoot),
    });
  }

  const result = await runPollerCycle({ dryRun, coinGeckoClient, supabaseClient });
  console.log(JSON.stringify(result.cycleRecord, null, 2));
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();

if (isDirectExecution) {
  main().catch((err) => {
    console.error(`Poller failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}

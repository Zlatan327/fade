import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEnvValue } from '../lib/env.mjs';
import { createSupabaseClient } from '../lib/supabase-admin.mjs';

export const SERVICE_ONLY_TABLES = [
  'pool_watchlist',
  'control_pools',
  'poller_cycles',
  'api_cache',
  'wallet_pnl_cache',
];

export async function checkSupabaseConnection({
  url,
  serviceRoleKey,
  anonKey,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!url) {
    return { ok: false, error: 'missing NEXT_PUBLIC_SUPABASE_URL' };
  }
  if (!serviceRoleKey) {
    return { ok: false, error: 'missing SUPABASE_SERVICE_ROLE_KEY' };
  }
  if (!anonKey) {
    return { ok: false, error: 'missing NEXT_PUBLIC_SUPABASE_ANON_KEY' };
  }

  try {
    const serviceClient = createSupabaseClient({ url, apiKey: serviceRoleKey, fetchImpl });
    for (const table of ['feed_cards', 'poller_cycles']) {
      const res = await serviceClient.select(table, 'select=*&limit=1');
      if (!res.ok) {
        return { ok: false, error: `service_role select on ${table} failed with HTTP ${res.status}` };
      }
    }

    const anonClient = createSupabaseClient({ url, apiKey: anonKey, fetchImpl });
    const anonFeed = await anonClient.select('feed_cards', 'select=id&limit=1');
    if (!anonFeed.ok) {
      return { ok: false, error: `anon select on feed_cards failed with HTTP ${anonFeed.status}` };
    }

    for (const restrictedTable of SERVICE_ONLY_TABLES) {
      const res = await anonClient.select(restrictedTable, 'select=*&limit=1');
      if (res.status !== 401 && res.status !== 403) {
        return {
          ok: false,
          error: `RLS check failed: anon received HTTP ${res.status} on ${restrictedTable}`,
        };
      }
    }

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'connection failed';
    // Never include URLs or keys in error text.
    const safeMsg = msg.replace(/https?:\/\/\S+/gi, '[redacted-url]');
    return { ok: false, error: safeMsg };
  }
}

async function main() {
  const repoRoot = process.cwd();
  const result = await checkSupabaseConnection({
    url: getEnvValue('NEXT_PUBLIC_SUPABASE_URL', repoRoot),
    serviceRoleKey: getEnvValue('SUPABASE_SERVICE_ROLE_KEY', repoRoot),
    anonKey: getEnvValue('NEXT_PUBLIC_SUPABASE_ANON_KEY', repoRoot),
  });

  if (result.ok) {
    console.log('connected');
    return;
  }

  console.error(`error: ${result.error}`);
  process.exit(1);
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();

if (isDirectExecution) {
  main();
}

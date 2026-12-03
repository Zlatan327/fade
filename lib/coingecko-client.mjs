import { FADE_CONFIG } from './config.mjs';

export const COINGECKO_PRO_BASE_URL = 'https://pro-api.coingecko.com/api/v3';

export function sanitizeApiUrl(rawUrl) {
  const parsed = new URL(rawUrl, COINGECKO_PRO_BASE_URL);
  for (const param of ['x_cg_pro_api_key', 'x_cg_demo_api_key', 'api_key', 'key']) {
    parsed.searchParams.delete(param);
  }
  return parsed.toString();
}

function trimScalarSummary(summary) {
  if (!summary || typeof summary !== 'object') {
    return {};
  }
  const out = {};
  for (const [k, v] of Object.entries(summary)) {
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[k] = typeof v === 'string' && v.length > 96 ? `${v.slice(0, 93)}...` : v;
    }
  }
  return out;
}

/**
 * Builds trimmed "Show the API" evidence metadata (keys/headers removed, strict byte cap).
 */
export function buildTrimmedApiEvidence(entries, maxBytes = FADE_CONFIG.MAX_EVIDENCE_JSON_BYTES) {
  const normalized = (entries ?? []).slice(0, 5).map((entry) => ({
    url: sanitizeApiUrl(entry.url ?? ''),
    fetchedAt: entry.fetchedAt ?? new Date().toISOString(),
    summary: trimScalarSummary(entry.summary),
  }));

  const payload = { attribution: 'Data by CoinGecko API', sources: normalized };
  while (Buffer.byteLength(JSON.stringify(payload), 'utf8') > maxBytes && payload.sources.length > 0) {
    const last = payload.sources[payload.sources.length - 1];
    if (Object.keys(last.summary).length > 0) {
      last.summary = {};
    } else {
      payload.sources.pop();
    }
  }

  return payload;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createCoinGeckoClient({
  apiKey,
  cycleHardCap = FADE_CONFIG.CYCLE_CREDITS_HARD_CAP,
  fetchImpl = globalThis.fetch,
  sleepFn = sleep,
} = {}) {
  if (!apiKey) {
    throw new Error('COINGECKO_API_KEY is required');
  }

  const state = {
    creditsUsed: 0,
    http429Count: 0,
    requestsMade: 0,
  };

  async function request(endpointPath, { countsTowardCycleCap = true, maxRetries429 = 3 } = {}) {
    let attempt = 0;
    while (attempt <= maxRetries429) {
      if (countsTowardCycleCap && state.creditsUsed >= cycleHardCap) {
        throw new Error(`Cycle hard credit cap reached (${state.creditsUsed}/${cycleHardCap})`);
      }

      const fullUrl = `${COINGECKO_PRO_BASE_URL}${endpointPath}`;
      state.requestsMade += 1;

      const res = await fetchImpl(fullUrl, {
        method: 'GET',
        headers: {
          'x-cg-pro-api-key': apiKey,
          accept: 'application/json',
        },
      });

      if (res.status === 200) {
        if (countsTowardCycleCap) {
          state.creditsUsed += 1;
        }
        const data = await res.json();
        return {
          status: 200,
          data,
          sanitizedUrl: sanitizeApiUrl(fullUrl),
          fetchedAt: new Date().toISOString(),
        };
      }

      if (res.status === 429) {
        state.http429Count += 1;
        if (attempt >= maxRetries429) {
          throw new Error(`CoinGecko HTTP 429 persisted on ${sanitizeApiUrl(fullUrl)}`);
        }
        const retryAfterSec = Number(res.headers.get('retry-after'));
        const delayMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 30000)
            : Math.min(1000 * 2 ** (attempt + 1), 16000);
        attempt += 1;
        await sleepFn(delayMs);
        continue;
      }

      throw new Error(`CoinGecko HTTP ${res.status} on ${sanitizeApiUrl(fullUrl)}`);
    }

    throw new Error('CoinGecko request exhausted retries');
  }

  async function getKeyStatus() {
    // /key consumes 0 credits on CoinGecko Pro/Analyst plans.
    const res = await request('/key', { countsTowardCycleCap: false });
    return res.data;
  }

  return {
    request,
    getKeyStatus,
    getStats: () => ({ ...state }),
  };
}

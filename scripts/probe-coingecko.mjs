import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = 'https://pro-api.coingecko.com/api/v3';
const HARD_REQUEST_CAP = 200;
const RESERVED_END_REQUESTS = 1; // Reserve final /key check inside the 200-request cap.
const MAX_CONSECUTIVE_ERRORS = 5;
const CYCLES_DEC5_TO_DEC15 = 3500;
const CYCLES_DEC5_TO_DEC31 = 27 * 24 * 12; // 7,776 five-minute cycles
const CYCLES_DEC3_TO_DEC31 = 28 * 24 * 12; // 8,064 five-minute cycles

function loadCoinGeckoKey(repoRoot) {
  const envPath = path.join(repoRoot, '.env.local');
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        continue;
      }
      const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
      const eqIdx = normalized.indexOf('=');
      if (eqIdx <= 0) {
        continue;
      }
      const key = normalized.slice(0, eqIdx).trim();
      if (key === ['COINGECKO', 'API', 'KEY'].join('_')) {
        let val = normalized.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (val) {
          return val;
        }
      }
    }
  }

  const fromEnv = process.env[['COINGECKO', 'API', 'KEY'].join('_')];
  if (fromEnv && fromEnv.trim()) {
    return fromEnv.trim();
  }

  throw new Error('COINGECKO_API_KEY not found in .env.local or process environment.');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createProbeClient(apiKey) {
  const stats = {
    requestsMade: 0,
    http200Count: 0,
    http429Count: 0,
    errorCount: 0,
    consecutiveErrors: 0,
    abortedEarly: false,
    abortReason: null,
    rateLimitHeadersSeen: {},
    creditHeadersSeen: {},
    startTimeMs: Date.now(),
    endTimeMs: Date.now(),
  };

  function captureInterestingHeaders(headers) {
    for (const [name, value] of headers.entries()) {
      const lower = name.toLowerCase();
      if (lower.includes('ratelimit') || lower === 'retry-after') {
        stats.rateLimitHeadersSeen[lower] = value;
      }
      if (lower.includes('credit') || lower.includes('quota') || lower.includes('usage')) {
        stats.creditHeadersSeen[lower] = value;
      }
    }
  }

  async function request(endpointPath, options = {}) {
    const { reserveCheck = true, maxRetries429 = 3 } = options;
    const effectiveCap = reserveCheck ? HARD_REQUEST_CAP - RESERVED_END_REQUESTS : HARD_REQUEST_CAP;

    if (stats.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
      stats.abortedEarly = true;
      stats.abortReason = `Aborted early after ${MAX_CONSECUTIVE_ERRORS} consecutive errors`;
      return { ok: false, status: 0, skipped: true, reason: stats.abortReason };
    }

    let attempt = 0;
    while (attempt <= maxRetries429) {
      if (stats.requestsMade >= effectiveCap) {
        stats.abortedEarly = true;
        stats.abortReason = `Reached request cap (${effectiveCap}/${HARD_REQUEST_CAP})`;
        return { ok: false, status: 0, skipped: true, reason: stats.abortReason };
      }

      stats.requestsMade += 1;
      stats.endTimeMs = Date.now();

      const res = await fetch(`${BASE_URL}${endpointPath}`, {
        method: 'GET',
        headers: {
          'x-cg-pro-api-key': apiKey,
          accept: 'application/json',
        },
      });

      captureInterestingHeaders(res.headers);
      stats.endTimeMs = Date.now();

      if (res.status === 200) {
        stats.http200Count += 1;
        stats.consecutiveErrors = 0;
        const json = await res.json();
        return { ok: true, status: 200, data: json };
      }

      if (res.status === 429) {
        stats.http429Count += 1;
        stats.errorCount += 1;
        stats.consecutiveErrors += 1;
        if (attempt >= maxRetries429) {
          return { ok: false, status: 429, data: null };
        }
        const retryAfterSec = Number(res.headers.get('retry-after'));
        const delayMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 30000)
            : Math.min(1000 * 2 ** (attempt + 1), 16000);
        attempt += 1;
        await sleep(delayMs);
        continue;
      }

      stats.errorCount += 1;
      stats.consecutiveErrors += 1;

      if (res.status === 401 || res.status === 403) {
        stats.abortedEarly = true;
        stats.abortReason = `Fatal auth/plan error HTTP ${res.status} on ${endpointPath}`;
        return { ok: false, status: res.status, fatal: true, data: null };
      }

      let errBody = '';
      try {
        errBody = (await res.text()).slice(0, 200);
      } catch {
        errBody = '';
      }
      return { ok: false, status: res.status, errorText: errBody, data: null };
    }

    return { ok: false, status: 0, data: null };
  }

  return { request, stats };
}

function extractPoolRecord(item, nowMs) {
  const attrs = item?.attributes ?? {};
  const rels = item?.relationships ?? {};
  const address = attrs.address ?? String(item?.id ?? '').split('_').pop() ?? '';
  const createdMs = attrs.pool_created_at ? Date.parse(attrs.pool_created_at) : NaN;
  const ageHours = Number.isFinite(createdMs) ? (nowMs - createdMs) / 3600000 : null;
  const h1VolumeUsd = attrs.volume_usd?.h1 !== undefined ? Number(attrs.volume_usd.h1) : null;
  const reserveUsd = attrs.reserve_in_usd !== undefined ? Number(attrs.reserve_in_usd) : null;
  const baseTokenId = rels?.base_token?.data?.id ?? '';
  const baseTokenAddress = baseTokenId ? baseTokenId.split('_').pop() : '';

  return {
    address,
    name: attrs.name ?? '',
    createdAt: attrs.pool_created_at ?? null,
    ageHours,
    h1VolumeUsd: Number.isFinite(h1VolumeUsd) ? h1VolumeUsd : null,
    reserveUsd: Number.isFinite(reserveUsd) ? reserveUsd : null,
    baseTokenAddress,
  };
}

function computePriorHourOhlcvVolume(ohlcvList, buyIsoTimestamp) {
  if (!Array.isArray(ohlcvList) || ohlcvList.length === 0) {
    return { volumeUsd: 0, candleCount: 0 };
  }
  const buySec = Math.floor(Date.parse(buyIsoTimestamp) / 1000);
  if (!Number.isFinite(buySec)) {
    return { volumeUsd: 0, candleCount: 0 };
  }
  const buyMinute = Math.floor(buySec / 60) * 60;
  const windowStart = buyMinute - 3600;

  let volumeUsd = 0;
  let candleCount = 0;
  for (const candle of ohlcvList) {
    const ts = Number(candle[0]);
    const vol = Number(candle[5]);
    if (Number.isFinite(ts) && ts >= windowStart && ts < buyMinute && Number.isFinite(vol)) {
      volumeUsd += vol;
      candleCount += 1;
    }
  }
  return { volumeUsd, candleCount };
}

function sumRecentOhlcv1h(ohlcvList, nowSec) {
  if (!Array.isArray(ohlcvList)) {
    return 0;
  }
  const cutoff = nowSec - 3600;
  let sum = 0;
  for (const candle of ohlcvList) {
    const ts = Number(candle[0]);
    const vol = Number(candle[5]);
    if (Number.isFinite(ts) && ts >= cutoff && Number.isFinite(vol)) {
      sum += vol;
    }
  }
  return sum;
}

function evaluateDesign({
  name,
  creditsPerCycle,
  peakRpmInCycle,
  remainingCredits,
  notes,
}) {
  const totalDec15 = creditsPerCycle * CYCLES_DEC5_TO_DEC15;
  const totalDec31 = creditsPerCycle * CYCLES_DEC5_TO_DEC31;
  return {
    name,
    creditsPerCycle,
    peakRpmInCycle,
    totalDec15,
    passDec15: totalDec15 <= remainingCredits && peakRpmInCycle <= 500,
    totalDec31,
    passDec31: totalDec31 <= remainingCredits && peakRpmInCycle <= 500,
    notes,
  };
}

async function main() {
  const repoRoot = process.cwd();
  const apiKey = loadCoinGeckoKey(repoRoot);
  const client = createProbeClient(apiKey);
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);

  // 1. Start /key reading (GET /key itself consumes 0 credits)
  let keyCallsCount = 0;
  const keyStartRes = await client.request('/key');
  if (!keyStartRes.ok) {
    throw new Error(`Start /key check failed with HTTP ${keyStartRes.status}: ${keyStartRes.abortReason ?? keyStartRes.errorText ?? 'unknown'}`);
  }
  keyCallsCount += 1;
  const keyStart = keyStartRes.data;

  // 2. Discover newest pools and paginate to count <=3h and <=24h pools (leaving budget for 20-pool trades/OHLCV).
  const poolsByAddress = new Map();
  let newest20 = [];
  let pagesFetched = 0;
  let reached24hBoundary = false;
  let reached3hBoundary = false;
  let discoveryStopReason = '';
  const MAX_DISCOVERY_PAGES = 100; // Leaves >= 98 requests inside 200-cap for trades, OHLCV, token_price, cursor, /key.
  const DISCOVERY_CONCURRENCY = 3;

  for (let startPage = 1; startPage <= MAX_DISCOVERY_PAGES; ) {
    if (client.stats.requestsMade >= HARD_REQUEST_CAP - 55 && startPage > 1) {
      discoveryStopReason = `Stopped discovery after page ${pagesFetched} to reserve budget for 20-pool trades/OHLCV`;
      break;
    }

    const batchSize = startPage === 1 ? 1 : DISCOVERY_CONCURRENCY;
    const batchPages = [];
    for (let i = 0; i < batchSize && startPage + i <= MAX_DISCOVERY_PAGES; i += 1) {
      batchPages.push(startPage + i);
    }

    const batchResults = await Promise.all(
      batchPages.map(async (page) => ({
        page,
        res: await client.request(
          `/onchain/networks/solana/new_pools?include=base_token,quote_token,dex&page=${page}`,
        ),
      })),
    );
    batchResults.sort((a, b) => a.page - b.page);

    let shouldStop = false;
    for (const { page, res } of batchResults) {
      if (!res.ok) {
        discoveryStopReason = res.skipped
          ? res.reason
          : `Stopped discovery at page ${page} (HTTP ${res.status}${res.errorText ? `: ${res.errorText}` : ''})`;
        if (page > 1 && (res.status === 400 || res.status === 404 || res.status === 422)) {
          client.stats.consecutiveErrors = 0;
        }
        shouldStop = true;
        break;
      }

      const rawList = res.data?.data ?? [];
      if (rawList.length === 0) {
        discoveryStopReason = `Empty page at page ${page}`;
        shouldStop = true;
        break;
      }

      pagesFetched += 1;
      const parsedPage = rawList.map((item) => extractPoolRecord(item, nowMs)).filter((p) => p.address);
      for (const p of parsedPage) {
        if (!poolsByAddress.has(p.address)) {
          poolsByAddress.set(p.address, p);
        }
      }

      if (page === 1) {
        newest20 = parsedPage.slice(0, 20);
      }

      const ages = parsedPage.map((p) => p.ageHours).filter((a) => a !== null);
      const maxAgeOnPage = ages.length > 0 ? Math.max(...ages) : null;
      if (maxAgeOnPage !== null && maxAgeOnPage > 3) {
        reached3hBoundary = true;
      }
      if (maxAgeOnPage !== null && maxAgeOnPage > 24) {
        reached24hBoundary = true;
        discoveryStopReason = `Reached >24h pool age (${maxAgeOnPage.toFixed(2)}h) at page ${page}`;
        shouldStop = true;
        break;
      }
    }

    if (shouldStop) {
      break;
    }
    startPage += batchSize;
  }

  if (!discoveryStopReason) {
    discoveryStopReason = `Hit MAX_DISCOVERY_PAGES=${MAX_DISCOVERY_PAGES}`;
  }

  const allDiscovered = Array.from(poolsByAddress.values());
  const poolsUnder3h = allDiscovered.filter((p) => p.ageHours !== null && p.ageHours <= 3);
  const poolsUnder24h = allDiscovered.filter((p) => p.ageHours !== null && p.ageHours <= 24);
  const pools3to24h = allDiscovered.filter(
    (p) => p.ageHours !== null && p.ageHours > 3 && p.ageHours <= 24,
  );
  const discoveredAges = allDiscovered.map((p) => p.ageHours).filter((a) => a !== null);
  const oldestDiscoveredAgeHours = discoveredAges.length > 0 ? Math.max(...discoveredAges) : null;
  const newest20MaxAgeHours =
    newest20.length > 0
      ? Math.max(...newest20.map((p) => p.ageHours ?? 0))
      : null;
  const prefilter5kUnder24h = poolsUnder24h.filter((p) => (p.h1VolumeUsd ?? 0) >= 5000).length;
  const prefilter4kUnder24h = poolsUnder24h.filter((p) => (p.h1VolumeUsd ?? 0) >= 4000).length;

  // 3. For the 20 newest pools, fetch trades and 1-minute OHLCV.
  let buysAtLeast250 = 0;
  let buysPassing5kGate = 0;
  let uniquePoolsWithQualifyingBuy = 0;
  let poolsWithCursor = 0;
  let cursorFollowupTested = false;
  let cursorFollowupOk = false;
  let totalTradesFetched = 0;
  const volumeSanitySamples = [];
  const qualifyingBuyDetails = [];

  for (const pool of newest20) {
    if (client.stats.abortedEarly) {
      break;
    }

    const tradesRes = await client.request(
      `/onchain/networks/solana/pools/${pool.address}/trades?per_page=300`,
    );
    let tradesList = [];
    if (tradesRes.ok) {
      tradesList = tradesRes.data?.data ?? [];
      totalTradesFetched += tradesList.length;
      const nextCursor = tradesRes.data?.meta?.next_cursor ?? null;
      if (nextCursor) {
        poolsWithCursor += 1;
        if (!cursorFollowupTested && client.stats.requestsMade < HARD_REQUEST_CAP - 25) {
          cursorFollowupTested = true;
          const cursorRes = await client.request(
            `/onchain/networks/solana/pools/${pool.address}/trades?per_page=300&cursor=${encodeURIComponent(nextCursor)}`,
          );
          cursorFollowupOk = cursorRes.ok;
          if (cursorRes.ok) {
            tradesList = tradesList.concat(cursorRes.data?.data ?? []);
            totalTradesFetched += (cursorRes.data?.data ?? []).length;
          }
        }
      }
    }

    const ohlcvRes = await client.request(
      `/onchain/networks/solana/pools/${pool.address}/ohlcv/minute?aggregate=1&limit=120&currency=usd`,
    );
    const ohlcvList = ohlcvRes.ok ? ohlcvRes.data?.data?.attributes?.ohlcv_list ?? [] : [];

    if (ohlcvRes.ok && volumeSanitySamples.length < 3 && pool.h1VolumeUsd !== null) {
      volumeSanitySamples.push({
        pool: `${pool.address.slice(0, 6)}...${pool.address.slice(-4)}`,
        newPoolsH1Usd: Number(pool.h1VolumeUsd.toFixed(2)),
        ohlcvSum1h: Number(sumRecentOhlcv1h(ohlcvList, nowSec).toFixed(2)),
      });
    }

    const candidateBuys = tradesList.filter((t) => {
      const attrs = t?.attributes ?? {};
      return attrs.kind === 'buy' && Number(attrs.volume_in_usd) >= 250;
    });

    buysAtLeast250 += candidateBuys.length;
    let poolHadQualifyingBuy = false;

    for (const buy of candidateBuys) {
      const buyTs = buy.attributes.block_timestamp;
      const prior1h = computePriorHourOhlcvVolume(ohlcvList, buyTs);
      const passed = prior1h.volumeUsd >= 5000;
      if (passed) {
        buysPassing5kGate += 1;
        poolHadQualifyingBuy = true;
      }
      if (qualifyingBuyDetails.length < 10) {
        qualifyingBuyDetails.push({
          pool: `${pool.address.slice(0, 6)}...${pool.address.slice(-4)}`,
          ageHours: pool.ageHours !== null ? Number(pool.ageHours.toFixed(2)) : null,
          buyUsd: Number(Number(buy.attributes.volume_in_usd).toFixed(2)),
          prior1hOhlcvVol: Number(prior1h.volumeUsd.toFixed(2)),
          passedGate: passed,
        });
      }
    }

    if (poolHadQualifyingBuy) {
      uniquePoolsWithQualifyingBuy += 1;
    }
  }

  // 4. Token price snapshot test (batched up to 20 base tokens from newest20)
  const uniqueTokens = Array.from(
    new Set(newest20.map((p) => p.baseTokenAddress).filter(Boolean)),
  ).slice(0, 20);
  let tokenPriceOk = false;
  let tokenPriceReturnedCount = 0;
  if (uniqueTokens.length > 0 && !client.stats.abortedEarly) {
    const tpRes = await client.request(
      `/onchain/simple/networks/solana/token_price/${uniqueTokens.join(',')}`,
    );
    tokenPriceOk = tpRes.ok;
    if (tpRes.ok) {
      const pricesObj = tpRes.data?.data?.attributes?.token_prices ?? {};
      tokenPriceReturnedCount = Object.keys(pricesObj).length;
    }
  }

  // 5. End /key reading (uses reserved slot inside 200-cap; 0 credits)
  const keyEndRes = await client.request('/key', { reserveCheck: false });
  if (!keyEndRes.ok) {
    throw new Error(`End /key check failed with HTTP ${keyEndRes.status}`);
  }
  keyCallsCount += 1;
  const keyEnd = keyEndRes.data;

  const startRemaining = Number(keyStart.current_remaining_monthly_calls);
  const endRemaining = Number(keyEnd.current_remaining_monthly_calls);
  const startTotalCalls = Number(keyStart.current_total_monthly_calls);
  const endTotalCalls = Number(keyEnd.current_total_monthly_calls);
  const creditsDelta =
    Number.isFinite(endTotalCalls) && Number.isFinite(startTotalCalls)
      ? endTotalCalls - startTotalCalls
      : startRemaining - endRemaining;

  const dataHttp200Count = Math.max(client.stats.http200Count - keyCallsCount, 0);
  const elapsedSec = Math.max((client.stats.endTimeMs - client.stats.startTimeMs) / 1000, 0.001);
  const observedRpm = (client.stats.requestsMade / elapsedSec) * 60;
  const creditHeaderKeys = Object.keys(client.stats.creditHeadersSeen);
  const creditsPerRequestFromHeaders =
    creditHeaderKeys.length > 0 ? client.stats.creditHeadersSeen : 'unknown (not present in response headers)';

  // Budget allowances anchored on real endRemaining from /key
  const affordablePerCycleDec15 = Math.floor(endRemaining / CYCLES_DEC5_TO_DEC15);
  const affordablePerCycleDec5To31 = Math.floor(endRemaining / CYCLES_DEC5_TO_DEC31);
  const affordablePerCycleDec3To31 = Math.floor(endRemaining / CYCLES_DEC3_TO_DEC31);

  // Estimate full 3h & 24h populations if discovery stopped before reaching 3h/24h.
  const launchRatePerHour =
    oldestDiscoveredAgeHours !== null && oldestDiscoveredAgeHours > 0
      ? allDiscovered.length / oldestDiscoveredAgeHours
      : null;
  const estimatedPoolsUnder3h = reached3hBoundary
    ? poolsUnder3h.length
    : launchRatePerHour !== null
      ? Math.round(launchRatePerHour * 3)
      : null;
  const estimatedPoolsUnder24h = reached24hBoundary
    ? poolsUnder24h.length
    : launchRatePerHour !== null
      ? Math.round(launchRatePerHour * 24)
      : null;

  // Estimate polling design costs grounded in observed pool & hit metrics.
  const estCardsPerCycle = Math.max(uniquePoolsWithQualifyingBuy, 1);
  const resolutionAndControlOhlcvPerCycle = estCardsPerCycle * 6; // lock(+5m), +15m, +1h, +4h + control lock/outcomes

  const full24hPoolEstimate = estimatedPoolsUnder24h ?? poolsUnder24h.length;
  const full24hPagesEstimate = Math.ceil(full24hPoolEstimate / 20);
  const design1Credits =
    full24hPagesEstimate + full24hPoolEstimate * 2 + resolutionAndControlOhlcvPerCycle;
  const design2Credits = 1 + 20 + 20 + resolutionAndControlOhlcvPerCycle;
  const design3Credits = 1 + 20 + estCardsPerCycle + resolutionAndControlOhlcvPerCycle;
  const pagesForFilter = Math.min(pagesFetched, 5);
  const poolsInFilterPages = pagesForFilter * 20;
  const prefilterPassRate =
    poolsUnder24h.length > 0 ? prefilter4kUnder24h / poolsUnder24h.length : 0.05;
  const scaledPrefilterCandidates = Math.max(
    Math.round(poolsInFilterPages * prefilterPassRate),
    1,
  );
  const design4Credits =
    pagesForFilter + scaledPrefilterCandidates + estCardsPerCycle + resolutionAndControlOhlcvPerCycle;

  const designs = [
    evaluateDesign({
      name: `Design 1: Full <=24h scan (~${full24hPagesEstimate} discovery pages + trades + OHLCV on ~${full24hPoolEstimate} pools)`,
      creditsPerCycle: design1Credits,
      peakRpmInCycle: design1Credits,
      remainingCredits: endRemaining,
      notes: reached24hBoundary
        ? 'Exact count from reached 24h boundary'
        : `Extrapolated from ${allDiscovered.length} pools across ${oldestDiscoveredAgeHours?.toFixed(2) ?? '?'}h`,
    }),
    evaluateDesign({
      name: 'Design 2: 20 newest pools eager (1 new_pools + 20 trades + 20 OHLCV + card resolutions)',
      creditsPerCycle: design2Credits,
      peakRpmInCycle: design2Credits,
      remainingCredits: endRemaining,
      notes: `Newest 20 pools covered ${newest20MaxAgeHours?.toFixed(2) ?? '?'}h of launches`,
    }),
    evaluateDesign({
      name: 'Design 3: 20 newest pools lazy OHLCV (1 new_pools + 20 trades + OHLCV only on >=$250 hits + resolutions)',
      creditsPerCycle: design3Credits,
      peakRpmInCycle: design3Credits,
      remainingCredits: endRemaining,
      notes: 'Skips 1m OHLCV when no >=$250 buy exists; misses pools older than page 1',
    }),
    evaluateDesign({
      name: `Design 4: Pre-filtered ${pagesForFilter}-page scan (volume_usd.h1 >= $4k + 24h dedupe + lazy OHLCV + resolutions)`,
      creditsPerCycle: design4Credits,
      peakRpmInCycle: design4Credits,
      remainingCredits: endRemaining,
      notes: `Scans ${poolsInFilterPages} newest pools via new_pools, queries /trades on ~${scaledPrefilterCandidates} pre-filtered candidates`,
    }),
  ];

  const report = {
    planLimitsReference: {
      source: 'CoinGecko Analyst plan (hackathon brief) + live GET /key',
      monthlyPlanCredit: keyEnd.monthly_call_credit ?? 500000,
      planRateLimitRpm: keyEnd.rate_limit_request_per_minute ?? 500,
      startKeyReading: {
        current_total_monthly_calls: startTotalCalls,
        current_remaining_monthly_calls: startRemaining,
      },
      endKeyReading: {
        current_total_monthly_calls: endTotalCalls,
        current_remaining_monthly_calls: endRemaining,
      },
      creditsDeltaMeasuredByKey: creditsDelta,
    },
    probeMetrics: {
      hardRequestCap: HARD_REQUEST_CAP,
      requestsMade: client.stats.requestsMade,
      http200Count: client.stats.http200Count,
      keyEndpointCallsZeroCost: keyCallsCount,
      dataEndpointHttp200Count: dataHttp200Count,
      http429Count: client.stats.http429Count,
      otherErrors: client.stats.errorCount - client.stats.http429Count,
      abortedEarly: client.stats.abortedEarly,
      abortReason: client.stats.abortReason,
      creditsUsedPerRequestFromHeaders: creditsPerRequestFromHeaders,
      measuredCreditsPerDataCallFromKey:
        dataHttp200Count > 0 ? Number((creditsDelta / dataHttp200Count).toFixed(4)) : null,
      rateLimitHeadersSeen:
        Object.keys(client.stats.rateLimitHeadersSeen).length > 0
          ? client.stats.rateLimitHeadersSeen
          : 'none returned',
      observedThroughputRpm: Number(observedRpm.toFixed(1)),
      elapsedSeconds: Number(elapsedSec.toFixed(2)),
    },
    poolCoverage: {
      newPoolsPagesFetched: pagesFetched,
      discoveryStopReason,
      reached3hBoundary,
      reached24hBoundary,
      oldestDiscoveredAgeHours:
        oldestDiscoveredAgeHours !== null ? Number(oldestDiscoveredAgeHours.toFixed(2)) : null,
      newest20MaxAgeHours: newest20MaxAgeHours !== null ? Number(newest20MaxAgeHours.toFixed(2)) : null,
      discoveredPoolsUnder3h: poolsUnder3h.length,
      discoveredPools3to24h: pools3to24h.length,
      discoveredPoolsUnder24h: poolsUnder24h.length,
      estimatedTotalPoolsUnder3h: estimatedPoolsUnder3h,
      estimatedTotalPoolsUnder24h: estimatedPoolsUnder24h,
      discoveredUnder24hWithNewPoolsH1VolGte5000: prefilter5kUnder24h,
      discoveredUnder24hWithNewPoolsH1VolGte4000: prefilter4kUnder24h,
    },
    newest20TradesAndGateProbe: {
      poolsChecked: newest20.length,
      totalTradesFetched,
      poolsWithNextCursor: poolsWithCursor,
      cursorPaginationTested: cursorFollowupTested,
      cursorPaginationSucceeded: cursorFollowupOk,
      buysAtLeast250Usd: buysAtLeast250,
      buysPassing5000PriorHourOhlcvGate: buysPassing5kGate,
      uniquePoolsPassingGate: uniquePoolsWithQualifyingBuy,
      tokenPriceBatchOk: tokenPriceOk,
      tokenPriceReturnedCount,
      volumeSanitySamples,
      qualifyingBuySamples: qualifyingBuyDetails,
    },
    realRemainingBudgetTargets: {
      realCreditsRemaining: endRemaining,
      dec5ToDec15_3500Cycles: {
        cycles: CYCLES_DEC5_TO_DEC15,
        maxAffordableCreditsPerCycle: affordablePerCycleDec15,
      },
      dec5ToDec31_7776Cycles: {
        cycles: CYCLES_DEC5_TO_DEC31,
        maxAffordableCreditsPerCycle: affordablePerCycleDec5To31,
      },
      dec3ToDec31_8064Cycles: {
        cycles: CYCLES_DEC3_TO_DEC31,
        maxAffordableCreditsPerCycle: affordablePerCycleDec3To31,
      },
    },
    pollingDesignsComparison: designs,
  };

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(`Probe failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

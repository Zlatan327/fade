import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_REPO = 'Zlatan327/fade';
const WORKFLOW_FILE = 'cron-timing-probe.yml';
const MIN_RUNS_FOR_VERDICT = 6;
const MEDIAN_MAX_MINUTES = 7;
const RARE_OVER_15_MAX_PCT = 5;

function median(values) {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function analyzeCronRuns(rawRuns) {
  const scheduled = (rawRuns ?? [])
    .filter((r) => r?.event === 'schedule')
    .map((r) => {
      const createdAt = r.created_at ?? null;
      const startedAt = r.run_started_at ?? r.created_at ?? null;
      const createdMs = createdAt ? Date.parse(createdAt) : NaN;
      const startedMs = startedAt ? Date.parse(startedAt) : NaN;
      const queueDelaySec =
        Number.isFinite(createdMs) && Number.isFinite(startedMs)
          ? Math.max(0, (startedMs - createdMs) / 1000)
          : null;
      return {
        id: r.id,
        status: r.status,
        conclusion: r.conclusion,
        createdAt,
        startedAt,
        startedMs,
        queueDelaySec,
      };
    })
    .filter((r) => Number.isFinite(r.startedMs))
    .sort((a, b) => a.startedMs - b.startedMs);

  const gaps = [];
  let skipped5MinSlots = 0;
  for (let i = 1; i < scheduled.length; i += 1) {
    const gapMin = (scheduled[i].startedMs - scheduled[i - 1].startedMs) / 60000;
    const skippedHere = Math.max(0, Math.round(gapMin / 5) - 1);
    skipped5MinSlots += skippedHere;
    gaps.push({
      from: scheduled[i - 1].startedAt,
      to: scheduled[i].startedAt,
      gapMin: Number(gapMin.toFixed(2)),
      skippedSlots: skippedHere,
    });
  }

  const gapValues = gaps.map((g) => g.gapMin);
  const averageGapMin =
    gapValues.length > 0
      ? Number((gapValues.reduce((acc, v) => acc + v, 0) / gapValues.length).toFixed(2))
      : null;
  const medianGapMin = median(gapValues);
  const minGapMin = gapValues.length > 0 ? Number(Math.min(...gapValues).toFixed(2)) : null;
  const maxGapMin = gapValues.length > 0 ? Number(Math.max(...gapValues).toFixed(2)) : null;

  const gapsOver15Min = gaps.filter((g) => g.gapMin > 15).length;
  const gapsOver15MinPct =
    gaps.length > 0 ? Number(((gapsOver15Min / gaps.length) * 100).toFixed(1)) : 0;

  const queueDelays = scheduled.map((r) => r.queueDelaySec).filter((v) => v !== null);
  const avgQueueDelaySec =
    queueDelays.length > 0
      ? Number((queueDelays.reduce((acc, v) => acc + v, 0) / queueDelays.length).toFixed(1))
      : null;

  const spanHours =
    scheduled.length >= 2
      ? Number(((scheduled[scheduled.length - 1].startedMs - scheduled[0].startedMs) / 3600000).toFixed(2))
      : 0;

  let verdict = 'PENDING';
  let verdictReason = `Need at least ${MIN_RUNS_FOR_VERDICT} scheduled runs (observed ${scheduled.length}).`;

  if (scheduled.length >= MIN_RUNS_FOR_VERDICT && medianGapMin !== null) {
    const medianPass = medianGapMin < MEDIAN_MAX_MINUTES;
    const over15Pass = gapsOver15MinPct <= RARE_OVER_15_MAX_PCT;
    verdict = medianPass && over15Pass ? 'PASS' : 'FAIL';
    verdictReason = `medianGapMin=${Number(medianGapMin.toFixed(2))} (target < ${MEDIAN_MAX_MINUTES}), gapsOver15MinPct=${gapsOver15MinPct}% (target <= ${RARE_OVER_15_MAX_PCT}%)`;
  }

  return {
    scheduledRunCount: scheduled.length,
    gapCount: gaps.length,
    observationSpanHours: spanHours,
    averageGapMin,
    medianGapMin: medianGapMin !== null ? Number(medianGapMin.toFixed(2)) : null,
    minGapMin,
    maxGapMin,
    skipped5MinSlots,
    gapsOver15Min,
    gapsOver15MinPct,
    avgQueueDelaySec,
    verdict,
    verdictReason,
    runs: scheduled,
    gaps,
  };
}

export function formatSummaryReport(repoSlug, analysis) {
  const lines = [
    `GitHub Actions Cron Timing Report (${repoSlug} / ${WORKFLOW_FILE})`,
    `Criteria: PASS if median gap < ${MEDIAN_MAX_MINUTES} min and gaps > 15 min <= ${RARE_OVER_15_MAX_PCT}% (min ${MIN_RUNS_FOR_VERDICT} runs)`,
    `Verdict: ${analysis.verdict} — ${analysis.verdictReason}`,
    `Scheduled runs: ${analysis.scheduledRunCount} (span: ${analysis.observationSpanHours}h, avg queue lag: ${analysis.avgQueueDelaySec ?? 'n/a'}s)`,
    `Gaps (min): avg=${analysis.averageGapMin ?? 'n/a'}, median=${analysis.medianGapMin ?? 'n/a'}, min=${analysis.minGapMin ?? 'n/a'}, max=${analysis.maxGapMin ?? 'n/a'}`,
    `Skipped 5-min slots: ${analysis.skipped5MinSlots} | Gaps > 15 min: ${analysis.gapsOver15Min}/${analysis.gapCount} (${analysis.gapsOver15MinPct}%)`,
  ];

  if (analysis.gaps.length > 0) {
    lines.push('Recent gaps:');
    for (const g of analysis.gaps.slice(-15)) {
      lines.push(`  ${g.from} -> ${g.to} : ${g.gapMin} min (skipped=${g.skippedSlots})`);
    }
  }

  return lines.join('\n');
}

async function fetchWorkflowRuns(repoSlug) {
  const headers = {
    accept: 'application/vnd.github+json',
    'user-agent': 'fade-cron-probe',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }

  const url = `https://api.github.com/repos/${repoSlug}/actions/workflows/${WORKFLOW_FILE}/runs?event=schedule&per_page=100`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const body = (await res.text()).slice(0, 200);
    throw new Error(`GitHub API HTTP ${res.status}: ${body}`);
  }
  const json = await res.json();
  return json.workflow_runs ?? [];
}

async function main() {
  const repoSlug = process.argv[2] ?? process.env.GITHUB_REPOSITORY ?? DEFAULT_REPO;
  const runs = await fetchWorkflowRuns(repoSlug);
  const analysis = analyzeCronRuns(runs);
  console.log(formatSummaryReport(repoSlug, analysis));
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();

if (isDirectExecution) {
  main().catch((err) => {
    console.error(`Cron probe failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeCronRuns, formatSummaryReport } from '../scripts/probe-gh-cron.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function makeRun(id, isoStart, isoCreated = isoStart) {
  return {
    id,
    event: 'schedule',
    status: 'completed',
    conclusion: 'success',
    created_at: isoCreated,
    run_started_at: isoStart,
  };
}

describe('Phase 0 Task 3b cron timing probe & workflow security', () => {
  it('cron-timing-probe.yml passes strict public-repo security rules', () => {
    const wfPath = path.join(REPO_ROOT, '.github', 'workflows', 'cron-timing-probe.yml');
    expect(fs.existsSync(wfPath)).toBe(true);
    const yaml = fs.readFileSync(wfPath, 'utf8');

    expect(yaml).toContain("cron: '*/5 * * * *'");
    expect(yaml).toContain('workflow_dispatch:');
    expect(yaml).toMatch(/permissions:\s*\r?\n\s+contents:\s*read/);
    expect(yaml).not.toContain('pull_request_target');
    expect(yaml).not.toContain('secrets.');
    expect(yaml).not.toMatch(/write\b/i);
    expect(yaml).not.toMatch(/\bgit\s+(commit|push)\b/i);
  });

  it('returns PENDING when fewer than 6 scheduled runs exist', () => {
    const runs = [
      makeRun(1, '2026-12-03T12:00:00Z'),
      makeRun(2, '2026-12-03T12:06:00Z'),
    ];
    const result = analyzeCronRuns(runs);
    expect(result.scheduledRunCount).toBe(2);
    expect(result.averageGapMin).toBe(6);
    expect(result.medianGapMin).toBe(6);
    expect(result.skipped5MinSlots).toBe(0);
    expect(result.verdict).toBe('PENDING');
  });

  it('returns PASS when median gap < 7 min and gaps > 15 min are rare (<= 5%)', () => {
    const baseMs = Date.parse('2026-12-03T12:00:00Z');
    const offsetsMin = [0, 5, 11, 16, 22, 28, 33, 39, 44, 50];
    const runs = offsetsMin.map((m, idx) =>
      makeRun(idx + 1, new Date(baseMs + m * 60000).toISOString()),
    );

    const result = analyzeCronRuns(runs);
    expect(result.medianGapMin).toBe(6);
    expect(result.maxGapMin).toBe(6);
    expect(result.gapsOver15Min).toBe(0);
    expect(result.verdict).toBe('PASS');

    const report = formatSummaryReport('Zlatan327/fade', result);
    expect(report).toContain('Verdict: PASS');
  });

  it('returns FAIL when median gap >= 7 min or >15 min gaps exceed 5% and counts skipped slots', () => {
    const baseMs = Date.parse('2026-12-03T12:00:00Z');
    const offsetsMin = [0, 10, 20, 30, 40, 58]; // median = 10, one 18m gap (>15m)
    const runs = offsetsMin.map((m, idx) =>
      makeRun(idx + 1, new Date(baseMs + m * 60000).toISOString()),
    );

    const result = analyzeCronRuns(runs);
    expect(result.medianGapMin).toBe(10);
    expect(result.maxGapMin).toBe(18);
    expect(result.gapsOver15Min).toBe(1);
    expect(result.skipped5MinSlots).toBe(7); // 4x 10m (1 each) + 1x 18m (3 skipped) = 7
    expect(result.verdict).toBe('FAIL');
  });
});

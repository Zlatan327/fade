import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isDisallowedEnvPath, scanRepo, scanText } from '../scripts/secret-scan.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function runGitCheckIgnore(targetPath) {
  return spawnSync('git', ['check-ignore', '-v', targetPath], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
}

describe('Phase 0 repository & environment verification', () => {
  it('contains all required Phase 0 foundation docs', () => {
    for (const docName of ['SPEC.md', 'FORWARD_TEST.md', 'ACCEPTANCE.md', 'STATUS.md']) {
      const fullPath = path.join(REPO_ROOT, docName);
      expect(fs.existsSync(fullPath), `${docName} must exist`).toBe(true);
      const content = fs.readFileSync(fullPath, 'utf8').trim();
      expect(content.length, `${docName} must not be empty`).toBeGreaterThan(0);
    }

    const spec = fs.readFileSync(path.join(REPO_ROOT, 'SPEC.md'), 'utf8');
    expect(spec).toContain('Decisions (Dec 3)');

    const forwardTest = fs.readFileSync(path.join(REPO_ROOT, 'FORWARD_TEST.md'), 'utf8');
    expect(forwardTest).toContain('No rule changes after data arrives.');
  });

  it('.env.example exists and contains zero real secret values', () => {
    const envExamplePath = path.join(REPO_ROOT, '.env.example');
    expect(fs.existsSync(envExamplePath)).toBe(true);

    const content = fs.readFileSync(envExamplePath, 'utf8');
    const expectedKeys = [
      'COINGECKO_API_KEY',
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'NEXT_PUBLIC_SOLANA_NETWORK',
      'SOLANA_RPC_URL',
      'SOLANA_FEE_PAYER_SECRET_KEY',
      'NEXT_PUBLIC_APP_URL',
    ];

    const parsed = new Map();
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) {
        continue;
      }
      const eqIdx = line.indexOf('=');
      expect(eqIdx, `Invalid env line: ${line}`).toBeGreaterThan(0);
      parsed.set(line.slice(0, eqIdx), line.slice(eqIdx + 1));
    }

    for (const key of expectedKeys) {
      expect(parsed.has(key), `Missing ${key} in .env.example`).toBe(true);
    }

    // Secret and account-specific variables must stay blank in .env.example.
    for (const blankKey of [
      'COINGECKO_API_KEY',
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'SOLANA_FEE_PAYER_SECRET_KEY',
    ]) {
      expect(parsed.get(blankKey)).toBe('');
    }

    expect(scanText('.env.example', content)).toEqual([]);
  });

  it('.gitignore ignores .env, .env.local, and node_modules while allowing .env.example and package-lock.json', () => {
    for (const ignoredTarget of ['.env', '.env.local', 'nested/.env.local', 'node_modules/']) {
      const res = runGitCheckIgnore(ignoredTarget);
      expect(res.status, `${ignoredTarget} should be ignored by git`).toBe(0);
    }

    for (const allowedTarget of ['.env.example', 'package-lock.json']) {
      const res = runGitCheckIgnore(allowedTarget);
      expect(res.status, `${allowedTarget} must NOT be ignored by git`).toBe(1);
    }
  });

  it('finds zero secret patterns or disallowed .env files across tracked files and git history', () => {
    const findings = scanRepo(REPO_ROOT);
    expect(findings).toEqual([]);
  }, 15000);

  it('secret scanner detects runtime-assembled key patterns and disallowed env paths', () => {
    expect(isDisallowedEnvPath('.env')).toBe(true);
    expect(isDisallowedEnvPath('.env.local')).toBe(true);
    expect(isDisallowedEnvPath('apps/web/.env.production')).toBe(true);
    expect(isDisallowedEnvPath('.env.example')).toBe(false);

    // Assemble fake secrets at runtime so zero key-like literals exist in committed test files.
    const fakeCgKey = ['C', 'G-', 'DemoFake', '1234567890', 'AbCdEfGhIj'].join('');
    const fakePemHeader = ['-----', 'BEGIN RSA ', 'PRIVATE ', 'KEY-----'].join('');
    const fakeJwt = [
      ['ey', 'J0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9'].join(''),
      ['ey', 'Jpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJzZXJ2aWNlX3JvbGUifQ'].join(''),
      ['FakeSignatureSegment1234567890'].join(''),
    ].join('.');
    const fakeGhToken = ['gh', 'p_', 'FakeToken0123456789', 'AbCdEfGhIj'].join('');
    const fakeAwsKey = ['AK', 'IA', '0000111122223333'].join('');
    const fakeSolanaBytes = JSON.stringify(Array.from({ length: 64 }, (_, i) => (i * 5 + 11) % 256));
    const fakeEnvAssignment = [
      ['COINGECKO', 'API', 'KEY'].join('_'),
      '=',
      ['demoValue', 'NotReal', '987654321'].join(''),
    ].join('');

    expect(scanText('runtime-cg', fakeCgKey).map((f) => f.rule)).toContain('coingecko-api-key');
    expect(scanText('runtime-pem', fakePemHeader).map((f) => f.rule)).toContain('pem-private-key');
    expect(scanText('runtime-jwt', fakeJwt).map((f) => f.rule)).toContain('jwt-token');
    expect(scanText('runtime-gh', fakeGhToken).map((f) => f.rule)).toContain('github-token');
    expect(scanText('runtime-aws', fakeAwsKey).map((f) => f.rule)).toContain('aws-access-key');
    expect(scanText('runtime-sol', fakeSolanaBytes).map((f) => f.rule)).toContain('solana-keypair-bytes');
    expect(scanText('runtime-env', fakeEnvAssignment).map((f) => f.rule)).toContain('secret-env-assignment');

    // Confirm raw secret values are redacted in finding previews.
    const cgFinding = scanText('runtime-cg', fakeCgKey)[0];
    expect(cgFinding.preview).not.toContain(fakeCgKey);
  });

  it('secret-scan.yml pins gitleaks v8.24.3 with checksum check, full history, read-only perms, and non-zero byte guard', () => {
    const wfPath = path.join(REPO_ROOT, '.github', 'workflows', 'secret-scan.yml');
    const yaml = fs.readFileSync(wfPath, 'utf8');

    expect(yaml).toContain('fetch-depth: 0');
    expect(yaml).toMatch(/permissions:\s*\r?\n\s+contents:\s*read/);
    expect(yaml).not.toContain('pull_request_target');
    expect(yaml).not.toContain('gitleaks/gitleaks-action');
    expect(yaml).toContain('GITLEAKS_VERSION="8.24.3"');
    expect(yaml).toContain('sha256sum -c -');
    expect(yaml).toContain('gitleaks" detect --redact -v --exit-code 2');
    expect(yaml).toContain('BYTES_SCANNED');
    expect(yaml).toContain('-le 0');
  });

  it('catches runtime-built fake keys in a tracked committed file, working-tree edit, and staged file', () => {
    const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'fade-secret-test-'));
    const runGit = (args) =>
      execFileSync('git', args, {
        cwd: tmpRepo,
        encoding: 'utf8',
      });

    try {
      runGit(['init']);
      runGit(['config', 'user.name', 'Test User']);
      runGit(['config', 'user.email', 'test@users.noreply.github.com']);

      const trackedFile = path.join(tmpRepo, 'tracked.txt');
      fs.writeFileSync(trackedFile, 'clean baseline\n', 'utf8');
      runGit(['add', 'tracked.txt']);
      runGit(['commit', '-m', 'init clean']);
      expect(scanRepo(tmpRepo)).toEqual([]);

      // (a1) Unstaged modification to a tracked, already-committed file
      const fakeTrackedKey = ['C', 'G-', 'TrackedLeak', '1234567890', 'AbCdEfGh'].join('');
      fs.writeFileSync(trackedFile, `token=${fakeTrackedKey}\n`, 'utf8');
      const workingFindings = scanRepo(tmpRepo);
      expect(workingFindings.some((f) => f.source === 'tracked.txt' && f.rule === 'coingecko-api-key')).toBe(
        true,
      );

      // (a2) Committed inside a tracked file + verified in full git history even after later cleanup
      runGit(['add', 'tracked.txt']);
      runGit(['commit', '-m', 'commit tracked leak']);
      const committedFindings = scanRepo(tmpRepo);
      expect(committedFindings.some((f) => f.source === 'tracked.txt')).toBe(true);
      expect(committedFindings.some((f) => f.source.startsWith('git:'))).toBe(true);

      // Reset to clean root commit for isolated staged-file check (b)
      const rootSha = runGit(['rev-list', '--max-parents=0', 'HEAD']).trim();
      runGit(['reset', '--hard', rootSha]);
      expect(scanRepo(tmpRepo)).toEqual([]);

      // (b) Staged new file (plus test where working tree is edited back to clean while index still holds leak)
      const stagedFile = path.join(tmpRepo, 'staged.txt');
      const fakeStagedKey = ['gh', 'p_', 'StagedLeak0123456789', 'AbCdEfGh'].join('');
      fs.writeFileSync(stagedFile, `${fakeStagedKey}\n`, 'utf8');
      runGit(['add', 'staged.txt']);
      const stagedFindings = scanRepo(tmpRepo);
      expect(stagedFindings.some((f) => f.source === 'staged.txt' && f.rule === 'github-token')).toBe(true);

      // Working tree cleaned without re-staging -> index blob must still fail scanRepo!
      fs.writeFileSync(stagedFile, 'cleaned working copy only\n', 'utf8');
      const indexOnlyFindings = scanRepo(tmpRepo);
      expect(
        indexOnlyFindings.some((f) => f.source === 'staged:staged.txt' && f.rule === 'github-token'),
      ).toBe(true);
    } finally {
      fs.rmSync(tmpRepo, { recursive: true, force: true });
    }
  }, 15000);
});

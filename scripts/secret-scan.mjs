import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SECRET_ENV_KEYS = [
  ['COINGECKO', 'API', 'KEY'].join('_'),
  ['SUPABASE', 'SERVICE', 'ROLE', 'KEY'].join('_'),
  ['SOLANA', 'FEE', 'PAYER', 'SECRET', 'KEY'].join('_'),
  ['PRIVATE', 'KEY'].join('_'),
  ['SECRET', 'KEY'].join('_'),
  ['API', 'SECRET'].join('_'),
  ['GITLEAKS', 'LICENSE'].join('_'),
];

const PLACEHOLDER_RE = /^(?:your_|example|placeholder|changeme|dummy|null|undefined|false|true)/i;

function buildSecretRules() {
  return [
    {
      id: 'coingecko-api-key',
      regex: new RegExp(['\\bC', 'G-', '[A-Za-z0-9_-]{20,}\\b'].join(''), 'g'),
    },
    {
      id: 'pem-private-key',
      regex: new RegExp(['-----', 'BEGIN ', '(?:[A-Z0-9 ]+ )?', 'PRIVATE ', 'KEY-----'].join(''), 'g'),
    },
    {
      id: 'jwt-token',
      regex: new RegExp(
        ['\\b', 'ey', 'J[A-Za-z0-9_-]{10,}\\.', 'ey', 'J[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\b'].join(''),
        'g',
      ),
    },
    {
      id: 'supabase-token',
      regex: new RegExp(['\\b(?:', 'sb', 'p_|', 'sb', '_(?:secret|publishable)_)[A-Za-z0-9_-]{16,}\\b'].join(''), 'g'),
    },
    {
      id: 'github-token',
      regex: new RegExp(
        ['\\b(?:', 'gh', '[pousr]_|', 'github', '_pat_)[A-Za-z0-9_]{20,}\\b'].join(''),
        'g',
      ),
    },
    {
      id: 'aws-access-key',
      regex: new RegExp(['\\b(?:', 'AK', 'IA|', 'AS', 'IA)[0-9A-Z]{16}\\b'].join(''), 'g'),
    },
    {
      id: 'solana-keypair-bytes',
      regex: /(?:\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\])/g,
      validate: (matchText) => {
        const nums = matchText.slice(1, -1).split(',').map((n) => Number(n.trim()));
        return nums.length === 64 && nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
      },
    },
    {
      id: 'solana-base58-secret',
      regex: /(?:^|[\s"'=:])([1-9A-HJ-NP-Za-km-z]{87,88})(?=$|[\s"',;])/g,
      validate: (_matchText, groups) => {
        const candidate = groups?.[0] ?? '';
        return /[a-z]/.test(candidate) && /[A-Z]/.test(candidate) && /[1-9]/.test(candidate);
      },
    },
    {
      id: 'secret-env-assignment',
      regex: new RegExp(
        `(?:^|\\n)\\s*(?:export\\s+)?(?:${SECRET_ENV_KEYS.join('|')})\\s*=\\s*(['"]?)([^\\s'"#]{12,})\\1`,
        'g',
      ),
      validate: (_matchText, groups) => {
        const assigned = groups?.[1] ?? '';
        return assigned.length >= 12 && !PLACEHOLDER_RE.test(assigned);
      },
    },
  ];
}

const RULES = buildSecretRules();

export function redactMatch(value) {
  const clean = String(value).replace(/\s+/g, ' ').trim();
  if (clean.length <= 6) {
    return '***';
  }
  return `${clean.slice(0, 4)}*** (len=${clean.length})`;
}

export function isDisallowedEnvPath(filePath) {
  const base = path.posix.basename(filePath.replace(/\\/g, '/')).toLowerCase();
  return (base === '.env' || base.startsWith('.env.')) && base !== '.env.example';
}

export function scanText(sourceName, text) {
  if (!text || text.includes('\0')) {
    return [];
  }

  const findings = [];
  const lines = text.split(/\r?\n/);

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx];
    for (const rule of RULES) {
      rule.regex.lastIndex = 0;
      let match;
      while ((match = rule.regex.exec(line)) !== null) {
        const groups = match.slice(1);
        if (rule.validate && !rule.validate(match[0], groups)) {
          continue;
        }
        findings.push({
          rule: rule.id,
          source: sourceName,
          line: lineIdx + 1,
          preview: redactMatch(groups[1] ?? groups[0] ?? match[0]),
        });
      }
    }
  }

  return findings;
}

function runGit(repoRoot, args) {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
}

function listTrackedAndStagedFiles(repoRoot) {
  const raw = execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot });
  return raw
    .toString('utf8')
    .split('\0')
    .filter(Boolean);
}

function readGitBlobIfPresent(repoRoot, spec) {
  try {
    const buf = execFileSync('git', ['show', spec], {
      cwd: repoRoot,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (buf.subarray(0, 8192).includes(0)) {
      return null;
    }
    return buf.toString('utf8');
  } catch {
    return null;
  }
}

function hasCommits(repoRoot) {
  const res = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], {
    cwd: repoRoot,
    stdio: 'ignore',
  });
  return res.status === 0;
}

export function scanGitHistory(repoRoot) {
  if (!hasCommits(repoRoot)) {
    return [];
  }

  const patch = runGit(repoRoot, ['log', '--all', '-p', '--unified=0', '--no-color']);
  const findings = [];
  let currentCommit = 'unknown';
  let currentFile = 'unknown';

  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith('commit ')) {
      currentCommit = line.slice(7, 15);
      continue;
    }
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice(6);
      if (isDisallowedEnvPath(currentFile)) {
        findings.push({
          rule: 'disallowed-env-file-history',
          source: `git:${currentCommit}:${currentFile}`,
          line: 1,
          preview: currentFile,
        });
      }
      continue;
    }
    if (line.startsWith('+') && !line.startsWith('+++')) {
      const addedContent = line.slice(1);
      const lineFindings = scanText(`git:${currentCommit}:${currentFile}`, addedContent);
      findings.push(...lineFindings);
    }
  }

  return findings;
}

function listStagedFiles(repoRoot) {
  if (!hasCommits(repoRoot)) {
    return new Set(listTrackedAndStagedFiles(repoRoot));
  }
  try {
    const raw = execFileSync('git', ['diff', '--cached', '--name-only', '-z'], { cwd: repoRoot });
    return new Set(raw.toString('utf8').split('\0').filter(Boolean));
  } catch {
    return new Set();
  }
}

export function scanRepo(repoRoot) {
  const findings = [];
  const files = listTrackedAndStagedFiles(repoRoot);
  const stagedFiles = listStagedFiles(repoRoot);

  for (const relPath of files) {
    if (isDisallowedEnvPath(relPath)) {
      findings.push({
        rule: 'disallowed-env-file',
        source: relPath,
        line: 1,
        preview: relPath,
      });
    }

    // Check working tree content (if file exists on disk) and staged index blob if modified in index.
    const fullPath = path.join(repoRoot, relPath);
    let workingContent = null;
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      const buf = fs.readFileSync(fullPath);
      if (!buf.subarray(0, 8192).includes(0)) {
        workingContent = buf.toString('utf8');
        findings.push(...scanText(relPath, workingContent));
      }
    }

    if (stagedFiles.has(relPath)) {
      const stagedContent = readGitBlobIfPresent(repoRoot, `:${relPath}`);
      if (stagedContent !== null && stagedContent !== workingContent) {
        findings.push(...scanText(`staged:${relPath}`, stagedContent));
      }
    }
  }

  findings.push(...scanGitHistory(repoRoot));
  return findings;
}

export function checkGitleaksAvailable() {
  const res = spawnSync('gitleaks', ['version'], { encoding: 'utf8' });
  return res.status === 0;
}

function runCli() {
  const repoRoot = process.cwd();
  let exitCode = 0;

  if (checkGitleaksAvailable()) {
    console.log('Running gitleaks detect...');
    const gl = spawnSync('gitleaks', ['detect', '--source', '.', '--verbose', '--redact'], {
      cwd: repoRoot,
      stdio: 'inherit',
    });
    if (gl.status !== 0) {
      exitCode = gl.status ?? 1;
    }
  } else {
    console.log(
      'gitleaks is not installed (Windows install command: choco install gitleaks). Running built-in Node secret scan...',
    );
  }

  const findings = scanRepo(repoRoot);
  if (findings.length > 0) {
    console.error(`Secret scan FAILED with ${findings.length} finding(s):`);
    for (const f of findings) {
      console.error(`  - [${f.rule}] ${f.source}:${f.line} -> ${f.preview}`);
    }
    process.exit(1);
  }

  if (exitCode !== 0) {
    process.exit(exitCode);
  }

  console.log('Secret scan PASSED: 0 findings across tracked/staged files and git history.');
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();

if (isDirectExecution) {
  runCli();
}

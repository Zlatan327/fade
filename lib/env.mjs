import fs from 'node:fs';
import path from 'node:path';

export function readEnvLocalMap(repoRoot = process.cwd()) {
  const envPath = path.join(repoRoot, '.env.local');
  const map = new Map();
  if (!fs.existsSync(envPath) || !fs.statSync(envPath).isFile()) {
    return map;
  }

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
    let val = normalized.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map.set(key, val);
  }
  return map;
}

export function getEnvValue(name, repoRoot = process.cwd()) {
  const fromEnv = process.env[name];
  if (fromEnv && fromEnv.trim()) {
    return fromEnv.trim();
  }
  const localMap = readEnvLocalMap(repoRoot);
  const fromLocal = localMap.get(name);
  return fromLocal && fromLocal.trim() ? fromLocal.trim() : null;
}

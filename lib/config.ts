import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

export type SourceId = 'primary' | 'secondary';

export type SourceConfig = {
  id: SourceId;
  url: string;
  host: string;
};

export type ProbeConfig = {
  sources: SourceConfig[];
  timeoutMs: number;
  maxResponseBytes: number;
  scanCount: number;
  pagePauseMs: number;
  pageCap: number;
};

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
const DEFAULT_SCAN_COUNT = 100;
const DEFAULT_PAGE_PAUSE_MS = 200;
const DEFAULT_PAGE_CAP = 20;

export function loadEnvironment(path = '.env'): void {
  if (existsSync(path)) {
    loadEnvFile(path);
  }
}

export function parseConfig(env: Record<string, string | undefined>): ProbeConfig {
  const primary = parseSource('primary', env.ZANO_DAEMON_URL, 'ZANO_DAEMON_URL');
  const sources: SourceConfig[] = [primary];
  const secondaryRaw = env.ZANO_DAEMON_URL_2?.trim();

  if (secondaryRaw) {
    const secondary = parseSource('secondary', secondaryRaw, 'ZANO_DAEMON_URL_2');

    if (secondary.url === primary.url) {
      throw new Error('ZANO_DAEMON_URL and ZANO_DAEMON_URL_2 must be distinct');
    }

    sources.push(secondary);
  }

  return {
    sources,
    timeoutMs: readInteger(env, 'ZANO_RPC_TIMEOUT_MS', DEFAULT_TIMEOUT_MS, 1, 120_000),
    maxResponseBytes: readInteger(
      env,
      'ZANO_MAX_RESPONSE_BYTES',
      DEFAULT_MAX_RESPONSE_BYTES,
      1_024,
      100 * 1024 * 1024,
    ),
    scanCount: readInteger(env, 'ZANO_ASSET_SCAN_COUNT', DEFAULT_SCAN_COUNT, 1, 10_000),
    pagePauseMs: readInteger(env, 'ZANO_ASSET_PAGE_PAUSE_MS', DEFAULT_PAGE_PAUSE_MS, 0, 60_000),
    pageCap: readInteger(env, 'ZANO_ASSET_PAGE_CAP', DEFAULT_PAGE_CAP, 1, 1_000),
  };
}

function parseSource(id: SourceId, raw: string | undefined, name: string): SourceConfig {
  const value = raw?.trim();

  if (!value) {
    throw new Error(`${name} is required`);
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${name} must use http or https`);
  }

  if (url.username || url.password) {
    throw new Error(`${name} must not contain credentials`);
  }

  return {
    id,
    url: url.href,
    host: url.host,
  };
}

function readInteger(
  env: Record<string, string | undefined>,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name]?.trim();

  if (!raw) {
    return fallback;
  }

  if (!/^\d+$/.test(raw)) {
    throw new Error(`${name} must be a positive integer`);
  }

  const value = Number(raw);

  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be between ${min} and ${max}`);
  }

  return value;
}

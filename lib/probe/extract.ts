import { RpcSchemaError } from '../rpc/errors.js';
import { toSafeInteger } from '../rpc/lossless.js';

export type HeaderInfo = {
  shape: 'block_header' | 'header' | 'root';
  height: number | null;
  hash: string | null;
  timestamp: number | null;
  fields: string[];
};

export type NodeInfo = {
  height: number | null;
  version: string | null;
  status: string | null;
  topLevelKeys: string[];
};

export type DescriptorInfo = {
  shape: 'asset_descriptor' | 'root' | 'unknown';
  descriptor: unknown;
  fields: string[];
};

const SENSITIVE_KEYS = new Set([
  'authorization',
  'cookie',
  'passphrase',
  'password',
  'private_key',
  'privatekey',
  'secret',
  'seed',
  'session',
  'spend_key',
  'spendkey',
  'token',
  'tracking_key',
  'trackingkey',
  'view_key',
  'viewkey',
]);

export function extractAssets(result: unknown): unknown[] {
  const root = asRecord(result);

  if (!root) {
    throw new RpcSchemaError('get_assets_list result must be an object');
  }

  if (Array.isArray(root.assets)) {
    return root.assets;
  }

  if (root.assets === undefined && root.status === 'NOT_FOUND') {
    return [];
  }

  throw new RpcSchemaError('get_assets_list result.assets must be an array');
}

export function extractHeader(result: unknown): HeaderInfo {
  const root = asRecord(result);

  if (!root) {
    throw new RpcSchemaError('Block header response must be an object');
  }

  const blockHeader = asRecord(root.block_header);
  const header = asRecord(root.header);
  const candidate = blockHeader ?? header ?? root;
  const shape = blockHeader ? 'block_header' : header ? 'header' : 'root';

  return {
    shape,
    height: readSafeInteger(candidate.height),
    hash: typeof candidate.hash === 'string' ? candidate.hash : null,
    timestamp: readSafeInteger(candidate.timestamp),
    fields: Object.keys(candidate).sort(),
  };
}

export function extractNodeInfo(result: unknown): NodeInfo {
  const root = asRecord(result);

  if (!root) {
    throw new RpcSchemaError('getinfo result must be an object');
  }

  return {
    height: readSafeInteger(root.height),
    version: typeof root.version === 'string' ? root.version : null,
    status: typeof root.status === 'string' ? root.status : null,
    topLevelKeys: Object.keys(root).sort(),
  };
}

export function extractDescriptor(result: unknown): DescriptorInfo {
  const root = asRecord(result);

  if (!root) {
    throw new RpcSchemaError('get_asset_info result must be an object');
  }

  const descriptor = asRecord(root.asset_descriptor);

  if (descriptor) {
    return {
      shape: 'asset_descriptor',
      descriptor,
      fields: Object.keys(descriptor).sort(),
    };
  }

  if (looksLikeDescriptor(root)) {
    return {
      shape: 'root',
      descriptor: root,
      fields: Object.keys(root).sort(),
    };
  }

  return {
    shape: 'unknown',
    descriptor: null,
    fields: [],
  };
}

export function findSensitiveKeys(value: unknown, path = '$'): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findSensitiveKeys(item, `${path}[${index}]`));
  }

  if (!isRecord(value)) {
    return [];
  }

  const findings: string[] = [];

  for (const [key, child] of Object.entries(value)) {
    const childPath = `${path}.${key}`;

    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      findings.push(childPath);
    }

    findings.push(...findSensitiveKeys(child, childPath));
  }

  return findings;
}

function looksLikeDescriptor(value: Record<string, unknown>): boolean {
  return (
    Object.hasOwn(value, 'ticker') ||
    Object.hasOwn(value, 'current_supply') ||
    Object.hasOwn(value, 'total_max_supply') ||
    Object.hasOwn(value, 'decimal_point')
  );
}

function readSafeInteger(value: unknown): number | null {
  if (value === undefined || value === null) {
    return null;
  }

  try {
    return toSafeInteger(value);
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

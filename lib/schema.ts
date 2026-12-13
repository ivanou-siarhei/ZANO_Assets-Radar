import { z } from 'zod';

import { toBigInt, toSafeInteger } from './rpc/lossless.js';

export const SCHEMA_VERSION = 1 as const;

const rawDescriptor = z.strictObject({
  asset_id: z.string().regex(/^[0-9a-fA-F]{64}$/),
  ticker: z.string(),
  full_name: z.string(),
  decimal_point: z.unknown(),
  current_supply: z.unknown(),
  total_max_supply: z.unknown(),
  hidden_supply: z.boolean(),
  meta_info: z.string(),
  owner: z.string(),
  owner_eth_pub_key: z.string(),
});

export type NormalizedDescriptor = {
  asset_id: string;
  ticker: string;
  full_name: string;
  decimal_point: number;
  current_supply: string;
  total_max_supply: string;
  hidden_supply: boolean;
  meta_info_raw: string;
  owner: string;
  owner_eth_pub_key: string;
};

function amount(value: unknown, name: string): string {
  if (value === undefined || value === null) throw new TypeError(`${name} is required`);
  const parsed = toBigInt(value, name);
  if (parsed < 0n) throw new RangeError(`${name} must be nonnegative`);
  return parsed.toString();
}

export function normalizeDescriptor(value: unknown): NormalizedDescriptor {
  const raw = rawDescriptor.parse(value);
  const decimals = toSafeInteger(raw.decimal_point, 'decimal_point');
  // 36 is a resource bound, not a claim about the protocol maximum.
  if (decimals < 0 || decimals > 36) throw new RangeError('decimal_point outside supported range');
  return {
    asset_id: raw.asset_id.toLowerCase(),
    ticker: raw.ticker,
    full_name: raw.full_name,
    decimal_point: decimals,
    current_supply: amount(raw.current_supply, 'current_supply'),
    total_max_supply: amount(raw.total_max_supply, 'total_max_supply'),
    hidden_supply: raw.hidden_supply,
    meta_info_raw: raw.meta_info,
    owner: raw.owner,
    owner_eth_pub_key: raw.owner_eth_pub_key,
  };
}

export type DescriptorAnomaly = 'zero_max_supply' | 'supply_exceeds_max' | 'empty_name';

/** Preserve values and report anomalies; callers must apply publication policy. */
export function descriptorAnomalies(asset: NormalizedDescriptor): DescriptorAnomaly[] {
  const anomalies: DescriptorAnomaly[] = [];
  const supply = BigInt(asset.current_supply);
  const maximum = BigInt(asset.total_max_supply);
  if (maximum === 0n) anomalies.push('zero_max_supply');
  if (supply > maximum) anomalies.push('supply_exceeds_max');
  if (asset.full_name.length === 0) anomalies.push('empty_name');
  return anomalies;
}

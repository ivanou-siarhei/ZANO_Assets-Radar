import { createHash } from 'node:crypto';

import type { NormalizedDescriptor } from './schema.js';

/** Hash schema-versioned normalized descriptors in deterministic ID and field order. */
export function descriptorDigest(descriptors: readonly NormalizedDescriptor[]): string {
  const sorted = [...descriptors].sort((a, b) =>
    a.asset_id < b.asset_id ? -1 : a.asset_id > b.asset_id ? 1 : 0,
  );
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i - 1]?.asset_id === sorted[i]?.asset_id) throw new Error('Duplicate asset ID');
  }
  const rows = sorted.map((a) => [
    a.asset_id,
    a.ticker,
    a.full_name,
    a.decimal_point,
    a.current_supply,
    a.total_max_supply,
    a.hidden_supply,
    a.meta_info_raw,
    a.owner,
    a.owner_eth_pub_key,
  ]);
  return createHash('sha256')
    .update(JSON.stringify([1, rows]), 'utf8')
    .digest('hex');
}

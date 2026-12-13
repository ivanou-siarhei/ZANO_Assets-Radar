export const DESCRIPTOR_TAGS = [
  'fully_emitted',
  'nft_like',
  'has_metadata',
  'eth_owner',
  'ticker_collision',
] as const;
export type DescriptorTag = (typeof DESCRIPTOR_TAGS)[number];

export const TAG_LABELS: Record<DescriptorTag, string> = {
  fully_emitted: 'Fully emitted',
  nft_like: 'NFT-like supply',
  has_metadata: 'Has metadata',
  eth_owner: 'ETH control key',
  ticker_collision: 'Ticker collision',
};

export type TagDescriptor = {
  current_supply: string;
  total_max_supply: string;
  decimal_point: number;
  meta_info_raw: string;
  owner_eth_pub_key: string;
};

/** Derived descriptor labels from SPEC §6.2; they never establish identity or legitimacy. */
export function descriptorTags(asset: TagDescriptor): DescriptorTag[] {
  const tags: DescriptorTag[] = [];
  const supply = BigInt(asset.current_supply);
  const maximum = BigInt(asset.total_max_supply);
  if (maximum > 0n && supply === maximum) tags.push('fully_emitted');
  if (maximum === 10n ** BigInt(asset.decimal_point)) tags.push('nft_like');
  if (asset.meta_info_raw.trim().length > 0) tags.push('has_metadata');
  if (asset.owner_eth_pub_key.length > 0) tags.push('eth_owner');
  return tags;
}

/** Case-insensitive ticker collisions among observed assets; missing history keeps only warnings. */
export function tickerCollisionIds(
  assets: readonly { asset_id: string; ticker: string; status: string }[],
): Set<string> {
  const groups = new Map<string, string[]>();
  for (const asset of assets) {
    if (asset.status !== 'observed') continue;
    const ticker = asset.ticker.toLowerCase();
    if (!ticker) continue;
    const ids = groups.get(ticker) ?? [];
    ids.push(asset.asset_id);
    groups.set(ticker, ids);
  }
  const collisions = new Set<string>();
  for (const ids of groups.values()) {
    if (ids.length > 1) for (const id of ids) collisions.add(id);
  }
  return collisions;
}

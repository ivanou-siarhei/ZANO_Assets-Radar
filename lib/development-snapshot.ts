import { descriptorDigest } from './canonical.js';
import { parseMetadata } from './metadata.js';
import { diffLossless } from './rpc/compare.js';
import { normalizeDescriptor } from './schema.js';
import type { NormalizedDescriptor } from './schema.js';
import { assertDevelopmentMode } from './trust.js';
import type { TrustMode } from './trust.js';

export type DevelopmentAsset = {
  descriptor: NormalizedDescriptor;
  first_seen: string;
  status: 'observed' | 'missing_pending' | 'missing';
  missing_since: string | null;
};
export type DevelopmentSnapshot = {
  mode: 'MOCK' | 'PREVIEW';
  observed_at: string;
  assets: DevelopmentAsset[];
};
export type DevelopmentEvent = {
  asset_id: string;
  kind:
    | 'asset_first_seen'
    | 'supply_increased'
    | 'supply_decreased'
    | 'metadata_changed'
    | 'control_key_changed'
    | 'descriptor_flag_changed'
    | 'asset_missing'
    | 'asset_reappeared';
  observed_at: string;
  delta_atomic?: string;
  observation_gap?: true;
  format_only?: true;
};

function validTime(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))
    return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString() === value;
}

function metadataFormatOnly(before: NormalizedDescriptor, after: NormalizedDescriptor): boolean {
  if (
    before.ticker !== after.ticker ||
    before.full_name !== after.full_name ||
    before.meta_info_raw === after.meta_info_raw
  )
    return false;
  const left = parseMetadata(before.meta_info_raw);
  const right = parseMetadata(after.meta_info_raw);
  return (
    left.kind === 'json' &&
    right.kind === 'json' &&
    diffLossless(left.value, right.value).length === 0
  );
}

/** Local development observations only: no chain checks, publication or VERIFIED state. */
export function observeDevelopment(
  mode: TrustMode,
  observedAt: string,
  descriptors: readonly NormalizedDescriptor[],
  previous: DevelopmentSnapshot | null,
): { snapshot: DevelopmentSnapshot; events: DevelopmentEvent[] } {
  assertDevelopmentMode(mode);
  if (!validTime(observedAt)) throw new Error('Expected canonical UTC observation time');
  if (previous && previous.mode !== mode) throw new Error('Cannot mix trust modes');
  if (previous && (!validTime(previous.observed_at) || !Array.isArray(previous.assets)))
    throw new Error('Invalid previous snapshot');
  if (previous && observedAt <= previous.observed_at)
    throw new Error('Observation time must advance');
  // Runtime validation remains necessary even when TypeScript types are bypassed.
  const validate = (value: NormalizedDescriptor): void => {
    const { meta_info_raw, ...rest } = value;
    const normalized = normalizeDescriptor({ ...rest, meta_info: meta_info_raw });
    for (const key of Object.keys(normalized) as Array<keyof NormalizedDescriptor>) {
      if (value[key] !== normalized[key]) throw new Error('Descriptor is not canonical');
    }
  };
  descriptors.forEach(validate);
  previous?.assets.forEach((entry) => {
    if (
      !entry ||
      !validTime(entry.first_seen) ||
      entry.first_seen > previous.observed_at ||
      !['observed', 'missing_pending', 'missing'].includes(entry.status)
    )
      throw new Error('Invalid previous asset state');
    if (
      entry.status === 'observed'
        ? entry.missing_since !== null
        : !validTime(entry.missing_since) ||
          entry.missing_since > previous.observed_at ||
          entry.missing_since < entry.first_seen
    )
      throw new Error('Invalid missing state');
    validate(entry.descriptor);
  });
  descriptorDigest(descriptors); // Reject duplicate IDs before deriving any state.
  if (previous) descriptorDigest(previous.assets.map((entry) => entry.descriptor));
  const incoming = new Map(descriptors.map((descriptor) => [descriptor.asset_id, descriptor]));
  const old = new Map((previous?.assets ?? []).map((asset) => [asset.descriptor.asset_id, asset]));
  const events: DevelopmentEvent[] = [];
  const assets: DevelopmentAsset[] = [];
  const emit = (
    asset_id: string,
    kind: DevelopmentEvent['kind'],
    delta?: string,
    gap = false,
    formatOnly = false,
  ): void => {
    events.push({
      asset_id,
      kind,
      observed_at: observedAt,
      ...(delta === undefined ? {} : { delta_atomic: delta }),
      ...(gap ? { observation_gap: true as const } : {}),
      ...(formatOnly ? { format_only: true as const } : {}),
    });
  };
  for (const [id, current] of incoming) {
    const before = old.get(id);
    if (!before) {
      assets.push({
        descriptor: { ...current },
        first_seen: observedAt,
        status: 'observed',
        missing_since: null,
      });
      if (previous) emit(id, 'asset_first_seen');
      continue;
    }
    const gap = before.status !== 'observed';
    if (before.status === 'missing') emit(id, 'asset_reappeared', undefined, true);
    const prev = before.descriptor;
    const delta = BigInt(current.current_supply) - BigInt(prev.current_supply);
    if (delta !== 0n)
      emit(id, delta > 0n ? 'supply_increased' : 'supply_decreased', delta.toString(), gap);
    if (
      current.ticker !== prev.ticker ||
      current.full_name !== prev.full_name ||
      current.meta_info_raw !== prev.meta_info_raw
    )
      emit(id, 'metadata_changed', undefined, gap, metadataFormatOnly(prev, current));
    if (current.owner !== prev.owner || current.owner_eth_pub_key !== prev.owner_eth_pub_key)
      emit(id, 'control_key_changed', undefined, gap);
    if (current.hidden_supply !== prev.hidden_supply)
      emit(id, 'descriptor_flag_changed', undefined, gap);
    // Immutable fields are not silently accepted as ordinary changes.
    if (
      current.decimal_point !== prev.decimal_point ||
      current.total_max_supply !== prev.total_max_supply
    )
      throw new Error('Immutable descriptor field changed');
    assets.push({
      descriptor: { ...current },
      first_seen: before.first_seen,
      status: 'observed',
      missing_since: null,
    });
  }
  for (const [id, before] of old) {
    if (incoming.has(id)) continue;
    const status = before.status === 'observed' ? 'missing_pending' : 'missing';
    if (before.status === 'missing_pending') emit(id, 'asset_missing');
    assets.push({
      ...before,
      descriptor: { ...before.descriptor },
      status,
      missing_since: before.missing_since ?? observedAt,
    });
  }
  assets.sort((a, b) =>
    a.descriptor.asset_id < b.descriptor.asset_id
      ? -1
      : a.descriptor.asset_id > b.descriptor.asset_id
        ? 1
        : 0,
  );
  events.sort((a, b) =>
    a.asset_id < b.asset_id ? -1 : a.asset_id > b.asset_id ? 1 : a.kind.localeCompare(b.kind, 'en'),
  );
  return { snapshot: { mode, observed_at: observedAt, assets }, events };
}

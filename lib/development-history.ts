import { createHash } from 'node:crypto';
import { z } from 'zod';

import { observeDevelopment } from './development-snapshot.js';
import type { DevelopmentEvent, DevelopmentSnapshot } from './development-snapshot.js';
import type { NormalizedDescriptor } from './schema.js';
import { assertDevelopmentMode } from './trust.js';
import type { TrustMode } from './trust.js';

const id = z.string().regex(/^[0-9a-f]{64}$/);
const amount = z.string().regex(/^(0|[1-9][0-9]*)$/);
const time = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  .refine((value) => {
    const date = new Date(value);
    return Number.isFinite(date.valueOf()) && date.toISOString() === value;
  });
const descriptor = z.strictObject({
  asset_id: id,
  ticker: z.string(),
  full_name: z.string(),
  decimal_point: z.number().int().min(0).max(36),
  current_supply: amount,
  total_max_supply: amount,
  hidden_supply: z.boolean(),
  meta_info_raw: z.string(),
  owner: z.string(),
  owner_eth_pub_key: z.string(),
});
const asset = z.strictObject({
  descriptor,
  first_seen: time,
  status: z.enum(['observed', 'missing_pending', 'missing']),
  missing_since: time.nullable(),
});
const event = z.strictObject({
  asset_id: id,
  kind: z.enum([
    'asset_first_seen',
    'supply_increased',
    'supply_decreased',
    'metadata_changed',
    'control_key_changed',
    'descriptor_flag_changed',
    'asset_missing',
    'asset_reappeared',
  ]),
  observed_at: time,
  delta_atomic: z
    .string()
    .regex(/^(0|-?[1-9][0-9]*)$/)
    .optional(),
  observation_gap: z.literal(true).optional(),
  format_only: z.literal(true).optional(),
  event_id: id,
  revision: id,
  parent_revision: id.nullable(),
  before: asset.nullable(),
  after: asset.nullable(),
});
const point = z.strictObject({
  asset_id: id,
  observed_at: time,
  current_supply: amount,
  gap_before: z.literal(true).optional(),
});
const contentSchema = z.strictObject({
  schema_version: z.literal(1),
  mode: z.enum(['MOCK', 'PREVIEW']),
  revision: id,
  revision_seq: z.string().regex(/^[1-9][0-9]*$/),
  parent_revision: id.nullable(),
  baseline_at: time,
  snapshot: z.strictObject({
    mode: z.enum(['MOCK', 'PREVIEW']),
    observed_at: time,
    assets: z.array(asset),
  }),
  events: z.array(event),
  supply_points: z.array(point),
});
const datasetSchema = z.strictObject({
  content: contentSchema,
  content_sha256: id,
  last_successful_check_at: time,
});
export type DevelopmentDataset = z.infer<typeof datasetSchema>;

function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (typeof value !== 'object') throw new TypeError('Expected JSON-compatible content');
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
    .join(',')}}`;
}
function digest(value: unknown): string {
  return createHash('sha256').update(canonical(value), 'utf8').digest('hex');
}

/** Detect corruption and inconsistent local history; the checksum is not an authenticity proof. */
export function validateDevelopmentDataset(input: unknown): DevelopmentDataset {
  const dataset = datasetSchema.parse(input);
  const c = dataset.content;
  if (digest(c) !== dataset.content_sha256)
    throw new Error('Development content checksum mismatch');
  if (
    c.revision !==
    digest({ mode: c.mode, parent: c.parent_revision, seq: c.revision_seq, snapshot: c.snapshot })
  )
    throw new Error('Invalid development revision');
  if (
    c.mode !== c.snapshot.mode ||
    c.baseline_at > c.snapshot.observed_at ||
    dataset.last_successful_check_at < c.snapshot.observed_at
  )
    throw new Error('Inconsistent dataset mode or time');
  if ((c.revision_seq === '1') !== (c.parent_revision === null))
    throw new Error('Invalid revision parent');
  const ids = new Set<string>();
  const assetsById = new Map<string, z.infer<typeof asset>>();
  let lastId = '';
  for (const a of c.snapshot.assets) {
    if (
      ids.has(a.descriptor.asset_id) ||
      a.descriptor.asset_id <= lastId ||
      a.first_seen < c.baseline_at ||
      a.first_seen > c.snapshot.observed_at
    )
      throw new Error('Invalid asset order or identity');
    if (
      a.status === 'observed'
        ? a.missing_since !== null
        : a.missing_since === null ||
          a.missing_since < a.first_seen ||
          a.missing_since > c.snapshot.observed_at
    )
      throw new Error('Invalid missing state');
    ids.add(a.descriptor.asset_id);
    assetsById.set(a.descriptor.asset_id, a);
    lastId = a.descriptor.asset_id;
  }
  const lastPoint = new Map<string, z.infer<typeof point>>();
  for (const p of c.supply_points) {
    const prev = lastPoint.get(p.asset_id);
    const a = assetsById.get(p.asset_id);
    if (
      !ids.has(p.asset_id) ||
      !a ||
      p.observed_at < a.first_seen ||
      p.observed_at > c.snapshot.observed_at ||
      (prev && p.observed_at <= prev.observed_at)
    )
      throw new Error('Invalid supply history');
    lastPoint.set(p.asset_id, p);
  }
  for (const a of c.snapshot.assets) {
    const p = lastPoint.get(a.descriptor.asset_id);
    if (!p || p.current_supply !== a.descriptor.current_supply)
      throw new Error('Missing or inconsistent supply point');
  }
  const eventIds = new Set<string>();
  for (const e of c.events) {
    if (
      !ids.has(e.asset_id) ||
      e.observed_at < c.baseline_at ||
      e.observed_at > c.snapshot.observed_at ||
      eventIds.has(e.event_id) ||
      (e.before && e.before.descriptor.asset_id !== e.asset_id) ||
      (e.after && e.after.descriptor.asset_id !== e.asset_id)
    )
      throw new Error('Invalid event history');
    const rawEvent: DevelopmentEvent = {
      asset_id: e.asset_id,
      kind: e.kind,
      observed_at: e.observed_at,
      ...(e.delta_atomic === undefined ? {} : { delta_atomic: e.delta_atomic }),
      ...(e.observation_gap ? { observation_gap: true as const } : {}),
      ...(e.format_only ? { format_only: true as const } : {}),
    };
    if (
      e.event_id !==
      digest({
        mode: c.mode,
        parent: e.parent_revision,
        revision: e.revision,
        event: rawEvent,
        before: e.before,
        after: e.after,
      })
    )
      throw new Error('Invalid event digest');
    const supplyEvent = e.kind === 'supply_increased' || e.kind === 'supply_decreased';
    if (supplyEvent) {
      if (!e.before || !e.after || e.delta_atomic === undefined)
        throw new Error('Incomplete supply event');
      const delta =
        BigInt(e.after.descriptor.current_supply) - BigInt(e.before.descriptor.current_supply);
      if (
        delta.toString() !== e.delta_atomic ||
        (e.kind === 'supply_increased' ? delta <= 0n : delta >= 0n)
      )
        throw new Error('Invalid supply delta');
    } else if (e.delta_atomic !== undefined) throw new Error('Unexpected event delta');
    if (e.format_only && e.kind !== 'metadata_changed') throw new Error('Invalid formatting flag');
    eventIds.add(e.event_id);
  }
  return dataset;
}

/** Advance a local MOCK/PREVIEW dataset; never performs RPC or publishes data. */
export function advanceDevelopmentDataset(
  mode: TrustMode,
  observedAt: string,
  descriptors: readonly NormalizedDescriptor[],
  previous: unknown | null,
): { dataset: DevelopmentDataset; content_changed: boolean } {
  assertDevelopmentMode(mode);
  const old = previous === null ? null : validateDevelopmentDataset(previous);
  if (old && (old.content.mode !== mode || observedAt <= old.last_successful_check_at))
    throw new Error('Mode mismatch or observation time did not advance');
  const observed = observeDevelopment(mode, observedAt, descriptors, old?.content.snapshot ?? null);
  if (old && canonical(observed.snapshot.assets) === canonical(old.content.snapshot.assets)) {
    return { dataset: { ...old, last_successful_check_at: observedAt }, content_changed: false };
  }
  const seq = old ? (BigInt(old.content.revision_seq) + 1n).toString() : '1';
  const parent = old?.content.revision ?? null;
  const revision = digest({ mode, parent, seq, snapshot: observed.snapshot });
  const before = new Map(
    (old?.content.snapshot.assets ?? []).map((a) => [a.descriptor.asset_id, a]),
  );
  const after = new Map(observed.snapshot.assets.map((a) => [a.descriptor.asset_id, a]));
  const newEvents = observed.events.map((e: DevelopmentEvent) => {
    const previousAsset = before.get(e.asset_id) ?? null;
    const nextAsset = after.get(e.asset_id) ?? null;
    return {
      ...e,
      event_id: digest({
        mode,
        parent,
        revision,
        event: e,
        before: previousAsset,
        after: nextAsset,
      }),
      revision,
      parent_revision: parent,
      before: previousAsset,
      after: nextAsset,
    };
  });
  const newPoints: z.infer<typeof point>[] = [];
  for (const a of observed.snapshot.assets) {
    if (a.status !== 'observed') continue;
    const prior = before.get(a.descriptor.asset_id);
    if (
      !prior ||
      prior.descriptor.current_supply !== a.descriptor.current_supply ||
      prior.status !== 'observed'
    ) {
      newPoints.push({
        asset_id: a.descriptor.asset_id,
        observed_at: observedAt,
        current_supply: a.descriptor.current_supply,
        ...(prior && prior.status !== 'observed' ? { gap_before: true as const } : {}),
      });
    }
  }
  const content: z.infer<typeof contentSchema> = {
    schema_version: 1,
    mode,
    revision,
    revision_seq: seq,
    parent_revision: parent,
    baseline_at: old?.content.baseline_at ?? observedAt,
    snapshot: observed.snapshot as DevelopmentSnapshot,
    events: [...(old?.content.events ?? []), ...newEvents],
    supply_points: [...(old?.content.supply_points ?? []), ...newPoints],
  };
  const dataset = validateDevelopmentDataset({
    content,
    content_sha256: digest(content),
    last_successful_check_at: observedAt,
  });
  return { dataset, content_changed: true };
}

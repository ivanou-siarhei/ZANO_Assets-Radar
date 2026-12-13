import { z } from 'zod';

import { descriptorDigest } from './canonical.js';
import { normalizeDescriptor } from './schema.js';
import type { NormalizedDescriptor } from './schema.js';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const height = z.string().regex(/^(0|[1-9][0-9]*)$/);
const time = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  .refine((value) => {
    const date = new Date(value);
    return Number.isFinite(date.valueOf()) && date.toISOString() === value;
  });
const point = z.strictObject({ height, hash });
const source = z.strictObject({
  source_id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  operator_id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  genesis_hash: hash,
  healthy: z.literal(true),
  scan_started_at: time,
  scan_finished_at: time,
  tip_time: time,
  tip_before: point,
  tip_after: point,
  anchor_before: point,
  anchor_after: point,
  checkpoint_before: point.nullable(),
  checkpoint_after: point.nullable(),
  descriptors: z.array(z.unknown()),
});
const policy = z.strictObject({
  trusted_genesis_hash: hash,
  reference_at: time,
  max_tip_age_seconds: z.number().int().nonnegative().max(31_536_000),
  max_lag: height,
  checkpoint: point.nullable(),
});
export class RecoveryRequiredError extends Error {
  override name = 'RecoveryRequiredError';
}
function samePoint(left: z.infer<typeof point>, right: z.infer<typeof point>): boolean {
  return left.height === right.height && left.hash === right.hash;
}
function canonicalDescriptor(value: unknown): NormalizedDescriptor {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid normalized descriptor');
  const raw = value as Record<string, unknown>;
  const { meta_info_raw, ...rest } = raw;
  const normalized = normalizeDescriptor({ ...rest, meta_info: meta_info_raw });
  for (const [key, val] of Object.entries(normalized))
    if (raw[key] !== val) throw new Error('Noncanonical descriptor');
  return normalized;
}

/** Internal/synthetic evidence checks only. Caller assertions do not prove independent operation. */
export function inspectDevelopmentAgreement(
  leftInput: unknown,
  rightInput: unknown,
  policyInput: unknown,
): { result: 'INTERNAL_CHECKS_ONLY'; descriptor_sha256: string } {
  const left = source.parse(leftInput);
  const right = source.parse(rightInput);
  const limits = policy.parse(policyInput);
  if (left.source_id === right.source_id || left.operator_id === right.operator_id)
    throw new Error('Sources and asserted operators must differ');
  const reference = Date.parse(limits.reference_at);
  for (const s of [left, right]) {
    if (s.genesis_hash !== limits.trusted_genesis_hash)
      throw new Error('Network identity mismatch');
    if (s.scan_started_at > s.scan_finished_at || s.scan_finished_at > limits.reference_at)
      throw new Error('Invalid scan time');
    if (s.tip_time > s.scan_started_at) throw new Error('Tip time exceeds scan start');
    const age = reference - Date.parse(s.tip_time);
    if (age < 0 || age > limits.max_tip_age_seconds * 1000) throw new Error('Stale or future tip');
    if (!samePoint(s.tip_before, s.tip_after)) throw new Error('Tip changed during scan');
    if (!samePoint(s.anchor_before, s.anchor_after)) throw new Error('Anchor changed during scan');
    if (BigInt(s.anchor_before.height) > BigInt(s.tip_before.height))
      throw new Error('Anchor exceeds tip');
    if (
      limits.checkpoint &&
      (BigInt(limits.checkpoint.height) > BigInt(s.tip_before.height) ||
        !s.checkpoint_before ||
        !s.checkpoint_after ||
        !samePoint(s.checkpoint_before, limits.checkpoint) ||
        !samePoint(s.checkpoint_after, limits.checkpoint))
    )
      throw new RecoveryRequiredError('Checkpoint mismatch or unavailable');
    if (!limits.checkpoint && (s.checkpoint_before !== null || s.checkpoint_after !== null))
      throw new Error('Unexpected checkpoint evidence');
  }
  if (!samePoint(left.anchor_before, right.anchor_before))
    throw new Error('Common anchor mismatch');
  const lag = BigInt(left.tip_before.height) - BigInt(right.tip_before.height);
  if ((lag < 0n ? -lag : lag) > BigInt(limits.max_lag)) throw new Error('Excessive source lag');
  const leftDigest = descriptorDigest(left.descriptors.map(canonicalDescriptor));
  const rightDigest = descriptorDigest(right.descriptors.map(canonicalDescriptor));
  if (leftDigest !== rightDigest) throw new Error('Descriptor disagreement');
  return { result: 'INTERNAL_CHECKS_ONLY', descriptor_sha256: leftDigest };
}

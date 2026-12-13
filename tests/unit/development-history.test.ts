import { describe, expect, test } from 'vitest';

import {
  advanceDevelopmentDataset,
  validateDevelopmentDataset,
} from '../../lib/development-history.js';
import { normalizeDescriptor } from '../../lib/schema.js';

const a = normalizeDescriptor({
  asset_id: 'a'.repeat(64),
  ticker: 'A',
  full_name: 'Asset',
  decimal_point: 0,
  current_supply: '20',
  total_max_supply: '100',
  hidden_supply: false,
  meta_info: '',
  owner: 'key',
  owner_eth_pub_key: '',
});
const dates = [
  '2026-01-01T00:00:00.000Z',
  '2026-01-01T01:00:00.000Z',
  '2026-01-01T02:00:00.000Z',
  '2026-01-01T03:00:00.000Z',
  '2026-01-01T04:00:00.000Z',
] as const;

describe('development history', () => {
  test('baseline and repeated observation preserve identical content and advance heartbeat', () => {
    const baseline = advanceDevelopmentDataset('MOCK', dates[0], [a], null);
    expect(baseline.content_changed).toBe(true);
    expect(baseline.dataset.content.events).toEqual([]);
    expect(baseline.dataset.content.supply_points).toEqual([
      { asset_id: a.asset_id, observed_at: dates[0], current_supply: '20' },
    ]);
    const again = advanceDevelopmentDataset('MOCK', dates[1], [a], baseline.dataset);
    expect(again.content_changed).toBe(false);
    expect(again.dataset.content).toEqual(baseline.dataset.content);
    expect(again.dataset.content_sha256).toBe(baseline.dataset.content_sha256);
    expect(again.dataset.last_successful_check_at).toBe(dates[1]);
  });
  test('stores exact event deltas and explicit gaps across a disappearance', () => {
    const baseline = advanceDevelopmentDataset('PREVIEW', dates[0], [a], null).dataset;
    const changed = advanceDevelopmentDataset(
      'PREVIEW',
      dates[1],
      [{ ...a, current_supply: '7' }],
      baseline,
    ).dataset;
    expect(changed.content.events[0]).toMatchObject({
      kind: 'supply_decreased',
      delta_atomic: '-13',
      before: { descriptor: { current_supply: '20' } },
      after: { descriptor: { current_supply: '7' } },
    });
    const pending = advanceDevelopmentDataset('PREVIEW', dates[2], [], changed).dataset;
    const missing = advanceDevelopmentDataset('PREVIEW', dates[3], [], pending).dataset;
    const back = advanceDevelopmentDataset(
      'PREVIEW',
      dates[4],
      [{ ...a, current_supply: '7' }],
      missing,
    ).dataset;
    expect(back.content.events.map((e) => e.kind)).toEqual([
      'supply_decreased',
      'asset_missing',
      'asset_reappeared',
    ]);
    expect(back.content.supply_points.at(-1)).toMatchObject({
      current_supply: '7',
      gap_before: true,
    });
    expect(back.content.snapshot.assets[0]?.first_seen).toBe(dates[0]);
    expect(new Set(back.content.events.map((e) => e.event_id)).size).toBe(3);
  });
  test('rejects damaged content and refuses cross-mode or verified development', () => {
    const baseline = advanceDevelopmentDataset('MOCK', dates[0], [a], null).dataset;
    const corrupt = structuredClone(baseline);
    corrupt.content.snapshot.assets[0]!.descriptor.current_supply = '3';
    expect(() => validateDevelopmentDataset(corrupt)).toThrow(/checksum/i);
    expect(() => advanceDevelopmentDataset('MOCK', dates[1], [a], corrupt)).toThrow();
    expect(() => advanceDevelopmentDataset('PREVIEW', dates[1], [a], baseline)).toThrow();
    expect(() => advanceDevelopmentDataset('VERIFIED', dates[1], [a], baseline)).toThrow();
  });
  test('never changes the input dataset after a rejected scan', () => {
    const baseline = advanceDevelopmentDataset('MOCK', dates[0], [a], null).dataset;
    const original = JSON.stringify(baseline);
    expect(() => advanceDevelopmentDataset('MOCK', dates[1], [a, a], baseline)).toThrow();
    expect(JSON.stringify(baseline)).toBe(original);
  });
});

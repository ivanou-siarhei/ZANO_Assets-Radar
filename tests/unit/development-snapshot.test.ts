import { describe, expect, test } from 'vitest';
import { observeDevelopment } from '../../lib/development-snapshot.js';
import { normalizeDescriptor } from '../../lib/schema.js';

const asset = normalizeDescriptor({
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
] as const;

describe('isolated development snapshot', () => {
  test('baseline, decrease, missing confirmation and reappearance', () => {
    const baseline = observeDevelopment('MOCK', dates[0], [asset], null);
    expect(baseline.events).toEqual([]);
    const changed = observeDevelopment(
      'MOCK',
      dates[1],
      [{ ...asset, current_supply: '7' }],
      baseline.snapshot,
    );
    expect(changed.events).toEqual([
      {
        asset_id: asset.asset_id,
        kind: 'supply_decreased',
        observed_at: dates[1],
        delta_atomic: '-13',
      },
    ]);
    const pending = observeDevelopment('MOCK', dates[2], [], changed.snapshot);
    expect(pending.snapshot.assets[0]?.status).toBe('missing_pending');
    expect(pending.events).toEqual([]);
    const missing = observeDevelopment('MOCK', dates[3], [], pending.snapshot);
    expect(missing.events[0]?.kind).toBe('asset_missing');
    const back = observeDevelopment('MOCK', '2026-01-01T04:00:00.000Z', [asset], missing.snapshot);
    expect(back.events.map((event) => event.kind)).toContain('asset_reappeared');
    expect(back.events.find((event) => event.kind === 'supply_increased')?.observation_gap).toBe(
      true,
    );
    expect(back.snapshot.assets[0]?.first_seen).toBe(dates[0]);
  });
  test('blocks VERIFIED, cross-mode history, duplicates and immutable changes', () => {
    const base = observeDevelopment('PREVIEW', dates[0], [asset], null);
    expect(() => observeDevelopment('VERIFIED', dates[1], [asset], base.snapshot)).toThrow();
    expect(() => observeDevelopment('MOCK', dates[1], [asset], base.snapshot)).toThrow();
    expect(() => observeDevelopment('PREVIEW', dates[1], [asset, asset], base.snapshot)).toThrow();
    expect(() =>
      observeDevelopment('PREVIEW', dates[1], [{ ...asset, total_max_supply: '0' }], base.snapshot),
    ).toThrow();
    expect(() =>
      observeDevelopment('PREVIEW', dates[1], [{ ...asset, current_supply: '01' }], base.snapshot),
    ).toThrow();
  });
  test('marks JSON formatting changes only when lossless values agree', () => {
    const raw = { ...asset, meta_info_raw: '{"x":9007199254740993,"y":2}' };
    const base = observeDevelopment('MOCK', dates[0], [raw], null);
    const format = observeDevelopment(
      'MOCK',
      dates[1],
      [{ ...raw, meta_info_raw: '{ "y":2,"x":9007199254740993 }' }],
      base.snapshot,
    );
    expect(format.events[0]).toMatchObject({ kind: 'metadata_changed', format_only: true });
    const different = observeDevelopment(
      'MOCK',
      dates[1],
      [{ ...raw, meta_info_raw: '{"x":9007199254740992,"y":2}' }],
      base.snapshot,
    );
    expect(different.events[0]).not.toHaveProperty('format_only');
    const duplicate = observeDevelopment(
      'MOCK',
      dates[1],
      [{ ...raw, meta_info_raw: '{"x":0,"x":9007199254740993,"y":2}' }],
      base.snapshot,
    );
    expect(duplicate.events[0]).not.toHaveProperty('format_only');
  });
  test('rejects corrupt previous status and invalid timestamps', () => {
    const base = observeDevelopment('MOCK', dates[0], [asset], null).snapshot;
    expect(() => observeDevelopment('MOCK', '2026-99-99T00:00:00.000Z', [asset], base)).toThrow();
    expect(() =>
      observeDevelopment('MOCK', dates[1], [asset], {
        ...base,
        assets: [{ ...base.assets[0]!, missing_since: dates[0] }],
      }),
    ).toThrow();
  });
});

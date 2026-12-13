import { expect, test } from 'vitest';
import { exportDevelopmentArchives } from '../../lib/development-archives.js';
import { advanceDevelopmentDataset } from '../../lib/development-history.js';
import { normalizeDescriptor } from '../../lib/schema.js';

test('more than 5000 synthetic events remain in the monthly archive', () => {
  const baseline = advanceDevelopmentDataset('MOCK', '2026-01-01T00:00:00.000Z', [], null).dataset;
  const descriptors = Array.from({ length: 5001 }, (_, index) =>
    normalizeDescriptor({
      asset_id: index.toString(16).padStart(64, '0'),
      ticker: 'X',
      full_name: 'Synthetic',
      decimal_point: 0,
      current_supply: '0',
      total_max_supply: '1',
      hidden_supply: false,
      meta_info: '',
      owner: '',
      owner_eth_pub_key: '',
    }),
  );
  const next = advanceDevelopmentDataset(
    'MOCK',
    '2026-02-01T00:00:00.000Z',
    descriptors,
    baseline,
  ).dataset;
  const exported = exportDevelopmentArchives(next);
  expect(exported.recent).toHaveLength(5000);
  expect(exported.archives['2026-02']).toHaveLength(5001);
  expect(exported.archiveIndex).toEqual([
    {
      month: '2026-02',
      count: 5001,
      earliest: '2026-02-01T00:00:00.000Z',
      latest: '2026-02-01T00:00:00.000Z',
    },
  ]);
  expect(exported.mode).toBe('MOCK');
});

test('groups history by UTC month and sorts recent events newest first', () => {
  const asset = normalizeDescriptor({
    asset_id: 'a'.repeat(64),
    ticker: 'X',
    full_name: 'Synthetic',
    decimal_point: 0,
    current_supply: '0',
    total_max_supply: '3',
    hidden_supply: false,
    meta_info: '',
    owner: '',
    owner_eth_pub_key: '',
  });
  const baseline = advanceDevelopmentDataset(
    'MOCK',
    '2026-01-01T00:00:00.000Z',
    [asset],
    null,
  ).dataset;
  const feb = advanceDevelopmentDataset(
    'MOCK',
    '2026-02-01T00:00:00.000Z',
    [{ ...asset, current_supply: '1' }],
    baseline,
  ).dataset;
  const mar = advanceDevelopmentDataset(
    'MOCK',
    '2026-03-01T00:00:00.000Z',
    [{ ...asset, current_supply: '2' }],
    feb,
  ).dataset;
  const exported = exportDevelopmentArchives(mar);
  expect(exported.archiveIndex.map((entry) => entry.month)).toEqual(['2026-02', '2026-03']);
  expect(exported.recent.map((event) => event.observed_at)).toEqual([
    '2026-03-01T00:00:00.000Z',
    '2026-02-01T00:00:00.000Z',
  ]);
});

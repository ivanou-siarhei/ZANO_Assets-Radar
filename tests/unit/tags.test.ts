import { expect, test } from 'vitest';

import { descriptorTags, tickerCollisionIds } from '../../lib/tags.js';

const base = {
  current_supply: '500',
  total_max_supply: '2000',
  decimal_point: 3,
  meta_info_raw: '',
  owner_eth_pub_key: '',
};

test('descriptor tags follow SPEC conditions without changing values', () => {
  expect(descriptorTags(base)).toEqual([]);
  expect(descriptorTags({ ...base, current_supply: '2000' })).toEqual(['fully_emitted']);
  expect(descriptorTags({ ...base, current_supply: '1999' })).toEqual([]);
  expect(descriptorTags({ ...base, total_max_supply: '0', current_supply: '0' })).toEqual([]);
  expect(descriptorTags({ ...base, current_supply: '2001' })).toEqual([]);
  expect(descriptorTags({ ...base, total_max_supply: '10', decimal_point: 1 })).toEqual([
    'nft_like',
  ]);
  expect(descriptorTags({ ...base, decimal_point: 0, total_max_supply: '1' })).toEqual([
    'nft_like',
  ]);
  expect(descriptorTags({ ...base, meta_info_raw: '   ' })).toEqual([]);
  expect(descriptorTags({ ...base, owner_eth_pub_key: '02ab' })).toEqual(['eth_owner']);
  expect(descriptorTags({ ...base, meta_info_raw: 'note', owner_eth_pub_key: '02ab' })).toEqual([
    'has_metadata',
    'eth_owner',
  ]);
});

test('ticker collisions are case-insensitive, observed-only and exclude empty tickers', () => {
  const ids = tickerCollisionIds([
    { asset_id: 'a'.repeat(64), ticker: 'FUSD', status: 'observed' },
    { asset_id: 'b'.repeat(64), ticker: 'fusd', status: 'observed' },
    { asset_id: 'c'.repeat(64), ticker: '', status: 'observed' },
    { asset_id: 'd'.repeat(64), ticker: '', status: 'observed' },
    { asset_id: 'e'.repeat(64), ticker: 'FUSD', status: 'missing' },
    { asset_id: 'f'.repeat(64), ticker: 'ONLY', status: 'observed' },
  ]);
  expect([...ids].sort()).toEqual(['a'.repeat(64), 'b'.repeat(64)].sort());
});

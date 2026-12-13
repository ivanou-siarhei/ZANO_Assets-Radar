import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { compareAmounts, formatUnits, percent } from '../../lib/amount.js';
import { descriptorDigest } from '../../lib/canonical.js';
import { parseMetadata } from '../../lib/metadata.js';
import { parseLosslessJson } from '../../lib/rpc/lossless.js';
import { normalizeDescriptor } from '../../lib/schema.js';

const fixture = parseLosslessJson(
  readFileSync('fixtures/rpc/stage0-primary/raw/006-get_assets_list-100-page-1.json', 'utf8'),
) as { result: { assets: unknown[] } };

describe('Stage 1 normalization of preview fixtures', () => {
  test('preserves the BLAZE descriptor values from the raw response', () => {
    const asset = normalizeDescriptor(fixture.result.assets[0]);
    expect(asset.asset_id).toBe('000bbf5e428c2220488163ce41e25eaf8d82f77703fd5f058add7d11ed331efc');
    expect(asset.current_supply).toBe('2100000000000000');
    expect(asset.total_max_supply).toBe('2100000000000000');
    expect(asset.decimal_point).toBe(8);
    expect(asset.meta_info_raw).toBe('🔥');
  });

  test('does not turn a missing or invalid maximum into zero', () => {
    const asset = fixture.result.assets[0] as Record<string, unknown>;
    const { total_max_supply: ignored, ...withoutMax } = asset;
    void ignored;
    expect(() => normalizeDescriptor(withoutMax)).toThrow();
    expect(() => normalizeDescriptor({ ...asset, total_max_supply: null })).toThrow();
    expect(() =>
      normalizeDescriptor({ ...asset, current_supply: Number.MAX_SAFE_INTEGER + 1 }),
    ).toThrow();
  });

  test('preserves the live fUSD maximum above the safe integer range', () => {
    const detail = parseLosslessJson(
      readFileSync('fixtures/rpc/stage0-primary/raw/025-get_asset_info-fusd.json', 'utf8'),
    ) as { result: { asset_descriptor: Record<string, unknown> } };
    const asset = normalizeDescriptor({
      ...detail.result.asset_descriptor,
      asset_id: '86143388bd056a8f0bab669f78f14873fac8e2dd8d57898cdb725a2d5e2e4f8f',
    });
    expect(asset.total_max_supply).toBe('10000000000000000000');
  });

  test('digest ignores input order and rejects duplicate IDs', () => {
    const first = normalizeDescriptor(fixture.result.assets[0]);
    const second = normalizeDescriptor(fixture.result.assets[1]);
    expect(descriptorDigest([first, second])).toBe(descriptorDigest([second, first]));
    expect(() => descriptorDigest([first, first])).toThrow(/duplicate/i);
  });
});

describe('exact amounts', () => {
  test('formats and compares amounts without floating point', () => {
    expect(formatUnits('1000000000000000000', 12)).toBe('1,000,000');
    expect(formatUnits('1', 20)).toBe('0.00000000000000000001');
    expect(formatUnits('9007199254740993', 0)).toBe('9,007,199,254,740,993');
    expect(compareAmounts('100', 2, '1', 0)).toBe(0);
    expect(compareAmounts('18446744073709551615', 0, '18446744073709551614', 0)).toBe(1);
    expect(percent('1', '3')).toBe('33.33');
    expect(percent('1', '0')).toBeNull();
    expect(() => formatUnits('01', 0)).toThrow();
  });
});

test('metadata keeps big JSON numbers lossless and limits untrusted input', () => {
  const parsed = parseMetadata('{"amount":9007199254740993}');
  expect(parsed.kind).toBe('json');
  if (parsed.kind === 'json') {
    expect((parsed.value as { amount: { toString(): string } }).amount.toString()).toBe(
      '9007199254740993',
    );
  }
  expect(parseMetadata('plain text')).toEqual({ kind: 'text' });
  expect(parseMetadata('x'.repeat(65537))).toEqual({ kind: 'limit' });
  expect(parseMetadata('['.repeat(34) + '0' + ']'.repeat(34))).toEqual({ kind: 'limit' });
});

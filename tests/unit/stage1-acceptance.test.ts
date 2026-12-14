import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { compact, deltaAtomic, formatUnits, percent } from '../../lib/amount.js';
import { analyzeLabels } from '../../lib/labels.js';
import { registrySchema } from '../../lib/registry.js';
import { parseLosslessJson, toBigInt } from '../../lib/rpc/lossless.js';
import { descriptorAnomalies, normalizeDescriptor } from '../../lib/schema.js';
import { assertDevelopmentMode } from '../../lib/trust.js';

describe('Stage 1 revised acceptance', () => {
  test('every descriptor in the complete 1000-page-size preview scan preserves raw numerical fields', () => {
    let count = 0;
    for (const filename of [
      '022-get_assets_list-1000-page-1.json',
      '023-get_assets_list-1000-page-2.json',
    ]) {
      const data = parseLosslessJson(
        readFileSync(`fixtures/rpc/stage0-primary/raw/${filename}`, 'utf8'),
      ) as { result: { assets: Record<string, unknown>[] } };
      for (const raw of data.result.assets) {
        const asset = normalizeDescriptor(raw);
        expect(asset.current_supply).toBe(String(raw.current_supply));
        expect(asset.total_max_supply).toBe(String(raw.total_max_supply));
        expect(BigInt(asset.decimal_point)).toBe(toBigInt(raw.decimal_point));
        expect(asset.meta_info_raw).toBe(raw.meta_info);
        count += 1;
      }
    }
    expect(count).toBe(1002);
  });
  test('preserves and reports anomalies; rejects malformed required values', () => {
    const raw = {
      asset_id: 'a'.repeat(64),
      ticker: 'X',
      full_name: '',
      decimal_point: 0,
      current_supply: '2',
      total_max_supply: '0',
      hidden_supply: false,
      meta_info: '',
      owner: '',
      owner_eth_pub_key: '',
    };
    expect(descriptorAnomalies(normalizeDescriptor(raw))).toEqual([
      'zero_max_supply',
      'supply_exceeds_max',
      'empty_name',
    ]);
    for (const bad of [null, undefined, 'NaN', '-1', 9007199254740992]) {
      expect(() => normalizeDescriptor({ ...raw, total_max_supply: bad })).toThrow();
    }
  });
  test('formats exact uint64 and negative deltas; compact output is display only', () => {
    expect(formatUnits('18446744073709551615', 0)).toBe('18,446,744,073,709,551,615');
    expect(compact('18446744073709551615', 0)).toBe('18446744.07T');
    expect(compact('1234567', 0)).toBe('1.23M');
    expect(compact('1000000000000', 12)).toBe('1');
    expect(deltaAtomic('18446744073709551615', '0')).toBe('-18446744073709551615');
    expect(percent('1', '0')).toBeNull();
    expect(percent('12000000', '1000000000000000')).toBe('0.0000012');
    expect(percent('1', '1000000000000000000')).not.toBe('0.00');
  });
  test('flags collisions, mixed scripts and invisible/control characters', () => {
    const a = [
      { asset_id: '1', ticker: 'USD', full_name: 'Ｆｏｏ  Bar' },
      { asset_id: '2', ticker: 'USD', full_name: 'foo bar' },
      { asset_id: '3', ticker: 'usd', full_name: 'other' },
      { asset_id: '4', ticker: 'USDТ', full_name: 'bad\u200bname' },
      { asset_id: '5', ticker: '', full_name: '' },
      { asset_id: '6', ticker: '', full_name: '' },
    ];
    const result = analyzeLabels(a);
    expect(result.exactTickerCollisions).toEqual([['1', '2']]);
    expect(result.caseInsensitiveTickerCollisions).toEqual([['1', '2', '3']]);
    expect(result.normalizedNameCollisions).toEqual([['1', '2']]);
    expect(result.warnings).toContainEqual({
      asset_id: '4',
      field: 'ticker',
      mixedScript: true,
      invisibleOrControl: false,
    });
    expect(result.warnings).toContainEqual({
      asset_id: '4',
      field: 'full_name',
      mixedScript: false,
      invisibleOrControl: true,
    });
  });
  test('registry requires a full ID and source; VERIFIED is not a development mode', () => {
    expect(registrySchema.parse([])).toEqual([]);
    expect(() => registrySchema.parse([{ asset_id: 'fUSD', expected_ticker: 'fUSD' }])).toThrow();
    expect(() => assertDevelopmentMode('VERIFIED')).toThrow();
    expect(() => assertDevelopmentMode('PREVIEW')).not.toThrow();
  });
});

import { describe, expect, test } from 'vitest';

import {
  parseLosslessJson,
  stringifyLosslessJson,
  toBigInt,
  toSafeInteger,
} from '../../lib/rpc/lossless.js';

describe('lossless JSON parsing', () => {
  test('preserves 2^53 + 1 exactly', () => {
    const parsed = parseLosslessJson('{"value":9007199254740993}');

    expect(toBigInt((parsed as { value: unknown }).value)).toBe(9007199254740993n);
  });

  test('demonstrates ordinary JSON.parse precision loss', () => {
    const parsed = JSON.parse('{"value":9007199254740993}') as { value: number };

    expect(parsed.value).toBe(9007199254740992);
  });

  test('preserves uint64 max exactly', () => {
    const parsed = parseLosslessJson('18446744073709551615');

    expect(toBigInt(parsed)).toBe(18446744073709551615n);
  });

  test('round-trips large integers without converting them to JavaScript numbers', () => {
    const parsed = parseLosslessJson('{"value":9007199254740993}');
    const serialized = stringifyLosslessJson(parsed);

    expect(serialized).toContain('9007199254740993');
    expect(serialized).not.toContain('9007199254740992');
  });

  test('rejects malformed JSON with a clear error', () => {
    expect(() => parseLosslessJson('{"value":')).toThrow(/Malformed JSON/i);
  });

  test('rejects decimal values when an integer is required', () => {
    const parsed = parseLosslessJson('1.5');

    expect(() => toBigInt(parsed)).toThrow(/integer/i);
  });

  test('rejects unsafe JavaScript numbers when an integer is required', () => {
    expect(() => toBigInt(9007199254740992)).toThrow(/integer/i);
  });

  test('converts safe integers to bigint', () => {
    expect(toBigInt(42)).toBe(42n);
    expect(toBigInt('42')).toBe(42n);
  });

  test('converts lossless heights to safe integers', () => {
    expect(toSafeInteger(parseLosslessJson('123456'))).toBe(123456);
  });

  test('rejects heights above the safe integer range', () => {
    expect(() => toSafeInteger(parseLosslessJson('9007199254740993'))).toThrow(/safe integer/i);
  });
});

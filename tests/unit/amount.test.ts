import { describe, expect, test } from 'vitest';

import { atomicToDecimalString, safeDivide } from '../../lib/amount.js';

describe('atomic amount formatting', () => {
  test('formats zero with zero decimals', () => {
    expect(atomicToDecimalString(0n, 0)).toBe('0');
  });

  test('formats one atomic unit with zero decimals', () => {
    expect(atomicToDecimalString(1n, 0)).toBe('1');
  });

  test('formats one atomic unit with twelve decimals', () => {
    expect(atomicToDecimalString(1n, 12)).toBe('0.000000000001');
  });

  test('formats an eighteen-decimal amount exactly', () => {
    expect(atomicToDecimalString(1234567890123456789n, 18)).toBe('1.234567890123456789');
  });

  test('formats 2^53 + 1 exactly', () => {
    expect(atomicToDecimalString(9007199254740993n, 0)).toBe('9007199254740993');
  });

  test('formats uint64 max with twelve decimals', () => {
    expect(atomicToDecimalString(18446744073709551615n, 12)).toBe('18446744.073709551615');
  });

  test('formats negative amounts exactly', () => {
    expect(atomicToDecimalString(-15n, 1)).toBe('-1.5');
  });

  test('rejects negative or non-integer decimals', () => {
    expect(() => atomicToDecimalString(1n, -1)).toThrow(/decimals/i);
    expect(() => atomicToDecimalString(1n, 1.5)).toThrow(/decimals/i);
  });

  test('returns null for a zero denominator', () => {
    expect(safeDivide(1n, 0n)).toBeNull();
  });

  test('divides integer amounts without floating point', () => {
    expect(safeDivide(5n, 2n)).toBe(2n);
  });
});

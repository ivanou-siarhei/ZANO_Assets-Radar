export function atomicToDecimalString(value: bigint, decimals: number): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new RangeError('decimals must be an integer between 0 and 36');
  }

  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = absolute / base;
  const fraction = absolute % base;
  const sign = negative ? '-' : '';

  if (decimals === 0) {
    return `${sign}${whole}`;
  }

  return `${sign}${whole}.${fraction.toString().padStart(decimals, '0')}`;
}

export function safeDivide(numerator: bigint, denominator: bigint): bigint | null {
  if (denominator === 0n) {
    return null;
  }

  return numerator / denominator;
}

function parseAtomic(raw: string): bigint {
  if (!/^(0|[1-9][0-9]*)$/.test(raw)) throw new TypeError('Expected canonical nonnegative integer');
  return BigInt(raw);
}

export function formatUnits(raw: string, decimals: number): string {
  const fixed = atomicToDecimalString(parseAtomic(raw), decimals);
  const [whole, fraction] = fixed.split('.');
  const grouped = (whole ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const trimmed = fraction?.replace(/0+$/, '');
  return trimmed ? `${grouped}.${trimmed}` : grouped;
}

export function compareAmounts(a: string, decimalsA: number, b: string, decimalsB: number): number {
  const left = parseAtomic(a);
  const right = parseAtomic(b);
  // Reuse the formatter's validation before exponentiation.
  atomicToDecimalString(0n, decimalsA);
  atomicToDecimalString(0n, decimalsB);
  const normalizedLeft = left * 10n ** BigInt(decimalsB);
  const normalizedRight = right * 10n ** BigInt(decimalsA);
  return normalizedLeft < normalizedRight ? -1 : normalizedLeft > normalizedRight ? 1 : 0;
}

/** Percentage with adaptive precision, truncated, or null for a zero denominator. */
export function percent(a: string, b: string): string | null {
  const numerator = parseAtomic(a);
  const denominator = parseAtomic(b);
  if (denominator === 0n) return null;
  let precision = 2;
  let scale = 100n;
  let scaled = (numerator * 100n * scale) / denominator;
  const tiny = numerator !== 0n && scaled === 0n;
  while (tiny && scaled < 10n && precision < 80) {
    precision++;
    scale *= 10n;
    scaled = (numerator * 100n * scale) / denominator;
  }
  if (numerator !== 0n && scaled === 0n) return `<0.${'0'.repeat(79)}1`;
  return `${scaled / scale}.${(scaled % scale).toString().padStart(precision, '0')}`;
}

/** Display-only compact notation, truncated to two fractional digits. */
export function compact(raw: string, decimals: number): string {
  const amount = parseAtomic(raw);
  atomicToDecimalString(0n, decimals);
  const units = 10n ** BigInt(decimals);
  const tiers = [
    [1000000000000n, 'T'],
    [1000000000n, 'B'],
    [1000000n, 'M'],
    [1000n, 'K'],
  ] as const;
  for (const [threshold, suffix] of tiers) {
    if (amount >= threshold * units) {
      const hundredths = (amount * 100n) / (threshold * units);
      const fraction = (hundredths % 100n).toString().padStart(2, '0').replace(/0+$/, '');
      return `${hundredths / 100n}${fraction ? `.${fraction}` : ''}${suffix}`;
    }
  }
  return formatUnits(raw, decimals);
}

export function deltaAtomic(before: string, after: string): string {
  return (parseAtomic(after) - parseAtomic(before)).toString();
}

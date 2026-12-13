import { expect, test } from 'vitest';
import { supplyCoordinates } from '../../lib/chart.js';

test('chart uses bounded coordinates and never draws through an observation gap', () => {
  const points = [
    { observed_at: '2026-01-01T00:00:00.000Z', current_supply: '18446744073709551615' },
    { observed_at: '2026-01-01T01:00:00.000Z', current_supply: '18446744073709551614' },
    { observed_at: '2026-01-01T02:00:00.000Z', current_supply: '0', gap_before: true as const },
  ];
  const result = supplyCoordinates(points);
  expect(result.map((entry) => entry.move)).toEqual([true, false, true]);
  expect(
    result.every((entry) => entry.x >= 5 && entry.x <= 95 && entry.y >= 5 && entry.y <= 95),
  ).toBe(true);
  expect(result[0]?.point.current_supply).toBe('18446744073709551615');
  expect(() => supplyCoordinates([points[1]!, points[0]!])).toThrow();
});

export type ChartPoint = { observed_at: string; current_supply: string; gap_before?: true };
export type ChartCoordinate = { x: number; y: number; point: ChartPoint; move: boolean };

/** Graph coordinates are bounded approximations; source amounts remain exact strings. */
export function supplyCoordinates(points: readonly ChartPoint[]): ChartCoordinate[] {
  if (points.length === 0) return [];
  const amounts = points.map((point) => BigInt(point.current_supply));
  const minimum = amounts.reduce((a, b) => (a < b ? a : b));
  const maximum = amounts.reduce((a, b) => (a > b ? a : b));
  const range = maximum - minimum;
  const times = points.map((point) => Date.parse(point.observed_at));
  if (times.some((time) => !Number.isFinite(time))) throw new Error('Invalid observation time');
  const first = times[0]!;
  const last = times.at(-1)!;
  return points.map((point, index) => {
    const time = times[index]!;
    if (index > 0 && time <= times[index - 1]!) throw new Error('Observation times must increase');
    const x = first === last ? 50 : 5 + ((time - first) / (last - first)) * 90;
    const y = range === 0n ? 50 : 95 - Number(((amounts[index]! - minimum) * 9000n) / range) / 100;
    return { x, y, point, move: index === 0 || point.gap_before === true };
  });
}

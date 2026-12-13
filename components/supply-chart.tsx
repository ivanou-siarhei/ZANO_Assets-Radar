import { supplyCoordinates } from '../lib/chart.js';
import type { ChartPoint } from '../lib/chart.js';

export function SupplyChart({ points }: { points: ChartPoint[] }) {
  const coordinates = supplyCoordinates(points);
  if (coordinates.length === 0) return null;
  const path = coordinates.map(({ x, y, move }) => `${move ? 'M' : 'L'} ${x} ${y}`).join(' ');
  return (
    <figure>
      <svg
        className="supplyChart"
        viewBox="0 0 100 100"
        role="img"
        aria-label="Observed supply chart. Exact values and gaps are listed in the table below."
        preserveAspectRatio="none"
      >
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        {coordinates.map(({ x, y, point }) => (
          <circle key={point.observed_at} cx={x} cy={y} r="1.2" fill="currentColor">
            <title>{`${point.observed_at}: ${point.current_supply} atomic units${point.gap_before ? ' (gap before)' : ''}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption>
        {coordinates.length === 1
          ? 'Historical chart will become available as more observations are collected.'
          : 'Observed points only. Lines stop at gaps; exact atomic values are in the table.'}
        {coordinates.length > 1 && (
          <>
            {' '}
            Horizontal axis: observation time from {points[0]?.observed_at} to{' '}
            {points[points.length - 1]?.observed_at}. Vertical axis: observed supply in atomic
            units; the exact values are listed below.
          </>
        )}
      </figcaption>
    </figure>
  );
}

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { SupplyChart } from '../../components/supply-chart.js';

it('explains a single observation without inventing a second point', () => {
  const html = renderToStaticMarkup(
    createElement(SupplyChart, {
      points: [{ observed_at: '2026-12-13T00:00:00Z', current_supply: '123' }],
    }),
  );
  expect(html).toContain(
    'Historical chart will become available as more observations are collected.',
  );
  expect(html.match(/<circle/g)).toHaveLength(1);
  expect(html).toContain('123 atomic units');
});

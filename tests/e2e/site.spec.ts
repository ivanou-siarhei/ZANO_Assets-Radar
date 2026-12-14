import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

type Asset = { asset_id: string; ticker: string; tags?: string[] };

test('catalog, details, compare, activity and data stay on the same origin', async ({
  page,
  context,
}) => {
  const external: string[] = [];
  const expectedOrigin = `http://127.0.0.1:${process.env.STATIC_TEST_PORT ?? '3219'}`;
  context.on('request', (request) => {
    const url = new URL(request.url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== expectedOrigin)
      external.push(url.origin);
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: /See the assets/i })).toBeVisible();
  const trust = page.getByRole('complementary', { name: 'Data trust and status' });
  await expect(trust).toContainText(/PREVIEW|MOCK/);
  const response = await page.request.get('data/catalog.json');
  expect(response.ok()).toBeTruthy();
  const catalog = (await response.json()) as {
    trust_mode: string;
    verified: boolean;
    revision: string | null;
    last_successful_check_at: string | null;
    assets: Asset[];
  };
  expect(['MOCK', 'PREVIEW']).toContain(catalog.trust_mode);
  expect(catalog.verified).toBe(false);
  if (catalog.trust_mode === 'PREVIEW')
    await expect(trust).toContainText(
      'PREVIEW — data comes from one RPC source. Independent verification is unavailable.',
    );
  const statusResponse = await page.request.get('data/status.json');
  expect(statusResponse.ok()).toBeTruthy();
  const status = (await statusResponse.json()) as {
    trust_mode: string;
    verified: boolean;
    verification: string;
    revision: string | null;
    last_successful_check_at: string | null;
  };
  expect(status.trust_mode).toBe(catalog.trust_mode);
  expect(status.verified).toBe(false);
  expect(status.verification).toBe('single_source_preview');
  expect(status.revision).toBe(catalog.revision);
  expect(status.last_successful_check_at).toBe(catalog.last_successful_check_at);
  if (catalog.revision)
    await expect(page.getByText(catalog.revision, { exact: true })).toBeVisible();
  expect(catalog.assets.length).toBeGreaterThanOrEqual(2);
  const [first, second] = catalog.assets;
  await page.getByRole('link', { name: 'Assets', exact: true }).click();
  await page.getByLabel('Search assets').fill(first!.asset_id);
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.locator('tbody tr').first().getByRole('link').click();
  await expect(page.getByText(first!.asset_id, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Supply observations' })).toBeVisible();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy asset ID' }).click();
  await expect(page.getByRole('status')).toContainText('Asset ID copied.');
  await page.getByRole('link', { name: 'Compare', exact: true }).click();
  await page.getByLabel('Asset 1', { exact: true }).fill(first!.asset_id);
  await page.getByLabel('Asset 2', { exact: true }).fill(second!.asset_id);
  await expect(page.getByRole('rowheader', { name: 'Observed supply' })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Asset 1', { exact: true })).toHaveValue(first!.asset_id);
  await page.getByRole('link', { name: 'Activity', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
  await page.getByRole('link', { name: 'Methodology', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Source and trust' })).toBeVisible();
  expect(external).toEqual([]);
});

test('keyboard skip link and unknown asset 404 work', async ({ page }) => {
  await page.goto('./');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  const response = await page.goto(`asset/${'f'.repeat(64)}/`);
  expect(response?.status()).toBe(404);
});

test('catalog filters, exact ID lookup and explicit unknown-ID handling', async ({ page }) => {
  const response = await page.request.get('data/catalog.json');
  const catalog = (await response.json()) as { assets: Asset[] };
  const known = catalog.assets[0]!.asset_id;
  await page.goto('assets/');
  await page.getByLabel('Search assets').fill('this-name-cannot-match-xyz-24680');
  await expect(page.getByText('No assets match your search.')).toBeVisible();
  await page.getByLabel('Search assets').clear();
  await page.getByLabel('Warnings only').check();
  await expect(page.getByText(/results · page/)).toBeVisible();
  await page.getByLabel('Warnings only').uncheck();
  await page.getByLabel('Sort by').selectOption('percent');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await page.getByLabel('Full asset ID').fill('f'.repeat(64));
  await page.getByRole('button', { name: 'Find asset' }).click();
  await expect(page.getByRole('status')).toContainText('not in the published snapshot');
  await page.getByLabel('Full asset ID').fill(known);
  await page.getByRole('button', { name: 'Find asset' }).click();
  await expect(page.getByRole('heading', { name: 'Supply observations' })).toBeVisible();
});

test('exact ticker search keeps collisions and excludes partial tickers', async ({ page }) => {
  const response = await page.request.get('data/catalog.json');
  const catalog = (await response.json()) as { assets: Asset[] };
  await page.goto('assets/');
  await page.getByLabel('Search mode').selectOption('ticker');
  await page.getByLabel('Search assets').fill('fUSD');
  const matching = catalog.assets.filter((asset) => asset.ticker.toLowerCase() === 'fusd');
  await expect(page.locator('tbody tr')).toHaveCount(matching.length);
  await expect(page).toHaveURL(/search=ticker/);
  await page.reload();
  await expect(page.getByLabel('Search assets')).toHaveValue('fUSD');
  await expect(page.getByLabel('Search mode')).toHaveValue('ticker');
  await page.getByLabel('Case-sensitive ticker').check();
  await expect(page.locator('tbody tr')).toHaveCount(
    catalog.assets.filter((asset) => asset.ticker === 'fUSD').length,
  );
  await page.getByLabel('Search mode').selectOption('id');
  await page.getByLabel('Search assets').fill('f'.repeat(64));
  await expect(page.getByText('No assets match your search.')).toBeVisible();
});

test('collision groups allow comparison of distinct assets', async ({ page }) => {
  await page.goto('collisions/');
  await expect(page.getByRole('heading', { name: 'Collisions', exact: true })).toBeVisible();
  const firstGroup = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: /^Exact ticker collisions/ }) })
    .locator('.panel')
    .first();
  const choices = firstGroup.getByRole('checkbox');
  await choices.nth(0).check();
  await choices.nth(1).check();
  await page.getByRole('link', { name: 'Compare selected assets' }).click();
  await expect(page.getByRole('rowheader', { name: 'Observed supply' })).toBeVisible();
});

test('asset details compare a selected ticker match', async ({ page }) => {
  await page.goto('asset/86143388bd056a8f0bab669f78f14873fac8e2dd8d57898cdb725a2d5e2e4f8f/');
  await expect(page.getByRole('heading', { name: 'Published identity' })).toBeVisible();
  const region = page.getByRole('region', { name: 'Matching ticker assets' });
  await region.getByRole('checkbox').first().check();
  await page.getByRole('link', { name: 'Compare selected assets' }).click();
  await expect(page.getByRole('rowheader', { name: 'Observed supply' })).toBeVisible();
});

test('derived labels are shown and filterable', async ({ page }) => {
  const response = await page.request.get('data/catalog.json');
  const catalog = (await response.json()) as { assets: Asset[] };
  const tagged = catalog.assets.find((asset) => asset.tags?.includes('has_metadata'));
  expect(tagged).toBeTruthy();
  await page.goto(`asset/${tagged!.asset_id}/`);
  await expect(page.getByRole('heading', { name: 'Derived labels' })).toBeVisible();
  await expect(page.getByText('Has metadata', { exact: true }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Assets', exact: true }).click();
  await page.getByLabel('Label').selectOption('has_metadata');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await expect(page.getByText(/\d[\d,]* results · page/)).toBeVisible();
});

test('color theme follows system by default and persists an explicit choice', async ({ page }) => {
  await page.goto('./');
  const select = page.getByLabel('Color theme');
  await expect(select).toHaveValue('system');
  await select.selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.getByLabel('Color theme')).toHaveValue('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByLabel('Color theme').selectOption('system');
  await expect
    .poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-theme')))
    .toBe(false);
});

test('catalog uses theme surfaces and restores the theme before hydration', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('zano-asset-radar-theme', 'dark');
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.dataset.initialTheme = document.documentElement.dataset.theme;
    });
  });
  await page.goto('assets/');
  await expect(page.locator('html')).toHaveAttribute('data-initial-theme', 'dark');
  const table = page.locator('table').first();
  await expect(table.locator('..')).toHaveCSS('background-color', 'rgb(14, 19, 43)');
  await expect(page.getByLabel('Search assets')).toHaveCSS('background-color', 'rgb(17, 22, 49)');
  await page.getByLabel('Color theme').selectOption('light');
  await expect(table.locator('..')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.getByLabel('Search assets')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  );
});

test('core pages meet automated accessibility checks in both themes and viewport sizes', async ({
  page,
}) => {
  const response = await page.request.get('data/catalog.json');
  const catalog = (await response.json()) as { assets: Asset[] };
  const routes = ['assets/', `asset/${catalog.assets[0]!.asset_id}/`, 'compare/', 'changes/'];
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      for (const route of routes) {
        await page.goto(route);
        await page.getByLabel('Color theme').selectOption(theme);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect(results.violations, `${route} ${theme} ${width}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        );
      }
    }
  }
});

test('methodology exposes schema, status and data links with the build base path', async ({
  page,
}) => {
  await page.goto('methodology/');
  await expect(page.getByRole('heading', { name: 'Open data' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Catalog JSON' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Status JSON' })).toBeVisible();
  await expect(page.locator('pre')).toContainText(
    `${process.env.STATIC_TEST_BASE ?? ''}/data/catalog.json`,
  );
});

test('core pages have no automated WCAG A/AA violations', async ({ page }) => {
  const response = await page.request.get('data/catalog.json');
  const catalog = (await response.json()) as { assets: Asset[] };
  const routes = [
    './',
    'assets/',
    `asset/${catalog.assets[0]!.asset_id}/`,
    'changes/',
    'compare/',
    'methodology/',
  ];
  for (const route of routes) {
    await page.goto(route);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      results.violations,
      `${route}: ${JSON.stringify(results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })))}`,
    ).toEqual([]);
  }
});

test('mobile layout keeps navigation and trust notice visible', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('./');
  await expect(page.getByRole('complementary', { name: 'Data trust and status' })).toBeVisible();
  await page.getByRole('link', { name: 'Assets', exact: true }).click();
  await expect(page.getByLabel('Search assets')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

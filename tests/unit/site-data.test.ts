import { copyFile, mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterEach, expect, test } from 'vitest';

import { writeDevelopmentObservation } from '../../lib/development-store.js';
import { normalizeDescriptor } from '../../lib/schema.js';
import { loadSiteData } from '../../lib/site-data.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (!resolve(root).startsWith(`${resolve(tmpdir())}${sep}zano-site-`))
      throw new Error('Unexpected temporary path');
    await rm(root, { recursive: true, force: true });
  }
});

test('build input is clearly MOCK or PREVIEW and corrupted PREVIEW never silently falls back', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zano-site-'));
  roots.push(root);
  await mkdir(join(root, 'fixtures', 'synthetic'), { recursive: true });
  await copyFile(
    'fixtures/synthetic/development-assets.json',
    join(root, 'fixtures', 'synthetic', 'development-assets.json'),
  );
  const mock = await loadSiteData(root);
  expect(mock.mode).toBe('MOCK');
  expect(mock.assets[0]?.current_supply).toBe('9007199254740993');
  const asset = normalizeDescriptor({
    asset_id: 'a'.repeat(64),
    ticker: 'X',
    full_name: 'Synthetic',
    decimal_point: 0,
    current_supply: '2',
    total_max_supply: '10',
    hidden_supply: false,
    meta_info: '',
    owner: '',
    owner_eth_pub_key: '',
  });
  const tagged = normalizeDescriptor({
    asset_id: 'b'.repeat(64),
    ticker: 'x',
    full_name: 'Tagged',
    decimal_point: 0,
    current_supply: '10',
    total_max_supply: '10',
    hidden_supply: false,
    meta_info: '{}',
    owner: '',
    owner_eth_pub_key: '02ab',
  });
  const saved = await writeDevelopmentObservation(
    join(root, '.development-data'),
    'PREVIEW',
    '2026-01-01T00:00:00.000Z',
    [asset, tagged],
  );
  const preview = await loadSiteData(root);
  expect(preview).toMatchObject({
    mode: 'PREVIEW',
    revision: saved.dataset.content.revision,
    recoveryRequired: false,
  });
  expect(preview.assets.find((entry) => entry.asset_id === asset.asset_id)?.tags).toEqual([
    'ticker_collision',
  ]);
  expect(preview.assets.find((entry) => entry.asset_id === tagged.asset_id)?.tags).toEqual([
    'fully_emitted',
    'has_metadata',
    'eth_owner',
    'ticker_collision',
  ]);
  await writeFile(join(root, '.development-data', 'PREVIEW', 'RECOVERY_REQUIRED.json'), '{}');
  expect((await loadSiteData(root)).recoveryRequired).toBe(true);
  await unlink(
    join(
      root,
      '.development-data',
      'PREVIEW',
      'manifests',
      `${saved.dataset.content.revision}.json`,
    ),
  );
  await expect(loadSiteData(root)).rejects.toThrow();
});

test('a bundled PREVIEW must retain matching full-content checksum and manifest', async () => {
  const source = await mkdtemp(join(tmpdir(), 'zano-site-'));
  const destination = await mkdtemp(join(tmpdir(), 'zano-site-'));
  roots.push(source, destination);
  const asset = normalizeDescriptor({
    asset_id: 'a'.repeat(64),
    ticker: 'X',
    full_name: 'Synthetic',
    decimal_point: 0,
    current_supply: '2',
    total_max_supply: '10',
    hidden_supply: false,
    meta_info: '',
    owner: '',
    owner_eth_pub_key: '',
  });
  const saved = await writeDevelopmentObservation(
    join(source, '.development-data'),
    'PREVIEW',
    '2026-01-01T00:00:00.000Z',
    [asset],
  );
  const manifest = JSON.parse(
    await readFile(
      join(
        source,
        '.development-data',
        'PREVIEW',
        'manifests',
        `${saved.dataset.content.revision}.json`,
      ),
      'utf8',
    ),
  ) as unknown;
  const bundle = {
    schema_version: 1,
    trust_mode: 'PREVIEW',
    dataset: saved.dataset,
    manifest,
    checkpoint: null,
    recovery_required: false,
  };
  await mkdir(join(destination, 'data'));
  const path = join(destination, 'data', 'preview-snapshot.json');
  await writeFile(path, JSON.stringify(bundle));
  expect((await loadSiteData(destination)).mode).toBe('PREVIEW');
  bundle.dataset.content.snapshot.assets[0]!.descriptor.current_supply = '3';
  await writeFile(path, JSON.stringify(bundle));
  await expect(loadSiteData(destination)).rejects.toThrow(/checksum/i);
});

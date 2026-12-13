import { mkdtemp, mkdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';

import { advanceDevelopmentDataset } from '../../lib/development-history.js';
import {
  readDevelopmentStore,
  verifyAcceptedDevelopmentRevision,
  writeDevelopmentObservation,
} from '../../lib/development-store.js';
import { normalizeDescriptor } from '../../lib/schema.js';

const roots: string[] = [];
async function root(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'zano-dev-store-'));
  roots.push(path);
  return path;
}
afterEach(async () => {
  for (const path of roots.splice(0)) {
    if (!resolve(path).startsWith(`${resolve(tmpdir())}${sep}zano-dev-store-`))
      throw new Error('Unexpected temporary path');
    await rm(path, { recursive: true, force: true });
  }
});

const a = normalizeDescriptor({
  asset_id: 'a'.repeat(64),
  ticker: 'A',
  full_name: 'Asset',
  decimal_point: 0,
  current_supply: '20',
  total_max_supply: '100',
  hidden_supply: false,
  meta_info: '',
  owner: 'key',
  owner_eth_pub_key: '',
});
const t0 = '2026-01-01T00:00:00.000Z';
const t1 = '2026-01-01T01:00:00.000Z';

describe('isolated development store', () => {
  test('persists immutable content and updates only the pointer on an unchanged scan', async () => {
    const dir = await root();
    const first = await writeDevelopmentObservation(dir, 'MOCK', t0, [a]);
    const path = join(dir, 'MOCK', 'content', `${first.dataset.content.revision}.json`);
    const before = await readFile(path, 'utf8');
    const repeated = await writeDevelopmentObservation(dir, 'MOCK', t1, [a]);
    expect(repeated.content_changed).toBe(false);
    expect(await readFile(path, 'utf8')).toBe(before);
    expect((await readDevelopmentStore(dir, 'MOCK'))?.last_successful_check_at).toBe(t1);
    expect(await readDevelopmentStore(dir, 'PREVIEW')).toBeNull();
  });
  test('failed changes and existing lock leave the last committed status intact', async () => {
    const dir = await root();
    await writeDevelopmentObservation(dir, 'MOCK', t0, [a]);
    const statusPath = join(dir, 'MOCK', 'status.json');
    const before = await readFile(statusPath, 'utf8');
    await expect(writeDevelopmentObservation(dir, 'MOCK', t1, [a, a])).rejects.toThrow();
    expect(await readFile(statusPath, 'utf8')).toBe(before);
    await expect(writeDevelopmentObservation(dir, 'MOCK', t1, [])).rejects.toThrow(
      /mass disappearance/i,
    );
    expect(await readFile(statusPath, 'utf8')).toBe(before);
    await writeFile(join(dir, 'MOCK', '.snapshot.lock'), 'held');
    await expect(writeDevelopmentObservation(dir, 'MOCK', t1, [a])).rejects.toThrow();
    expect(await readFile(statusPath, 'utf8')).toBe(before);
    await expect(writeDevelopmentObservation(dir, 'VERIFIED', t1, [a])).rejects.toThrow();
  });
  test('rejects damaged content and refuses to replace an orphaned store with a baseline', async () => {
    const dir = await root();
    const first = await writeDevelopmentObservation(dir, 'MOCK', t0, [a]);
    const path = join(dir, 'MOCK', 'content', `${first.dataset.content.revision}.json`);
    const content = JSON.parse(await readFile(path, 'utf8')) as {
      snapshot: { assets: { descriptor: { current_supply: string } }[] };
    };
    content.snapshot.assets[0]!.descriptor.current_supply = '3';
    await writeFile(path, JSON.stringify(content));
    await expect(readDevelopmentStore(dir, 'MOCK')).rejects.toThrow(/checksum/i);
    await expect(writeDevelopmentObservation(dir, 'MOCK', t1, [a])).rejects.toThrow();
    await mkdir(join(dir, 'PREVIEW', 'content'), { recursive: true });
    await expect(readDevelopmentStore(dir, 'PREVIEW')).rejects.toThrow(/manual investigation/i);
  });
  test('an invalid pre-existing staged revision never replaces the last accepted pointer', async () => {
    const dir = await root();
    const baseline = (await writeDevelopmentObservation(dir, 'MOCK', t0, [a])).dataset;
    const nextAsset = { ...a, current_supply: '30' };
    const candidate = advanceDevelopmentDataset('MOCK', t1, [nextAsset], baseline).dataset;
    const statusPath = join(dir, 'MOCK', 'status.json');
    const before = await readFile(statusPath, 'utf8');
    await writeFile(
      join(dir, 'MOCK', 'content', `${candidate.content.revision}.json`),
      '{ invalid',
    );
    await expect(writeDevelopmentObservation(dir, 'MOCK', t1, [nextAsset])).rejects.toThrow();
    expect(await readFile(statusPath, 'utf8')).toBe(before);
    expect((await readDevelopmentStore(dir, 'MOCK'))?.content.revision).toBe(
      baseline.content.revision,
    );
  });
  test('each accepted revision has a full-content manifest and historical corruption is rejected', async () => {
    const dir = await root();
    const baseline = (await writeDevelopmentObservation(dir, 'MOCK', t0, [a])).dataset;
    await writeDevelopmentObservation(dir, 'MOCK', t1, [{ ...a, current_supply: '30' }]);
    const manifestPath = join(dir, 'MOCK', 'manifests', `${baseline.content.revision}.json`);
    expect(JSON.parse(await readFile(manifestPath, 'utf8'))).toMatchObject({
      schema_version: 1,
      revision: baseline.content.revision,
      content_sha256: baseline.content_sha256,
    });
    expect(
      (await verifyAcceptedDevelopmentRevision(dir, 'MOCK', baseline.content.revision)).content
        .revision,
    ).toBe(baseline.content.revision);
    const contentPath = join(dir, 'MOCK', 'content', `${baseline.content.revision}.json`);
    const content = JSON.parse(await readFile(contentPath, 'utf8')) as {
      supply_points: { current_supply: string }[];
    };
    content.supply_points[0]!.current_supply = '3';
    await writeFile(contentPath, JSON.stringify(content));
    await expect(
      verifyAcceptedDevelopmentRevision(dir, 'MOCK', baseline.content.revision),
    ).rejects.toThrow(/checksum/i);
  });
  test('missing or altered manifest prevents accepting or updating a legacy current revision', async () => {
    const dir = await root();
    const baseline = (await writeDevelopmentObservation(dir, 'MOCK', t0, [a])).dataset;
    const manifestPath = join(dir, 'MOCK', 'manifests', `${baseline.content.revision}.json`);
    const original = await readFile(manifestPath, 'utf8');
    const manifest = JSON.parse(original) as { content_sha256: string };
    manifest.content_sha256 = 'f'.repeat(64);
    await writeFile(manifestPath, JSON.stringify(manifest));
    await expect(readDevelopmentStore(dir, 'MOCK')).rejects.toThrow(/checksum/i);
    await unlink(manifestPath);
    await expect(readDevelopmentStore(dir, 'MOCK')).rejects.toThrow();
    await expect(writeDevelopmentObservation(dir, 'MOCK', t1, [a])).rejects.toThrow();
  });
  test('an interrupted manifest write leaves the previous revision accepted', async () => {
    const dir = await root();
    const baseline = (await writeDevelopmentObservation(dir, 'MOCK', t0, [a])).dataset;
    const nextAsset = { ...a, current_supply: '30' };
    const next = advanceDevelopmentDataset('MOCK', t1, [nextAsset], baseline).dataset;
    const statusPath = join(dir, 'MOCK', 'status.json');
    const oldPointer = await readFile(statusPath, 'utf8');
    await writeFile(
      join(dir, 'MOCK', 'manifests', `${next.content.revision}.json`),
      '{ incomplete',
    );
    await expect(writeDevelopmentObservation(dir, 'MOCK', t1, [nextAsset])).rejects.toThrow();
    expect(await readFile(statusPath, 'utf8')).toBe(oldPointer);
    expect((await readDevelopmentStore(dir, 'MOCK'))?.content.revision).toBe(
      baseline.content.revision,
    );
    await expect(
      verifyAcceptedDevelopmentRevision(dir, 'MOCK', next.content.revision),
    ).rejects.toThrow();
  });
});

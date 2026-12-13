import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';

import { collectAndStorePreview, collectPreviewScan } from '../../lib/preview-collector.js';
import { readPreviewState } from '../../lib/development-store.js';
import type { FetchLike } from '../../lib/rpc/client.js';
import { parseLosslessJson } from '../../lib/rpc/lossless.js';
import { parseTrackedAssets } from '../../lib/tracked-assets.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (!resolve(root).startsWith(`${resolve(tmpdir())}${sep}zano-preview-`))
      throw new Error('Unexpected temporary path');
    await rm(root, { recursive: true, force: true });
  }
});

async function fixture(name: string): Promise<string> {
  return readFile(`fixtures/rpc/stage0-primary/raw/${name}`, 'utf8');
}
async function replay(
  kind: 'complete' | 'short' | 'invalid' | 'reorg' = 'complete',
): Promise<FetchLike> {
  const [tip, checkpoint, page1, page2, end] = await Promise.all([
    fixture('002-getlastblockheader-before.json'),
    fixture('003-getblockheaderbyheight-tip.json'),
    fixture('022-get_assets_list-1000-page-1.json'),
    fixture('023-get_assets_list-1000-page-2.json'),
    fixture('024-get_assets_list-1000-page-3.json'),
  ]);
  return async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as {
      id: number;
      method: string;
      params: { offset?: number };
    };
    let response: string;
    if (request.method === 'getlastblockheader') response = tip;
    else if (request.method === 'getblockheaderbyheight')
      response =
        kind === 'reorg'
          ? checkpoint.replace(
              'c6b7f383ab38b6f07f969ba1948c984a0435c14e3d0aef4677cb1948b4ab00e4',
              'f'.repeat(64),
            )
          : checkpoint;
    else if (request.method === 'get_assets_list' && request.params.offset === 0) response = page1;
    else if (request.method === 'get_assets_list' && request.params.offset === 1000)
      response =
        kind === 'short'
          ? end
          : kind === 'invalid'
            ? '{"jsonrpc":"2.0","id":1,"result":{"status":"OK"}}'
            : page2;
    else if (request.method === 'get_assets_list' && request.params.offset === 2000) response = end;
    else throw new Error(`Unexpected request ${request.method}`);
    response = response.replace(/"id"\s*:\s*\d+/, `"id":${request.id}`);
    return new Response(response, { status: 200, headers: { 'content-type': 'application/json' } });
  };
}
async function root(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'zano-preview-'));
  roots.push(path);
  return path;
}
const source = 'http://example.test/json_rpc';
const options = { count: 1000, page_cap: 4, pause_ms: 0 };

describe('read-only PREVIEW fixture-replay pipeline', () => {
  test('two complete fixture scans create a manifest-backed 1002-asset preview baseline', async () => {
    const dir = await root();
    const result = await collectAndStorePreview(dir, source, {
      ...options,
      fetchImpl: await replay(),
      now: () => '2026-01-01T00:00:00.000Z',
    });
    expect(result).toMatchObject({
      mode: 'PREVIEW',
      verified: false,
      asset_count: 1002,
      content_changed: true,
      pages_per_scan: [3, 3],
    });
    const state = await readPreviewState(dir);
    expect(state?.dataset.content.events).toEqual([]);
    expect(state?.dataset.content.supply_points).toHaveLength(1002);
    expect(state?.checkpoint?.height).toBe('3941525');
  });
  test('invalid pages or repeated short catalogs never update the accepted status', async () => {
    const dir = await root();
    await collectAndStorePreview(dir, source, {
      ...options,
      fetchImpl: await replay(),
      now: () => '2026-01-01T00:00:00.000Z',
    });
    const statusPath = join(dir, 'PREVIEW', 'status.json');
    const before = await readFile(statusPath, 'utf8');
    await expect(
      collectAndStorePreview(dir, source, {
        ...options,
        fetchImpl: await replay('invalid'),
        now: () => '2026-01-01T01:00:00.000Z',
      }),
    ).rejects.toThrow();
    await expect(
      collectAndStorePreview(dir, source, {
        ...options,
        fetchImpl: await replay('short'),
        now: () => '2026-01-01T01:00:00.000Z',
      }),
    ).rejects.toThrow(/omitted previously observed/i);
    expect(await readFile(statusPath, 'utf8')).toBe(before);
    expect((await readPreviewState(dir))?.dataset.content.events).toEqual([]);
  });
  test('checkpoint mismatch records recovery and prevents a false supply event', async () => {
    const dir = await root();
    await collectAndStorePreview(dir, source, {
      ...options,
      fetchImpl: await replay(),
      now: () => '2026-01-01T00:00:00.000Z',
    });
    await expect(
      collectAndStorePreview(dir, source, {
        ...options,
        fetchImpl: await replay('reorg'),
        now: () => '2026-01-01T01:00:00.000Z',
      }),
    ).rejects.toThrow(/RECOVERY_REQUIRED/);
    expect((await readPreviewState(dir))?.dataset.content.events).toEqual([]);
    await expect(
      collectAndStorePreview(dir, source, {
        ...options,
        fetchImpl: await replay(),
        now: () => '2026-01-01T02:00:00.000Z',
      }),
    ).rejects.toThrow(/RECOVERY_REQUIRED/);
  });
});

test('operator-tracked full ID is checked with real detail fixtures twice and invalid data fail closed', async () => {
  const tip = (
    parseLosslessJson(await fixture('002-getlastblockheader-before.json')) as { result: unknown }
  ).result;
  const page = (
    parseLosslessJson(await fixture('006-get_assets_list-100-page-1.json')) as {
      result: { assets: unknown[] };
    }
  ).result.assets[0];
  const detail = (
    parseLosslessJson(await fixture('025-get_asset_info-fusd.json')) as { result: unknown }
  ).result;
  const id = '86143388bd056a8f0bab669f78f14873fac8e2dd8d57898cdb725a2d5e2e4f8f';
  let detailCalls = 0;
  const client = {
    async call(method: string, params?: Record<string, unknown>): Promise<{ result: unknown }> {
      if (method === 'getlastblockheader') return { result: tip };
      if (method === 'get_assets_list')
        return {
          result: params?.offset === 0 ? { status: 'OK', assets: [page] } : { status: 'NOT_FOUND' },
        };
      if (method === 'get_asset_info') {
        detailCalls += 1;
        expect(params).toEqual({ asset_id: id });
        return { result: detail };
      }
      throw new Error('Unexpected method');
    },
  };
  const scan = await collectPreviewScan(client, {
    count: 1,
    page_cap: 2,
    pause_ms: 0,
    max_total_ms: 10000,
    tracked_ids: [id],
  });
  expect(detailCalls).toBe(2);
  expect(scan.descriptors.find((asset) => asset.asset_id === id)?.total_max_supply).toBe(
    '10000000000000000000',
  );
  expect(() => parseTrackedAssets([id, id])).toThrow();
  expect(() => parseTrackedAssets(['not-an-id'])).toThrow();
  const bad = {
    ...client,
    async call(method: string, params?: Record<string, unknown>) {
      if (method === 'get_asset_info') return { result: { status: 'NOT_FOUND' } };
      return client.call(method, params);
    },
  };
  await expect(
    collectPreviewScan(bad, {
      count: 1,
      page_cap: 2,
      pause_ms: 0,
      max_total_ms: 10000,
      tracked_ids: [id],
    }),
  ).rejects.toThrow();
});

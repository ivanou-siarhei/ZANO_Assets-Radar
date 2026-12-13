import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, expect, test } from 'vitest';

import { KNOWN_ASSETS } from '../../lib/known-assets.js';
import { runProbe } from '../../lib/probe/run.js';
import { parseLosslessJson } from '../../lib/rpc/lossless.js';
import type { RpcCallResult } from '../../lib/rpc/client.js';

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories.map((directory) => rm(directory, { recursive: true, force: true })),
  );
  directories.length = 0;
});

function response(result: unknown, requestId: number): RpcCallResult {
  const rawText = JSON.stringify({ result, error: null, id: requestId });

  return {
    result: (parseLosslessJson(rawText) as { result: unknown }).result,
    rawText,
    httpStatus: 200,
    contentType: 'application/json',
    rateLimit: {
      limit: '30',
      remaining: '29',
      reset: null,
      policy: '30;w=60',
      retryAfter: null,
    },
    durationMs: 10,
    attempts: 1,
    requestId,
  };
}

test('records header, pagination, and descriptor evidence from one source', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'zano-radar-run-'));
  directories.push(outDir);
  const assets = KNOWN_ASSETS.map((asset) => ({
    asset_id: asset.assetId,
    ticker: asset.ticker,
    current_supply: 100,
  }));
  let tipCalls = 0;
  let requestId = 0;

  const client = {
    async call(method: string, params?: unknown): Promise<RpcCallResult> {
      requestId += 1;

      if (method === 'getinfo') {
        return response({ height: 2000, version: '2.2.3.609', status: 'OK' }, requestId);
      }

      if (method === 'getlastblockheader') {
        tipCalls += 1;
        const height = tipCalls === 1 ? 2000 : 2001;
        return response(
          { block_header: { height, hash: `hash-${height}`, timestamp: 1_700_000_000 } },
          requestId,
        );
      }

      if (method === 'getblockheaderbyheight') {
        const height = (params as { height: number }).height;
        return response(
          { block_header: { height, hash: `hash-${height}`, timestamp: 1_700_000_000 } },
          requestId,
        );
      }

      if (method === 'get_assets_list') {
        const { offset, count } = params as { offset: number; count: number };
        return response({ assets: assets.slice(offset, offset + count) }, requestId);
      }

      if (method === 'get_asset_info') {
        const assetId = (params as { asset_id: string }).asset_id;
        const asset = assets.find((item) => item.asset_id === assetId);
        return response({ asset_descriptor: asset }, requestId);
      }

      throw new Error(`Unexpected method ${method}`);
    },
  };

  const report = await runProbe({
    source: 'primary',
    sourceUrl: 'http://127.0.0.1:10500/json_rpc',
    client,
    outDir,
    counts: [2],
    pageCap: 5,
    pauseMs: 0,
    maxTotalMs: 5_000,
    writeFixtures: true,
  });

  expect(report.mode).toBe('preview');
  expect(report.stage).toBe('0A');
  expect(report.node?.version).toBe('2.2.3.609');
  expect(report.headers.tipAdvanced).toBe(1);
  expect(report.headers.anchorConsistent).toBe(true);
  expect(report.headers.selfConsistent).toBe(true);
  expect(report.scans).toHaveLength(1);
  expect(report.scans[0]?.complete).toBe(true);
  expect(report.scans[0]?.endSignal).toBe('empty-assets');
  expect(report.scans[0]?.uniqueAssetCount).toBe(3);
  expect(report.candidates.every((candidate) => candidate.match === true)).toBe(true);
  expect(report.fixtures.length).toBeGreaterThan(0);
  expect(report.summaryFile).toBe('summary.json');
  expect(report.manifestFile).toBe('manifest.json');

  const summary = JSON.parse(await readFile(join(outDir, 'summary.json'), 'utf8'));
  expect(summary.mode).toBe('preview');
  expect(summary.fixtures).toHaveLength(report.fixtures.length);
  expect(JSON.stringify(summary)).not.toContain('current_supply');

  const manifest = JSON.parse(await readFile(join(outDir, 'manifest.json'), 'utf8'));
  expect(manifest.mode).toBe('preview');
  expect(manifest.nodeVersion).toBe('2.2.3.609');
  expect(manifest.fixtures).toHaveLength(report.fixtures.length);
  expect(manifest.sanitization).toMatch(/sensitive-key/i);
});

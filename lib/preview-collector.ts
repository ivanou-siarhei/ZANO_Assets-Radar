import { createHash } from 'node:crypto';

import { descriptorDigest } from './canonical.js';
import { markDevelopmentRecoveryRequired } from './development-recovery.js';
import {
  assertDevelopmentRecoveryClear,
  readPreviewState,
  writeDevelopmentObservation,
} from './development-store.js';
import type { PreviewCheckpoint } from './development-store.js';
import { RpcClient } from './rpc/client.js';
import type { FetchLike } from './rpc/client.js';
import { toBigInt, toSafeInteger } from './rpc/lossless.js';
import { descriptorAnomalies, normalizeDescriptor } from './schema.js';
import type { NormalizedDescriptor } from './schema.js';
import { parseTrackedAssets } from './tracked-assets.js';

type Client = {
  call(method: string, params?: Record<string, unknown>): Promise<{ result: unknown }>;
};
type Point = { height: string; hash: string };
export type PreviewScan = {
  descriptors: NormalizedDescriptor[];
  tip: Point;
  anomaly_count: number;
  pages_per_scan: number[];
};

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('RPC result must be an object');
  return value as Record<string, unknown>;
}
function header(result: unknown): Point {
  const root = record(result);
  if (root.status !== 'OK') throw new Error('Block header status is not OK');
  const block = record(root.block_header);
  const height = toBigInt(block.height, 'block height');
  if (height < 0n || typeof block.hash !== 'string' || !/^[0-9a-f]{64}$/.test(block.hash))
    throw new Error('Invalid block header');
  return { height: height.toString(), hash: block.hash };
}
function samePoint(a: Point, b: Point): boolean {
  return a.height === b.height && a.hash === b.hash;
}
function checkElapsed(start: number, maxMs: number): void {
  if (performance.now() - start > maxMs) throw new Error('Preview scan exceeded time limit');
}

/** Two complete scans of one source; agreement is a consistency check, not independent verification. */
export async function collectPreviewScan(
  client: Client,
  options: {
    count: number;
    page_cap: number;
    pause_ms: number;
    max_total_ms: number;
    tracked_ids?: string[];
  },
): Promise<PreviewScan> {
  const { count, page_cap, pause_ms, max_total_ms } = options;
  const tracked = parseTrackedAssets(options.tracked_ids ?? []);
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 1000 ||
    !Number.isInteger(page_cap) ||
    page_cap < 1 ||
    page_cap > 1000 ||
    !Number.isInteger(pause_ms) ||
    pause_ms < 0 ||
    pause_ms > 60000 ||
    !Number.isInteger(max_total_ms) ||
    max_total_ms < 1 ||
    max_total_ms > 600000
  )
    throw new Error('Invalid preview scan limits');
  const started = performance.now();
  const before = header((await client.call('getlastblockheader')).result);
  const scans: NormalizedDescriptor[][] = [];
  const pageCounts: number[] = [];
  for (let scan = 0; scan < 2; scan += 1) {
    const descriptors: NormalizedDescriptor[] = [];
    const ids = new Set<string>();
    let ended = false;
    let pages = 0;
    for (let page = 0; page < page_cap; page += 1) {
      checkElapsed(started, max_total_ms);
      const response = record(
        (await client.call('get_assets_list', { count, offset: page * count })).result,
      );
      checkElapsed(started, max_total_ms);
      pages += 1;
      if (response.status === 'NOT_FOUND' && !Object.hasOwn(response, 'assets')) {
        ended = true;
        break;
      }
      if (
        response.status !== 'OK' ||
        !Array.isArray(response.assets) ||
        response.assets.length === 0 ||
        response.assets.length > count
      )
        throw new Error('Incomplete or unexpected asset page');
      for (const raw of response.assets) {
        const descriptor = normalizeDescriptor(raw);
        if (ids.has(descriptor.asset_id)) throw new Error('Duplicate asset ID in preview scan');
        ids.add(descriptor.asset_id);
        descriptors.push(descriptor);
      }
      if (pause_ms) await new Promise((resolve) => setTimeout(resolve, pause_ms));
    }
    if (!ended || descriptors.length === 0)
      throw new Error('Preview scan lacks a nonempty complete catalog');
    for (const id of tracked) {
      if (ids.has(id)) continue;
      checkElapsed(started, max_total_ms);
      const result = record((await client.call('get_asset_info', { asset_id: id })).result);
      if (result.status !== 'OK') throw new Error('Tracked asset detail is unavailable');
      const detail = record(result.asset_descriptor);
      if (Object.hasOwn(detail, 'asset_id')) throw new Error('Unexpected tracked asset descriptor');
      const descriptor = normalizeDescriptor({ ...detail, asset_id: id });
      ids.add(id);
      descriptors.push(descriptor);
      checkElapsed(started, max_total_ms);
      if (pause_ms) await new Promise((resolve) => setTimeout(resolve, pause_ms));
    }
    const after = header((await client.call('getlastblockheader')).result);
    checkElapsed(started, max_total_ms);
    if (!samePoint(before, after)) throw new Error('Tip changed during preview scan');
    scans.push(descriptors);
    pageCounts.push(pages);
  }
  const first = scans[0]!;
  if (descriptorDigest(first) !== descriptorDigest(scans[1]!))
    throw new Error('Consecutive preview scans disagree');
  return {
    descriptors: first,
    tip: before,
    anomaly_count: first.filter((asset) => descriptorAnomalies(asset).length > 0).length,
    pages_per_scan: pageCounts,
  };
}

export function sourceFingerprint(url: string): string {
  const parsed = new URL(url);
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  )
    throw new Error('Preview RPC URL must be HTTP(S), without credentials, query or fragment');
  return createHash('sha256').update(parsed.href, 'utf8').digest('hex');
}

/** Read-only RPC and local PREVIEW write. It never writes VERIFIED data. */
export async function collectAndStorePreview(
  root: string,
  url: string,
  options: {
    count?: number;
    page_cap?: number;
    pause_ms?: number;
    max_total_ms?: number;
    fetchImpl?: FetchLike;
    client?: Client;
    now?: () => string;
    tracked_ids?: string[];
  } = {},
): Promise<{
  mode: 'PREVIEW';
  verified: false;
  asset_count: number;
  anomalies: number;
  revision: string;
  content_changed: boolean;
  pages_per_scan: number[];
}> {
  const fingerprint = sourceFingerprint(url);
  const now = options.now ?? (() => new Date().toISOString());
  await assertDevelopmentRecoveryClear(root, 'PREVIEW');
  const previous = await readPreviewState(root);
  if (previous && !previous.checkpoint)
    throw new Error(
      'Existing PREVIEW dataset has no source checkpoint; manual investigation required',
    );
  if (previous?.checkpoint && previous.checkpoint.source_fingerprint !== fingerprint)
    throw new Error('Preview source changed; manual investigation required');
  const client =
    options.client ??
    new RpcClient({
      url,
      sourceId: 'primary',
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    });
  async function checkPreviousCheckpoint(): Promise<void> {
    if (!previous?.checkpoint) return;
    try {
      const response = await client.call('getblockheaderbyheight', {
        height: toSafeInteger(previous.checkpoint.height, 'checkpoint height'),
      });
      if (!samePoint(header(response.result), previous.checkpoint))
        throw new Error('Preview checkpoint mismatch');
    } catch (error) {
      try {
        await markDevelopmentRecoveryRequired(root, 'PREVIEW', now());
      } catch (markError) {
        throw new Error(
          'Checkpoint check failed and recovery marker could not be persisted; stop all writers manually',
          { cause: markError },
        );
      }
      throw new Error('Preview checkpoint could not be confirmed; RECOVERY_REQUIRED', {
        cause: error,
      });
    }
  }
  await checkPreviousCheckpoint();
  const scan = await collectPreviewScan(client, {
    count: options.count ?? 100,
    page_cap: options.page_cap ?? 100,
    pause_ms: options.pause_ms ?? 200,
    max_total_ms: options.max_total_ms ?? 120000,
    ...(options.tracked_ids ? { tracked_ids: options.tracked_ids } : {}),
  });
  await checkPreviousCheckpoint();
  const checkpoint: PreviewCheckpoint = { ...scan.tip, source_fingerprint: fingerprint };
  const result = await writeDevelopmentObservation(root, 'PREVIEW', now(), scan.descriptors, {
    expected_revision: previous?.dataset.content.revision ?? null,
    previous_checkpoint: previous?.checkpoint ?? null,
    checkpoint,
  });
  return {
    mode: 'PREVIEW',
    verified: false,
    asset_count: scan.descriptors.length,
    anomalies: scan.anomaly_count,
    revision: result.dataset.content.revision,
    content_changed: result.content_changed,
    pages_per_scan: scan.pages_per_scan,
  };
}

import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';

import { loadEnvironment, parseConfig } from '../lib/config.js';
import { collectAndStorePreview } from '../lib/preview-collector.js';
import { RpcClient } from '../lib/rpc/client.js';
import { parseTrackedAssets } from '../lib/tracked-assets.js';

async function main(): Promise<void> {
  if (process.argv.slice(2).length === 1 && process.argv[2] === '--help') {
    console.log(
      'Read-only single-source PREVIEW. Set ZANO_DAEMON_URL, then run pnpm preview:collect. Data are stored locally under .development-data/PREVIEW; never VERIFIED.',
    );
    return;
  }
  if (process.argv.length !== 2)
    throw new Error('No command-line arguments are accepted; use environment configuration');
  loadEnvironment();
  const config = parseConfig(process.env);
  const source = config.sources[0];
  if (!source) throw new Error('Primary source is required');
  const client = new RpcClient({
    url: source.url,
    sourceId: source.id,
    timeoutMs: config.timeoutMs,
    maxResponseBytes: config.maxResponseBytes,
  });
  let trackedIds: string[];
  try {
    trackedIds = parseTrackedAssets(
      JSON.parse(await readFile(resolve('data/tracked-assets.json'), 'utf8')) as unknown,
    );
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    trackedIds = [];
  }
  const result = await collectAndStorePreview(resolve('.development-data'), source.url, {
    client,
    count: config.scanCount,
    page_cap: config.pageCap,
    pause_ms: config.pagePauseMs,
    tracked_ids: trackedIds,
  });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Preview collection failed');
  process.exitCode = 1;
});

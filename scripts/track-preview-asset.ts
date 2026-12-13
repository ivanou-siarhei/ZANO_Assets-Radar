import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseTrackedAssets } from '../lib/tracked-assets.js';

async function removeIfPresent(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
}
async function main(): Promise<void> {
  const id = process.argv[2]?.toLowerCase();
  if (process.argv.length !== 3 || !id || !/^[0-9a-f]{64}$/.test(id))
    throw new Error('Usage: pnpm preview:track <full-64-hex-asset-id>');
  const dir = resolve('data');
  await mkdir(dir, { recursive: true });
  const lockPath = join(dir, '.tracked-assets.lock');
  const lock = await open(lockPath, 'wx');
  try {
    const path = join(dir, 'tracked-assets.json');
    let ids: string[];
    try {
      ids = parseTrackedAssets(JSON.parse(await readFile(path, 'utf8')) as unknown);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      ids = [];
    }
    if (ids.includes(id)) {
      console.log('Asset ID is already tracked.');
      return;
    }
    const updated = parseTrackedAssets([...ids, id].sort());
    const temp = join(dir, `.tracked-${randomUUID()}.tmp`);
    const file = await open(temp, 'wx');
    try {
      try {
        await file.writeFile(`${JSON.stringify(updated, null, 2)}\n`, 'utf8');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temp, path);
    } finally {
      await removeIfPresent(temp);
    }
    console.log(
      'Asset ID added to local tracking. Run pnpm preview:collect to validate and observe it.',
    );
  } finally {
    try {
      await lock.close();
    } finally {
      await unlink(lockPath);
    }
  }
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Unable to track asset');
  process.exitCode = 1;
});

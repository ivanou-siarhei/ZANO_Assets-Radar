import { randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { readPreviewState } from '../lib/development-store.js';
import { validatePublicPreview } from '../lib/public-preview.js';

async function removeIfPresent(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
}

async function main(): Promise<void> {
  if (process.argv.length !== 2) throw new Error('No arguments are accepted');
  const root = resolve('.development-data');
  const state = await readPreviewState(root);
  if (!state) throw new Error('No accepted local PREVIEW dataset');
  const manifestPath = join(root, 'PREVIEW', 'manifests', `${state.dataset.content.revision}.json`);
  const manifest: unknown = JSON.parse(await readFile(manifestPath, 'utf8'));
  let recovery = false;
  try {
    await lstat(join(root, 'PREVIEW', 'RECOVERY_REQUIRED.json'));
    recovery = true;
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  const bundle = validatePublicPreview({
    schema_version: 1,
    trust_mode: 'PREVIEW',
    dataset: state.dataset,
    manifest,
    checkpoint: state.checkpoint,
    recovery_required: recovery,
  });
  const dir = resolve('data');
  await mkdir(dir, { recursive: true });
  const temp = join(dir, `.preview-${randomUUID()}.tmp`);
  const handle = await open(temp, 'wx');
  try {
    try {
      await handle.writeFile(`${JSON.stringify(bundle)}\n`, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, join(dir, 'preview-snapshot.json'));
  } finally {
    await removeIfPresent(temp);
  }
  console.log(
    JSON.stringify(
      {
        mode: bundle.trust_mode,
        verified: false,
        revision: bundle.dataset.content.revision,
        assets: bundle.dataset.content.snapshot.assets.length,
        recovery_required: bundle.recovery_required,
      },
      null,
      2,
    ),
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'PREVIEW export failed');
  process.exitCode = 1;
});

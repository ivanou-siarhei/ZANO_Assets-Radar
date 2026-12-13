import { randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, rename, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import { advanceDevelopmentDataset, validateDevelopmentDataset } from './development-history.js';
import type { DevelopmentDataset } from './development-history.js';
import type { NormalizedDescriptor } from './schema.js';
import { assertDevelopmentMode } from './trust.js';
import type { TrustMode } from './trust.js';

const MAX_FILE_BYTES = 64 * 1024 * 1024;
const previewCheckpointSchema = z.strictObject({
  height: z.string().regex(/^(0|[1-9][0-9]*)$/),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  source_fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
});
export type PreviewCheckpoint = z.infer<typeof previewCheckpointSchema>;
const statusSchema = z.strictObject({
  schema_version: z.literal(1),
  mode: z.enum(['MOCK', 'PREVIEW']),
  revision: z.string().regex(/^[0-9a-f]{64}$/),
  content_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  last_successful_check_at: z.iso.datetime(),
  preview_checkpoint: previewCheckpointSchema.optional(),
});
const manifestSchema = z.strictObject({
  schema_version: z.literal(1),
  mode: z.enum(['MOCK', 'PREVIEW']),
  revision: z.string().regex(/^[0-9a-f]{64}$/),
  content_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  revision_seq: z.string().regex(/^[1-9][0-9]*$/),
  parent_revision: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
});

async function validateRevision(
  root: string,
  mode: 'MOCK' | 'PREVIEW',
  revision: string,
  at: string,
): Promise<DevelopmentDataset> {
  const dir = join(root, mode);
  const manifest = manifestSchema.parse(await jsonFile(join(dir, 'manifests', `${revision}.json`)));
  if (manifest.mode !== mode || manifest.revision !== revision)
    throw new Error('Revision manifest identity mismatch');
  const content = await jsonFile(join(dir, 'content', `${revision}.json`));
  const dataset = validateDevelopmentDataset({
    content,
    content_sha256: manifest.content_sha256,
    last_successful_check_at: at,
  });
  if (
    dataset.content.mode !== mode ||
    dataset.content.revision !== revision ||
    dataset.content.revision_seq !== manifest.revision_seq ||
    dataset.content.parent_revision !== manifest.parent_revision
  )
    throw new Error('Revision manifest content mismatch');
  return dataset;
}

function missing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
function exists(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EEXIST';
}
async function removeIfPresent(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if (!missing(error)) throw error;
  }
}
async function jsonFile(path: string): Promise<unknown> {
  const info = await stat(path);
  if (!info.isFile() || info.size > MAX_FILE_BYTES)
    throw new Error('Invalid development dataset file size or type');
  return JSON.parse(await readFile(path, 'utf8')) as unknown;
}

/** Local guard; production still needs its own configurable, independently validated policy. */
export function assertDevelopmentScan(
  old: DevelopmentDataset | null,
  descriptors: readonly NormalizedDescriptor[],
): void {
  if (!old) return;
  const currentIds = new Set(descriptors.map((item) => item.asset_id));
  const previouslyObserved = old.content.snapshot.assets.filter(
    (item) => item.status === 'observed',
  );
  const missingCount = previouslyObserved.filter(
    (item) => !currentIds.has(item.descriptor.asset_id),
  ).length;
  if (previouslyObserved.length > 0 && missingCount * 2 > previouslyObserved.length)
    throw new Error('Mass disappearance exceeds 50%; manual investigation required');
}

/** Fail closed while an operator investigates a locally recorded recovery condition. */
export async function assertDevelopmentRecoveryClear(root: string, mode: TrustMode): Promise<void> {
  assertDevelopmentMode(mode);
  try {
    await lstat(join(root, mode, 'RECOVERY_REQUIRED.json'));
  } catch (error) {
    if (missing(error)) return;
    throw error;
  }
  throw new Error('RECOVERY_REQUIRED: manual investigation required');
}

/** Load the pointer and the content revision it names; never silently replace corruption with a baseline. */
export async function readDevelopmentStore(
  root: string,
  mode: TrustMode,
): Promise<DevelopmentDataset | null> {
  assertDevelopmentMode(mode);
  const dir = join(root, mode);
  let rawStatus: unknown;
  try {
    rawStatus = await jsonFile(join(dir, 'status.json'));
  } catch (error) {
    if (!missing(error)) throw error;
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch (readError) {
      if (missing(readError)) return null;
      throw readError;
    }
    if (entries.some((entry) => entry !== '.snapshot.lock'))
      throw new Error('Store has data but no status pointer; manual investigation required', {
        cause: error,
      });
    return null;
  }
  const status = statusSchema.parse(rawStatus);
  if (status.mode !== mode) throw new Error('Store mode mismatch');
  const dataset = await validateRevision(
    root,
    mode,
    status.revision,
    status.last_successful_check_at,
  );
  if (
    dataset.content.mode !== mode ||
    dataset.content.revision !== status.revision ||
    dataset.content_sha256 !== status.content_sha256
  )
    throw new Error('Store revision mismatch');
  return dataset;
}

/** Read the checkpoint consistently with the active status; it is an observation, not network proof. */
export async function readPreviewState(
  root: string,
): Promise<{ dataset: DevelopmentDataset; checkpoint: PreviewCheckpoint | null } | null> {
  const dataset = await readDevelopmentStore(root, 'PREVIEW');
  if (!dataset) return null;
  const status = statusSchema.parse(await jsonFile(join(root, 'PREVIEW', 'status.json')));
  if (
    status.mode !== 'PREVIEW' ||
    status.revision !== dataset.content.revision ||
    status.content_sha256 !== dataset.content_sha256 ||
    status.last_successful_check_at !== dataset.last_successful_check_at
  )
    throw new Error('Preview status changed during read');
  return { dataset, checkpoint: status.preview_checkpoint ?? null };
}

/** Verify only revisions linked to the active pointer; orphaned staged files are never accepted. */
export async function verifyAcceptedDevelopmentRevision(
  root: string,
  mode: TrustMode,
  revision: string,
): Promise<DevelopmentDataset> {
  assertDevelopmentMode(mode);
  if (!/^[0-9a-f]{64}$/.test(revision)) throw new Error('Invalid revision ID');
  const current = await readDevelopmentStore(root, mode);
  if (!current) throw new Error('Development dataset does not exist');
  let node = current;
  for (let steps = 0; steps < 10000; steps += 1) {
    if (node.content.revision === revision) return node;
    const parent = node.content.parent_revision;
    if (!parent) throw new Error('Revision is not in the accepted chain');
    const previous = await validateRevision(root, mode, parent, current.last_successful_check_at);
    if (BigInt(previous.content.revision_seq) + 1n !== BigInt(node.content.revision_seq))
      throw new Error('Broken revision sequence');
    node = previous;
  }
  throw new Error('Revision chain exceeds verification limit');
}

/** Exclusive local writer. A pointer replacement commits a complete immutable revision. */
export async function writeDevelopmentObservation(
  root: string,
  mode: TrustMode,
  observedAt: string,
  descriptors: readonly NormalizedDescriptor[],
  options?: {
    expected_revision: string | null;
    previous_checkpoint: PreviewCheckpoint | null;
    checkpoint: PreviewCheckpoint;
  },
): Promise<{ dataset: DevelopmentDataset; content_changed: boolean }> {
  assertDevelopmentMode(mode);
  const dir = join(root, mode);
  await mkdir(dir, { recursive: true });
  const lockPath = join(dir, '.snapshot.lock');
  const lock = await open(lockPath, 'wx');
  try {
    await assertDevelopmentRecoveryClear(root, mode);
    const old = await readDevelopmentStore(root, mode);
    const oldStatus = old ? statusSchema.parse(await jsonFile(join(dir, 'status.json'))) : null;
    if (options) {
      if (mode !== 'PREVIEW') throw new Error('Source checkpoints are restricted to PREVIEW');
      const newCheckpoint = previewCheckpointSchema.parse(options.checkpoint);
      if ((old?.content.revision ?? null) !== options.expected_revision)
        throw new Error('Preview revision changed during scan');
      if (
        old &&
        (!oldStatus?.preview_checkpoint ||
          !options.previous_checkpoint ||
          JSON.stringify(oldStatus.preview_checkpoint) !==
            JSON.stringify(options.previous_checkpoint))
      )
        throw new Error('Previous preview checkpoint is missing or changed');
      if (
        old &&
        oldStatus?.preview_checkpoint?.source_fingerprint !== newCheckpoint.source_fingerprint
      )
        throw new Error('Preview source changed; manual investigation required');
      const ids = new Set(descriptors.map((item) => item.asset_id));
      if (old?.content.snapshot.assets.some((item) => !ids.has(item.descriptor.asset_id)))
        throw new Error(
          'Preview scan omitted previously observed assets; manual investigation required',
        );
    } else if (oldStatus?.preview_checkpoint)
      throw new Error('Checkpointed PREVIEW data can only be updated by the RPC collector');
    assertDevelopmentScan(old, descriptors);
    const result = advanceDevelopmentDataset(mode, observedAt, descriptors, old);
    const { dataset } = result;
    if (result.content_changed) {
      const body = `${JSON.stringify(dataset.content, null, 2)}\n`;
      if (Buffer.byteLength(body, 'utf8') > MAX_FILE_BYTES)
        throw new Error(
          'Development content exceeds the 64 MiB limit; preserve history and investigate',
        );
      const contentDir = join(dir, 'content');
      await mkdir(contentDir, { recursive: true });
      const file = join(contentDir, `${dataset.content.revision}.json`);
      let handle;
      try {
        handle = await open(file, 'wx');
      } catch (error) {
        if (!exists(error)) throw error;
        const existing = await jsonFile(file);
        validateDevelopmentDataset({
          content: existing,
          content_sha256: dataset.content_sha256,
          last_successful_check_at: dataset.last_successful_check_at,
        });
      }
      if (handle) {
        try {
          await handle.writeFile(body, 'utf8');
          await handle.sync();
        } finally {
          await handle.close();
        }
      }
      const manifestDir = join(dir, 'manifests');
      await mkdir(manifestDir, { recursive: true });
      const manifestPath = join(manifestDir, `${dataset.content.revision}.json`);
      const manifest = {
        schema_version: 1,
        mode,
        revision: dataset.content.revision,
        content_sha256: dataset.content_sha256,
        revision_seq: dataset.content.revision_seq,
        parent_revision: dataset.content.parent_revision,
      };
      let manifestHandle;
      try {
        manifestHandle = await open(manifestPath, 'wx');
      } catch (error) {
        if (!exists(error)) throw error;
        const existing = manifestSchema.parse(await jsonFile(manifestPath));
        if (JSON.stringify(existing) !== JSON.stringify(manifest))
          throw new Error('Existing revision manifest mismatch', { cause: error });
      }
      if (manifestHandle) {
        try {
          await manifestHandle.writeFile(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
          await manifestHandle.sync();
        } finally {
          await manifestHandle.close();
        }
      }
      await validateRevision(
        root,
        mode,
        dataset.content.revision,
        dataset.last_successful_check_at,
      );
    }
    const status = {
      schema_version: 1,
      mode,
      revision: dataset.content.revision,
      content_sha256: dataset.content_sha256,
      last_successful_check_at: dataset.last_successful_check_at,
      ...(options ? { preview_checkpoint: previewCheckpointSchema.parse(options.checkpoint) } : {}),
    };
    const temp = join(dir, `.status-${randomUUID()}.tmp`);
    const handle = await open(temp, 'wx');
    try {
      try {
        await handle.writeFile(`${JSON.stringify(status, null, 2)}\n`, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temp, join(dir, 'status.json'));
    } finally {
      await removeIfPresent(temp);
    }
    return result;
  } finally {
    try {
      await lock.close();
    } finally {
      await unlink(lockPath);
    }
  }
}

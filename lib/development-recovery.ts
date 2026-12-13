import { mkdir, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';

import { inspectDevelopmentAgreement, RecoveryRequiredError } from './development-agreement.js';
import { assertDevelopmentMode } from './trust.js';
import type { TrustMode } from './trust.js';

/** Record an explicit local stop condition under the same exclusive lock as snapshot writes. */
export async function markDevelopmentRecoveryRequired(
  root: string,
  mode: TrustMode,
  markedAt: string,
): Promise<void> {
  assertDevelopmentMode(mode);
  const date = new Date(markedAt);
  if (!Number.isFinite(date.valueOf()) || date.toISOString() !== markedAt)
    throw new Error('Expected canonical UTC recovery time');
  const dir = join(root, mode);
  await mkdir(dir, { recursive: true });
  const lockPath = join(dir, '.snapshot.lock');
  const lock = await open(lockPath, 'wx');
  try {
    let marker;
    try {
      marker = await open(join(dir, 'RECOVERY_REQUIRED.json'), 'wx');
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') return;
      throw error;
    }
    try {
      await marker.writeFile(
        `${JSON.stringify({ schema_version: 1, mode, reason: 'checkpoint_mismatch_or_unavailable', marked_at: markedAt }, null, 2)}\n`,
        'utf8',
      );
      await marker.sync();
    } finally {
      await marker.close();
    }
  } finally {
    try {
      await lock.close();
    } finally {
      await unlink(lockPath);
    }
  }
}

/** Synthetic checks can record a local recovery stop; they do not prove source independence. */
export async function inspectAndMarkDevelopmentRecovery(
  root: string,
  mode: TrustMode,
  markedAt: string,
  left: unknown,
  right: unknown,
  policy: unknown,
): Promise<ReturnType<typeof inspectDevelopmentAgreement>> {
  assertDevelopmentMode(mode);
  try {
    return inspectDevelopmentAgreement(left, right, policy);
  } catch (error) {
    if (!(error instanceof RecoveryRequiredError)) throw error;
    try {
      await markDevelopmentRecoveryRequired(root, mode, markedAt);
    } catch (markError) {
      throw new Error(
        'Checkpoint mismatch; failed to persist recovery marker. Stop all writers manually.',
        { cause: markError },
      );
    }
    throw error;
  }
}

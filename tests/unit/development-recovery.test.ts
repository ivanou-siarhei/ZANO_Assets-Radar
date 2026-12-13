import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterEach, expect, test } from 'vitest';

import { RecoveryRequiredError } from '../../lib/development-agreement.js';
import { inspectAndMarkDevelopmentRecovery } from '../../lib/development-recovery.js';
import {
  assertDevelopmentRecoveryClear,
  readDevelopmentStore,
  writeDevelopmentObservation,
} from '../../lib/development-store.js';
import { normalizeDescriptor } from '../../lib/schema.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (!resolve(root).startsWith(`${resolve(tmpdir())}${sep}zano-dev-recovery-`))
      throw new Error('Unexpected temporary path');
    await rm(root, { recursive: true, force: true });
  }
});

test('checkpoint mismatch records a persistent stop and never emits a supply decrease', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zano-dev-recovery-'));
  roots.push(root);
  const asset = normalizeDescriptor({
    asset_id: 'a'.repeat(64),
    ticker: 'A',
    full_name: 'Synthetic',
    decimal_point: 0,
    current_supply: '20',
    total_max_supply: '100',
    hidden_supply: false,
    meta_info: '',
    owner: '',
    owner_eth_pub_key: '',
  });
  const t0 = '2026-01-01T00:00:00.000Z';
  const t1 = '2026-01-01T01:00:00.000Z';
  const baseline = (await writeDevelopmentObservation(root, 'MOCK', t0, [asset])).dataset;
  const oldPointer = await readFile(join(root, 'MOCK', 'status.json'), 'utf8');
  const point = { height: '90', hash: 'b'.repeat(64) };
  const checkpoint = { height: '80', hash: 'c'.repeat(64) };
  const source = {
    source_id: 'one',
    operator_id: 'alpha',
    genesis_hash: 'd'.repeat(64),
    healthy: true,
    scan_started_at: '2026-01-01T00:00:10.000Z',
    scan_finished_at: '2026-01-01T00:00:20.000Z',
    tip_time: t0,
    tip_before: point,
    tip_after: point,
    anchor_before: point,
    anchor_after: point,
    checkpoint_before: checkpoint,
    checkpoint_after: checkpoint,
    descriptors: [asset],
  };
  const other = {
    ...source,
    source_id: 'two',
    operator_id: 'beta',
    checkpoint_after: { ...checkpoint, hash: 'e'.repeat(64) },
  };
  const policy = {
    trusted_genesis_hash: 'd'.repeat(64),
    reference_at: t1,
    max_tip_age_seconds: 3600,
    max_lag: '0',
    checkpoint,
  };
  await expect(
    inspectAndMarkDevelopmentRecovery(root, 'MOCK', t1, source, other, policy),
  ).rejects.toBeInstanceOf(RecoveryRequiredError);
  await expect(assertDevelopmentRecoveryClear(root, 'MOCK')).rejects.toThrow(/RECOVERY_REQUIRED/);
  await expect(
    writeDevelopmentObservation(root, 'MOCK', t1, [{ ...asset, current_supply: '5' }]),
  ).rejects.toThrow(/RECOVERY_REQUIRED/);
  expect(await readFile(join(root, 'MOCK', 'status.json'), 'utf8')).toBe(oldPointer);
  expect((await readDevelopmentStore(root, 'MOCK'))?.content.events).toEqual(
    baseline.content.events,
  );
  await expect(assertDevelopmentRecoveryClear(root, 'PREVIEW')).resolves.toBeUndefined();
});

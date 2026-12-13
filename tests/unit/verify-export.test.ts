import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { afterEach, expect, test } from 'vitest';

import { verifyExport } from '../../scripts/verify-export.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (!resolve(root).startsWith(`${resolve(tmpdir())}${sep}zano-verify-export-`))
      throw new Error('Unexpected temporary path');
    await rm(root, { recursive: true, force: true });
  }
});

const firstId = 'a'.repeat(64);
const secondId = 'b'.repeat(64);

function asset(assetId: string, overrides: Record<string, unknown> = {}) {
  return {
    asset_id: assetId,
    ticker: 'TEST',
    full_name: 'Test asset',
    current_supply: '10',
    decimal_point: 0,
    status: 'observed',
    total_max_supply: '10',
    hidden_supply: false,
    owner: 'owner',
    owner_eth_pub_key: '',
    meta_info_raw: '',
    first_seen: null,
    from_baseline: false,
    warnings: [],
    tags: [],
    supply_history: [],
    ...overrides,
  };
}

function catalog(overrides: Record<string, unknown> = {}) {
  return {
    schema_version: 1,
    trust_mode: 'PREVIEW',
    verified: false,
    revision: 'rev-1',
    source: 'Test source',
    last_successful_check_at: '2026-12-12T00:00:00.000Z',
    recovery_required: false,
    baseline_at: '2026-12-11T00:00:00.000Z',
    assets: [asset(firstId)],
    events: [],
    ...overrides,
  };
}

function status(overrides: Record<string, unknown> = {}) {
  return {
    schema_version: 1,
    network: 'mainnet',
    trust_mode: 'PREVIEW',
    verified: false,
    verification: 'single_source_preview',
    revision: 'rev-1',
    last_successful_check_at: '2026-12-12T00:00:00.000Z',
    recovery_required: false,
    source: 'Test source',
    baseline_at: '2026-12-11T00:00:00.000Z',
    ...overrides,
  };
}

function snapshot(revision = 'rev-1', assetCount = 1) {
  return {
    schema_version: 1,
    trust_mode: 'PREVIEW',
    dataset: {
      content: {
        revision,
        snapshot: {
          assets: Array.from({ length: assetCount }, (_, index) => ({
            descriptor: { asset_id: index === 0 ? firstId : undefined },
          })),
        },
      },
    },
    recovery_required: false,
  };
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value)}\n`, 'utf8');
}

async function writeExport(
  root: string,
  options: {
    catalog?: Record<string, unknown>;
    status?: Record<string, unknown> | null;
    snapshot?: Record<string, unknown> | null;
    detailIds?: string[];
  } = {},
): Promise<{ directory: string; snapshotPath: string }> {
  const directory = join(root, 'out');
  const snapshotPath = join(root, 'data', 'preview-snapshot.json');
  const catalogValue = options.catalog ?? catalog();
  const statusValue = options.status === undefined ? status() : options.status;
  await writeJson(join(directory, 'data', 'catalog.json'), catalogValue);
  if (statusValue !== null) await writeJson(join(directory, 'data', 'status.json'), statusValue);
  for (const route of ['', 'assets', 'changes', 'compare', 'methodology']) {
    await mkdir(join(directory, route), { recursive: true });
    await writeFile(join(directory, route, 'index.html'), '<html></html>', 'utf8');
  }
  const detailIds =
    options.detailIds ??
    (Array.isArray(catalogValue.assets)
      ? (catalogValue.assets as { asset_id: string }[]).map(({ asset_id }) => asset_id)
      : []);
  for (const id of detailIds) {
    await mkdir(join(directory, 'asset', id), { recursive: true });
    await writeFile(join(directory, 'asset', id, 'index.html'), '<html></html>', 'utf8');
  }
  if (options.snapshot !== null) {
    await writeJson(snapshotPath, options.snapshot ?? snapshot());
  }
  return { directory, snapshotPath };
}

test('accepts a coherent PREVIEW export and checks the portable snapshot', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zano-verify-export-'));
  roots.push(root);
  const { directory, snapshotPath } = await writeExport(root);
  await expect(verifyExport({ directory, snapshotPath })).resolves.toMatchObject({
    trust_mode: 'PREVIEW',
    verified: false,
    revision: 'rev-1',
    assets: 1,
    events: 0,
    snapshot_checked: true,
  });
});

test('accepts a MOCK export without a snapshot', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zano-verify-export-'));
  roots.push(root);
  const { directory } = await writeExport(root, {
    catalog: catalog({ trust_mode: 'MOCK', revision: null }),
    status: status({ trust_mode: 'MOCK', revision: null }),
    snapshot: null,
  });
  await expect(verifyExport({ directory, snapshotPath: null })).resolves.toMatchObject({
    trust_mode: 'MOCK',
    verified: false,
    revision: null,
    snapshot_checked: false,
  });
});

test('rejects missing status, revision mismatch and misleading verification', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zano-verify-export-'));
  roots.push(root);
  const missing = await writeExport(root, { status: null });
  await expect(verifyExport({ directory: missing.directory })).rejects.toThrow(/status/i);

  const mismatch = await writeExport(root, {
    catalog: catalog({ revision: 'rev-1' }),
    status: status({ revision: 'rev-2' }),
  });
  await expect(verifyExport({ directory: mismatch.directory })).rejects.toThrow(/revision/i);

  const misleading = await writeExport(root, {
    status: status({ verified: true }),
  });
  await expect(verifyExport({ directory: misleading.directory })).rejects.toThrow(/verified/i);
});

test('rejects snapshot revision and recovery mismatches', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zano-verify-export-'));
  roots.push(root);
  const wrongRevision = await writeExport(root, { snapshot: snapshot('rev-2') });
  await expect(
    verifyExport({ directory: wrongRevision.directory, snapshotPath: wrongRevision.snapshotPath }),
  ).rejects.toThrow(/snapshot.*revision/i);

  const wrongRecovery = await writeExport(root, {
    snapshot: { ...snapshot(), recovery_required: true },
  });
  await expect(
    verifyExport({ directory: wrongRecovery.directory, snapshotPath: wrongRecovery.snapshotPath }),
  ).rejects.toThrow(/recovery/i);
});

test('rejects a coherent export while recovery is required', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zano-verify-export-'));
  roots.push(root);
  const { directory, snapshotPath } = await writeExport(root, {
    catalog: catalog({ recovery_required: true }),
    status: status({ recovery_required: true }),
    snapshot: { ...snapshot(), recovery_required: true },
  });
  await expect(verifyExport({ directory, snapshotPath })).rejects.toThrow(/recovery/i);
});

test('rejects duplicate IDs, invalid amounts, unknown tags and missing detail pages', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zano-verify-export-'));
  roots.push(root);
  const duplicate = await writeExport(root, {
    catalog: catalog({ assets: [asset(firstId), asset(firstId)] }),
  });
  await expect(verifyExport({ directory: duplicate.directory })).rejects.toThrow(/duplicate/i);

  const amount = await writeExport(root, {
    catalog: catalog({ assets: [asset(firstId, { current_supply: '01' })] }),
  });
  await expect(verifyExport({ directory: amount.directory })).rejects.toThrow(/supply/i);

  const tag = await writeExport(root, {
    catalog: catalog({ assets: [asset(firstId, { tags: ['unknown_label'] })] }),
  });
  await expect(verifyExport({ directory: tag.directory })).rejects.toThrow(/tag/i);

  const detail = await writeExport(root, {
    catalog: catalog({ assets: [asset(firstId), asset(secondId)] }),
    detailIds: [firstId],
  });
  await expect(verifyExport({ directory: detail.directory })).rejects.toThrow(/detail/i);
});

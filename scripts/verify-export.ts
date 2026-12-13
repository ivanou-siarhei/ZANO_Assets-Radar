import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { DESCRIPTOR_TAGS } from '../lib/tags.js';
import type { DescriptorTag } from '../lib/tags.js';

const amount = z.string().regex(/^(0|[1-9]\d*)$/, 'must be a canonical nonnegative integer string');
const tag = z.string().refine((value): value is DescriptorTag => {
  return (DESCRIPTOR_TAGS as readonly string[]).includes(value);
}, 'unknown derived label');

const assetSchema = z.object({
  asset_id: z.string().regex(/^[0-9a-f]{64}$/, 'must be lowercase 64-hex'),
  current_supply: amount,
  total_max_supply: amount,
  decimal_point: z.number().int().min(0).max(36),
  status: z.enum(['observed', 'missing_pending', 'missing']),
  tags: z.array(tag),
  warnings: z.array(z.string()),
  supply_history: z.array(z.unknown()),
});
const catalogSchema = z.object({
  schema_version: z.literal(1),
  trust_mode: z.enum(['MOCK', 'PREVIEW']),
  verified: z.literal(false),
  revision: z.string().nullable(),
  last_successful_check_at: z.string().nullable(),
  recovery_required: z.boolean(),
  source: z.string(),
  baseline_at: z.string().nullable(),
  assets: z.array(assetSchema).min(1),
  events: z.array(z.unknown()),
});
const statusSchema = z.object({
  schema_version: z.literal(1),
  network: z.literal('mainnet'),
  trust_mode: z.enum(['MOCK', 'PREVIEW']),
  verified: z.literal(false),
  verification: z.literal('single_source_preview'),
  revision: z.string().nullable(),
  last_successful_check_at: z.string().nullable(),
  recovery_required: z.boolean(),
  source: z.string(),
  baseline_at: z.string().nullable(),
});
const snapshotSchema = z.object({
  schema_version: z.literal(1),
  trust_mode: z.literal('PREVIEW'),
  recovery_required: z.boolean(),
  dataset: z.object({
    content: z.object({
      revision: z.string(),
      snapshot: z.object({ assets: z.array(z.unknown()) }),
    }),
  }),
});

export type VerifyExportOptions = {
  directory: string;
  /** Defaults to `data/preview-snapshot.json`; pass null to skip the snapshot check. */
  snapshotPath?: string | null;
};
export type VerifyExportReport = {
  trust_mode: 'MOCK' | 'PREVIEW';
  verified: false;
  revision: string | null;
  assets: number;
  events: number;
  snapshot_checked: boolean;
};

function fail(message: string): never {
  throw new Error(message);
}

async function readJson(path: string, label: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      fail(`${label} not found at ${path}`);
    throw error;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    fail(`${label} is not valid JSON at ${path}`);
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    fail(`${label} is invalid: ${issues}`);
  }
  return result.data;
}

async function requireFile(path: string, label: string): Promise<void> {
  let value;
  try {
    value = await stat(path);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      fail(`${label} is missing at ${path}`);
    throw error;
  }
  if (!value.isFile()) fail(`${label} is not a file at ${path}`);
}

export async function verifyExport(options: VerifyExportOptions): Promise<VerifyExportReport> {
  const directory = resolve(options.directory);
  const snapshotPath =
    options.snapshotPath === undefined
      ? resolve('data/preview-snapshot.json')
      : options.snapshotPath === null
        ? null
        : resolve(options.snapshotPath);

  const catalog = parse(
    catalogSchema,
    await readJson(join(directory, 'data', 'catalog.json'), 'Catalog JSON'),
    'Catalog JSON',
  );
  const status = parse(
    statusSchema,
    await readJson(join(directory, 'data', 'status.json'), 'Status JSON'),
    'Status JSON',
  );

  if (catalog.trust_mode !== status.trust_mode) fail('Catalog/status trust mode mismatch');
  if (catalog.revision !== status.revision) fail('Catalog/status revision mismatch');
  if (catalog.last_successful_check_at !== status.last_successful_check_at)
    fail('Catalog/status last successful check mismatch');
  if (catalog.recovery_required !== status.recovery_required)
    fail('Catalog/status recovery flag mismatch');
  if (catalog.source !== status.source) fail('Catalog/status source mismatch');
  if (catalog.baseline_at !== status.baseline_at) fail('Catalog/status baseline mismatch');
  if (catalog.recovery_required)
    fail('Recovery-required catalog cannot be published as a normal update');

  const seen = new Set<string>();
  for (const [index, item] of catalog.assets.entries()) {
    if (seen.has(item.asset_id)) fail(`Duplicate asset ID at assets.${index}: ${item.asset_id}`);
    seen.add(item.asset_id);
    await requireFile(
      join(directory, 'asset', item.asset_id, 'index.html'),
      `Asset detail page for ${item.asset_id}`,
    );
  }

  for (const route of [
    'index.html',
    'assets/index.html',
    'changes/index.html',
    'compare/index.html',
    'methodology/index.html',
  ]) {
    await requireFile(join(directory, route), `Export route ${route}`);
  }

  let snapshotChecked = false;
  if (catalog.trust_mode === 'PREVIEW') {
    if (!snapshotPath) fail('A PREVIEW export requires a portable snapshot for verification');
    const snapshot = parse(
      snapshotSchema,
      await readJson(snapshotPath, 'Portable snapshot'),
      'Portable snapshot',
    );
    if (snapshot.dataset.content.revision !== catalog.revision)
      fail(
        `Snapshot revision ${snapshot.dataset.content.revision} does not match catalog revision ${catalog.revision ?? 'null'}`,
      );
    if (snapshot.dataset.content.snapshot.assets.length !== catalog.assets.length)
      fail(
        `Snapshot assets ${snapshot.dataset.content.snapshot.assets.length} do not match catalog assets ${catalog.assets.length}`,
      );
    if (snapshot.recovery_required !== catalog.recovery_required)
      fail(
        `Snapshot recovery flag ${String(snapshot.recovery_required)} does not match catalog recovery flag ${String(catalog.recovery_required)}`,
      );
    snapshotChecked = true;
  }

  return {
    trust_mode: catalog.trust_mode,
    verified: false,
    revision: catalog.revision,
    assets: catalog.assets.length,
    events: catalog.events.length,
    snapshot_checked: snapshotChecked,
  };
}

export async function runVerifyExport(args: string[], cwd = process.cwd()): Promise<string> {
  let directory = resolve(cwd, 'out');
  let snapshotPath: string | null = resolve(cwd, 'data/preview-snapshot.json');
  let snapshotFlagUsed = false;
  for (let index = 0; index < args.length;) {
    const flag = args[index];
    if (flag === '--no-snapshot') {
      if (snapshotFlagUsed) throw new Error('--snapshot and --no-snapshot cannot be combined');
      snapshotPath = null;
      index += 1;
      continue;
    }
    if (flag !== '--dir' && flag !== '--snapshot') throw new Error(`Unknown argument: ${flag}`);
    const value = args[index + 1];
    if (!value) throw new Error(`${flag} requires a path`);
    if (flag === '--dir') directory = resolve(cwd, value);
    else {
      snapshotPath = resolve(cwd, value);
      snapshotFlagUsed = true;
    }
    index += 2;
  }
  return JSON.stringify(await verifyExport({ directory, snapshotPath }), null, 2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    console.log(await runVerifyExport(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Export verification failed');
    process.exitCode = 1;
  }
}

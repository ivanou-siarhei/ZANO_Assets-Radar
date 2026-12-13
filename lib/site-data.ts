import { lstat, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { readPreviewState } from './development-store.js';
import { analyzeLabels } from './labels.js';
import { validatePublicPreview } from './public-preview.js';
import { parseLosslessJson } from './rpc/lossless.js';
import { normalizeDescriptor } from './schema.js';
import type { NormalizedDescriptor } from './schema.js';
import { descriptorTags, tickerCollisionIds } from './tags.js';
import type { DescriptorTag } from './tags.js';

export type SiteAsset = {
  asset_id: string;
  ticker: string;
  full_name: string;
  current_supply: string;
  decimal_point: number;
  status: 'observed' | 'missing_pending' | 'missing';
  total_max_supply: string;
  hidden_supply: boolean;
  owner: string;
  owner_eth_pub_key: string;
  meta_info_raw: string;
  first_seen: string | null;
  from_baseline: boolean;
  warnings: string[];
  tags: DescriptorTag[];
  supply_history: { observed_at: string; current_supply: string; gap_before?: true }[];
};
export type SiteEvent = {
  asset_id: string;
  kind: string;
  observed_at: string;
  delta_atomic?: string;
  observation_gap?: true;
  format_only?: true;
  before: NormalizedDescriptor | null;
  after: NormalizedDescriptor | null;
};
export type SiteData = {
  mode: 'MOCK' | 'PREVIEW';
  revision: string | null;
  lastCheck: string | null;
  recoveryRequired: boolean;
  sourceLabel: string;
  baselineAt: string | null;
  events: SiteEvent[];
  assets: SiteAsset[];
};

/** This identifies the documented endpoint observed in FINDINGS, not its operator or independence. */
export function sourceLabel(fingerprint: string | null): string {
  if (!fingerprint) return 'Single source · identity unavailable';
  const label =
    fingerprint === 'cf50b7ef3046b2901dc32587b531c28e3a6e8004453d81b2aca53643c23acd3d'
      ? 'Zano documented public development endpoint'
      : 'Configured RPC source';
  return `${label} · ${fingerprint.slice(0, 12)}`;
}

function labelWarnings(
  assets: { descriptor: NormalizedDescriptor; status: SiteAsset['status'] }[],
): Map<string, string[]> {
  const statuses = new Map(assets.map((asset) => [asset.descriptor.asset_id, asset.status]));
  const labels = analyzeLabels(assets.map((asset) => asset.descriptor));
  const warnings = new Map<string, string[]>();
  const add = (id: string, value: string): void => {
    const list = warnings.get(id) ?? [];
    list.push(value);
    warnings.set(id, list);
  };
  for (const [groups, name] of [
    [labels.caseInsensitiveTickerCollisions, 'Ticker collision'],
    [labels.normalizedNameCollisions, 'Similar normalized name'],
  ] as const) {
    for (const group of groups) {
      const historical = group.some((id) => statuses.get(id) !== 'observed');
      for (const id of group) add(id, historical ? `${name} (includes missing assets)` : name);
    }
  }
  for (const warning of labels.warnings) {
    if (warning.mixedScript) add(warning.asset_id, `Mixed scripts in ${warning.field}`);
    if (warning.invisibleOrControl)
      add(warning.asset_id, `Invisible or control characters in ${warning.field}`);
  }
  return warnings;
}

/** Build-time local input only. Broken PREVIEW data fails the build instead of becoming MOCK. */
export async function loadSiteData(workingDirectory = process.cwd()): Promise<SiteData> {
  const root = resolve(workingDirectory, '.development-data');
  let previewState = await readPreviewState(root);
  let recoveryRequired = false;
  if (previewState) {
    try {
      await lstat(resolve(root, 'PREVIEW', 'RECOVERY_REQUIRED.json'));
      recoveryRequired = true;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
  } else {
    try {
      const file = await readFile(resolve(workingDirectory, 'data/preview-snapshot.json'), 'utf8');
      const bundle = validatePublicPreview(JSON.parse(file) as unknown);
      previewState = { dataset: bundle.dataset, checkpoint: bundle.checkpoint };
      recoveryRequired = bundle.recovery_required;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
  }
  if (previewState) {
    const preview = previewState.dataset;
    const warnings = labelWarnings(preview.content.snapshot.assets);
    const collisions = tickerCollisionIds(
      preview.content.snapshot.assets.map(({ descriptor, status }) => ({
        asset_id: descriptor.asset_id,
        ticker: descriptor.ticker,
        status,
      })),
    );
    const histories = new Map<string, SiteAsset['supply_history']>();
    for (const { asset_id, observed_at, current_supply, gap_before } of preview.content
      .supply_points) {
      const history = histories.get(asset_id) ?? [];
      history.push({
        observed_at,
        current_supply,
        ...(gap_before ? { gap_before: true as const } : {}),
      });
      histories.set(asset_id, history);
    }
    return {
      mode: 'PREVIEW',
      revision: preview.content.revision,
      lastCheck: preview.last_successful_check_at,
      recoveryRequired,
      sourceLabel: sourceLabel(previewState.checkpoint?.source_fingerprint ?? null),
      baselineAt: preview.content.baseline_at,
      events: preview.content.events.map(
        ({
          asset_id,
          kind,
          observed_at,
          delta_atomic,
          observation_gap,
          format_only,
          before,
          after,
        }) => ({
          asset_id,
          kind,
          observed_at,
          before: before?.descriptor ?? null,
          after: after?.descriptor ?? null,
          ...(delta_atomic === undefined ? {} : { delta_atomic }),
          ...(observation_gap ? { observation_gap: true as const } : {}),
          ...(format_only ? { format_only: true as const } : {}),
        }),
      ),
      assets: preview.content.snapshot.assets.map(({ descriptor, status, first_seen }) => ({
        asset_id: descriptor.asset_id,
        ticker: descriptor.ticker,
        full_name: descriptor.full_name,
        current_supply: descriptor.current_supply,
        decimal_point: descriptor.decimal_point,
        status,
        total_max_supply: descriptor.total_max_supply,
        hidden_supply: descriptor.hidden_supply,
        owner: descriptor.owner,
        owner_eth_pub_key: descriptor.owner_eth_pub_key,
        meta_info_raw: descriptor.meta_info_raw,
        first_seen,
        from_baseline: first_seen === preview.content.baseline_at,
        warnings: warnings.get(descriptor.asset_id) ?? [],
        tags: [
          ...descriptorTags(descriptor),
          ...(collisions.has(descriptor.asset_id) ? (['ticker_collision'] as const) : []),
        ],
        supply_history: histories.get(descriptor.asset_id) ?? [],
      })),
    };
  }
  const raw = parseLosslessJson(
    await readFile(resolve(workingDirectory, 'fixtures/synthetic/development-assets.json'), 'utf8'),
  );
  if (!Array.isArray(raw)) throw new Error('Invalid synthetic fixture');
  const descriptors = raw.map(normalizeDescriptor);
  const warnings = labelWarnings(
    descriptors.map((descriptor) => ({ descriptor, status: 'observed' as const })),
  );
  const collisions = tickerCollisionIds(
    descriptors.map((descriptor) => ({
      asset_id: descriptor.asset_id,
      ticker: descriptor.ticker,
      status: 'observed',
    })),
  );
  return {
    mode: 'MOCK',
    revision: null,
    lastCheck: null,
    recoveryRequired: false,
    sourceLabel: 'Synthetic fixture',
    baselineAt: null,
    events: [],
    assets: descriptors.map((asset) => {
      return {
        asset_id: asset.asset_id,
        ticker: asset.ticker,
        full_name: asset.full_name,
        current_supply: asset.current_supply,
        decimal_point: asset.decimal_point,
        status: 'observed',
        total_max_supply: asset.total_max_supply,
        hidden_supply: asset.hidden_supply,
        owner: asset.owner,
        owner_eth_pub_key: asset.owner_eth_pub_key,
        meta_info_raw: asset.meta_info_raw,
        first_seen: null,
        from_baseline: false,
        warnings: warnings.get(asset.asset_id) ?? [],
        tags: [
          ...descriptorTags(asset),
          ...(collisions.has(asset.asset_id) ? (['ticker_collision'] as const) : []),
        ],
        supply_history: [],
      };
    }),
  };
}

let cached: Promise<SiteData> | undefined;
/** Freeze one validated snapshot for a static build, shared by pages in each build worker. */
export function loadBuildSiteData(): Promise<SiteData> {
  if (process.env.NODE_ENV !== 'production') return loadSiteData();
  return (cached ??= loadSiteData());
}

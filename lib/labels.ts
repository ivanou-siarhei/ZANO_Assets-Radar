import { SCRIPT_RANGES } from './unicode-scripts.js';

export type LabelAsset = { asset_id: string; ticker: string; full_name: string };
export type LabelResult = {
  exactTickerCollisions: string[][];
  caseInsensitiveTickerCollisions: string[][];
  normalizedNameCollisions: string[][];
  warnings: {
    asset_id: string;
    field: 'ticker' | 'full_name';
    mixedScript: boolean;
    invisibleOrControl: boolean;
  }[];
};

function scriptOf(cp: number): string | null {
  let low = 0;
  let high = SCRIPT_RANGES.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const range = SCRIPT_RANGES[mid];
    if (!range) break;
    if (cp < range[0]) high = mid - 1;
    else if (cp > range[1]) low = mid + 1;
    else return range[2];
  }
  return null;
}

function groups(assets: readonly LabelAsset[], key: (a: LabelAsset) => string): string[][] {
  const map = new Map<string, Set<string>>();
  for (const asset of assets) {
    const k = key(asset);
    if (!k) continue;
    const ids = map.get(k) ?? new Set<string>();
    ids.add(asset.asset_id);
    map.set(k, ids);
  }
  return [...map.values()]
    .filter((ids) => ids.size > 1)
    .map((ids) => [...ids].sort())
    .sort((a, b) => (a[0] ?? '').localeCompare(b[0] ?? '', 'en'));
}

/** Basic MVP heuristics; not a UTS #39 skeleton or a proof of legitimacy. */
export function analyzeLabels(assets: readonly LabelAsset[]): LabelResult {
  const warnings: LabelResult['warnings'] = [];
  for (const asset of assets) {
    for (const field of ['ticker', 'full_name'] as const) {
      const value = asset[field];
      const scripts = new Set(
        [...value].map((c) => scriptOf(c.codePointAt(0) ?? 0)).filter((s) => s !== null),
      );
      const mixedScript = scripts.size > 1;
      const invisibleOrControl = /[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}]/u.test(value);
      if (mixedScript || invisibleOrControl)
        warnings.push({ asset_id: asset.asset_id, field, mixedScript, invisibleOrControl });
    }
  }
  return {
    exactTickerCollisions: groups(assets, (a) => a.ticker),
    caseInsensitiveTickerCollisions: groups(assets, (a) => a.ticker.toLowerCase()),
    normalizedNameCollisions: groups(assets, (a) =>
      a.full_name.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' '),
    ),
    warnings,
  };
}

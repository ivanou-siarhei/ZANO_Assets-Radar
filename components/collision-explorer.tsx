'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { analyzeLabels } from '../lib/labels.js';
import { formatUnits } from '../lib/amount.js';
import { publishedIdentity } from '../lib/registry.js';
import type { SiteAsset } from '../lib/site-data.js';
import { CopyId } from './copy-id.js';

type Asset = Pick<
  SiteAsset,
  'asset_id' | 'ticker' | 'full_name' | 'current_supply' | 'decimal_point'
>;

export function CollisionExplorer({ assets, network }: { assets: Asset[]; network: string }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('size');
  const [selected, setSelected] = useState<string[]>([]);
  const analysis = useMemo(() => analyzeLabels(assets), [assets]);
  const byId = useMemo(() => new Map(assets.map((asset) => [asset.asset_id, asset])), [assets]);
  const affected = new Set(analysis.caseInsensitiveTickerCollisions.flat()).size;
  const collections = [
    ['Exact ticker collisions', analysis.exactTickerCollisions],
    ['Case-insensitive ticker collisions', analysis.caseInsensitiveTickerCollisions],
    ['Similar normalized names', analysis.normalizedNameCollisions],
  ] as const;
  const href = `/compare/?${new URLSearchParams(selected.map((id) => ['id', id])).toString()}`;
  return (
    <>
      <p>
        {affected.toLocaleString('en-US')} assets have a case-insensitive ticker collision. Counts
        use distinct observed IDs; groups may overlap across categories.
      </p>
      <p>
        These are descriptive warnings, not fraud classifications. Name normalization is not
        complete Unicode confusable detection.
      </p>
      <div className="filterGrid">
        <label>
          Search ticker or name{' '}
          <input value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label>
          Sort groups{' '}
          <select value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="size">Group size</option>
            <option value="id">Asset ID</option>
          </select>
        </label>
      </div>
      <p>{selected.length} selected. Select two or three distinct assets.</p>
      {selected.length >= 2 && (
        <a className="button" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}${href}`}>
          Compare selected assets
        </a>
      )}
      {collections.map(([label, groups]) => {
        const shown = groups
          .filter((ids) =>
            ids.some((id) => {
              const asset = byId.get(id)!;
              return `${asset.ticker} ${asset.full_name}`
                .toLowerCase()
                .includes(query.toLowerCase());
            }),
          )
          .slice()
          .sort((a, b) =>
            sort === 'size'
              ? b.length - a.length || a[0]!.localeCompare(b[0]!)
              : a[0]!.localeCompare(b[0]!),
          );
        return (
          <section key={label}>
            <h2>
              {label} ({groups.length})
            </h2>
            {shown.map((ids) => (
              <div className="panel" key={ids.join(':')}>
                <h3>{ids.length} assets</h3>
                <ul>
                  {ids.map((id) => {
                    const asset = byId.get(id)!;
                    const identity = publishedIdentity(asset, network);
                    const warnings = analysis.warnings.filter((warning) => warning.asset_id === id);
                    return (
                      <li key={id}>
                        <label>
                          <input
                            type="checkbox"
                            checked={selected.includes(id)}
                            disabled={!selected.includes(id) && selected.length >= 3}
                            onChange={(event) =>
                              setSelected(
                                event.target.checked
                                  ? [...selected, id]
                                  : selected.filter((item) => item !== id),
                              )
                            }
                          />{' '}
                          Select <bdi>{asset.ticker}</bdi> · <bdi>{asset.full_name}</bdi>
                        </label>{' '}
                        <Link href={`/asset/${id}/`}>
                          {id.slice(0, 12)}…{id.slice(-6)}
                        </Link>{' '}
                        <CopyId value={id} />
                        <div>
                          {identity.status === 'match'
                            ? 'Published identity match'
                            : identity.status === 'mismatch'
                              ? 'Published identity mismatch'
                              : 'Identity not documented'}{' '}
                          · Observed supply:{' '}
                          {formatUnits(asset.current_supply, asset.decimal_point)}
                        </div>
                        {warnings.map((warning) => (
                          <div className="warning" key={warning.field}>
                            {warning.field}: {warning.mixedScript ? 'mixed scripts ' : ''}
                            {warning.invisibleOrControl ? 'invisible or control characters' : ''}
                          </div>
                        ))}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            {shown.length === 0 && <p>No matching groups.</p>}
          </section>
        );
      })}
      <section>
        <h2>Character warnings</h2>
        <p>
          {new Set(analysis.warnings.map((warning) => warning.asset_id)).size} observed assets have
          mixed-script or invisible/control-character warnings, including assets outside collision
          groups.
        </p>
        <ul>
          {analysis.warnings.map((warning) => {
            const asset = byId.get(warning.asset_id)!;
            return (
              <li key={`${warning.asset_id}-${warning.field}`}>
                <Link href={`/asset/${asset.asset_id}/`}>
                  <bdi>{asset.ticker || asset.full_name || asset.asset_id.slice(0, 12)}</bdi>
                </Link>{' '}
                · {warning.field} · {warning.mixedScript ? 'mixed scripts ' : ''}
                {warning.invisibleOrControl ? 'invisible or control characters' : ''}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

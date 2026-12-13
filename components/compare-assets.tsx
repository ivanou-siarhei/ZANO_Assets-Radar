'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatUnits, percent } from '../lib/amount.js';
import type { SiteAsset } from '../lib/site-data.js';
import { TAG_LABELS } from '../lib/tags.js';

type Comparable = Pick<
  SiteAsset,
  | 'asset_id'
  | 'ticker'
  | 'full_name'
  | 'current_supply'
  | 'total_max_supply'
  | 'decimal_point'
  | 'status'
  | 'tags'
>;
export function CompareAssets({
  assets,
  mode,
  sourceLabel,
}: {
  assets: Comparable[];
  mode: string;
  sourceLabel: string;
}) {
  const [ids, setIds] = useState(['', '', '']);
  useEffect(() => {
    const values = new URLSearchParams(window.location.search).getAll('id').slice(0, 3);
    if (values.length > 0) setIds([values[0] ?? '', values[1] ?? '', values[2] ?? '']);
  }, []);
  function update(index: number, value: string): void {
    const next = ids.map((id, i) => (i === index ? value.trim().toLowerCase() : id));
    setIds(next);
    const url = new URL(window.location.href);
    url.searchParams.delete('id');
    next.filter(Boolean).forEach((id) => url.searchParams.append('id', id));
    window.history.replaceState(null, '', url);
  }
  const chosen = ids.filter(Boolean).map((id) => assets.find((asset) => asset.asset_id === id));
  const duplicates = new Set(ids.filter(Boolean)).size !== ids.filter(Boolean).length;
  const valid = chosen.length >= 2 && !duplicates && chosen.every((asset) => asset !== undefined);
  const same = (values: string[]): string =>
    values.length > 1 && values.every((value) => value === values[0]) ? 'sameValue' : '';
  function row(label: string, values: string[]) {
    return (
      <tr>
        <th scope="row">{label}</th>
        {values.map((value, index) => (
          <td className={same(values)} key={chosen[index]!.asset_id}>
            {value}
          </td>
        ))}
      </tr>
    );
  }
  return (
    <section>
      <datalist id="asset-ids">
        {assets.map((asset) => (
          <option key={asset.asset_id} value={asset.asset_id}>
            {asset.ticker} · {asset.full_name}
          </option>
        ))}
      </datalist>
      <div className="filterGrid">
        {ids.map((value, index) => (
          <label key={index}>
            Asset {index + 1}
            {index === 2 ? ' (optional)' : ''}
            <input
              list="asset-ids"
              value={value}
              onChange={(event) => update(index, event.target.value)}
              placeholder="Full asset ID"
            />
          </label>
        ))}
      </div>
      {duplicates && <p className="warning">Choose different asset IDs.</p>}
      {chosen.some((asset) => !asset) && (
        <p className="warning">An asset ID is not in this catalog.</p>
      )}
      {!valid ? (
        <p>Enter at least two known, distinct asset IDs to compare.</p>
      ) : (
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Field</th>
                {chosen.map((asset) => (
                  <th scope="col" key={asset!.asset_id}>
                    <bdi>{asset!.ticker || 'Unnamed'}</bdi>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Asset ID</th>
                {chosen.map((asset) => (
                  <td key={asset!.asset_id}>
                    <Link href={`/asset/${asset!.asset_id}/`}>
                      <code>{asset!.asset_id}</code>
                    </Link>
                  </td>
                ))}
              </tr>
              {row(
                'Name',
                chosen.map((asset) => asset!.full_name),
              )}
              {row(
                'Observed supply',
                chosen.map((asset) => formatUnits(asset!.current_supply, asset!.decimal_point)),
              )}
              {row(
                'Maximum supply',
                chosen.map((asset) => formatUnits(asset!.total_max_supply, asset!.decimal_point)),
              )}
              {row(
                'Supply / max',
                chosen.map(
                  (asset) =>
                    `${percent(asset!.current_supply, asset!.total_max_supply) ?? 'N/A'}${asset!.total_max_supply === '0' ? '' : '%'}`,
                ),
              )}
              {row(
                'Decimals',
                chosen.map((asset) => String(asset!.decimal_point)),
              )}
              {row(
                'Status',
                chosen.map((asset) => asset!.status.replace('_', ' ')),
              )}
              {row(
                'Derived labels',
                chosen.map((asset) =>
                  asset!.tags.length === 0
                    ? 'None'
                    : asset!.tags.map((tag) => TAG_LABELS[tag]).join(', '),
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
      <p className="small">
        Source and mode: {mode} — {sourceLabel}. Neutral shading marks fields identical across all
        compared assets. Labels describe observed fields, not authenticity.
      </p>
    </section>
  );
}

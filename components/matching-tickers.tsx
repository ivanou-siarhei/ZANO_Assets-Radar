'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SiteAsset } from '../lib/site-data.js';
import { CopyId } from './copy-id.js';

export function MatchingTickers({
  currentId,
  assets,
}: {
  currentId: string;
  assets: Pick<SiteAsset, 'asset_id' | 'ticker' | 'full_name' | 'status'>[];
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const params = new URLSearchParams([currentId, ...selected].map((id) => ['id', id]));
  if (!assets.length) return <p>No other ticker matches in the catalog.</p>;
  return (
    <>
      <p>Select up to two matches to compare with this asset.</p>
      {selected.length > 0 && (
        <a
          className="button"
          href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/compare/?${params}`}
        >
          Compare selected assets
        </a>
      )}
      <div className="tableWrap" tabIndex={0} role="region" aria-label="Matching ticker assets">
        <table>
          <thead>
            <tr>
              <th scope="col">Select</th>
              <th scope="col">Ticker and name</th>
              <th scope="col">Asset ID</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {assets.map((asset) => (
              <tr key={asset.asset_id}>
                <td>
                  <input
                    aria-label={`Select ${asset.asset_id} for comparison`}
                    type="checkbox"
                    checked={selected.includes(asset.asset_id)}
                    disabled={!selected.includes(asset.asset_id) && selected.length >= 2}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...selected, asset.asset_id]
                          : selected.filter((id) => id !== asset.asset_id),
                      )
                    }
                  />
                </td>
                <td>
                  <bdi>{asset.ticker}</bdi> · <bdi>{asset.full_name}</bdi>
                </td>
                <td>
                  <Link href={`/asset/${asset.asset_id}/`}>
                    <code>{asset.asset_id}</code>
                  </Link>
                  <CopyId value={asset.asset_id} />
                </td>
                <td>{asset.status.replace('_', ' ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

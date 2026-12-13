'use client';

import MiniSearch from 'minisearch';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { formatUnits } from '../lib/amount.js';
import type { SiteAsset } from '../lib/site-data.js';
import { DESCRIPTOR_TAGS, TAG_LABELS } from '../lib/tags.js';

import styles from './asset-browser.module.scss';

type CatalogAsset = Pick<
  SiteAsset,
  | 'asset_id'
  | 'ticker'
  | 'full_name'
  | 'current_supply'
  | 'decimal_point'
  | 'status'
  | 'total_max_supply'
  | 'first_seen'
  | 'warnings'
  | 'tags'
>;
export function AssetBrowser({ assets }: { assets: CatalogAsset[] }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState('all');
  const [tag, setTag] = useState('all');
  const [warningOnly, setWarningOnly] = useState(false);
  const [sort, setSort] = useState('id');
  const index = useMemo(() => {
    const search = new MiniSearch<CatalogAsset>({
      idField: 'asset_id',
      fields: ['asset_id', 'ticker', 'full_name'],
      searchOptions: { prefix: true, boost: { asset_id: 4 }, combineWith: 'AND' },
    });
    search.addAll(assets);
    return search;
  }, [assets]);
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = assets.filter(
      (asset) =>
        (status === 'all' || asset.status === status) &&
        (tag === 'all' || asset.tags.includes(tag as (typeof DESCRIPTOR_TAGS)[number])) &&
        (!warningOnly || asset.warnings.length > 0),
    );
    const searched = !term
      ? filtered
      : (() => {
          const exact = filtered.filter((asset) => asset.asset_id === term);
          if (exact.length === 1) return exact;
          const found = new Set(
            index
              .search(term, {
                prefix: true,
                fuzzy: term.length >= 8 ? false : 0.2,
                combineWith: 'AND',
              })
              .map((result) => String(result.id)),
          );
          return filtered.filter(
            (asset) =>
              found.has(asset.asset_id) ||
              [asset.asset_id, asset.ticker, asset.full_name].some((value) =>
                value.toLowerCase().includes(term),
              ),
          );
        })();
    return searched.sort((a, b) => {
      if (term && a.asset_id === term) return -1;
      if (term && b.asset_id === term) return 1;
      if (sort === 'ticker') {
        const compared = a.ticker.toLowerCase().localeCompare(b.ticker.toLowerCase(), 'en');
        if (compared) return compared;
      }
      if (sort === 'name') {
        const compared = a.full_name.toLowerCase().localeCompare(b.full_name.toLowerCase(), 'en');
        if (compared) return compared;
      }
      if (sort === 'first_seen' && a.first_seen !== b.first_seen)
        return (b.first_seen ?? '').localeCompare(a.first_seen ?? '');
      if (sort === 'percent') {
        const ma = BigInt(a.total_max_supply),
          mb = BigInt(b.total_max_supply);
        if (ma === 0n && mb !== 0n) return 1;
        if (mb === 0n && ma !== 0n) return -1;
        const lhs = BigInt(a.current_supply) * mb,
          rhs = BigInt(b.current_supply) * ma;
        if (lhs !== rhs) return lhs > rhs ? -1 : 1;
      }
      return a.asset_id < b.asset_id ? -1 : a.asset_id > b.asset_id ? 1 : 0;
    });
  }, [assets, index, query, status, tag, warningOnly, sort]);
  const pages = Math.max(1, Math.ceil(matches.length / 50));
  const safePage = Math.min(page, pages - 1);
  return (
    <section>
      <label className={styles.searchLabel} htmlFor="asset-search">
        Search assets
      </label>
      <input
        id="asset-search"
        className={styles.search}
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(0);
        }}
        placeholder="Name, ticker or asset ID"
      />
      <div className={styles.filters}>
        <label>
          Status{' '}
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
          >
            <option value="all">All</option>
            <option value="observed">Observed</option>
            <option value="missing_pending">Missing pending</option>
            <option value="missing">Missing</option>
          </select>
        </label>
        <label>
          Label{' '}
          <select
            value={tag}
            onChange={(event) => {
              setTag(event.target.value);
              setPage(0);
            }}
          >
            <option value="all">All</option>
            {DESCRIPTOR_TAGS.map((value) => (
              <option value={value} key={value}>
                {TAG_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort by{' '}
          <select
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(0);
            }}
          >
            <option value="id">Asset ID</option>
            <option value="ticker">Ticker</option>
            <option value="name">Name</option>
            <option value="first_seen">First observed</option>
            <option value="percent">Supply / max</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={warningOnly}
            onChange={(event) => {
              setWarningOnly(event.target.checked);
              setPage(0);
            }}
          />{' '}
          Warnings only
        </label>
      </div>
      <p className="small" aria-live="polite">
        {matches.length.toLocaleString('en-US')} results · page {safePage + 1} of {pages}
      </p>
      {matches.length === 0 ? (
        <p>No assets match your search.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col">Asset ID</th>
                <th scope="col">Observed supply</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {matches.slice(safePage * 50, (safePage + 1) * 50).map((asset) => (
                <tr key={asset.asset_id}>
                  <td>
                    <strong>
                      <Link href={`/asset/${asset.asset_id}/`}>
                        <bdi>{asset.ticker || 'Unnamed'}</bdi>
                      </Link>
                    </strong>
                    <br />
                    <span className="small">
                      <bdi>{asset.full_name}</bdi>
                    </span>
                    {asset.tags.length > 0 && (
                      <ul className="tagList">
                        {asset.tags.map((value) => (
                          <li className="tag" key={value}>
                            {TAG_LABELS[value]}
                          </li>
                        ))}
                      </ul>
                    )}
                    {asset.warnings.length > 0 && (
                      <p className="warning">{asset.warnings.join(' · ')}</p>
                    )}
                  </td>
                  <td>
                    <code>{asset.asset_id}</code>
                  </td>
                  <td>{formatUnits(asset.current_supply, asset.decimal_point)}</td>
                  <td>{asset.status.replace('_', ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className={styles.pagination}>
        <button type="button" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
          Previous
        </button>
        <button
          type="button"
          disabled={safePage >= pages - 1}
          onClick={() => setPage(safePage + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}

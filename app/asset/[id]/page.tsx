import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CopyId } from '../../../components/copy-id.js';
import { SupplyChart } from '../../../components/supply-chart.js';
import { formatUnits, percent } from '../../../lib/amount.js';
import { loadBuildSiteData } from '../../../lib/site-data.js';
import { TAG_LABELS } from '../../../lib/tags.js';

const TAG_LIMITS: Record<string, string> = {
  fully_emitted: 'Observed supply equals the recorded maximum; future changes are not excluded.',
  nft_like: 'Maximum equals 10^decimals; this is not proof of an NFT standard.',
  has_metadata: 'Non-empty metadata text; the content is not verified.',
  eth_owner: 'A non-empty ETH control key; it does not establish identity or ownership.',
  ticker_collision: 'The ticker is shared with another observed asset; this is not an accusation.',
};

export async function generateStaticParams() {
  const data = await loadBuildSiteData();
  return data.assets.map((asset) => ({ id: asset.asset_id }));
}

export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await loadBuildSiteData();
  const asset = data.assets.find((entry) => entry.asset_id === id);
  if (!asset) notFound();
  const pct = percent(asset.current_supply, asset.total_max_supply);
  const related = data.assets.filter(
    (entry) =>
      entry.asset_id !== id &&
      entry.ticker &&
      entry.ticker.toLowerCase() === asset.ticker.toLowerCase(),
  );
  const events = data.events
    .filter((event) => event.asset_id === id)
    .slice(-50)
    .reverse();
  return (
    <>
      <Link href="/assets/">← All assets</Link>
      <div className="eyebrow">
        ASSET DESCRIPTOR · {asset.status.replace('_', ' ').toUpperCase()}
      </div>
      <h1>
        <bdi>{asset.ticker || 'Unnamed'}</bdi>
      </h1>
      <p className="intro">
        <bdi>{asset.full_name}</bdi>
      </p>
      {asset.status !== 'observed' && (
        <p className="warning">This asset is not in the latest observed catalog.</p>
      )}
      {asset.warnings.length > 0 && (
        <p className="warning">
          Possible label match or unusual characters: {asset.warnings.join(' · ')}. Verify the asset
          ID.
        </p>
      )}
      <section className="panel">
        <h2>Derived labels</h2>
        {asset.tags.length === 0 ? (
          <p>No derived descriptor labels apply.</p>
        ) : (
          <>
            <ul className="tagList">
              {asset.tags.map((value) => (
                <li className="tag" key={value}>
                  {TAG_LABELS[value]}
                </li>
              ))}
            </ul>
            <ul>
              {asset.tags.map((value) => (
                <li key={value}>{TAG_LIMITS[value]}</li>
              ))}
            </ul>
          </>
        )}
        <p>
          Identification source: no provenance entry is recorded for this asset. Labels describe
          observed descriptor fields; they do not establish authenticity.
        </p>
      </section>
      <section className="panel">
        <h2>Asset ID</h2>
        <code className="fullId">{asset.asset_id}</code>
        <CopyId value={asset.asset_id} />
        <p>
          To add an asset manually in Zano Desktop Wallet, open Assets, choose the options menu,
          select Whitelist Asset, paste the full ID and select Add Token. Verify the ID before
          confirming.
        </p>
        <p>Automatic Companion integration is not yet available.</p>
      </section>
      <section className="stats" aria-label="Asset amounts">
        <div>
          <span>Observed supply</span>
          <strong>{formatUnits(asset.current_supply, asset.decimal_point)}</strong>
          <small>Exact atomic units: {asset.current_supply}</small>
        </div>
        <div>
          <span>Maximum supply</span>
          <strong>{formatUnits(asset.total_max_supply, asset.decimal_point)}</strong>
          <small>Exact atomic units: {asset.total_max_supply}</small>
        </div>
        <div>
          <span>Supply / maximum</span>
          <strong>{pct === null ? 'N/A' : `${pct}%`}</strong>
          <small>{asset.decimal_point} decimal places</small>
        </div>
      </section>
      <section className="panel">
        <h2>Observation</h2>
        <p>
          First seen by this catalog: {asset.first_seen ?? 'Not available for synthetic data'}
          {asset.from_baseline ? ' (baseline)' : ''}. This is not a blockchain registration date.
        </p>
        <p>
          Reserved hidden supply flag: {String(asset.hidden_supply)}. It does not disclose balances
          or reserves.
        </p>
        <p>
          Control key: <code className="fullId">{asset.owner || 'Not provided'}</code>
        </p>
        <p>
          ETH control key:{' '}
          <code className="fullId">{asset.owner_eth_pub_key || 'Not provided'}</code>
        </p>
      </section>
      <section className="panel">
        <h2>Supply observations</h2>
        <SupplyChart points={asset.supply_history} />
        {asset.supply_history.length === 0 ? (
          <p>No recorded observations.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Observed at (UTC)</th>
                <th scope="col">Supply (atomic units)</th>
                <th scope="col">Gap</th>
              </tr>
            </thead>
            <tbody>
              {asset.supply_history.map((point) => (
                <tr key={point.observed_at}>
                  <td>{point.observed_at}</td>
                  <td>{point.current_supply}</td>
                  <td>{point.gap_before ? 'Gap before this point' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="panel">
        <h2>Metadata</h2>
        <p>Untrusted text from the descriptor. Links are not loaded.</p>
        <pre className="metadata">
          <bdi>{asset.meta_info_raw.slice(0, 4096) || '(empty)'}</bdi>
        </pre>
        {asset.meta_info_raw.length > 4096 && (
          <p>Display truncated; the full value is available in the catalog JSON.</p>
        )}
      </section>
      <section className="panel">
        <h2>Matching tickers</h2>
        {related.length === 0 ? (
          <p>No other observed ticker matches.</p>
        ) : (
          <ul>
            {related.map((other) => (
              <li key={other.asset_id}>
                <Link href={`/asset/${other.asset_id}/`}>
                  <code>{other.asset_id}</code>
                </Link>{' '}
                · {other.status.replace('_', ' ')}
              </li>
            ))}
          </ul>
        )}
        <p>Names and tickers do not establish identity.</p>
      </section>
      <section className="panel">
        <h2>Recent observed changes</h2>
        {events.length === 0 ? (
          <p>No changes recorded for this asset.</p>
        ) : (
          <ul>
            {events.map((event, index) => (
              <li key={`${event.observed_at}-${event.kind}-${index}`}>
                {event.observed_at} · {event.kind.replaceAll('_', ' ')}
                {event.observation_gap ? ' · observation gap' : ''}
              </li>
            ))}
          </ul>
        )}
        <Link href="/changes/">View all activity</Link>
      </section>
    </>
  );
}

import Link from 'next/link';

import { Freshness } from '../components/freshness.js';
import { analyzeLabels } from '../lib/labels.js';
import { publishedIdentity } from '../lib/registry.js';
import { loadBuildSiteData } from '../lib/site-data.js';

export default async function Overview() {
  const data = await loadBuildSiteData();
  const observed = data.assets.filter((asset) => asset.status === 'observed').length;
  const observedAssets = data.assets.filter((asset) => asset.status === 'observed');
  const labels = analyzeLabels(observedAssets);
  const tickerAffected = new Set(labels.caseInsensitiveTickerCollisions.flat()).size;
  const identityMatches = observedAssets.filter(
    (asset) =>
      publishedIdentity(asset, data.mode === 'PREVIEW' ? 'zano-mainnet' : 'mock').status ===
      'match',
  ).length;
  const anomalies = observedAssets.filter((asset) => asset.warnings.length > 0).length;
  const check = data.lastCheck ? Date.parse(data.lastCheck) : NaN;
  const baseline = data.baselineAt ? Date.parse(data.baselineAt) : NaN;
  const recent = Number.isFinite(check)
    ? data.events.filter(
        (event) =>
          Date.parse(event.observed_at) >= check - 7 * 86400000 &&
          Date.parse(event.observed_at) <= check,
      )
    : [];
  const coverage =
    Number.isFinite(check) && Number.isFinite(baseline)
      ? Math.max(0, Math.min(7, (check - baseline) / 86400000)).toFixed(1)
      : null;
  return (
    <>
      <div className="eyebrow">ZANO CONFIDENTIAL ASSETS · RESEARCH PREVIEW</div>
      <section className="hero">
        <div>
          <h1>
            See the assets.
            <br />
            <span>Understand the context.</span>
          </h1>
          <p>Explore observed asset descriptors with exact amounts and full asset IDs.</p>
          <Link className="button" href="/assets/">
            Explore assets <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="statusCard">
          <div className="cardLabel">DATA MODE</div>
          <strong>{data.mode}</strong>
          <p>
            {data.mode === 'PREVIEW'
              ? 'Single-source data. Not independently verified.'
              : 'Synthetic data for development. Not on-chain observations.'}
          </p>
          {data.recoveryRequired && (
            <p className="warning">
              Recovery investigation required. The last accepted data are shown.
            </p>
          )}
          <Freshness lastCheck={data.lastCheck} />
          <div className="small">
            Last successful check
            <br />
            <b>{data.lastCheck ?? 'Not available for synthetic data'}</b>
          </div>
          <div className="small">
            Content revision
            <br />
            <code>{data.revision ?? 'Not available for synthetic data'}</code>
          </div>
          <div className="small">
            <Link href="/data/status.json">Machine-readable status</Link>
          </div>
        </div>
      </section>
      <section className="stats" aria-label="Discovery summary">
        <div>
          <span>Published identity matches</span>
          <strong>{identityMatches.toLocaleString('en-US')}</strong>
          <Link href="/assets/?identity=documented">Explore documented identities</Link>
        </div>
        <div>
          <span>Assets with ticker collisions</span>
          <strong>{tickerAffected.toLocaleString('en-US')}</strong>
          <Link href="/collisions/">Explore collisions</Link>
        </div>
        <div>
          <span>Case-insensitive ticker groups</span>
          <strong>{labels.caseInsensitiveTickerCollisions.length.toLocaleString('en-US')}</strong>
          <Link href="/collisions/">Explore ticker groups</Link>
        </div>
        <div>
          <span>Similar normalized-name groups</span>
          <strong>{labels.normalizedNameCollisions.length.toLocaleString('en-US')}</strong>
          <Link href="/collisions/">Explore name groups</Link>
        </div>
        <div>
          <span>Assets with descriptor warnings</span>
          <strong>{anomalies.toLocaleString('en-US')}</strong>
          <small>Based on observed warning labels</small>
        </div>
      </section>
      <section className="stats" aria-label="Catalog summary">
        <div>
          <span>Currently observed</span>
          <strong>{observed.toLocaleString('en-US')}</strong>
          <small>Asset IDs in this snapshot</small>
        </div>
        <div>
          <span>Historically known</span>
          <strong>{data.assets.length.toLocaleString('en-US')}</strong>
          <small>Includes missing assets</small>
        </div>
        <div>
          <span>Source agreement</span>
          <strong>Not verified</strong>
          <small>Independent verification is pending</small>
        </div>
      </section>
      <section className="note">
        <h2>Recent observations</h2>
        {coverage === null ? (
          <p>Observation coverage is unavailable for synthetic data.</p>
        ) : (
          <p>
            {recent.filter((event) => event.kind === 'asset_first_seen').length} first observed ·{' '}
            {recent.filter((event) => event.kind !== 'asset_first_seen').length} descriptor or
            status changes · {new Set(recent.map((event) => event.asset_id)).size} assets changed in
            the last seven days. Actual coverage: {coverage} days; counts are not extrapolated.
          </p>
        )}
        <Link href="/changes/">Explore activity</Link>
      </section>
      <section className="note">
        <h2>Read the ID, not just the name.</h2>
        <p>
          Names and tickers can be reused. Confirm the full asset ID and source before relying on an
          asset label. This preview is a snapshot, not a complete record of blockchain activity.
        </p>
      </section>
    </>
  );
}

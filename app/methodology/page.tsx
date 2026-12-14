import Link from 'next/link';
import { loadBuildSiteData } from '../../lib/site-data.js';

export default async function Methodology() {
  const data = await loadBuildSiteData();
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
  return (
    <>
      <div className="eyebrow">DATA &amp; METHODOLOGY</div>
      <h1>How to read this data</h1>
      <section className="panel">
        <h2>Published identities and collisions</h2>
        <p>
          Published identity records match the full asset ID in the intended network scope. A
          descriptor mismatch is displayed, and a publication does not independently verify the
          network, safety, reserves or liquidity.
        </p>
        <p>
          Collision statistics count distinct currently observed IDs. Exact ticker, case-insensitive
          ticker and normalized-name groups can overlap. Name normalization and character warnings
          are descriptive and do not implement complete Unicode confusable detection.
        </p>
      </section>
      <section className="panel">
        <h2>Source and trust</h2>
        <p>
          {data.mode === 'PREVIEW'
            ? 'PREVIEW — data comes from one RPC source. Independent verification is unavailable.'
            : 'MOCK — synthetic data. This is not on-chain data.'}
        </p>
        <p>
          Source: {data.sourceLabel}. The short identifier distinguishes an endpoint; it does not
          identify its operator or prove independence. The network identity and genesis are not
          independently confirmed.
        </p>
        <p>
          Two matching scans from the same source at a stable tip improve consistency but cannot
          prove completeness, correctness, or the absence of a shared error. This catalog is not a
          safety rating.
        </p>
      </section>
      <section className="panel">
        <h2>Observation and history</h2>
        <p>
          The baseline is the first accepted catalog observation (
          {data.baselineAt ?? 'not available for synthetic data'}). First observed is not an asset
          registration date. Supply increases and decreases are observed changes, not confirmed mint
          or burn transactions; changes between scans can be missed. Gaps are explicitly marked.
        </p>
        <p>
          Operators can track additional full asset IDs for collection. IDs absent from the
          paginated list are queried read-only by ID in each scan and accepted only if both scans
          agree. A public page cannot directly change the snapshot.
        </p>
        <p>
          Metadata, names and control keys are untrusted public descriptor fields; keys do not
          establish legal identity or reserves. Metadata links are never loaded automatically.
        </p>
      </section>
      <section className="panel">
        <h2>Integrity, freshness and recovery</h2>
        <p>
          Amounts are represented as exact decimal strings and calculated with BigInt. Accepted
          local revisions have SHA-256 manifests over their complete canonical content. Local
          checksums detect accidental corruption but do not authenticate the source or prevent
          coordinated modification.
        </p>
        <p>
          Each update checks the prior source-bound checkpoint before and after scanning. Incomplete
          pages, duplicate IDs, changed tips, omitted prior IDs or inconsistent scans fail closed.
          On collection failure, the last accepted snapshot remains; the check time above shows its
          age. A recovery marker blocks later updates when checkpoint continuity cannot be
          confirmed.
        </p>
        <p>
          Automatic rollback is disabled. Browser freshness is calculated from the last successful
          check; it does not prove that the node is currently online. Static deployments update only
          when a new build is published.
        </p>
      </section>
      <section className="panel">
        <h2>Open data</h2>
        <p>
          The JSON export contains this build’s mode, revision, current descriptors, observed supply
          points and retained event history. Amounts are strings in atomic units; dates are UTC. It
          has no dynamic API or SLA. The catalog and status files are generated from the same
          validated build input, so their revision must match.
        </p>
        <ul>
          <li>
            <Link href="/data/catalog.json">Catalog JSON</Link> — assets, supply points and retained
            events.
          </li>
          <li>
            <Link href="/data/status.json">Status JSON</Link> — build mode, revision, source label,
            last successful check and recovery marker.
          </li>
        </ul>
        <p>Example, using this deployment’s base path:</p>
        <pre className="metadata">{`curl "https://<deployment-host>${basePath}/data/catalog.json"`}</pre>
        <p>
          The catalog schema is version 1. Core fields are <code>schema_version</code>,{' '}
          <code>trust_mode</code> (<code>MOCK</code> or <code>PREVIEW</code>), <code>verified</code>{' '}
          (always <code>false</code> here), <code>revision</code>,{' '}
          <code>last_successful_check_at</code>, <code>assets</code> and <code>events</code>. The
          status file adds <code>verification: single_source_preview</code> and{' '}
          <code>recovery_required</code>.
        </p>
        <p>
          Monthly archive files in the production layout are reserved for the VERIFIED dataset and
          are not present in this preview build. The retained event history is available in the
          catalog JSON; history is never silently truncated in the local collector.
        </p>
      </section>
      <section className="panel">
        <h2>Corrections, recovery and limitations</h2>
        <p>
          A checkpoint mismatch or unavailable checkpoint fails closed and can set a recovery
          marker. The last accepted snapshot remains visible and is marked in the header. No
          corrections are recorded in this build. Reorg handling and automatic rollback are
          production requirements that remain unimplemented; they are not simulated here.
        </p>
        <p>
          This preview is not a safety rating, a price service or a complete chain index. Names,
          tickers, metadata and control keys are untrusted descriptor fields. Ticker collisions are
          warnings, not accusations, and derived labels do not prove legitimacy.
        </p>
        <p>
          License: MIT. The public source repository has not been published yet; this page will link
          to it when it becomes available.
        </p>
      </section>
    </>
  );
}

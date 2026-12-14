import { AssetBrowser } from '../../components/asset-browser.js';
import { AssetIdLookup } from '../../components/asset-id-lookup.js';
import { loadBuildSiteData } from '../../lib/site-data.js';

export default async function AssetsPage() {
  const data = await loadBuildSiteData();
  return (
    <>
      <div className="eyebrow">ASSET DISCOVERY</div>
      <h1>Assets</h1>
      <p className="intro">
        Search by name, ticker or full asset ID.{' '}
        {data.mode === 'PREVIEW'
          ? 'Single-source preview; not independently verified.'
          : 'Synthetic demo data.'}
      </p>
      {data.recoveryRequired && (
        <p className="warning">
          Recovery investigation required. The last accepted data are shown.
        </p>
      )}
      <AssetIdLookup ids={data.assets.map((asset) => asset.asset_id)} />
      <AssetBrowser
        network={data.mode === 'PREVIEW' ? 'zano-mainnet' : 'mock'}
        assets={data.assets.map(
          ({
            asset_id,
            ticker,
            full_name,
            current_supply,
            decimal_point,
            status,
            total_max_supply,
            first_seen,
            warnings,
            tags,
          }) => ({
            asset_id,
            ticker,
            full_name,
            current_supply,
            decimal_point,
            status,
            total_max_supply,
            first_seen,
            warnings,
            tags,
          }),
        )}
      />
    </>
  );
}

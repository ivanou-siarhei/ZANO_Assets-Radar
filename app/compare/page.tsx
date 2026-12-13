import { CompareAssets } from '../../components/compare-assets.js';
import { loadBuildSiteData } from '../../lib/site-data.js';

export default async function Compare() {
  const data = await loadBuildSiteData();
  return (
    <>
      <div className="eyebrow">SIDE BY SIDE</div>
      <h1>Compare assets</h1>
      <p className="intro">
        Enter two or three distinct full asset IDs. Comparisons describe observed fields, not price,
        value or authenticity.
      </p>
      <CompareAssets
        mode={data.mode}
        sourceLabel={data.sourceLabel}
        assets={data.assets.map(
          ({
            asset_id,
            ticker,
            full_name,
            current_supply,
            total_max_supply,
            decimal_point,
            status,
            tags,
          }) => ({
            asset_id,
            ticker,
            full_name,
            current_supply,
            total_max_supply,
            decimal_point,
            status,
            tags,
          }),
        )}
      />
    </>
  );
}

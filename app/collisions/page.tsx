import { CollisionExplorer } from '../../components/collision-explorer.js';
import { loadBuildSiteData } from '../../lib/site-data.js';

export default async function CollisionsPage() {
  const data = await loadBuildSiteData();
  const assets = data.assets.filter((asset) => asset.status === 'observed');
  return (
    <>
      <div className="eyebrow">ASSET DISCOVERY</div>
      <h1>Collisions</h1>
      <CollisionExplorer
        assets={assets}
        network={data.mode === 'PREVIEW' ? 'zano-mainnet' : 'mock'}
      />
    </>
  );
}

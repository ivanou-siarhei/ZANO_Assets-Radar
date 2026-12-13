import { ActivityBrowser } from '../../components/activity-browser.js';
import { loadBuildSiteData } from '../../lib/site-data.js';

export default async function Changes() {
  const data = await loadBuildSiteData();
  return (
    <>
      <div className="eyebrow">OBSERVED HISTORY</div>
      <h1>Activity</h1>
      <p className="intro">
        Changes observed since the catalog baseline. They are not confirmed blockchain transactions.
      </p>
      <ActivityBrowser events={data.events} />
    </>
  );
}

import { loadBuildSiteData } from '../../../lib/site-data.js';

export const dynamic = 'force-static';

export async function GET(): Promise<Response> {
  const data = await loadBuildSiteData();
  return Response.json({
    schema_version: 1,
    trust_mode: data.mode,
    verified: false,
    revision: data.revision,
    source: data.sourceLabel,
    last_successful_check_at: data.lastCheck,
    recovery_required: data.recoveryRequired,
    baseline_at: data.baselineAt,
    assets: data.assets,
    events: data.events,
  });
}

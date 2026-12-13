import { loadBuildSiteData } from '../../../lib/site-data.js';

export const dynamic = 'force-static';

/** Build-time status for this static deployment; it is not a production verified status file. */
export async function GET(): Promise<Response> {
  const data = await loadBuildSiteData();
  return Response.json({
    schema_version: 1,
    network: 'mainnet',
    trust_mode: data.mode,
    verified: false,
    verification: 'single_source_preview',
    revision: data.revision,
    last_successful_check_at: data.lastCheck,
    recovery_required: data.recoveryRequired,
    source: data.sourceLabel,
    baseline_at: data.baselineAt,
  });
}

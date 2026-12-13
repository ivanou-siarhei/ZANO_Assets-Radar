import { loadEnvironment, parseConfig } from '../lib/config.js';
import { parseProbeArgs, PROBE_HELP } from '../lib/probe/args.js';
import { runProbe } from '../lib/probe/run.js';
import { RpcClient } from '../lib/rpc/client.js';

async function main(): Promise<void> {
  const args = parseProbeArgs(process.argv.slice(2));

  if (args.help) {
    console.log(PROBE_HELP);
    return;
  }

  loadEnvironment();

  const config = parseConfig(process.env);
  const source = config.sources.find((candidate) => candidate.id === args.source);

  if (!source) {
    throw new Error(
      `No ${args.source} source configured. Set ${
        args.source === 'primary' ? 'ZANO_DAEMON_URL' : 'ZANO_DAEMON_URL_2'
      }.`,
    );
  }

  const client = new RpcClient({
    url: source.url,
    sourceId: source.id,
    timeoutMs: config.timeoutMs,
    maxResponseBytes: config.maxResponseBytes,
    log: (event) => {
      if (event.event === 'retry' || event.event === 'error') {
        console.error(
          `${event.event} ${event.method} attempt=${event.attempt} status=${
            event.httpStatus ?? '-'
          } error=${event.errorClass ?? '-'} delay=${event.delayMs ?? '-'}`,
        );
      }
    },
  });

  const report = await runProbe({
    source: args.source,
    sourceUrl: source.url,
    client,
    outDir: args.outDir,
    counts: args.counts,
    pageCap: args.pageCap ?? config.pageCap,
    pauseMs: args.pauseMs ?? config.pagePauseMs,
    maxTotalMs: args.maxTotalMs,
    writeFixtures: args.writeFixtures,
  });

  console.log(
    JSON.stringify(
      {
        mode: report.mode,
        stage: report.stage,
        source: report.source,
        sourceUrl: report.sourceUrl,
        summaryFile: report.summaryFile,
        manifestFile: report.manifestFile,
        node: report.node,
        headers: report.headers,
        scans: report.scans.map((scan) => ({
          count: scan.count,
          pages: scan.pages.length,
          uniqueAssetCount: scan.uniqueAssetCount,
          endReason: scan.endReason,
          endSignal: scan.endSignal,
          complete: scan.complete,
        })),
        crossCount: report.crossCount,
        candidates: report.candidates,
        warnings: report.warnings,
      },
      null,
      2,
    ),
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Stage 0A probe failed: ${message}`);
  process.exitCode = 1;
});

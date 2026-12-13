import { KNOWN_ASSETS } from '../known-assets.js';
import type { SourceId } from '../config.js';
import type { RateLimitInfo, RpcCallResult } from '../rpc/client.js';
import { compareDescriptors } from '../rpc/compare.js';
import { RpcSchemaError } from '../rpc/errors.js';
import {
  collectAssetPages,
  type AssetPageSummary,
  type AssetScanEndReason,
} from '../rpc/pagination.js';
import {
  extractAssets,
  extractDescriptor,
  extractHeader,
  extractNodeInfo,
  findSensitiveKeys,
  type DescriptorInfo,
  type HeaderInfo,
  type NodeInfo,
} from './extract.js';
import { writeFixture, writeManifest, writeSummary, type FixtureRecord } from './fixtures.js';

export type ProbeClient = {
  call(method: string, params?: unknown): Promise<RpcCallResult>;
};

export type RunProbeOptions = {
  source: SourceId;
  sourceUrl: string;
  client: ProbeClient;
  outDir: string;
  counts: number[];
  pageCap: number | null;
  pauseMs: number | null;
  maxTotalMs: number | null;
  writeFixtures: boolean;
};

export type ProbeStep = {
  name: string;
  method: string;
  params: unknown;
  ok: boolean;
  fixtureFile: string | null;
  requestId: number | null;
  httpStatus: number | null;
  contentType: string | null;
  rateLimit: RateLimitInfo | null;
  durationMs: number | null;
  attempts: number | null;
  error: string | null;
};

export type ScanSummary = {
  count: number;
  pages: AssetPageSummary[];
  uniqueAssetCount: number;
  duplicateCount: number;
  invalidCount: number;
  repeatedPages: number;
  endReason: AssetScanEndReason;
  endSignal: 'status-NOT_FOUND' | 'empty-assets' | 'other';
  complete: boolean;
  totalDurationMs: number;
  sequenceDigest: string;
  setDigest: string;
};

export type CandidateSummary = {
  key: string;
  ticker: string;
  assetId: string;
  listed: boolean;
  detailShape: DescriptorInfo['shape'];
  match: boolean | null;
  differenceCount: number | null;
  error: string | null;
};

export type ProbeReport = {
  schemaVersion: 1;
  stage: '0A';
  mode: 'preview';
  source: SourceId;
  sourceUrl: string;
  startedAt: string;
  finishedAt: string;
  node: NodeInfo | null;
  headers: {
    before: HeaderInfo | null;
    tipHeader: HeaderInfo | null;
    anchor: HeaderInfo | null;
    heightOne: HeaderInfo | null;
    after: HeaderInfo | null;
    tipAdvanced: number | null;
    anchorConsistent: boolean | null;
    selfConsistent: boolean | null;
    tipHashConsistent: boolean | null;
  };
  scans: ScanSummary[];
  crossCount: {
    setDigestAgreement: boolean | null;
    uniqueCounts: number[];
  };
  candidates: CandidateSummary[];
  steps: ProbeStep[];
  fixtures: FixtureRecord[];
  summaryFile: string | null;
  manifestFile: string | null;
  warnings: string[];
};

const DEFAULT_PAGE_CAP = 50;
const DEFAULT_PAUSE_MS = 200;

export async function runProbe(options: RunProbeOptions): Promise<ProbeReport> {
  const startedAt = new Date().toISOString();
  const steps: ProbeStep[] = [];
  const fixtures: FixtureRecord[] = [];
  const warnings: string[] = [
    'preview-only: a single source cannot establish production verification.',
  ];
  let sequence = 0;

  const callStep = async (
    name: string,
    method: string,
    params: unknown = {},
  ): Promise<RpcCallResult> => {
    sequence += 1;
    const step: ProbeStep = {
      name,
      method,
      params,
      ok: false,
      fixtureFile: null,
      requestId: null,
      httpStatus: null,
      contentType: null,
      rateLimit: null,
      durationMs: null,
      attempts: null,
      error: null,
    };
    steps.push(step);

    try {
      const response = await options.client.call(method, params);
      step.requestId = response.requestId;
      step.httpStatus = response.httpStatus;
      step.contentType = response.contentType;
      step.rateLimit = response.rateLimit;
      step.durationMs = response.durationMs;
      step.attempts = response.attempts;

      const sensitiveKeys = findSensitiveKeys(response.result);

      if (sensitiveKeys.length > 0) {
        throw new RpcSchemaError(`Response contains sensitive keys: ${sensitiveKeys.join(', ')}`);
      }

      if (options.writeFixtures) {
        const fixture = await writeFixture(options.outDir, {
          sequence,
          label: name,
          method,
          params,
          rawText: response.rawText,
          requestId: response.requestId,
          httpStatus: response.httpStatus,
          contentType: response.contentType,
          rateLimit: response.rateLimit,
          durationMs: response.durationMs,
          attempts: response.attempts,
        });

        fixtures.push(fixture);
        step.fixtureFile = fixture.file;
      }

      step.ok = true;
      return response;
    } catch (error) {
      step.error = errorMessage(error);
      throw error;
    }
  };

  const node = extractNodeInfo((await callStep('getinfo', 'getinfo', { flags: 1_048_575 })).result);
  const before = extractHeader(
    (await callStep('getlastblockheader-before', 'getlastblockheader')).result,
  );

  if (before.height === null) {
    throw new RpcSchemaError('getlastblockheader did not expose a height');
  }

  const tipHeader = extractHeader(
    (
      await callStep('getblockheaderbyheight-tip', 'getblockheaderbyheight', {
        height: before.height,
      })
    ).result,
  );

  let anchor: HeaderInfo | null = null;

  if (before.height >= 1001) {
    anchor = extractHeader(
      (
        await callStep('getblockheaderbyheight-anchor', 'getblockheaderbyheight', {
          height: before.height - 1000,
        })
      ).result,
    );
  } else {
    warnings.push('anchor skipped: chain height is below 1001');
  }

  const heightOne = extractHeader(
    (
      await callStep('getblockheaderbyheight-one', 'getblockheaderbyheight', {
        height: 1,
      })
    ).result,
  );

  const scans: ScanSummary[] = [];
  const listById = new Map<string, unknown>();

  for (const count of options.counts) {
    let page = 0;
    let notFoundResponses = 0;
    let emptyResponses = 0;

    const scan = await collectAssetPages(
      async (offset, requestedCount) => {
        page += 1;
        const response = await callStep(
          `get_assets_list-${count}-page-${page}`,
          'get_assets_list',
          {
            count: requestedCount,
            offset,
          },
        );
        const root = isRecord(response.result) ? response.result : null;

        if (root?.status === 'NOT_FOUND' && root.assets === undefined) {
          notFoundResponses += 1;
        }

        const assets = extractAssets(response.result);

        if (assets.length === 0) {
          emptyResponses += 1;
        }

        if (count === options.counts[0]) {
          for (const item of assets) {
            if (isRecord(item) && typeof item.asset_id === 'string') {
              listById.set(item.asset_id, item);
            }
          }
        }

        return assets;
      },
      {
        count,
        pageCap: options.pageCap ?? DEFAULT_PAGE_CAP,
        pauseMs: options.pauseMs ?? DEFAULT_PAUSE_MS,
        ...(options.maxTotalMs !== null ? { maxTotalMs: options.maxTotalMs } : {}),
      },
    );

    scans.push({
      count: scan.count,
      pages: scan.pages,
      uniqueAssetCount: scan.uniqueIds.length,
      duplicateCount: scan.duplicateIds.length,
      invalidCount: scan.invalidItems.length,
      repeatedPages: scan.repeatedPages,
      endReason: scan.endReason,
      endSignal:
        notFoundResponses > 0 ? 'status-NOT_FOUND' : emptyResponses > 0 ? 'empty-assets' : 'other',
      complete: scan.complete,
      totalDurationMs: scan.totalDurationMs,
      sequenceDigest: scan.sequenceDigest,
      setDigest: scan.setDigest,
    });

    if (!scan.complete) {
      warnings.push(`get_assets_list count=${count} ended with ${scan.endReason}`);
    }
  }

  const candidates: CandidateSummary[] = [];

  for (const asset of KNOWN_ASSETS) {
    const listed = listById.has(asset.assetId);
    const base = {
      key: asset.key,
      ticker: asset.ticker,
      assetId: asset.assetId,
      listed,
    };

    try {
      const response = await callStep(`get_asset_info-${asset.key}`, 'get_asset_info', {
        asset_id: asset.assetId,
      });
      const detail = extractDescriptor(response.result);
      const listItem = listById.get(asset.assetId);

      if (detail.descriptor === null || listItem === undefined) {
        candidates.push({
          ...base,
          detailShape: detail.shape,
          match: null,
          differenceCount: null,
          error: detail.descriptor === null ? 'descriptor missing' : 'asset missing from scan',
        });
        continue;
      }

      const comparison = compareDescriptors(listItem, detail.descriptor);

      candidates.push({
        ...base,
        detailShape: detail.shape,
        match: comparison.equal,
        differenceCount: comparison.differences.length,
        error: null,
      });
    } catch (error) {
      candidates.push({
        ...base,
        detailShape: 'unknown',
        match: null,
        differenceCount: null,
        error: errorMessage(error),
      });
    }
  }

  const after = extractHeader(
    (await callStep('getlastblockheader-after', 'getlastblockheader')).result,
  );

  const completeScans = scans.filter((scan) => scan.complete);
  const uniqueDigests = new Set(completeScans.map((scan) => scan.setDigest));

  const report: ProbeReport = {
    schemaVersion: 1,
    stage: '0A',
    mode: 'preview',
    source: options.source,
    sourceUrl: options.sourceUrl,
    startedAt,
    finishedAt: new Date().toISOString(),
    node,
    headers: {
      before,
      tipHeader,
      anchor,
      heightOne,
      after,
      tipAdvanced:
        before.height !== null && after.height !== null ? after.height - before.height : null,
      anchorConsistent:
        anchor !== null && before.height !== null ? anchor.height === before.height - 1000 : null,
      selfConsistent: heightOne.height === 1,
      tipHashConsistent:
        before.hash !== null && tipHeader.hash !== null ? before.hash === tipHeader.hash : null,
    },
    scans,
    crossCount: {
      setDigestAgreement: completeScans.length >= 2 ? uniqueDigests.size === 1 : null,
      uniqueCounts: scans.map((scan) => scan.uniqueAssetCount),
    },
    candidates,
    steps,
    fixtures,
    summaryFile: options.writeFixtures ? 'summary.json' : null,
    manifestFile: options.writeFixtures ? 'manifest.json' : null,
    warnings,
  };

  if (options.writeFixtures) {
    await writeManifest(options.outDir, {
      schemaVersion: 1,
      stage: '0A',
      mode: 'preview',
      source: options.source,
      sourceUrl: options.sourceUrl,
      nodeVersion: node.version,
      nodeHeight: node.height,
      startedAt,
      finishedAt: report.finishedAt,
      sanitization: 'Sensitive-key scan passed; raw public read-only responses.',
      fixtures,
    });
    await writeSummary(options.outDir, report);
  }

  return report;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

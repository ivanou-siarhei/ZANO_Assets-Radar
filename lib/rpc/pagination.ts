import { createHash } from 'node:crypto';

export type AssetPageFetcher = (offset: number, count: number) => Promise<unknown[]>;

export type CollectAssetPagesOptions = {
  count: number;
  pageCap: number;
  pauseMs: number;
  maxTotalMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

export type InvalidAssetItem = {
  page: number;
  index: number;
};

export type AssetScanEndReason =
  'empty-page' | 'repeated-page' | 'duplicate-id' | 'invalid-item' | 'page-cap' | 'timeout';

export type AssetPageSummary = {
  page: number;
  offset: number;
  requestedCount: number;
  returnedCount: number;
  validCount: number;
  invalidCount: number;
  duplicateIds: string[];
  sequenceDigest: string;
  setDigest: string;
  firstAssetId: string | null;
  lastAssetId: string | null;
  durationMs: number;
};

export type AssetScanResult = {
  count: number;
  pages: AssetPageSummary[];
  assetIds: string[];
  uniqueIds: string[];
  duplicateIds: string[];
  invalidItems: InvalidAssetItem[];
  repeatedPages: number;
  endReason: AssetScanEndReason;
  complete: boolean;
  totalDurationMs: number;
  sequenceDigest: string;
  setDigest: string;
};

const DEFAULT_MAX_TOTAL_MS = 120_000;

export async function collectAssetPages(
  fetchPage: AssetPageFetcher,
  options: CollectAssetPagesOptions,
): Promise<AssetScanResult> {
  validateOptions(options);

  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => performance.now());
  const maxTotalMs = options.maxTotalMs ?? DEFAULT_MAX_TOTAL_MS;
  const startedAt = now();

  const pages: InternalPageSummary[] = [];
  const assetIds: string[] = [];
  const uniqueIds: string[] = [];
  const seenIds = new Set<string>();
  const duplicateIds: string[] = [];
  const invalidItems: InvalidAssetItem[] = [];
  const seenPageDigests = new Set<string>();
  let repeatedPages = 0;
  let endReason: AssetScanEndReason = 'page-cap';

  for (let pageNumber = 1; pageNumber <= options.pageCap; pageNumber += 1) {
    if (pageNumber > 1 && now() - startedAt > maxTotalMs) {
      endReason = 'timeout';
      break;
    }

    const offset = (pageNumber - 1) * options.count;
    const pageStartedAt = now();
    const assets = await fetchPage(offset, options.count);

    if (!Array.isArray(assets)) {
      throw new TypeError('Asset page must be an array');
    }

    const pageDuration = Math.max(0, now() - pageStartedAt);
    const page = summarizePage(pageNumber, offset, options.count, assets, pageDuration);
    pages.push(page);

    if (page.invalidCount > 0) {
      for (const index of page.invalidIndexes) {
        invalidItems.push({ page: pageNumber, index });
      }

      mergeIds(page.validIds, assetIds, uniqueIds, seenIds, duplicateIds);
      endReason = 'invalid-item';
      break;
    }

    if (page.returnedCount === 0) {
      endReason = 'empty-page';
      break;
    }

    if (seenPageDigests.has(page.sequenceDigest)) {
      repeatedPages += 1;
      endReason = 'repeated-page';
      break;
    }

    seenPageDigests.add(page.sequenceDigest);
    mergeIds(page.validIds, assetIds, uniqueIds, seenIds, duplicateIds);

    if (duplicateIds.length > 0) {
      endReason = 'duplicate-id';
      break;
    }

    if (pageNumber === options.pageCap) {
      endReason = 'page-cap';
      break;
    }

    if (options.pauseMs > 0) {
      await sleep(options.pauseMs);
    }
  }

  return {
    count: options.count,
    pages: pages.map(({ invalidIndexes: _invalidIndexes, validIds: _validIds, ...page }) => page),
    assetIds,
    uniqueIds,
    duplicateIds,
    invalidItems,
    repeatedPages,
    endReason,
    complete: endReason === 'empty-page' && duplicateIds.length === 0 && invalidItems.length === 0,
    totalDurationMs: Math.max(0, now() - startedAt),
    sequenceDigest: digestIds(assetIds, false),
    setDigest: digestIds(assetIds, true),
  };
}

type InternalPageSummary = AssetPageSummary & {
  validIds: string[];
  invalidIndexes: number[];
};

function summarizePage(
  page: number,
  offset: number,
  requestedCount: number,
  assets: unknown[],
  durationMs: number,
): InternalPageSummary {
  const validIds: string[] = [];
  const invalidIndexes: number[] = [];

  assets.forEach((item, index) => {
    const id = extractAssetId(item);

    if (id === null) {
      invalidIndexes.push(index);
    } else {
      validIds.push(id);
    }
  });

  const duplicateIds = findDuplicates(validIds);

  return {
    page,
    offset,
    requestedCount,
    returnedCount: assets.length,
    validCount: validIds.length,
    invalidCount: invalidIndexes.length,
    duplicateIds,
    sequenceDigest: digestIds(validIds, false),
    setDigest: digestIds(validIds, true),
    firstAssetId: validIds[0] ?? null,
    lastAssetId: validIds.at(-1) ?? null,
    durationMs,
    validIds,
    invalidIndexes,
  };
}

function mergeIds(
  ids: string[],
  assetIds: string[],
  uniqueIds: string[],
  seenIds: Set<string>,
  duplicateIds: string[],
): void {
  for (const id of ids) {
    assetIds.push(id);

    if (seenIds.has(id)) {
      duplicateIds.push(id);
    } else {
      seenIds.add(id);
      uniqueIds.push(id);
    }
  }
}

function extractAssetId(value: unknown): string | null {
  if (!isRecord(value)) {
    return null;
  }

  const assetId = value.asset_id;

  return typeof assetId === 'string' && assetId.length > 0 ? assetId : null;
}

function findDuplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const duplicates: string[] = [];

  for (const id of ids) {
    if (seen.has(id)) {
      duplicates.push(id);
    } else {
      seen.add(id);
    }
  }

  return duplicates;
}

function digestIds(ids: string[], sortedUnique: boolean): string {
  const values = sortedUnique ? [...new Set(ids)].sort() : ids;

  return createHash('sha256').update(values.join('\n')).digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateOptions(options: CollectAssetPagesOptions): void {
  if (!Number.isInteger(options.count) || options.count < 1) {
    throw new RangeError('count must be a positive integer');
  }

  if (!Number.isInteger(options.pageCap) || options.pageCap < 1) {
    throw new RangeError('pageCap must be a positive integer');
  }

  if (!Number.isInteger(options.pauseMs) || options.pauseMs < 0) {
    throw new RangeError('pauseMs must be a non-negative integer');
  }

  if (
    options.maxTotalMs !== undefined &&
    (!Number.isInteger(options.maxTotalMs) || options.maxTotalMs < 1)
  ) {
    throw new RangeError('maxTotalMs must be a positive integer');
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

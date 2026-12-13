import { describe, expect, test } from 'vitest';

import { collectAssetPages, type AssetPageFetcher } from '../../lib/rpc/pagination.js';

function asset(id: string): { asset_id: string } {
  return { asset_id: id };
}

function pagedFetcher(pages: unknown[][]): {
  fetchPage: AssetPageFetcher;
  offsets: number[];
} {
  const offsets: number[] = [];
  let index = 0;

  return {
    offsets,
    fetchPage: async (offset) => {
      offsets.push(offset);
      const page = pages[index] ?? [];
      index += 1;
      return page;
    },
  };
}

describe('asset pagination', () => {
  test('scans until an empty page and marks the result complete', async () => {
    const { fetchPage, offsets } = pagedFetcher([[asset('a'), asset('b')], [asset('c')], []]);

    const result = await collectAssetPages(fetchPage, {
      count: 100,
      pageCap: 10,
      pauseMs: 0,
    });

    expect(result.complete).toBe(true);
    expect(result.endReason).toBe('empty-page');
    expect(result.assetIds).toEqual(['a', 'b', 'c']);
    expect(result.pages).toHaveLength(3);
    expect(offsets).toEqual([0, 100, 200]);
  });

  test('does not conclude completeness from a short page alone', async () => {
    const { fetchPage } = pagedFetcher([[asset('a')], [asset('b')], []]);

    const result = await collectAssetPages(fetchPage, {
      count: 10,
      pageCap: 10,
      pauseMs: 0,
    });

    expect(result.complete).toBe(true);
    expect(result.assetIds).toEqual(['a', 'b']);
    expect(result.pages).toHaveLength(3);
  });

  test('records and stops on a repeated page', async () => {
    const { fetchPage } = pagedFetcher([
      [asset('a'), asset('b')],
      [asset('a'), asset('b')],
    ]);

    const result = await collectAssetPages(fetchPage, {
      count: 2,
      pageCap: 10,
      pauseMs: 0,
    });

    expect(result.complete).toBe(false);
    expect(result.endReason).toBe('repeated-page');
    expect(result.repeatedPages).toBe(1);
    expect(result.assetIds).toEqual(['a', 'b']);
  });

  test('records and stops on a duplicate asset id', async () => {
    const { fetchPage } = pagedFetcher([
      [asset('a'), asset('b')],
      [asset('b'), asset('c')],
    ]);

    const result = await collectAssetPages(fetchPage, {
      count: 2,
      pageCap: 10,
      pauseMs: 0,
    });

    expect(result.complete).toBe(false);
    expect(result.endReason).toBe('duplicate-id');
    expect(result.duplicateIds).toContain('b');
  });

  test('records and stops on an invalid asset item', async () => {
    const { fetchPage } = pagedFetcher([[asset('a'), { ticker: 'NO-ID' }], []]);

    const result = await collectAssetPages(fetchPage, {
      count: 2,
      pageCap: 10,
      pauseMs: 0,
    });

    expect(result.complete).toBe(false);
    expect(result.endReason).toBe('invalid-item');
    expect(result.invalidItems).toEqual([{ page: 1, index: 1 }]);
  });

  test('stops at the page cap without claiming completeness', async () => {
    const { fetchPage } = pagedFetcher([
      [asset('a'), asset('b')],
      [asset('c'), asset('d')],
      [asset('e'), asset('f')],
    ]);

    const result = await collectAssetPages(fetchPage, {
      count: 2,
      pageCap: 2,
      pauseMs: 0,
    });

    expect(result.complete).toBe(false);
    expect(result.endReason).toBe('page-cap');
    expect(result.pages).toHaveLength(2);
  });

  test('pauses between non-terminal pages', async () => {
    const { fetchPage } = pagedFetcher([[asset('a')], [asset('b')], []]);
    const sleeps: number[] = [];

    await collectAssetPages(fetchPage, {
      count: 1,
      pageCap: 10,
      pauseMs: 200,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    expect(sleeps).toEqual([200, 200]);
  });

  test('enforces a bounded total scan time', async () => {
    let clock = 0;
    const { fetchPage } = pagedFetcher([[asset('a')], [asset('b')], [asset('c')]]);

    const result = await collectAssetPages(fetchPage, {
      count: 1,
      pageCap: 10,
      pauseMs: 100,
      maxTotalMs: 150,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });

    expect(result.complete).toBe(false);
    expect(result.endReason).toBe('timeout');
    expect(result.pages).toHaveLength(2);
  });

  test('produces stable set and sequence digests', async () => {
    const first = await collectAssetPages(pagedFetcher([[asset('a'), asset('b')], []]).fetchPage, {
      count: 2,
      pageCap: 10,
      pauseMs: 0,
    });
    const second = await collectAssetPages(pagedFetcher([[asset('b'), asset('a')], []]).fetchPage, {
      count: 2,
      pageCap: 10,
      pauseMs: 0,
    });

    expect(first.setDigest).toBe(second.setDigest);
    expect(first.sequenceDigest).not.toBe(second.sequenceDigest);
  });
});

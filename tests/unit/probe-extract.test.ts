import { describe, expect, test } from 'vitest';

import {
  extractAssets,
  extractDescriptor,
  extractHeader,
  extractNodeInfo,
  findSensitiveKeys,
} from '../../lib/probe/extract.js';
import { parseLosslessJson } from '../../lib/rpc/lossless.js';

describe('probe response extraction', () => {
  test('extracts an asset array or rejects a wrong shape', () => {
    expect(extractAssets(parseLosslessJson('{"assets":[{"asset_id":"a"}]}'))).toHaveLength(1);
    expect(() => extractAssets(parseLosslessJson('{"assets":{}}'))).toThrow(/array/i);
  });

  test('treats a NOT_FOUND list response as the end of the list', () => {
    expect(extractAssets(parseLosslessJson('{"status":"NOT_FOUND"}'))).toEqual([]);
    expect(() => extractAssets(parseLosslessJson('{"status":"OK"}'))).toThrow(/array/i);
  });

  test('extracts header fields from block_header', () => {
    const result = extractHeader(
      parseLosslessJson(
        '{"block_header":{"height":123,"hash":"abc","timestamp":1700000000,"prev_hash":"def"}}',
      ),
    );

    expect(result.shape).toBe('block_header');
    expect(result.height).toBe(123);
    expect(result.hash).toBe('abc');
    expect(result.timestamp).toBe(1_700_000_000);
    expect(result.fields).toContain('height');
  });

  test('extracts node identity fields without inventing missing values', () => {
    const result = extractNodeInfo(
      parseLosslessJson('{"height":123,"version":"2.2.3.609","status":"OK","extra":1}'),
    );

    expect(result.height).toBe(123);
    expect(result.version).toBe('2.2.3.609');
    expect(result.status).toBe('OK');
    expect(result.topLevelKeys).toContain('extra');
  });

  test('reports a missing node version as null', () => {
    const result = extractNodeInfo(parseLosslessJson('{"height":1}'));

    expect(result.version).toBeNull();
  });

  test('extracts asset_descriptor when present', () => {
    const result = extractDescriptor(
      parseLosslessJson('{"asset_descriptor":{"ticker":"TEST","current_supply":1},"status":"OK"}'),
    );

    expect(result.shape).toBe('asset_descriptor');
    expect(result.fields).toContain('ticker');
  });

  test('uses a root descriptor only when it looks like one', () => {
    const result = extractDescriptor(parseLosslessJson('{"ticker":"TEST","current_supply":1}'));

    expect(result.shape).toBe('root');
  });

  test('does not treat a status-only response as a descriptor', () => {
    const result = extractDescriptor(parseLosslessJson('{"status":"OK"}'));

    expect(result.shape).toBe('unknown');
    expect(result.descriptor).toBeNull();
  });

  test('finds sensitive keys recursively without flagging public keys', () => {
    const value = parseLosslessJson(
      '{"owner":"abc","owner_eth_pub_key":"def","nested":{"tracking_key":"secret"},"items":[{"view_key":"secret"}]}',
    );

    expect(findSensitiveKeys(value)).toEqual(['$.nested.tracking_key', '$.items[0].view_key']);
  });
});

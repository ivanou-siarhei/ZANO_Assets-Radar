import { describe, expect, test } from 'vitest';

import { compareDescriptors, diffLossless } from '../../lib/rpc/compare.js';
import { parseLosslessJson } from '../../lib/rpc/lossless.js';

describe('lossless descriptor comparison', () => {
  test('treats equal objects with different key order as equal', () => {
    const left = parseLosslessJson('{"a":1,"b":{"c":2}}');
    const right = parseLosslessJson('{"b":{"c":2},"a":1}');

    expect(diffLossless(left, right)).toEqual([]);
  });

  test('compares large integers exactly', () => {
    const left = parseLosslessJson('{"supply":9007199254740993}');
    const right = parseLosslessJson('{"supply":9007199254740992}');

    expect(diffLossless(left, right)).toHaveLength(1);
  });

  test('treats numerically equal number spellings as equal', () => {
    const left = parseLosslessJson('{"supply":1}');
    const right = parseLosslessJson('{"supply":1.0}');

    expect(diffLossless(left, right)).toEqual([]);
  });

  test('reports missing and extra fields', () => {
    const left = parseLosslessJson('{"a":1}');
    const right = parseLosslessJson('{"b":2}');

    expect(diffLossless(left, right)).toEqual([
      { path: '$.a', kind: 'missing-right', left: expect.anything(), right: undefined },
      { path: '$.b', kind: 'missing-left', left: undefined, right: expect.anything() },
    ]);
  });

  test('reports null versus missing as a difference', () => {
    const left = parseLosslessJson('{"a":null}');
    const right = parseLosslessJson('{}');

    expect(diffLossless(left, right)).toHaveLength(1);
  });

  test('compares descriptors after removing the list asset id', () => {
    const listItem = parseLosslessJson(
      '{"asset_id":"abc","ticker":"TEST","current_supply":9007199254740993}',
    );
    const detail = parseLosslessJson('{"ticker":"TEST","current_supply":9007199254740993}');

    const result = compareDescriptors(listItem, detail);

    expect(result.assetId).toBe('abc');
    expect(result.equal).toBe(true);
    expect(result.differences).toEqual([]);
  });

  test('does not coerce a descriptor string into a number', () => {
    const listItem = parseLosslessJson('{"asset_id":"abc","current_supply":"1"}');
    const detail = parseLosslessJson('{"current_supply":1}');

    const result = compareDescriptors(listItem, detail);

    expect(result.equal).toBe(false);
  });
});

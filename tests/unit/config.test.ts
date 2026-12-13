import { describe, expect, test } from 'vitest';

import { parseConfig } from '../../lib/config.js';

const BASE_ENV = {
  ZANO_DAEMON_URL: 'http://127.0.0.1:10500/json_rpc',
};

describe('probe configuration', () => {
  test('requires a primary daemon URL', () => {
    expect(() => parseConfig({})).toThrow(/ZANO_DAEMON_URL/);
  });

  test('applies safe defaults', () => {
    const config = parseConfig(BASE_ENV);

    expect(config.sources).toHaveLength(1);
    expect(config.sources[0]).toEqual({
      id: 'primary',
      url: 'http://127.0.0.1:10500/json_rpc',
      host: '127.0.0.1:10500',
    });
    expect(config.timeoutMs).toBe(10_000);
    expect(config.maxResponseBytes).toBe(10 * 1024 * 1024);
    expect(config.scanCount).toBe(100);
    expect(config.pagePauseMs).toBe(200);
    expect(config.pageCap).toBe(20);
  });

  test('accepts an optional distinct secondary source', () => {
    const config = parseConfig({
      ...BASE_ENV,
      ZANO_DAEMON_URL_2: 'http://127.0.0.1:10501/json_rpc',
    });

    expect(config.sources).toHaveLength(2);
    expect(config.sources[1]?.id).toBe('secondary');
  });

  test('rejects duplicate source URLs', () => {
    expect(() =>
      parseConfig({
        ...BASE_ENV,
        ZANO_DAEMON_URL_2: BASE_ENV.ZANO_DAEMON_URL,
      }),
    ).toThrow(/distinct/i);
  });

  test('rejects credentials in source URLs', () => {
    expect(() =>
      parseConfig({
        ZANO_DAEMON_URL: 'http://user:secret@127.0.0.1:10500/json_rpc',
      }),
    ).toThrow(/credentials/i);
  });

  test('rejects unsupported protocols', () => {
    expect(() =>
      parseConfig({
        ZANO_DAEMON_URL: 'ftp://127.0.0.1:10500/json_rpc',
      }),
    ).toThrow(/http/i);
  });

  test('rejects malformed URLs', () => {
    expect(() =>
      parseConfig({
        ZANO_DAEMON_URL: 'not a url',
      }),
    ).toThrow(/URL/i);
  });

  test('rejects invalid numeric settings', () => {
    expect(() =>
      parseConfig({
        ...BASE_ENV,
        ZANO_RPC_TIMEOUT_MS: '0',
      }),
    ).toThrow(/ZANO_RPC_TIMEOUT_MS/);

    expect(() =>
      parseConfig({
        ...BASE_ENV,
        ZANO_ASSET_PAGE_CAP: '1.5',
      }),
    ).toThrow(/ZANO_ASSET_PAGE_CAP/);
  });

  test('parses explicit numeric settings', () => {
    const config = parseConfig({
      ...BASE_ENV,
      ZANO_RPC_TIMEOUT_MS: '15000',
      ZANO_MAX_RESPONSE_BYTES: '2048',
      ZANO_ASSET_SCAN_COUNT: '500',
      ZANO_ASSET_PAGE_PAUSE_MS: '0',
      ZANO_ASSET_PAGE_CAP: '5',
    });

    expect(config.timeoutMs).toBe(15_000);
    expect(config.maxResponseBytes).toBe(2048);
    expect(config.scanCount).toBe(500);
    expect(config.pagePauseMs).toBe(0);
    expect(config.pageCap).toBe(5);
  });
});

import { describe, expect, test } from 'vitest';

import {
  RpcHttpError,
  RpcProtocolError,
  RpcRemoteError,
  RpcResponseTooLargeError,
  RpcTimeoutError,
} from '../../lib/rpc/errors.js';
import { RpcClient, type FetchLike } from '../../lib/rpc/client.js';
import { toBigInt } from '../../lib/rpc/lossless.js';

type FetchCall = {
  url: string;
  init: RequestInit;
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function requestId(call: FetchCall): unknown {
  const body = call.init.body;

  if (typeof body !== 'string') {
    throw new Error('expected string request body');
  }

  return (JSON.parse(body) as { id: unknown }).id;
}

function successResponse(call: FetchCall, result: unknown): Response {
  return jsonResponse({ jsonrpc: '2.0', id: requestId(call), result });
}

describe('RPC client', () => {
  test('posts JSON-RPC and preserves large numeric results', async () => {
    const calls: FetchCall[] = [];
    const fetchImpl: FetchLike = async (url, init) => {
      const call = { url: String(url), init: init ?? {} };
      calls.push(call);
      const id = JSON.stringify(requestId(call));
      return new Response(
        `{"jsonrpc":"2.0","id":${id},"result":{"current_supply":9007199254740993}}`,
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      );
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
      sleep: async () => undefined,
    });

    const response = await client.call('get_asset_info', { asset_id: 'abc' });
    const result = response.result as { current_supply: unknown };

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('http://127.0.0.1:10500/json_rpc');
    expect(toBigInt(result.current_supply)).toBe(9007199254740993n);
    expect(response.rawText).toContain('9007199254740993');
    expect(response.attempts).toBe(1);
    expect(response.httpStatus).toBe(200);
  });

  test('exposes safe rate-limit headers', async () => {
    const fetchImpl: FetchLike = async (_url, init) => {
      const call = { url: 'http://127.0.0.1:10500/json_rpc', init: init ?? {} };
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: requestId(call), result: { status: 'OK' } }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'ratelimit-limit': '30',
            'ratelimit-remaining': '29',
            'ratelimit-policy': '30;w=60',
            'retry-after': '2',
          },
        },
      );
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
    });

    const response = await client.call('getinfo', {});

    expect(response.rateLimit).toEqual({
      limit: '30',
      remaining: '29',
      reset: null,
      policy: '30;w=60',
      retryAfter: '2',
    });
  });

  test('retries a transient network error and then succeeds', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async (_url, init) => {
      attempts += 1;
      const call = { url: 'http://127.0.0.1:10500/json_rpc', init: init ?? {} };

      if (attempts === 1) {
        throw new TypeError('connection reset');
      }

      return successResponse(call, { status: 'OK' });
    };
    const sleeps: number[] = [];
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      random: () => 0,
    });

    const response = await client.call('getinfo', {});

    expect(response.attempts).toBe(2);
    expect(attempts).toBe(2);
    expect(sleeps).toHaveLength(1);
    expect(sleeps[0]).toBeGreaterThan(0);
  });

  test('retries transient HTTP failures up to three attempts', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async () => {
      attempts += 1;
      return new Response('unavailable', {
        status: 503,
        headers: { 'content-type': 'text/plain' },
      });
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
      sleep: async () => undefined,
      random: () => 0,
    });

    await expect(client.call('getinfo', {})).rejects.toBeInstanceOf(RpcHttpError);
    expect(attempts).toBe(3);
  });

  test('does not retry a non-transient HTTP failure', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async () => {
      attempts += 1;
      return new Response('bad request', {
        status: 400,
        headers: { 'content-type': 'text/plain' },
      });
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
      sleep: async () => undefined,
    });

    await expect(client.call('getinfo', {})).rejects.toBeInstanceOf(RpcHttpError);
    expect(attempts).toBe(1);
  });

  test('does not retry a JSON-RPC method error', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async (_url, init) => {
      attempts += 1;
      const call = { url: 'http://127.0.0.1:10500/json_rpc', init: init ?? {} };
      return jsonResponse({
        jsonrpc: '2.0',
        id: requestId(call),
        error: { code: -32601, message: 'Method not found' },
      });
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
      sleep: async () => undefined,
    });

    await expect(client.call('missing_method', {})).rejects.toBeInstanceOf(RpcRemoteError);
    expect(attempts).toBe(1);
  });

  test('retries a remote BUSY response', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async (_url, init) => {
      attempts += 1;
      const call = { url: 'http://127.0.0.1:10500/json_rpc', init: init ?? {} };

      if (attempts < 3) {
        return jsonResponse({
          jsonrpc: '2.0',
          id: requestId(call),
          error: { code: -1, message: 'BUSY' },
        });
      }

      return successResponse(call, { status: 'OK' });
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
      sleep: async () => undefined,
      random: () => 0,
    });

    const response = await client.call('getinfo', {});

    expect(response.attempts).toBe(3);
    expect(attempts).toBe(3);
  });

  test('rejects a mismatched response id without retrying', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async () => {
      attempts += 1;
      return jsonResponse({ jsonrpc: '2.0', id: 999, result: {} });
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
      sleep: async () => undefined,
    });

    await expect(client.call('getinfo', {})).rejects.toBeInstanceOf(RpcProtocolError);
    expect(attempts).toBe(1);
  });

  test('rejects malformed JSON without retrying', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async () => {
      attempts += 1;
      return new Response('{"broken":', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
      sleep: async () => undefined,
    });

    await expect(client.call('getinfo', {})).rejects.toBeInstanceOf(RpcProtocolError);
    expect(attempts).toBe(1);
  });

  test('rejects a non-JSON content type without retrying', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async () => {
      attempts += 1;
      return new Response('<html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      fetchImpl,
      sleep: async () => undefined,
    });

    await expect(client.call('getinfo', {})).rejects.toBeInstanceOf(RpcProtocolError);
    expect(attempts).toBe(1);
  });

  test('rejects an oversized response without retrying', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async () => {
      attempts += 1;
      return new Response('x'.repeat(100), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 1_000,
      maxResponseBytes: 10,
      fetchImpl,
      sleep: async () => undefined,
    });

    await expect(client.call('getinfo', {})).rejects.toBeInstanceOf(RpcResponseTooLargeError);
    expect(attempts).toBe(1);
  });

  test('times out and retries a stalled request', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async (_url, init) => {
      attempts += 1;

      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        );
      });
    };
    const client = new RpcClient({
      url: 'http://127.0.0.1:10500/json_rpc',
      sourceId: 'primary',
      timeoutMs: 5,
      fetchImpl,
      sleep: async () => undefined,
      random: () => 0,
    });

    await expect(client.call('getinfo', {})).rejects.toBeInstanceOf(RpcTimeoutError);
    expect(attempts).toBe(3);
  });
});

import { Buffer } from 'node:buffer';

import { z } from 'zod';

import {
  RpcError,
  RpcHttpError,
  RpcNetworkError,
  RpcProtocolError,
  RpcRemoteError,
  RpcResponseTooLargeError,
  RpcTimeoutError,
} from './errors.js';
import { parseLosslessJson, toSafeInteger } from './lossless.js';

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type RpcLogEvent = {
  event: 'request' | 'response' | 'retry' | 'error';
  method: string;
  sourceId: string;
  attempt: number;
  durationMs: number | null;
  httpStatus: number | null;
  errorClass: string | null;
  delayMs: number | null;
};

export type RpcClientOptions = {
  url: string;
  sourceId: string;
  timeoutMs?: number;
  maxResponseBytes?: number;
  maxAttempts?: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  log?: (event: RpcLogEvent) => void;
};

export type RateLimitInfo = {
  limit: string | null;
  remaining: string | null;
  reset: string | null;
  policy: string | null;
  retryAfter: string | null;
};

export type RpcCallResult = {
  result: unknown;
  rawText: string;
  httpStatus: number;
  contentType: string | null;
  rateLimit: RateLimitInfo;
  durationMs: number;
  attempts: number;
  requestId: number;
};

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_ATTEMPTS = 3;
const RETRYABLE_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

const EnvelopeSchema = z
  .object({
    jsonrpc: z.literal('2.0').optional(),
    id: z.unknown().refine((value) => value !== undefined, 'id is required'),
    result: z.unknown().optional(),
    error: z
      .object({
        code: z.unknown(),
        message: z.string(),
        data: z.unknown().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export class RpcClient {
  private readonly url: string;
  private readonly sourceId: string;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;
  private readonly maxAttempts: number;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly log: (event: RpcLogEvent) => void;
  private nextId = 1;

  constructor(options: RpcClientOptions) {
    let url: URL;

    try {
      url = new URL(options.url);
    } catch {
      throw new Error('RPC URL must be a valid URL');
    }

    if (url.username || url.password) {
      throw new Error('RPC URL must not contain credentials');
    }

    this.url = options.url;
    this.sourceId = options.sourceId;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
    this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.random = options.random ?? Math.random;
    this.log = options.log ?? (() => undefined);
  }

  async call(method: string, params: Record<string, unknown> = {}): Promise<RpcCallResult> {
    if (typeof method !== 'string' || method.trim() === '') {
      throw new RpcProtocolError('RPC method must be a non-empty string');
    }

    const requestId = this.nextId;
    this.nextId += 1;
    let body: string;

    try {
      body = JSON.stringify({
        jsonrpc: '2.0',
        id: requestId,
        method,
        params,
      });
    } catch (error) {
      throw new RpcProtocolError('Unable to serialize RPC request', { cause: error });
    }

    const startedAt = performance.now();

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      const attemptStarted = performance.now();

      this.log({
        event: 'request',
        method,
        sourceId: this.sourceId,
        attempt,
        durationMs: null,
        httpStatus: null,
        errorClass: null,
        delayMs: null,
      });

      try {
        const outcome = await this.send(body, requestId);
        const attemptDuration = Math.max(0, Math.round(performance.now() - attemptStarted));

        this.log({
          event: 'response',
          method,
          sourceId: this.sourceId,
          attempt,
          durationMs: attemptDuration,
          httpStatus: outcome.httpStatus,
          errorClass: null,
          delayMs: null,
        });

        return {
          ...outcome,
          durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
          attempts: attempt,
          requestId,
        };
      } catch (error) {
        const normalized = asError(error);
        const attemptDuration = Math.max(0, Math.round(performance.now() - attemptStarted));

        this.log({
          event: 'error',
          method,
          sourceId: this.sourceId,
          attempt,
          durationMs: attemptDuration,
          httpStatus: normalized instanceof RpcHttpError ? normalized.status : null,
          errorClass: normalized.name,
          delayMs: null,
        });

        if (!isRetryable(normalized) || attempt === this.maxAttempts) {
          throw normalized;
        }

        const delayMs = this.retryDelay(attempt);

        this.log({
          event: 'retry',
          method,
          sourceId: this.sourceId,
          attempt,
          durationMs: attemptDuration,
          httpStatus: normalized instanceof RpcHttpError ? normalized.status : null,
          errorClass: normalized.name,
          delayMs,
        });

        await this.sleep(delayMs);
      }
    }

    throw new RpcProtocolError('RPC retry loop ended unexpectedly');
  }

  private async send(
    body: string,
    requestId: number,
  ): Promise<Omit<RpcCallResult, 'durationMs' | 'attempts' | 'requestId'>> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body,
        signal: controller.signal,
      });

      if (timedOut) {
        throw new RpcTimeoutError(this.timeoutMs);
      }

      const contentType = response.headers.get('content-type');

      if (!response.ok) {
        throw new RpcHttpError(response.status, response.statusText, contentType);
      }

      if (contentType && !isJsonContentType(contentType)) {
        throw new RpcProtocolError(`Unexpected RPC content type: ${contentType}`);
      }

      const rawText = await readResponseText(response, this.maxResponseBytes);

      if (timedOut) {
        throw new RpcTimeoutError(this.timeoutMs);
      }

      return {
        result: parseEnvelope(rawText, requestId),
        rawText,
        httpStatus: response.status,
        contentType,
        rateLimit: readRateLimit(response.headers),
      };
    } catch (error) {
      if (timedOut) {
        throw new RpcTimeoutError(this.timeoutMs);
      }

      if (error instanceof RpcError) {
        throw error;
      }

      throw new RpcNetworkError('RPC network request failed', { cause: error });
    } finally {
      clearTimeout(timer);
    }
  }

  private retryDelay(attempt: number): number {
    const base = 250 * 2 ** (attempt - 1);
    const jitter = Math.floor(this.random() * 100);

    return Math.min(base + jitter, 2_000);
  }
}

function parseEnvelope(rawText: string, requestId: number): unknown {
  const parsed = parseLosslessJson(rawText);
  const envelope = EnvelopeSchema.safeParse(parsed);

  if (!envelope.success) {
    throw new RpcProtocolError('Invalid JSON-RPC envelope', { cause: envelope.error });
  }

  if (String(envelope.data.id) !== String(requestId)) {
    throw new RpcProtocolError('Mismatched JSON-RPC response id');
  }

  const hasResult = Object.hasOwn(envelope.data, 'result');
  const hasError = Object.hasOwn(envelope.data, 'error');

  if (hasResult === hasError) {
    throw new RpcProtocolError('JSON-RPC envelope must contain exactly one of result or error');
  }

  if (envelope.data.error) {
    const codeValue = envelope.data.error.code;
    const code = typeof codeValue === 'string' ? codeValue : toSafeInteger(codeValue, 'error.code');

    throw new RpcRemoteError(code, envelope.data.error.message, envelope.data.error.data);
  }

  return envelope.data.result;
}

async function readResponseText(response: Response, maxBytes: number): Promise<string> {
  const contentLength = response.headers.get('content-length');

  if (contentLength !== null) {
    const declaredBytes = Number(contentLength);

    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      throw new RpcResponseTooLargeError(maxBytes);
    }
  }

  if (response.body === null) {
    const text = await response.text();

    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new RpcResponseTooLargeError(maxBytes);
    }

    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new RpcResponseTooLargeError(maxBytes);
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const buffer = Buffer.concat(chunks);

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (error) {
    throw new RpcProtocolError('RPC response was not valid UTF-8', { cause: error });
  }
}

function readRateLimit(headers: Headers): RateLimitInfo {
  return {
    limit: headers.get('ratelimit-limit'),
    remaining: headers.get('ratelimit-remaining'),
    reset: headers.get('ratelimit-reset'),
    policy: headers.get('ratelimit-policy'),
    retryAfter: headers.get('retry-after'),
  };
}

function isJsonContentType(value: string): boolean {
  const type = value.split(';', 1)[0]?.trim().toLowerCase() ?? '';

  return (
    type === 'application/json' ||
    type === 'application/json-rpc' ||
    type === 'application/jsonrequest' ||
    type === 'text/json' ||
    type.endsWith('+json')
  );
}

function isRetryable(error: Error): boolean {
  if (error instanceof RpcTimeoutError || error instanceof RpcNetworkError) {
    return true;
  }

  if (error instanceof RpcHttpError) {
    return RETRYABLE_HTTP_STATUSES.has(error.status);
  }

  if (error instanceof RpcRemoteError) {
    return /busy|try again|temporar/i.test(error.message);
  }

  return false;
}

function asError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }

  return new RpcNetworkError('Unknown RPC failure', { cause: error });
}

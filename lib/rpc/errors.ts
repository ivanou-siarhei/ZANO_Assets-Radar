export class RpcError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class RpcProtocolError extends RpcError {}

export class RpcSchemaError extends RpcProtocolError {}

export class RpcHttpError extends RpcError {
  readonly status: number;
  readonly statusText: string;
  readonly contentType: string | null;

  constructor(status: number, statusText: string, contentType: string | null) {
    super(`HTTP ${status}${statusText ? ` ${statusText}` : ''} from RPC source`);
    this.status = status;
    this.statusText = statusText;
    this.contentType = contentType;
  }
}

export class RpcRemoteError extends RpcError {
  readonly code: number | string;
  readonly data: unknown;

  constructor(code: number | string, message: string, data?: unknown) {
    super(`JSON-RPC error ${String(code)}: ${message}`);
    this.code = code;
    this.data = data;
  }
}

export class RpcTimeoutError extends RpcError {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`RPC request timed out after ${timeoutMs} ms`);
    this.timeoutMs = timeoutMs;
  }
}

export class RpcResponseTooLargeError extends RpcError {
  readonly limitBytes: number;

  constructor(limitBytes: number) {
    super(`RPC response exceeded the ${limitBytes}-byte limit`);
    this.limitBytes = limitBytes;
  }
}

export class RpcNetworkError extends RpcError {}

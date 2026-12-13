import { isLosslessNumber, parse, stringify } from 'lossless-json';

import { RpcProtocolError } from './errors.js';

const INTEGER_PATTERN = /^-?\d+$/;

export function parseLosslessJson(text: string): unknown {
  try {
    return parse(text);
  } catch (error) {
    throw new RpcProtocolError('Malformed JSON response', { cause: error });
  }
}

export function stringifyLosslessJson(value: unknown, space: number | string = 2): string {
  let serialized: string | undefined;

  try {
    serialized = stringify(value, null, space);
  } catch (error) {
    throw new RpcProtocolError('Unable to serialize lossless JSON', { cause: error });
  }

  if (serialized === undefined) {
    throw new RpcProtocolError('Unable to serialize lossless JSON');
  }

  return serialized;
}

export function toBigInt(value: unknown, label = 'value'): bigint {
  if (typeof value === 'bigint') {
    return value;
  }

  if (isLosslessNumber(value)) {
    return integerStringToBigInt(value.toString(), label);
  }

  if (typeof value === 'string') {
    return integerStringToBigInt(value, label);
  }

  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new RpcProtocolError(`Expected ${label} to be a safe integer`);
    }

    return BigInt(value);
  }

  throw new RpcProtocolError(`Expected ${label} to be an integer`);
}

export function toSafeInteger(value: unknown, label = 'value'): number {
  const integer = toBigInt(value, label);
  const asNumber = Number(integer);

  if (!Number.isSafeInteger(asNumber) || BigInt(asNumber) !== integer) {
    throw new RpcProtocolError(`Expected ${label} to be a safe integer`);
  }

  return asNumber;
}

function integerStringToBigInt(value: string, label: string): bigint {
  if (!INTEGER_PATTERN.test(value)) {
    throw new RpcProtocolError(`Expected ${label} to be an integer`);
  }

  try {
    return BigInt(value);
  } catch (error) {
    throw new RpcProtocolError(`Expected ${label} to be an integer`, { cause: error });
  }
}

import { compareLosslessNumber, isLosslessNumber } from 'lossless-json';

export type DifferenceKind = 'missing-left' | 'missing-right' | 'type' | 'value';

export type Difference = {
  path: string;
  kind: DifferenceKind;
  left: unknown;
  right: unknown;
};

export type DescriptorComparison = {
  assetId: string | null;
  equal: boolean;
  differences: Difference[];
};

export function diffLossless(left: unknown, right: unknown, path = '$'): Difference[] {
  if (isLosslessNumber(left) || isLosslessNumber(right)) {
    if (isLosslessNumber(left) && isLosslessNumber(right)) {
      return compareLosslessNumber(left, right) === 0 ? [] : [{ path, kind: 'value', left, right }];
    }

    return [{ path, kind: 'type', left, right }];
  }

  if (left === null || right === null) {
    return Object.is(left, right) ? [] : [{ path, kind: 'type', left, right }];
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    return diffArrays(left, right, path);
  }

  if (isRecord(left) && isRecord(right)) {
    return diffObjects(left, right, path);
  }

  if (typeof left !== typeof right) {
    return [{ path, kind: 'type', left, right }];
  }

  return Object.is(left, right) ? [] : [{ path, kind: 'value', left, right }];
}

export function compareDescriptors(listItem: unknown, detail: unknown): DescriptorComparison {
  const assetId = readAssetId(listItem);
  const normalizedListItem = removeMatchingAssetId(listItem, assetId);
  const normalizedDetail = removeMatchingAssetId(detail, assetId);
  const differences = diffLossless(normalizedListItem, normalizedDetail);

  return {
    assetId,
    equal: differences.length === 0,
    differences,
  };
}

function diffArrays(left: unknown, right: unknown, path: string): Difference[] {
  if (!Array.isArray(left) || !Array.isArray(right)) {
    return [{ path, kind: 'type', left, right }];
  }

  const differences: Difference[] = [];
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    const itemPath = `${path}[${index}]`;
    const hasLeft = index < left.length;
    const hasRight = index < right.length;

    if (!hasLeft) {
      differences.push({
        path: itemPath,
        kind: 'missing-left',
        left: undefined,
        right: right[index],
      });
    } else if (!hasRight) {
      differences.push({
        path: itemPath,
        kind: 'missing-right',
        left: left[index],
        right: undefined,
      });
    } else {
      differences.push(...diffLossless(left[index], right[index], itemPath));
    }
  }

  return differences;
}

function diffObjects(
  left: Record<string, unknown>,
  right: Record<string, unknown>,
  path: string,
): Difference[] {
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  const differences: Difference[] = [];

  for (const key of keys) {
    const keyPath = `${path}.${key}`;
    const hasLeft = Object.hasOwn(left, key);
    const hasRight = Object.hasOwn(right, key);

    if (!hasLeft) {
      differences.push({
        path: keyPath,
        kind: 'missing-left',
        left: undefined,
        right: right[key],
      });
    } else if (!hasRight) {
      differences.push({
        path: keyPath,
        kind: 'missing-right',
        left: left[key],
        right: undefined,
      });
    } else {
      differences.push(...diffLossless(left[key], right[key], keyPath));
    }
  }

  return differences;
}

function readAssetId(value: unknown): string | null {
  if (!isRecord(value)) {
    return null;
  }

  const assetId = value.asset_id;

  return typeof assetId === 'string' && assetId.length > 0 ? assetId : null;
}

function removeMatchingAssetId(value: unknown, expectedAssetId: string | null): unknown {
  if (!isRecord(value) || expectedAssetId === null || value.asset_id !== expectedAssetId) {
    return value;
  }

  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'asset_id'));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

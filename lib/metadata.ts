import { parse } from 'lossless-json';

export type ParsedMetadata =
  { kind: 'json'; value: unknown } | { kind: 'text' } | { kind: 'limit' };

/** Metadata is untrusted: retain its raw text and never follow URLs inside it. */
export function parseMetadata(raw: string): ParsedMetadata {
  if (raw.length > 65536) return { kind: 'limit' };
  let value: unknown;
  try {
    value = parse(raw);
  } catch {
    return { kind: 'text' };
  }
  const pending: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let count = 0;
  while (pending.length > 0) {
    const item = pending.pop();
    if (!item) break;
    count += 1;
    if (item.depth > 32 || count > 10000) return { kind: 'limit' };
    if (item.value !== null && typeof item.value === 'object') {
      for (const child of Object.values(item.value)) {
        pending.push({ value: child, depth: item.depth + 1 });
      }
    }
  }
  return { kind: 'json', value };
}

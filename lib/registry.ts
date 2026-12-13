import { z } from 'zod';

export const registryEntrySchema = z.strictObject({
  asset_id: z.string().regex(/^[0-9a-f]{64}$/),
  expected_ticker: z.string(),
  expected_name: z.string(),
  source_url: z.url().refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }),
  checked_at: z.iso.datetime(),
  scope: z.enum(['official_list', 'issuer_claim']),
});

export const registrySchema = z.array(registryEntrySchema).superRefine((entries, context) => {
  const seen = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    const key = `${entry.asset_id}\0${entry.expected_ticker}\0${entry.expected_name}\0${entry.source_url}\0${entry.scope}`;
    if (seen.has(key))
      context.addIssue({ code: 'custom', message: 'Duplicate registry entry', path: [index] });
    seen.add(key);
  }
});

// Empty until an independently trustworthy full-ID source is documented.
export const knownAssetRegistry = registrySchema.parse([]);

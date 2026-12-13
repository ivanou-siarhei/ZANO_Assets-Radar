import { z } from 'zod';

const evidenceSchema = z.strictObject({
  name: z.string().trim().min(1),
  type: z.enum(['issuer_publication', 'exchange_publication']),
  url: z.url().refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }),
});

export const registryEntrySchema = z.strictObject({
  asset_id: z.string().regex(/^[0-9a-f]{64}$/),
  network: z.literal('zano-mainnet'),
  expected_ticker: z.string().trim().min(1),
  expected_name: z.string().trim().min(1),
  expected_decimals: z.number().int().min(0).max(36).optional(),
  primary_evidence: evidenceSchema,
  supplementary_evidence: z.array(evidenceSchema),
  reviewed_at: z.iso.date(),
  review_status: z.enum(['reviewed', 'needs_review']),
  notes: z.string().optional(),
});

export const registrySchema = z.array(registryEntrySchema).superRefine((entries, context) => {
  const seen = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    const key = `${entry.network}\0${entry.asset_id}`;
    if (seen.has(key))
      context.addIssue({ code: 'custom', message: 'Duplicate identity', path: [index] });
    seen.add(key);
  }
});

export const knownAssetRegistry = registrySchema.parse([
  {
    asset_id: '86143388bd056a8f0bab669f78f14873fac8e2dd8d57898cdb725a2d5e2e4f8f',
    network: 'zano-mainnet',
    expected_ticker: 'fUSD',
    expected_name: 'Freedom Dollar',
    expected_decimals: 4,
    primary_evidence: {
      name: 'Freedom Dollar white paper, section 12',
      type: 'issuer_publication',
      url: 'https://www.freedomdollar.com/pdf/%5BEnglish%5DWhite-paper.pdf#page=4',
    },
    supplementary_evidence: [
      {
        name: 'BitMart listing',
        type: 'exchange_publication',
        url: 'https://www.bitmart.com/en-US/support/articles/7923014477723/360001026214/41193658150427',
      },
    ],
    reviewed_at: '2026-12-13',
    review_status: 'reviewed',
  },
]);

export function publishedIdentity(
  asset: { asset_id: string; ticker: string; full_name: string; decimal_point: number },
  network: string,
) {
  const entry = knownAssetRegistry.find(
    (candidate) => candidate.asset_id === asset.asset_id && candidate.network === network,
  );
  if (!entry || entry.review_status !== 'reviewed') return { status: 'undocumented' as const };
  const discrepancies = [
    ...(entry.expected_ticker === asset.ticker ? [] : ['ticker']),
    ...(entry.expected_name === asset.full_name ? [] : ['name']),
    ...(entry.expected_decimals === undefined || entry.expected_decimals === asset.decimal_point
      ? []
      : ['decimals']),
  ];
  return {
    status: discrepancies.length ? ('mismatch' as const) : ('match' as const),
    entry,
    discrepancies,
  };
}

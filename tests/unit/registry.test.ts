import { describe, expect, it } from 'vitest';

import { knownAssetRegistry, publishedIdentity, registrySchema } from '../../lib/registry.js';

const id = '86143388bd056a8f0bab669f78f14873fac8e2dd8d57898cdb725a2d5e2e4f8f';
const asset = { asset_id: id, ticker: 'fUSD', full_name: 'Freedom Dollar', decimal_point: 4 };

describe('published asset identity', () => {
  it('requires the full ID and the correct network', () => {
    expect(publishedIdentity(asset, 'zano-mainnet').status).toBe('match');
    expect(publishedIdentity({ ...asset, asset_id: '0'.repeat(64) }, 'zano-mainnet').status).toBe(
      'undocumented',
    );
    expect(publishedIdentity(asset, 'other').status).toBe('undocumented');
  });
  it('reports observed discrepancies without replacing them', () => {
    const result = publishedIdentity(
      { ...asset, ticker: 'FUSD', decimal_point: 5 },
      'zano-mainnet',
    );
    expect(result.status).toBe('mismatch');
    expect('discrepancies' in result && result.discrepancies).toEqual(['ticker', 'decimals']);
  });
  it('rejects duplicate identities and invalid evidence', () => {
    const entry = knownAssetRegistry[0]!;
    expect(() => registrySchema.parse([entry, entry])).toThrow();
    expect(() => registrySchema.parse([{ ...entry, asset_id: 'invalid' }])).toThrow();
    expect(() =>
      registrySchema.parse([
        { ...entry, primary_evidence: { ...entry.primary_evidence, url: 'http://example.com' } },
      ]),
    ).toThrow();
  });
});

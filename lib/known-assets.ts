export type KnownAsset = {
  key: string;
  ticker: string;
  assetId: string;
};

export const KNOWN_ASSETS: readonly KnownAsset[] = [
  {
    key: 'fusd',
    ticker: 'fUSD',
    assetId: '86143388bd056a8f0bab669f78f14873fac8e2dd8d57898cdb725a2d5e2e4f8f',
  },
  {
    key: 'btcx',
    ticker: 'BTCX',
    assetId: '040a180aca4194a158c17945dd115db42086f6f074c1f77838621a4927fffa91',
  },
  {
    key: 'blaze',
    ticker: 'BLAZE',
    assetId: '000bbf5e428c2220488163ce41e25eaf8d82f77703fd5f058add7d11ed331efc',
  },
];

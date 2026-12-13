export const TRUST_MODES = ['MOCK', 'PREVIEW', 'VERIFIED'] as const;
export type TrustMode = (typeof TRUST_MODES)[number];

/** Stage 2 development cannot emit verified production observations. */
export function assertDevelopmentMode(mode: TrustMode): asserts mode is 'MOCK' | 'PREVIEW' {
  if (mode !== 'MOCK' && mode !== 'PREVIEW')
    throw new Error('Only MOCK and PREVIEW are allowed; VERIFIED requires production acceptance');
}

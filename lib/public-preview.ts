import { z } from 'zod';

import { validateDevelopmentDataset } from './development-history.js';

const bundleSchema = z.strictObject({
  schema_version: z.literal(1),
  trust_mode: z.literal('PREVIEW'),
  dataset: z.unknown(),
  manifest: z.strictObject({
    schema_version: z.literal(1),
    mode: z.literal('PREVIEW'),
    revision: z.string().regex(/^[0-9a-f]{64}$/),
    content_sha256: z.string().regex(/^[0-9a-f]{64}$/),
    revision_seq: z.string(),
    parent_revision: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable(),
  }),
  checkpoint: z
    .strictObject({
      height: z.string().regex(/^(0|[1-9][0-9]*)$/),
      hash: z.string().regex(/^[0-9a-f]{64}$/),
      source_fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .nullable(),
  recovery_required: z.boolean(),
});

/** Local integrity validation only; the bundled checksum does not authenticate its own origin. */
export function validatePublicPreview(input: unknown) {
  const bundle = bundleSchema.parse(input);
  const dataset = validateDevelopmentDataset(bundle.dataset);
  const manifest = bundle.manifest;
  if (
    dataset.content.mode !== 'PREVIEW' ||
    manifest.revision !== dataset.content.revision ||
    manifest.content_sha256 !== dataset.content_sha256 ||
    manifest.revision_seq !== dataset.content.revision_seq ||
    manifest.parent_revision !== dataset.content.parent_revision
  )
    throw new Error('Public preview revision or manifest mismatch');
  return { ...bundle, dataset };
}

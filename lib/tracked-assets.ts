import { z } from 'zod';

const schema = z
  .array(z.string().regex(/^[0-9a-f]{64}$/))
  .max(100)
  .superRefine((ids, context) => {
    if (new Set(ids).size !== ids.length)
      context.addIssue({ code: 'custom', message: 'Duplicate tracked asset IDs' });
  });

export function parseTrackedAssets(value: unknown): string[] {
  return schema.parse(value);
}

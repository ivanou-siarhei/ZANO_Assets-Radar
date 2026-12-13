import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { RateLimitInfo } from '../rpc/client.js';

export type FixtureInput = {
  sequence: number;
  label: string;
  method: string;
  params: unknown;
  rawText: string;
  requestId: number;
  httpStatus: number;
  contentType: string | null;
  rateLimit: RateLimitInfo;
  durationMs: number;
  attempts: number;
};

export type FixtureRecord = Omit<FixtureInput, 'rawText'> & {
  file: string;
  sha256: string;
};

export async function writeFixture(outDir: string, input: FixtureInput): Promise<FixtureRecord> {
  const fileName = `${String(input.sequence).padStart(3, '0')}-${slug(input.label)}.json`;
  const relativeFile = `raw/${fileName}`;
  const directory = join(outDir, 'raw');

  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, fileName), input.rawText, 'utf8');

  const { rawText, ...metadata } = input;

  return {
    ...metadata,
    file: relativeFile,
    sha256: createHash('sha256').update(rawText, 'utf8').digest('hex'),
  };
}

export async function writeSummary(outDir: string, report: unknown): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const file = join(outDir, 'summary.json');
  await writeFile(file, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return file;
}

export async function writeManifest(outDir: string, manifest: unknown): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const file = join(outDir, 'manifest.json');
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return file;
}

function slug(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
}

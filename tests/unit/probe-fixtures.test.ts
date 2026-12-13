import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, expect, test } from 'vitest';

import { writeFixture, writeManifest, writeSummary } from '../../lib/probe/fixtures.js';

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories.map((directory) => rm(directory, { recursive: true, force: true })),
  );
  directories.length = 0;
});

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'zano-radar-'));
  directories.push(directory);
  return directory;
}

test('writes exact response bytes and records their SHA-256', async () => {
  const directory = await temporaryDirectory();
  const rawText = '{"result":{"height":1},"error":null,"id":1}\n';

  const record = await writeFixture(directory, {
    sequence: 1,
    label: 'getinfo',
    method: 'getinfo',
    params: {},
    rawText,
    requestId: 1,
    httpStatus: 200,
    contentType: 'application/json',
    rateLimit: {
      limit: '30',
      remaining: '29',
      reset: null,
      policy: '30;w=60',
      retryAfter: null,
    },
    durationMs: 12,
    attempts: 1,
  });

  expect(record.file).toBe('raw/001-getinfo.json');
  expect(record.sha256).toHaveLength(64);
  expect(await readFile(join(directory, record.file), 'utf8')).toBe(rawText);
});

test('writes a manifest with source and sanitization metadata', async () => {
  const directory = await temporaryDirectory();

  const file = await writeManifest(directory, {
    mode: 'preview',
    source: 'primary',
    sanitization: 'Sensitive-key scan passed.',
    fixtures: [{ file: 'raw/001-getinfo.json', sha256: 'abc' }],
  });

  const contents = JSON.parse(await readFile(file, 'utf8'));

  expect(contents.mode).toBe('preview');
  expect(contents.source).toBe('primary');
  expect(contents.fixtures).toHaveLength(1);
});

test('writes a summary without response bodies', async () => {
  const directory = await temporaryDirectory();

  const file = await writeSummary(directory, {
    mode: 'preview',
    fixtures: [{ file: 'raw/001-getinfo.json', sha256: 'abc' }],
  });

  const contents = await readFile(file, 'utf8');

  expect(JSON.parse(contents)).toEqual({
    mode: 'preview',
    fixtures: [{ file: 'raw/001-getinfo.json', sha256: 'abc' }],
  });
  expect(contents.endsWith('\n')).toBe(true);
});

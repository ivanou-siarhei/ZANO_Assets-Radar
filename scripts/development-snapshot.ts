import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { advanceDevelopmentDataset } from '../lib/development-history.js';
import {
  assertDevelopmentRecoveryClear,
  assertDevelopmentScan,
  readDevelopmentStore,
  writeDevelopmentObservation,
} from '../lib/development-store.js';
import { parseLosslessJson } from '../lib/rpc/lossless.js';
import { normalizeDescriptor } from '../lib/schema.js';

const usage = `Development-only snapshots (MOCK or PREVIEW; never VERIFIED).
Usage: pnpm snapshot:dev --mode MOCK|PREVIEW --input <JSON-array> --at <ISO-UTC> [--write --complete-input]
The input must be a complete array of raw descriptors. Default is dry-run.
PREVIEW is unverified. --complete-input is an operator assertion, not a proof.
Writes are isolated under .development-data/<mode> in the working directory.`;

type Options = { mode: 'MOCK' | 'PREVIEW'; input: string; at: string; write: boolean };
function parseArgs(args: string[]): Options | null {
  if (args.length === 1 && args[0] === '--help') return null;
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--write' || arg === '--complete-input') {
      if (flags.has(arg)) throw new Error(`Duplicate option: ${arg}`);
      flags.add(arg);
    } else if (arg === '--mode' || arg === '--input' || arg === '--at') {
      if (values.has(arg) || !args[i + 1] || args[i + 1]?.startsWith('--'))
        throw new Error(`Missing or duplicate value: ${arg}`);
      values.set(arg, args[i + 1]!);
      i += 1;
    } else throw new Error(`Unknown option: ${String(arg)}`);
  }
  const mode = values.get('--mode');
  const input = values.get('--input');
  const at = values.get('--at');
  if ((mode !== 'MOCK' && mode !== 'PREVIEW') || !input || !at)
    throw new Error('Specify --mode MOCK|PREVIEW, --input and --at');
  if (flags.has('--write') && !flags.has('--complete-input'))
    throw new Error('Writing requires --complete-input; a partial input can corrupt history');
  return { mode, input, at, write: flags.has('--write') };
}

export async function runDevelopmentSnapshot(
  args: string[],
  workingDirectory: string,
): Promise<string> {
  const options = parseArgs(args);
  if (!options) return usage;
  const input = resolve(workingDirectory, options.input);
  const info = await stat(input);
  if (!info.isFile() || info.size > 32 * 1024 * 1024)
    throw new Error('Input must be a file of at most 32 MiB');
  const raw = parseLosslessJson(await readFile(input, 'utf8'));
  if (!Array.isArray(raw)) throw new Error('Input must be a JSON array of raw descriptors');
  const descriptors = raw.map(normalizeDescriptor);
  const root = resolve(workingDirectory, '.development-data');
  let result;
  if (options.write)
    result = await writeDevelopmentObservation(root, options.mode, options.at, descriptors);
  else {
    await assertDevelopmentRecoveryClear(root, options.mode);
    const previous = await readDevelopmentStore(root, options.mode);
    assertDevelopmentScan(previous, descriptors);
    result = advanceDevelopmentDataset(options.mode, options.at, descriptors, previous);
  }
  return JSON.stringify(
    {
      mode: options.mode,
      operation: options.write ? 'local-write' : 'dry-run',
      verified: false,
      asset_count: descriptors.length,
      content_changed: result.content_changed,
      revision: result.dataset.content.revision,
      event_count: result.dataset.content.events.length,
    },
    null,
    2,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    console.log(await runDevelopmentSnapshot(process.argv.slice(2), process.cwd()));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Development snapshot failed');
    process.exitCode = 1;
  }
}

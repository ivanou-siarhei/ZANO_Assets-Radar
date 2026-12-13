import { parseArgs } from 'node:util';

export type ProbeSource = 'primary' | 'secondary';

export type ProbeArgs = {
  help: boolean;
  source: ProbeSource;
  outDir: string;
  counts: number[];
  pageCap: number | null;
  pauseMs: number | null;
  maxTotalMs: number | null;
  writeFixtures: boolean;
};

export const PROBE_HELP = `
Zano Asset Radar — Stage 0A RPC probe (preview only)

Usage:
  pnpm tsx scripts/probe.ts [options]

Options:
  -h, --help              Show this help and exit
      --source <name>     primary or secondary (default: primary)
      --out <dir>         Fixture output directory
      --counts <list>     Comma-separated page sizes (default: 100,500,1000)
      --page-cap <n>      Maximum pages per scan
      --pause-ms <n>      Pause between pages
      --max-total-ms <n>  Maximum total time per scan
      --no-write          Run without writing fixtures

This probe is read-only. A single source is a research preview, not verified
mainnet data. Do not use its output as production data.
`.trim();

export function parseProbeArgs(argv: string[]): ProbeArgs {
  const { values } = parseArgs({
    args: argv,
    options: {
      help: { type: 'boolean', short: 'h', default: false },
      source: { type: 'string' },
      out: { type: 'string' },
      counts: { type: 'string' },
      'page-cap': { type: 'string' },
      'pause-ms': { type: 'string' },
      'max-total-ms': { type: 'string' },
      'no-write': { type: 'boolean', default: false },
    },
    allowPositionals: false,
    strict: true,
  });

  const source = parseSource(values.source);
  const outDir = values.out ?? `fixtures/rpc/stage0-${source}`;

  return {
    help: values.help === true,
    source,
    outDir,
    counts: parseCounts(values.counts ?? '100,500,1000'),
    pageCap: parseOptionalInteger(values['page-cap'], 'page-cap', 1),
    pauseMs: parseOptionalInteger(values['pause-ms'], 'pause-ms', 0),
    maxTotalMs: parseOptionalInteger(values['max-total-ms'], 'max-total-ms', 1),
    writeFixtures: values['no-write'] !== true,
  };
}

function parseSource(value: string | undefined): ProbeSource {
  const source = value ?? 'primary';

  if (source !== 'primary' && source !== 'secondary') {
    throw new Error('source must be primary or secondary');
  }

  return source;
}

function parseCounts(value: string): number[] {
  const parts = value.split(',');

  if (parts.some((part) => part.trim() === '')) {
    throw new Error('counts must be a comma-separated list of positive integers');
  }

  const counts = parts.map((part) => parsePositiveInteger(part.trim(), 'counts'));

  return [...new Set(counts)];
}

function parseOptionalInteger(
  value: string | undefined,
  name: string,
  minimum: number,
): number | null {
  if (value === undefined) {
    return null;
  }

  return parsePositiveInteger(value.trim(), name, minimum);
}

function parsePositiveInteger(value: string, name: string, minimum = 1): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`${name} must be an integer`);
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new Error(`${name} must be an integer >= ${minimum}`);
  }

  return parsed;
}

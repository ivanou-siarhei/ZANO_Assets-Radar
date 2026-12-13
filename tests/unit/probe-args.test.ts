import { describe, expect, test } from 'vitest';

import { parseProbeArgs, PROBE_HELP } from '../../lib/probe/args.js';

describe('probe CLI arguments', () => {
  test('recognises help without requiring configuration', () => {
    expect(parseProbeArgs(['--help']).help).toBe(true);
    expect(PROBE_HELP).toContain('preview');
    expect(PROBE_HELP).toContain('--source');
  });

  test('applies primary-source defaults', () => {
    const args = parseProbeArgs([]);

    expect(args).toEqual({
      help: false,
      source: 'primary',
      outDir: 'fixtures/rpc/stage0-primary',
      counts: [100, 500, 1000],
      pageCap: null,
      pauseMs: null,
      maxTotalMs: null,
      writeFixtures: true,
    });
  });

  test('selects the secondary output directory by default', () => {
    const args = parseProbeArgs(['--source', 'secondary']);

    expect(args.source).toBe('secondary');
    expect(args.outDir).toBe('fixtures/rpc/stage0-secondary');
  });

  test('parses explicit counts and limits', () => {
    const args = parseProbeArgs([
      '--counts',
      '100, 500',
      '--page-cap',
      '7',
      '--pause-ms',
      '0',
      '--max-total-ms',
      '9000',
      '--no-write',
    ]);

    expect(args.counts).toEqual([100, 500]);
    expect(args.pageCap).toBe(7);
    expect(args.pauseMs).toBe(0);
    expect(args.maxTotalMs).toBe(9000);
    expect(args.writeFixtures).toBe(false);
  });

  test('rejects an unknown source', () => {
    expect(() => parseProbeArgs(['--source', 'third-party'])).toThrow(/source/i);
  });

  test('rejects invalid counts', () => {
    expect(() => parseProbeArgs(['--counts', '100,0'])).toThrow(/counts/i);
    expect(() => parseProbeArgs(['--counts', '100,500,1000,'])).toThrow(/counts/i);
  });

  test('rejects invalid limits', () => {
    expect(() => parseProbeArgs(['--page-cap', '0'])).toThrow(/page-cap/i);
    expect(() => parseProbeArgs(['--pause-ms', '-1'])).toThrow(/pause-ms/i);
    expect(() => parseProbeArgs(['--max-total-ms', '1.5'])).toThrow(/max-total-ms/i);
  });
});

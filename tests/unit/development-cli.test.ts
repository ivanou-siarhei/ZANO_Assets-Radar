import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { runDevelopmentSnapshot } from '../../scripts/development-snapshot.js';
import { validateLocalDataset } from '../../scripts/validate-development-dataset.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (!resolve(root).startsWith(`${resolve(tmpdir())}${sep}zano-dev-cli-`))
      throw new Error('Unexpected temporary path');
    await rm(root, { recursive: true, force: true });
  }
});

test('dry-run is read-only, writing requires explicit complete input, and big RPC numbers stay exact', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zano-dev-cli-'));
  roots.push(root);
  const id = 'a'.repeat(64);
  await writeFile(
    join(root, 'input.json'),
    `[{"asset_id":"${id}","ticker":"A","full_name":"Asset","decimal_point":0,"current_supply":9007199254740993,"total_max_supply":18446744073709551615,"hidden_supply":false,"meta_info":"","owner":"key","owner_eth_pub_key":""}]`,
  );
  const args = ['--mode', 'MOCK', '--input', 'input.json', '--at', '2026-01-01T00:00:00.000Z'];
  expect(JSON.parse(await runDevelopmentSnapshot(args, root))).toMatchObject({
    operation: 'dry-run',
    verified: false,
    asset_count: 1,
  });
  await expect(stat(join(root, '.development-data'))).rejects.toThrow();
  await expect(runDevelopmentSnapshot([...args, '--write'], root)).rejects.toThrow(
    /complete-input/,
  );
  const result = JSON.parse(
    await runDevelopmentSnapshot([...args, '--write', '--complete-input'], root),
  ) as { revision: string };
  const content = JSON.parse(
    await readFile(
      join(root, '.development-data', 'MOCK', 'content', `${result.revision}.json`),
      'utf8',
    ),
  ) as { snapshot: { assets: { descriptor: { current_supply: string } }[] } };
  expect(content.snapshot.assets[0]?.descriptor.current_supply).toBe('9007199254740993');
  expect(JSON.parse(await validateLocalDataset(['--mode', 'MOCK'], root))).toMatchObject({
    valid: true,
    verified: false,
    assets: 1,
  });
  await expect(
    runDevelopmentSnapshot(
      ['--mode', 'VERIFIED', '--input', 'input.json', '--at', '2026-01-01T00:00:00.000Z'],
      root,
    ),
  ).rejects.toThrow();
});

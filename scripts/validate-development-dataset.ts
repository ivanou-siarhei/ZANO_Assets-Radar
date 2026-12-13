import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readDevelopmentStore } from '../lib/development-store.js';

export async function validateLocalDataset(
  args: string[],
  workingDirectory: string,
): Promise<string> {
  if (args.length === 1 && args[0] === '--help')
    return 'Usage: pnpm validate:dev --mode MOCK|PREVIEW';
  const mode = args[1];
  if (args.length !== 2 || args[0] !== '--mode' || (mode !== 'MOCK' && mode !== 'PREVIEW'))
    throw new Error('Specify --mode MOCK or PREVIEW');
  const dataset = await readDevelopmentStore(resolve(workingDirectory, '.development-data'), mode);
  if (!dataset) throw new Error('Development dataset does not exist');
  return JSON.stringify(
    {
      mode,
      valid: true,
      verified: false,
      revision: dataset.content.revision,
      assets: dataset.content.snapshot.assets.length,
      events: dataset.content.events.length,
    },
    null,
    2,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    console.log(await validateLocalDataset(process.argv.slice(2), process.cwd()));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Dataset validation failed');
    process.exitCode = 1;
  }
}

import { validateDevelopmentDataset } from './development-history.js';

/** Local development export; complete archives are retained even when the recent window is capped. */
export function exportDevelopmentArchives(input: unknown): {
  mode: 'MOCK' | 'PREVIEW';
  revision: string;
  recent: ReturnType<typeof validateDevelopmentDataset>['content']['events'];
  archiveIndex: { month: string; count: number; earliest: string; latest: string }[];
  archives: Record<string, ReturnType<typeof validateDevelopmentDataset>['content']['events']>;
} {
  const dataset = validateDevelopmentDataset(input);
  const ordered = [...dataset.content.events].sort((a, b) => {
    if (a.observed_at !== b.observed_at) return a.observed_at < b.observed_at ? -1 : 1;
    return a.event_id < b.event_id ? -1 : a.event_id > b.event_id ? 1 : 0;
  });
  const archives: Record<string, typeof ordered> = {};
  for (const event of ordered) {
    const month = event.observed_at.slice(0, 7);
    (archives[month] ??= []).push(event);
  }
  const archiveIndex = Object.keys(archives)
    .sort()
    .map((month) => {
      const events = archives[month]!;
      return {
        month,
        count: events.length,
        earliest: events[0]!.observed_at,
        latest: events.at(-1)!.observed_at,
      };
    });
  return {
    mode: dataset.content.mode,
    revision: dataset.content.revision,
    recent: ordered.slice(-5000).reverse(),
    archiveIndex,
    archives,
  };
}

'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import type { SiteEvent } from '../lib/site-data.js';

export function ActivityBrowser({ events }: { events: SiteEvent[] }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [limit, setLimit] = useState(50);
  const kinds = [...new Set(events.map((event) => event.kind))].sort();
  const found = useMemo(() => {
    const term = query.trim().toLowerCase();
    return [...events]
      .reverse()
      .filter(
        (event) =>
          (kind === 'all' || event.kind === kind) &&
          (!from || event.observed_at.slice(0, 10) >= from) &&
          (!to || event.observed_at.slice(0, 10) <= to) &&
          (!term ||
            [event.asset_id, event.before?.ticker ?? '', event.after?.ticker ?? ''].some((value) =>
              value.toLowerCase().includes(term),
            )),
      );
  }, [events, query, kind, from, to]);
  const visible = found.slice(0, limit);
  const groups = new Map<string, SiteEvent[]>();
  for (const event of visible) {
    const day = event.observed_at.slice(0, 10);
    const dayEvents = groups.get(day) ?? [];
    dayEvents.push(event);
    groups.set(day, dayEvents);
  }
  return (
    <section>
      <div className="filterGrid">
        <label>
          Search ID or ticker
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(50);
            }}
          />
        </label>
        <label>
          Event type
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setLimit(50);
            }}
          >
            <option value="all">All types</option>
            {kinds.map((value) => (
              <option value={value} key={value}>
                {value.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <label>
          From (UTC)
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setLimit(50);
            }}
          />
        </label>
        <label>
          Through (UTC)
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setLimit(50);
            }}
          />
        </label>
      </div>
      <p aria-live="polite">{found.length} observed changes</p>
      {found.length === 0 ? (
        <p>No changes match. The first baseline creates no change events.</p>
      ) : (
        [...groups].map(([day, dayEvents]) => (
          <section key={day}>
            <h2>{day} (UTC)</h2>
            <ol className="eventList">
              {dayEvents.map((event) => (
                <li key={`${event.asset_id}-${event.kind}-${event.observed_at}`}>
                  <strong>{event.kind.replaceAll('_', ' ')}</strong> · {event.observed_at}
                  <br />
                  <Link href={`/asset/${event.asset_id}/`}>
                    <code>{event.asset_id}</code>
                  </Link>
                  {event.delta_atomic !== undefined && (
                    <p>Observed delta: {event.delta_atomic} atomic units</p>
                  )}
                  {event.observation_gap && (
                    <p className="warning">Observation gap before this change.</p>
                  )}
                  {event.format_only && <p>Metadata formatting only.</p>}
                  <details>
                    <summary>Before and after</summary>
                    <p>Untrusted descriptor text; URLs are not loaded.</p>
                    <pre className="metadata">
                      {JSON.stringify({ before: event.before, after: event.after }, null, 2)}
                    </pre>
                  </details>
                </li>
              ))}
            </ol>
          </section>
        ))
      )}
      {limit < found.length && (
        <button type="button" onClick={() => setLimit((value) => value + 50)}>
          Show more
        </button>
      )}
      <p>
        Full retained history is available in the{' '}
        <Link href="/data/catalog.json">catalog JSON</Link>.
      </p>
      <p className="small">
        No corrections are recorded in this build. If a checkpoint or recovery investigation is
        required, the last accepted snapshot remains published and is marked in the site header.
      </p>
    </section>
  );
}

'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';

export function AssetIdLookup({ ids }: { ids: string[] }) {
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  const router = useRouter();
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const id = value.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(id)) {
      setMessage('Enter the complete 64-character hexadecimal asset ID.');
      return;
    }
    if (!ids.includes(id)) {
      setMessage(
        'This ID is not in the published snapshot. A preview operator can track it with the command below and run another collection.',
      );
      return;
    }
    setMessage('');
    router.push(`/asset/${id}/`);
  }
  return (
    <section className="panel">
      <h2>Look up an asset by ID</h2>
      <form onSubmit={submit}>
        <label htmlFor="manual-id">Full asset ID</label>
        <input
          id="manual-id"
          className="manualInput"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit">Find asset</button>
      </form>
      <p role="status">{message}</p>
      <p>
        Preview operators can add an ID for the next read-only collection:{' '}
        <code>pnpm preview:track &lt;full-asset-id&gt;</code>, then{' '}
        <code>pnpm preview:collect</code> and <code>pnpm preview:export</code>. No wallet is needed;
        an ID must be confirmed by the source before it appears. This public page cannot change the
        published snapshot; a new build is required.
      </p>
    </section>
  );
}

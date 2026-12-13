'use client';

import { useState } from 'react';

export function CopyId({ value }: { value: string }) {
  const [message, setMessage] = useState('');
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('Asset ID copied.');
    } catch {
      setMessage('Copy unavailable. Select the full asset ID manually.');
    }
  }
  return (
    <div>
      <button type="button" onClick={copy}>
        Copy asset ID
      </button>
      <span className="small" role="status">
        {' '}
        {message}
      </span>
    </div>
  );
}

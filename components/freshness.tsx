'use client';

import { useEffect, useState } from 'react';

export function Freshness({ lastCheck }: { lastCheck: string | null }) {
  const [age, setAge] = useState<number | null>(null);
  useEffect(() => {
    function update(): void {
      const last = lastCheck === null ? Number.NaN : Date.parse(lastCheck);
      setAge(Number.isFinite(last) && last <= Date.now() ? Date.now() - last : null);
    }
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [lastCheck]);
  if (age === null) return <p className="warning">Freshness unknown</p>;
  if (age > 24 * 60 * 60 * 1000) return <p className="warning">Data are over 24 hours old.</p>;
  if (age > 3 * 60 * 60 * 1000) return <p className="warning">Data are over 3 hours old.</p>;
  return <p className="small">Checked within the last 3 hours.</p>;
}

'use client';

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'zano-asset-radar-theme';
type Theme = 'system' | 'light' | 'dark';

/** System preference by default; an explicit local choice overrides it. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('system');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      // Theme selection still works when browser storage is unavailable.
    }
    if (saved === 'light' || saved === 'dark') setTheme(saved);
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    if (theme === 'system') {
      delete document.documentElement.dataset.theme;
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Keep the current selection for this page.
      }
    } else {
      document.documentElement.dataset.theme = theme;
      try {
        window.localStorage.setItem(STORAGE_KEY, theme);
      } catch {
        // Keep the current selection for this page.
      }
    }
  }, [theme, ready]);
  return (
    <label className="themeControl">
      Theme{' '}
      <select
        aria-label="Color theme"
        value={theme}
        onChange={(event) => setTheme(event.target.value as Theme)}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}

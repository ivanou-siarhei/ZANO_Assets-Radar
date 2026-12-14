import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Freshness } from '../components/freshness.js';
import { ThemeToggle } from '../components/theme-toggle.js';
import { loadBuildSiteData } from '../lib/site-data.js';

import './globals.scss';

export const metadata: Metadata = {
  title: 'Zano Asset Radar',
  description: 'Read-only discovery and monitoring of Zano Confidential Assets.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const data = await loadBuildSiteData();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try { var theme = localStorage.getItem('zano-asset-radar-theme'); if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme; } catch (_) {}`,
          }}
        />
      </head>
      <body>
        <a className="skipLink" href="#main">
          Skip to content
        </a>
        <header className="siteHeader">
          <div className="shell headerInner">
            <Link href="/" className="brand">
              <span aria-hidden="true">◉</span> Zano Asset Radar
            </Link>
            <nav aria-label="Main navigation">
              <Link href="/">Overview</Link>
              <Link href="/assets/">Assets</Link>
              <Link href="/collisions/">Collisions</Link>
              <Link href="/changes/">Activity</Link>
              <Link href="/compare/">Compare</Link>
              <Link href="/methodology/">Methodology</Link>
              <ThemeToggle />
            </nav>
          </div>
        </header>
        <aside className="trustBanner" aria-label="Data trust and status">
          <div className="shell">
            <strong>
              {data.mode === 'PREVIEW'
                ? 'PREVIEW — data comes from one RPC source. Independent verification is unavailable.'
                : 'MOCK — synthetic data. This is not on-chain data.'}
            </strong>
            <div>
              Source: {data.sourceLabel} · Last successful check: {data.lastCheck ?? 'Unknown'}
            </div>
            <div>
              Recovery status at build:{' '}
              {data.recoveryRequired ? 'Investigation required' : 'No recovery marker recorded'}
            </div>
            <Freshness lastCheck={data.lastCheck} />
            {data.recoveryRequired && (
              <p className="warning">Recovery investigation required; last accepted data shown.</p>
            )}
          </div>
        </aside>
        <main id="main" className="shell">
          {children}
        </main>
        <footer className="shell footer">
          Read-only research tool · Asset names and tickers are untrusted labels.
        </footer>
      </body>
    </html>
  );
}

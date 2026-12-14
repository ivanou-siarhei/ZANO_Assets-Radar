<div align="center">

# Zano Asset Radar

### Confidential Asset Intelligence & Identity Discovery

**Explore assets · Track observed supply · Discover collisions · Check published identities**

[![Live demo](https://img.shields.io/badge/Live_demo-Asset_Radar-274CFF?style=for-the-badge)](https://zano-assets-radar.vercel.app/)
[![Data mode](https://img.shields.io/badge/Data_mode-PREVIEW-0C0C3A?style=for-the-badge)](https://zano-assets-radar.vercel.app/methodology/)
[![License](https://img.shields.io/badge/License-MIT-601FFF?style=for-the-badge)](LICENSE)

[Overview](https://zano-assets-radar.vercel.app/) · [Assets](https://zano-assets-radar.vercel.app/assets/) · [Collisions](https://zano-assets-radar.vercel.app/collisions/) · [Activity](https://zano-assets-radar.vercel.app/activity/) · [Compare](https://zano-assets-radar.vercel.app/compare/) · [Methodology](https://zano-assets-radar.vercel.app/methodology/)

</div>

---

## About

Zano Asset Radar is an independent, open-source, read-only research tool for Confidential Assets in the [Zano](https://zano.org/) ecosystem.

Asset names and tickers are not unique identifiers. Different assets may share the same name or symbol, making identification by label alone unreliable. Radar helps users inspect the full Asset ID, examine published identity evidence, compare similar assets and understand changes in observed public descriptors over time.

No wallet connection, account or transaction is required. The project is not affiliated with or endorsed by Zano, and it does not attempt to expose confidential balances or transactions.

## Why it matters

The public PREVIEW snapshot from **December 12, 2026** illustrates the scale of the identification problem:

| Snapshot metric | Observed value |
| --- | ---: |
| Distinct observed asset IDs | 1,005 |
| Assets affected by case-insensitive ticker collisions | 381 (37.9%) |
| Exact ticker collision groups | 48 |
| Case-insensitive ticker collision groups | 54 |
| Normalized-name collision groups | 46 |
| Published identity matches | 1 |

These are historical single-source observations, not live network statistics. Groups can overlap, and a collision is not evidence of fraud. See the [published dashboard](https://zano-assets-radar.vercel.app/) for the snapshot currently served by the application.

## Features

| Feature | What you can do |
| --- | --- |
| Overview | Explore catalog metrics, data freshness and source status. |
| Asset discovery | Search by name, ticker or full Asset ID; use explicit search modes and filters. |
| Asset details | Inspect full identifiers, observed and maximum supply, precision, public metadata, control fields and warning labels. |
| Published identity evidence | Match curated identity records by full Asset ID and inspect the associated evidence links. |
| Collision Explorer | Discover shared tickers, normalized-name similarities and character warnings. |
| Compare | Examine two or three distinct assets side by side. |
| Observed activity | Explore recorded changes and supply observations as history accumulates. |
| Open data | Download versioned catalog and status JSON files for independent analysis. |
| Theme support | Use the interface in light, dark or system theme with Zano-inspired colors. |

### Try it: Freedom Dollar (fUSD)

1. Open [Assets](https://zano-assets-radar.vercel.app/assets/) and select the exact, case-insensitive ticker search mode.
2. Search for `fUSD` and examine the distinct IDs returned.
3. Find the asset with published identity evidence and inspect its source links.
4. Open [Collisions](https://zano-assets-radar.vercel.app/collisions/) to compare assets that use the same ticker.

The purpose is to help users distinguish assets by identifiers and documented evidence, not to label every undocumented asset as suspicious.

## Data, trust and limitations

> [!IMPORTANT]
> The public deployment is in **PREVIEW** mode. Its data comes from one RPC source and has not been independently verified. An identity match is not a guarantee of safety, reserves, liquidity or issuer reliability.

| Mode | Meaning |
| --- | --- |
| `MOCK` | Synthetic development data. |
| `PREVIEW` | Observations from a single RPC source. |
| `VERIFIED` | Reserved for independently corroborated data after the required network, integrity and recovery gates. Not available today. |

PREVIEW is never automatically upgraded to VERIFIED. The catalog is not a complete chain index or a real-time feed. Its observation history starts with the first accepted snapshot, not with asset registration. Supply differences alone do not establish mint or burn transactions; activity between observations can be missed.

The existing automated collection workflow is prepared but not enabled. The site serves the most recently published build; freshness and recovery information should be checked before using its data. Local revision checksums detect accidental content corruption but do not authenticate the RPC source. Automatic rollback and full production reorganization recovery are not implemented. Current name-similarity checks do not provide complete Unicode confusable detection.

Read the [Methodology](https://zano-assets-radar.vercel.app/methodology/) for details.

## Architecture

Radar separates collection, validation and publication from the public interface. The browser does not need to contact a Zano RPC node.

```mermaid
flowchart TD
    A[Zano daemon RPC] --> B[Read-only collector]
    B --> C[Lossless parsing and validation]
    C --> D[Versioned observations and integrity checks]
    D --> E[PREVIEW snapshot]
    E --> F[Next.js static build]
    F --> G[Static hosting / Vercel]
    G --> H[Web interface]
    G --> I[Catalog and status JSON]
```

The collector checks repeated scans and source-bound checkpoint continuity. Incomplete or inconsistent observations are rejected. The static export uses accepted data, keeping ordinary page requests independent of RPC availability.

### Technology stack

- **Frontend:** Next.js, React, TypeScript, SCSS.
- **Data processing:** lossless JSON, Zod, BigInt, SHA-256 revision manifests.
- **Quality checks:** ESLint, TypeScript, Vitest, Playwright, axe-core, Prettier.
- **Delivery:** GitHub Actions for CI; Vercel for static hosting.
- **Runtime for development and builds:** Node.js 24 and pnpm 9.15.0.

## Roadmap

Radar is intended to evolve from a useful asset-discovery catalog into a transparent asset intelligence layer for the Zano ecosystem. The following is a proposed direction, not a promise of release dates or completed functionality.

### Phase 1 — Reliable data and broader identity coverage

- Enable guarded periodic PREVIEW collection and safe publication of accepted snapshots, with a persistent history and failure reporting.
- Expand the curated Asset Identity Registry through documented issuer sources and reviewed community contributions.
- Introduce full Unicode confusable checks to complement the existing ticker and normalized-name warnings.
- Improve visualization of supply and descriptor changes as observations accumulate.
- Add personal asset watchlists and optional notifications for new observations, supply changes and newly detected collisions.

### Phase 2 — Independently corroborated data

- Establish a trusted network identity and agreement between independently operated Zano RPC nodes.
- Develop durable archives, checkpoint-based recovery and auditable correction records.
- Test interrupted publication and chain reorganization recovery end to end.
- Introduce VERIFIED mode only after all of its acceptance requirements have been met.
- Extend historical analysis with explicit coverage periods, data gaps and revision provenance.

### Phase 3 — Ecosystem integrations and research tools

- Publish a documented, versioned data interface and optional TypeScript SDK for wallets, exchanges and other ecosystem applications.
- Investigate safe Zano Companion and wallet integrations for full-ID asset discovery and user-confirmed whitelisting. Radar would not handle private keys or sign transactions.
- Explore issuer-submitted, cryptographically signed identity statements, with transparent review and revocation policies where supported by the protocol.
- Add downloadable research reports, richer historical charts and ecosystem-level asset statistics.
- Explore market and liquidity context from supported Zano ecosystem services, matched by full Asset ID and clearly separated from chain observations.

Future work depends on data availability, infrastructure, protocol capabilities, security review and community feedback. The project will preserve its read-only, privacy-conscious core rather than becoming a wallet or an exchange.

## Quick start

Requirements: **Node.js 24.x**, **pnpm 9.15.0** and Git.

```bash
git clone https://github.com/ivanou-siarhei/ZANO_Assets-Radar.git
cd ZANO_Assets-Radar
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://localhost:3000>. The repository includes a portable PREVIEW snapshot, so exploring the interface does not require an RPC endpoint. A valid local PREVIEW dataset takes precedence when present; otherwise the build falls back to the portable snapshot or an explicitly marked MOCK fixture. Invalid PREVIEW data fails the build.

### Build and verify

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm format:check
pnpm build
pnpm verify:export
pnpm exec playwright install chromium
pnpm test:e2e
```

The static output is written to `out/`. For a subpath deployment, configure `NEXT_PUBLIC_BASE_PATH` before building and `STATIC_TEST_BASE` for browser tests. `pnpm verify:export` checks the exported artifact and rejects an inconsistent or recovery-blocked export.

See [GitHub Actions](https://github.com/ivanou-siarhei/ZANO_Assets-Radar/actions) for actual CI results. Automated accessibility checks do not replace manual review.

### Collecting a local PREVIEW snapshot

For research and development only, configure `ZANO_DAEMON_URL` in the local environment or `.env` using a suitable Zano daemon RPC endpoint. Then:

```bash
pnpm preview:collect
pnpm preview:export
pnpm build
pnpm verify:export
```

Do not treat this procedure as independent verification or use a public development endpoint as a trusted production verifier. Keep local stores and secrets out of the public repository. If a recovery marker or inconsistent state is detected, investigate rather than automatically clearing locks, resetting history or publishing a replacement baseline.

The prepared snapshot workflow requires explicit operator configuration and a protected data branch before scheduled operation. See the [workflow definitions](.github/workflows/) before enabling it.

## Open data

The public deployment exposes static machine-readable exports:

- [Catalog JSON](https://zano-assets-radar.vercel.app/data/catalog.json)
- [Status JSON](https://zano-assets-radar.vercel.app/data/status.json)

Amounts are represented as exact strings in atomic units; timestamps use UTC. Check the revision and trust mode before combining exports or using them in other applications. There is currently no dynamic API, real-time guarantee or service-level agreement.

## Contributing

Community feedback is welcome. You can [open a GitHub issue](https://github.com/ivanou-siarhei/ZANO_Assets-Radar/issues) to report an issue, suggest a feature or propose a documented identity entry.

For asset identity submissions, provide the full Asset ID, the network, primary evidence and any supplementary sources. A ticker or name by itself is insufficient. Please do not include private keys, seed phrases, private balances or sensitive information in issues or pull requests.

## Resources

- [Live demo](https://zano-assets-radar.vercel.app/)
- [Methodology and data limitations](https://zano-assets-radar.vercel.app/methodology/)
- [Changelog](CHANGELOG.md)
- [GitHub Actions](https://github.com/ivanou-siarhei/ZANO_Assets-Radar/actions)
- [Zano documentation](https://docs.zano.org/)

## License

Released under the [MIT License](LICENSE).

---

<div align="center">

**Read the ID, not just the name.**

An independent, privacy-conscious research tool for the Zano ecosystem.

</div>

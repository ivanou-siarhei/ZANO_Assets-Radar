# Zano Asset Radar

The v1.2 brand-identity update applies the official Zano blue, cyan and purple palette through centralized SCSS tokens on the `feat/brand-identity-v1.2` feature branch, pending owner review. It changes presentation only; routes, data, RPC, snapshots and trust modes are unchanged. The v1.1 identity and discovery update adds published identity evidence, explicit search modes and a collision explorer. Published identity matches are based on full IDs in the intended Zano mainnet scope. The PREVIEW source network is not independently verified, and identity matches are not safety or reserve assessments. See `docs/SPEC.md` for the acceptance requirements and `docs/RECOVERY.md` for the inactive refresh plan.

Zano Asset Radar is an open-source, read-only catalog and history tool for Zano Confidential Assets. It is not a wallet, payment service, exchange or safety rating. Requirements and gate status are in [SPEC v3.2](docs/SPEC.md) and [PROJECT](docs/PROJECT.md).

## Trust and current status

- **MOCK**: synthetic data for development.
- **PREVIEW**: real data from one otherwise unverified source; it is not independently verified blockchain history.
- **VERIFIED**: reserved for production after the required independent sources, network identity, chain and dataset checks. It is currently unavailable. PREVIEW is never automatically promoted.

The Stage 2 MVP PREVIEW gate and the Stage 3 static-UI gate have passed locally. The interface includes Overview, a searchable and filterable catalog, 1,005 static asset detail pages, Activity/Changes, a 2–3 asset comparison, Methodology, derived descriptor labels and catalog/status JSON exports. The site does not call RPC; it is built from the validated snapshot.

Root and project-subpath static exports have been tested with eight Chromium E2E tests, including same-origin request observation and automated WCAG A/AA checks on six routes. Automated checks do not replace a manual accessibility review. The Stage 4 offline publication-preparation scope is verified locally: `pnpm verify:export` performs a read-only, fail-closed check of the build, an offline CI workflow exists with pinned actions and read-only permissions, and the Pages artifact deploy job remains disabled (`if: false`). A guarded `snapshot.yml` draft also exists, but it is inert unless the owner configures `ZANO_DAEMON_URL`, `ENABLE_PREVIEW_SNAPSHOT=true` and a protected `preview-data` branch; it commits only content changes to that branch, does not deploy, and has not run. No scheduled collection, GitHub Actions run, public deployment or GitHub artifact measurement exists. A second independent node, trusted genesis, production archives and tested recovery remain missing, so the Stage 4 mainnet/publication gate and VERIFIED production are blocked. See the [THREAT_MODEL](docs/THREAT_MODEL.md).

## Local development

Use Node.js 24 and pnpm 9.15.0, then run `pnpm install --frozen-lockfile`. Available checks are `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format:check`, `pnpm build`, `pnpm test:e2e` and `pnpm verify:export` after a build.

The following command performs a **dry run** using a complete, explicitly synthetic descriptor array:

```sh
pnpm snapshot:dev --mode MOCK --input fixtures/synthetic/development-assets.json --at 2026-01-01T00:00:00.000Z
```

Add `--write --complete-input` to save a local development observation. The flag is the operator's assertion that the array is complete; it does not verify the input or its source. Use a strictly later UTC timestamp for each subsequent observation. Local files are stored under the ignored `.development-data/MOCK/` or `.development-data/PREVIEW/` directory. They are never promoted to VERIFIED.

```sh
pnpm validate:dev --mode MOCK
```

For a live single-source PREVIEW, configure `ZANO_DAEMON_URL` in the environment or `.env`, then run `pnpm preview:collect`. It performs two complete scans at a stable tip, refuses omissions of previously observed IDs, checks its prior source-bound checkpoint and writes only to the local PREVIEW store. The public development-node URL and its limitations are documented in [FINDINGS](docs/FINDINGS.md); do not use it as a production verifier. Failure leaves the previous accepted content in place. Two scans from one source do not prove independent correctness or completeness.

Automatic Zano Companion whitelist integration is not enabled. To add an asset manually, copy its full ID, open the Zano Desktop Wallet Assets tab, choose the options menu and Whitelist Asset, paste the ID and choose Add Token. Verify the full ID first. The isolated [Companion probe](tools/companion-probe/README.md) is research only and does not change this application behavior.

Run `pnpm dev` for the local interface, or `pnpm build` to generate the static site in `out/`. At build time the interface uses the validated local PREVIEW dataset if present, otherwise the portable `data/preview-snapshot.json`, and otherwise an explicitly marked synthetic MOCK fixture. Corrupt PREVIEW data stops the build. For a project-subpath build, set `NEXT_PUBLIC_BASE_PATH` to an absolute path such as `/zano-radar` before building. Next telemetry is disabled by the project's command wrapper.

After a build, run `pnpm verify:export`. It fails closed and writes nothing if routes, asset detail pages, catalog/status fields, IDs, amount strings, labels, recovery state or the PREVIEW snapshot are inconsistent. It also rejects an otherwise coherent export while `recovery_required` is `true`. Use `--dir` for another export, `--snapshot` for another snapshot, or `--no-snapshot` only for a MOCK check. CI runs the same checks without secrets or live RPC; the Pages workflow also verifies before uploading an artifact. Publication and rollback steps are in [RECOVERY](docs/RECOVERY.md).

The prepared `.github/workflows/snapshot.yml` is a guarded draft: scheduled runs require the repository variable `ENABLE_PREVIEW_SNAPSHOT=true`, and every live run requires the `ZANO_DAEMON_URL` secret. It restores and validates the local PREVIEW store from the dedicated `preview-data` branch, refuses a missing store unless a manually dispatched run sets `bootstrap=true`, then collects, exports, builds, verifies and uploads only a small PREVIEW artifact. It commits the store back to that branch only when content changes; it never force-pushes, deploys or promotes data. The branch, branch protection, write policy and growth budget are not configured, and no live or scheduled run has been executed.

Install the Playwright Chromium browser once with `pnpm exec playwright install chromium`, then run `pnpm test:e2e`. The test server serves `out/` on `127.0.0.1:3219`; for a subpath build set `STATIC_TEST_BASE=/zano-radar` and optionally `STATIC_TEST_PORT`. Keep `NO_PROXY=127.0.0.1,localhost` when a local proxy is configured.

The local store rejects damaged content, a conflicting lock, a missing status pointer with remaining files, a disappearance of more than half of previously observed assets, and content larger than 64 MiB. It never truncates history to meet that limit. A failed operation requires investigation; do not delete the lock or reset a dataset automatically. A crash may leave staged files or a stale lock, and power-loss durability has not been established. See the [recovery notes](docs/RECOVERY.md). These development safeguards do not replace the required production verification or recovery procedure.

## Documentation and license

- Local PREVIEW screenshots: [Overview](docs/screenshots/overview-preview.png) and [Assets](docs/screenshots/assets-preview.png). They show a historical local snapshot, not a live demo.
- [Release preparation](docs/RELEASE_DRAFT.md), [changelog](CHANGELOG.md), [catalog research draft](docs/CATALOG_RESEARCH.md), [video script](docs/VIDEO_SCRIPT.md), [silent video draft](docs/media/preview-demo-draft.webm) and [Stage 6 progress report](docs/STAGE6_REPORT.md).
- [SPEC](docs/SPEC.md), [PROJECT](docs/PROJECT.md), [DECISIONS](docs/DECISIONS.md), [KNOWLEDGE](docs/KNOWLEDGE.md), [FINDINGS](docs/FINDINGS.md)
- [Stage 3 report](docs/STAGE3_REPORT.md), [Stage 4 report](docs/STAGE4_REPORT.md), [Threat model](docs/THREAT_MODEL.md), [Recovery runbook](docs/RECOVERY.md)
- [Roadmap](docs/ROADMAP.md), [Deferred work](docs/BACKLOG.md)

License: [MIT](LICENSE).

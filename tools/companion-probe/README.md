# Isolated Companion probe

This is a **local research tool**, not part of the production site. It uses `zano_web3` 10.3.0 only inside this separate package. No automatic integration or whitelist button is enabled in Asset Radar until a real test is complete and reviewed.

The published SDK calls `ADD_WHITELIST_ASSET`; Companion 1.3.5 source and the locally installed 1.3.5 bundle contain `ASSETS_WHITELIST_ADD` instead. That is a source-level discrepancy, not proof of what an actual request will do. The probe offers separate, explicitly initiated tests; it never silently switches methods.

## Start locally

Use Node 24 and pnpm 9.15.0:

```sh
pnpm --dir tools/companion-probe install --frozen-lockfile
pnpm --dir tools/companion-probe build
pnpm --dir tools/companion-probe start
```

Open `http://localhost:3769/` in the Chrome profile where Zano Companion is enabled. The server binds to loopback, serves only its three known files, and does not receive or store the ID, provider responses, wallet data or secrets. Stop it with Ctrl+C. This is not a public deployment.

## Real test

1. Use a test wallet and choose an existing test asset's full 64-character ID. Never enter an address, password, seed, private key or Companion connection secret on this page or in a chat.
2. Select **Check extension availability**. Then, only if you agree, select **Request general permission**. Companion may ask for approval. `general` can authorize basic wallet information; the probe does not request or display an address, balance or transaction history.
3. Enter the same asset ID twice, check the acknowledgement, and select **Test SDK method**. Verify the full ID in both the page confirmation and any Companion confirmation. You can reject or close the prompt.
4. If SDK testing did not succeed and you personally confirm that the asset was not added, the separate **Test extension-native method** button can investigate the source-level discrepancy. It is another explicit request with its own confirmation; it must not be used as an automatic fallback.
5. Inspect the wallet's local whitelist yourself. Select the confirmation checkbox only if you actually verified the result. Prepare the sanitized report, review it and share only that report if you choose. It contains categories and version but no ID, address, balance, raw provider response or secrets.

The isolated browser test `pnpm --dir tools/companion-probe test:mock` uses a fake provider in a fresh Playwright browser. It validates page behavior but **does not** test a real Companion or prove whitelist integration. It requires the root project's Playwright browser installation.

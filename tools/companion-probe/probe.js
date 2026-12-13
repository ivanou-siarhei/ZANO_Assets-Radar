/* global document, window */
import { ZanoWallet } from 'zano_web3/web';

const wallet = new ZanoWallet();
const ids = ['detect', 'permission', 'sdk', 'native', 'report'];
const controls = ids.map((id) => document.getElementById(id));
const status = document.getElementById('status');
const outcomes = {
  provider: 'not_tested',
  permission: 'not_tested',
  sdk: 'not_tested',
  native: 'not_tested',
};
let busy = false;

function category(value) {
  const text = typeof value === 'string' ? value : value instanceof Error ? value.message : '';
  if (/reject|denied|deny|cancel/i.test(text)) return 'rejected_or_denied';
  if (/timeout/i.test(text)) return 'timeout';
  if (/unknown method|unsupported/i.test(text)) return 'unsupported_method';
  if (/not available|not installed/i.test(text)) return 'unavailable';
  return 'error_or_unrecognized';
}
function show(message) {
  status.textContent = message;
}
function setBusy(value) {
  busy = value;
  controls.forEach((element) => {
    element.disabled = value;
  });
}
function selectedId() {
  const first = document.getElementById('asset').value.trim().toLowerCase();
  const second = document.getElementById('confirm-id').value.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(first) || first !== second || !document.getElementById('ack').checked)
    throw new Error('Enter the same complete 64-character ID twice and confirm the checkbox.');
  return first;
}
async function run(action) {
  if (busy) return;
  setBusy(true);
  try {
    await action();
  } catch {
    show('Request failed or was not recognized. No raw response was stored.');
  } finally {
    setBusy(false);
  }
}
document.getElementById('detect').addEventListener('click', () => {
  outcomes.provider = typeof window.zano?.request === 'function' ? 'available' : 'unavailable';
  show(
    outcomes.provider === 'available'
      ? 'Provider detected in this tab.'
      : 'Provider not detected in this tab.',
  );
});
document.getElementById('permission').addEventListener('click', () =>
  run(async () => {
    try {
      const result = await wallet.requestPermissions([{ type: 'general' }], { timeoutMs: 120000 });
      outcomes.permission = result.success ? 'granted' : category(result.error);
    } catch (error) {
      outcomes.permission = category(error);
    }
    show(`Permission outcome: ${outcomes.permission}.`);
  }),
);
async function requestAsset(method) {
  let id;
  try {
    id = selectedId();
  } catch {
    show('Enter the same complete 64-character ID twice and confirm the checkbox.');
    return;
  }
  if (outcomes.permission !== 'granted') {
    show('Request and grant general permission first.');
    return;
  }
  if (
    !window.confirm(
      `Request adding this exact asset ID to the active wallet whitelist?\n\n${id}\n\nOnly continue with a test wallet.`,
    )
  )
    return;
  if (method === 'native' && outcomes.sdk === 'reported_success') {
    show('SDK already reported success. Check the wallet before any further request.');
    return;
  }
  try {
    if (method === 'sdk') {
      const result = await wallet.addWhitelistAsset(id, { timeoutMs: 120000 });
      outcomes.sdk = result.success ? 'reported_success' : category(result.error);
    } else {
      const result = await window.zano.request('ASSETS_WHITELIST_ADD', { asset_id: id }, 120000);
      outcomes.native =
        result?.data?.result?.status === 'OK' ? 'reported_success' : category(result?.error);
    }
  } catch (error) {
    outcomes[method] = category(error);
  }
  show(
    `${method === 'sdk' ? 'SDK' : 'Extension-native'} outcome: ${outcomes[method]}. Verify the wallet interface yourself.`,
  );
}
document.getElementById('sdk').addEventListener('click', () => run(() => requestAsset('sdk')));
document
  .getElementById('native')
  .addEventListener('click', () => run(() => requestAsset('native')));
document.getElementById('report').addEventListener('click', () => {
  const enteredVersion = document.getElementById('extension-version').value.trim();
  const version = /^\d{1,3}(?:\.\d{1,3}){1,3}$/.test(enteredVersion)
    ? enteredVersion
    : 'not_provided';
  const report = {
    schema_version: 1,
    mode: 'local_companion_probe',
    sdk_version: '10.3.0',
    companion_version_user_reported: version,
    ...outcomes,
    wallet_confirmed_by_user: document.getElementById('confirmed').checked,
    observed_at: new Date().toISOString(),
  };
  document.getElementById('output').textContent = JSON.stringify(report, null, 2);
});

/* global window */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '@playwright/test';

const server = spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))], {
  stdio: 'pipe',
});
let browser;
try {
  await Promise.race([
    new Promise((resolve, reject) => {
      server.stdout.once('data', resolve);
      server.once('error', reject);
      server.once('exit', (code) => reject(new Error(`Probe server exited: ${code}`)));
    }),
    delay(10000, undefined, { ref: false }).then(() => {
      throw new Error('Probe server did not start');
    }),
  ]);
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {}),
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  const external = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:3769/')) external.push(request.url());
  });
  await page.addInitScript(() => {
    window.__mockCalls = [];
    window.zano = {
      request: async (method, params) => {
        window.__mockCalls.push({ method, params });
        if (method === 'REQUEST_ACCESS') return { success: true };
        if (method === 'ADD_WHITELIST_ASSET') return { error: 'Unknown method' };
        if (method === 'ASSETS_WHITELIST_ADD') return { data: { result: { status: 'OK' } } };
        throw new Error('Unexpected mocked method');
      },
    };
  });
  await page.goto('http://127.0.0.1:3769/');
  await page.locator('#detect').click();
  await page.locator('#sdk').click();
  assert.equal((await page.evaluate(() => window.__mockCalls)).length, 0);
  await page.locator('#permission').click();
  const id = 'a'.repeat(64);
  await page.locator('#asset').fill(id);
  await page.locator('#confirm-id').fill(id);
  await page.locator('#ack').check();
  page.on('dialog', (dialog) => dialog.accept());
  await page.locator('#sdk').click();
  assert.match(await page.locator('#status').innerText(), /unsupported_method/);
  await page.locator('#native').click();
  assert.match(await page.locator('#status').innerText(), /reported_success/);
  await page.locator('#report').click();
  const output = await page.locator('#output').innerText();
  const report = JSON.parse(output);
  assert.equal(report.mode, 'local_companion_probe');
  assert.equal(report.sdk, 'unsupported_method');
  assert.equal(report.native, 'reported_success');
  assert.equal(output.includes(id), false);
  const calls = await page.evaluate(() => window.__mockCalls);
  assert.deepEqual(
    calls.map((call) => call.method),
    ['REQUEST_ACCESS', 'ADD_WHITELIST_ASSET', 'ASSETS_WHITELIST_ADD'],
  );
  assert.deepEqual(calls[0].params, { permissions: [{ type: 'general' }] });
  assert.deepEqual(external, []);
  await context.close();
  process.stdout.write(
    'PASS: isolated mock provider only; no real extension or wallet was used.\n',
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}

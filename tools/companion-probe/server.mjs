import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const files = {
  '/': ['public/index.html', 'text/html; charset=utf-8'],
  '/probe.css': ['public/probe.css', 'text/css; charset=utf-8'],
  '/bundle.js': ['public/bundle.js', 'text/javascript; charset=utf-8'],
};
const port = 3769;
createServer(async (req, res) => {
  const host = req.headers.host?.toLowerCase();
  if (host !== `localhost:${port}` && host !== `127.0.0.1:${port}`) {
    res.writeHead(403).end();
    return;
  }
  const item = files[req.url ?? ''];
  if (req.method !== 'GET' || !item) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(fileURLToPath(new URL(item[0], import.meta.url)));
    res
      .writeHead(200, {
        'content-type': item[1],
        'cache-control': 'no-store',
        'content-security-policy':
          "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
      })
      .end(body);
  } catch {
    res.writeHead(404).end('Build the probe first.');
  }
}).listen(port, '127.0.0.1', () =>
  process.stdout.write(`Local probe: http://localhost:${port}/\n`),
);

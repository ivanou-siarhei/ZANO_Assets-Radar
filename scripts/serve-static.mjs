import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';

const root = resolve('out');
const port = Number(process.env.STATIC_TEST_PORT ?? '3219');
const base = process.env.STATIC_TEST_BASE ?? '';
if (
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535 ||
  (base && !/^\/[A-Za-z0-9._~-]+$/.test(base))
)
  throw new Error('Invalid local test-server configuration');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    if (base) {
      if (path !== base && !path.startsWith(`${base}/`)) {
        res.writeHead(404).end();
        return;
      }
      path = path.slice(base.length) || '/';
    }
    let file = resolve(root, `.${path}`);
    if (file !== root && !file.startsWith(`${root}${sep}`)) {
      res.writeHead(403).end();
      return;
    }
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
    const body = await readFile(file);
    res
      .writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
      .end(body);
  } catch {
    try {
      const page = await readFile(resolve(root, '404.html'));
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }).end(page);
    } catch {
      res.writeHead(404).end('Not found');
    }
  }
}).listen(port, '127.0.0.1', () =>
  process.stdout.write(`Local static test server: http://127.0.0.1:${port}${base}/\n`),
);

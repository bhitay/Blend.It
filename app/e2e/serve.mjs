// Serves dist/ the way Vercel does: the rewrites and the headers from vercel.json (so the
// Content-Security-Policy is tested too). Static files only; /api is mocked by the tests.
//
//   node e2e/serve.mjs [port]      (after `npm run build:web`)

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const root = new URL('../dist/', import.meta.url).pathname;
const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const port = Number(process.argv[2] ?? 8081);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

/** Vercel's path patterns as used in vercel.json: "(...)" groups are regular expressions. */
const matches = (source, path) => new RegExp(`^${source}$`).test(path);

function headersFor(path) {
  const out = {};
  for (const rule of config.headers ?? []) if (matches(rule.source, path)) for (const h of rule.headers) out[h.key] = h.value;
  return out;
}

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = normalize(join(root, path));
  if (!file.startsWith(root)) return res.writeHead(400).end();
  if (!existsSync(file) || statSync(file).isDirectory()) {
    const rewrite = (config.rewrites ?? []).find((r) => matches(r.source, path));
    file = rewrite ? join(root, rewrite.destination) : file;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404, headersFor(path)).end('not found');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...headersFor(path) });
  res.end(readFileSync(file));
}).listen(port, () => console.log(`serving dist on http://localhost:${port}`));

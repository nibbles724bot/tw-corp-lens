// 本機預覽：npm start
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const root = join(import.meta.dirname, '../site');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const port = process.env.PORT ?? 8080;
createServer(async (q, r) => {
  try {
    const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
    const f = join(root, p.endsWith('/') ? p + 'index.html' : p);
    const b = await readFile(f);
    r.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(b);
  } catch { r.writeHead(404).end('not found'); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));

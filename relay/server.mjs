// 在有固定 IP 的主機上執行：node relay/server.mjs（只聽本機，外面由 HTTPS 代理轉進來）
import { createServer } from 'node:http';
import { makeHandler } from './handler.mjs';

const handle = makeHandler(), port = +(process.env.PORT || 8787);
createServer(async (q, s) => {
  try {
    const r = await handle(new Request(new URL(q.url, 'http://localhost'), { method: q.method, headers: { origin: q.headers.origin ?? '' } }));
    s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(await r.text());
  } catch { s.writeHead(400); s.end(); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));

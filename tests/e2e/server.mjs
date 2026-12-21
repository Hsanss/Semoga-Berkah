// Server lokal untuk uji browser: public/ + Worker asli + D1 tiruan (node:sqlite)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../src/worker.js';
import { buatD1 } from '../d1shim.js';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const port = Number(process.argv[2] || 8899);
const TIPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const env = {
  DB: buatD1(),
  ASSETS: { fetch: async (req) => {
    let p = decodeURIComponent(new URL(req.url).pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, path.normalize(p));
    if (!f.startsWith(root)) return new Response('no', { status: 404 });
    try { const b = await readFile(f); return new Response(req.method === 'HEAD' ? null : b, { headers: { 'Content-Type': TIPE[path.extname(f)] || 'application/octet-stream', Date: new Date().toUTCString() } }); }
    catch { return new Response('Not found', { status: 404 }); }
  } },
};
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const h = new Headers(); for (const [k, v] of Object.entries(req.headers)) h.set(k, Array.isArray(v) ? v.join(', ') : v);
  h.set('CF-Connecting-IP', req.socket.remoteAddress || '127.0.0.1');
  const r = await worker.fetch(new Request('http://localhost:' + port + req.url, { method: req.method, headers: h, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), env);
  const out = {}; r.headers.forEach((v, k) => { out[k] = v; });
  // cookie Secure/Partitioned tidak berlaku di http://localhost → longgarkan untuk uji lokal
  if (out['set-cookie']) out['set-cookie'] = out['set-cookie'].replace(/; Secure; SameSite=None; Partitioned/, '; SameSite=Lax');
  res.writeHead(r.status, out); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log('siap http://localhost:' + port));

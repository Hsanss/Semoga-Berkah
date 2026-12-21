import worker from '../src/worker.js';
import { buatD1 } from './d1shim.js';

export function buatServer() {
  const DB = buatD1();
  const env = { DB, ASSETS: { fetch: async () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }) } };
  return { env, DB };
}

export class Klien {
  constructor(env, ip = '1.1.1.1') { this.env = env; this.ip = ip; this.cookie = ''; }
  async req(method, path, body, headers = {}) {
    const h = { 'CF-Connecting-IP': this.ip, ...headers };
    if (this.cookie) h.Cookie = this.cookie;
    if (method !== 'GET') { h['X-SB-Request'] = '1'; h.Origin = 'https://app.test'; }
    if (body !== undefined) h['Content-Type'] = 'application/json';
    const res = await worker.fetch(new Request('https://app.test' + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), this.env);
    const sc = res.headers.get('Set-Cookie');
    if (sc) { const m = /sb_sess=([^;]*)/.exec(sc); if (m) this.cookie = m[1] ? 'sb_sess=' + m[1] : ''; if (/Max-Age=0/.test(sc)) this.cookie = ''; }
    let json = null; try { json = await res.clone().json(); } catch {}
    return { status: res.status, json, res };
  }
  get(p) { return this.req('GET', p); }
  post(p, b) { return this.req('POST', p, b ?? {}); }
  patch(p, b) { return this.req('PATCH', p, b); }
  del(p) { return this.req('DELETE', p); }
}

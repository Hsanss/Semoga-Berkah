import test from 'node:test';
import assert from 'node:assert/strict';
import { buatServer, Klien } from './harness.js';
import worker, { cleanText, sanitizeDeep } from '../src/worker.js';

async function siapkan() {
  const { env, DB } = buatServer();
  const owner = new Klien(env, '10.0.0.1');
  let r = await owner.post('/api/setup', { nama: 'Pak Haji', username: 'owner@contoh.id', password: 'rahasia-123' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { env, DB, owner };
}
async function buatAkun(owner, env, username, role, ip) {
  const r = await owner.post('/api/users', { username, nama: username, password: 'password-' + username, role });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const k = new Klien(env, ip);
  const l = await k.post('/api/login', { username, password: 'password-' + username });
  assert.equal(l.status, 200);
  return k;
}
const trx = (uid, extra = {}) => ({ coll: 'semuaTransaksiPOS', uid, base: 0, data: { id: uid, total: 1000, ...extra } });

test('setup pertama kali hanya sekali & status', async () => {
  const { env } = buatServer();
  const k = new Klien(env);
  let r = await k.get('/api/status');
  assert.equal(r.json.setupNeeded, true);
  r = await k.post('/api/setup', { nama: 'A', username: 'a', password: 'pendek' });
  assert.equal(r.status, 400);
  r = await k.post('/api/setup', { nama: 'A', username: 'Bad Name', password: 'panjang-banget-1' });
  assert.equal(r.status, 400);
  r = await k.post('/api/setup', { nama: 'A', username: 'a_user@contoh.id', password: 'panjang-banget-1' });
  assert.equal(r.status, 200);
  r = await new Klien(env, '9.9.9.9').post('/api/setup', { nama: 'B', username: 'bbb@contoh.id', password: 'panjang-banget-2' });
  assert.equal(r.status, 409);
  r = await k.get('/api/status');
  assert.equal(r.json.setupNeeded, false);
  assert.equal(r.json.user.role, 'Owner');
});

test('password tidak disimpan polos & tidak bocor lewat API', async () => {
  const { DB, owner } = await siapkan();
  const row = await DB.prepare('SELECT * FROM users').first();
  assert.notEqual(row.pw_hash, 'rahasia-123');
  assert.ok(row.pw_hash.length > 30);
  assert.equal(row.pw_iter, 100000);
  const r = await owner.get('/api/users');
  assert.ok(!JSON.stringify(r.json).includes('pw_'));
  assert.ok(!JSON.stringify(r.json).includes('rahasia'));
});

test('login: salah 401, benar 200 + cookie HttpOnly, rate limit 429', async () => {
  const { env } = await siapkan();
  const k = new Klien(env, '5.5.5.5');
  let r = await k.post('/api/login', { username: 'owner@contoh.id', password: 'salah-salah' });
  assert.equal(r.status, 401);
  r = await k.post('/api/login', { username: 'tidakada@contoh.id', password: 'salah-salah' });
  assert.equal(r.status, 401);
  assert.equal(r.json.error, 'Username atau password salah.');  // tidak membocorkan apakah user ada
  r = await k.post('/api/login', { username: 'owner@contoh.id', password: 'rahasia-123' });
  assert.equal(r.status, 200);
  const sc = r.res.headers.get('Set-Cookie');
  assert.match(sc, /HttpOnly/); assert.match(sc, /Secure/); assert.match(sc, /SameSite=None/); assert.match(sc, /Partitioned/);
  const x = new Klien(env, '6.6.6.6');
  let kode = 0;
  for (let i = 0; i < 9; i++) kode = (await x.post('/api/login', { username: 'owner@contoh.id', password: 'salah-' + i })).status;
  assert.equal(kode, 429);
  // setelah terkunci, password benar pun ditolak sementara
  assert.equal((await x.post('/api/login', { username: 'owner@contoh.id', password: 'rahasia-123' })).status, 429);
});

test('CSRF: POST tanpa header khusus / Origin asing ditolak', async () => {
  const { env, owner } = await siapkan();
  const raw = await import('../src/worker.js');
  let res = await raw.default.fetch(new Request('https://app.test/api/sync', { method: 'POST', headers: { Cookie: owner.cookie, 'Content-Type': 'application/json' }, body: '{"ops":[]}' }), env);
  assert.equal(res.status, 403);
  res = await raw.default.fetch(new Request('https://app.test/api/sync', { method: 'POST', headers: { Cookie: owner.cookie, 'Content-Type': 'application/json', 'X-SB-Request': '1', Origin: 'https://evil.example' }, body: '{"ops":[]}' }), env);
  assert.equal(res.status, 403);
});

test('tanpa login: sync & users ditolak 401', async () => {
  const { env } = await siapkan();
  const k = new Klien(env, '7.7.7.7');
  assert.equal((await k.get('/api/sync?since=0')).status, 401);
  assert.equal((await k.post('/api/sync', { ops: [] })).status, 401);
  assert.equal((await k.get('/api/users')).status, 401);
});

test('sync: push, pull, versi bertambah', async () => {
  const { owner } = await siapkan();
  let r = await owner.post('/api/sync', { ops: [trx('A1'), { coll: '_kv', uid: 'posCounter', base: 0, data: { v: 2 } }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  r = await owner.get('/api/sync?since=0');
  assert.equal(r.json.items.length, 2);
  const it = r.json.items.find(x => x.uid === 'A1');
  assert.equal(it.ver, 1); assert.equal(it.data.total, 1000);
  r = await owner.post('/api/sync', { ops: [{ coll: 'semuaTransaksiPOS', uid: 'A1', base: 1, data: { id: 'A1', total: 2000 } }] });
  assert.equal(r.status, 200);
  r = await owner.get('/api/sync?since=' + it.seq);
  assert.equal(r.json.items.length, 1);
  assert.equal(r.json.items[0].ver, 2);
});

test('sync: konflik versi → 409 dan SELURUH batch dibatalkan (atomik)', async () => {
  const { owner } = await siapkan();
  await owner.post('/api/sync', { ops: [trx('B1')] });
  // klien lain masih menganggap versi 0
  const r = await owner.post('/api/sync', { ops: [trx('B2'), trx('B1', { total: 5 })] });
  assert.equal(r.status, 409);
  assert.equal(r.json.conflict, true);
  assert.equal(r.json.conflicts.length, 1);
  assert.equal(r.json.conflicts[0].uid, 'B1');
  const all = await owner.get('/api/sync?since=0');
  assert.ok(!all.json.items.some(x => x.uid === 'B2'), 'B2 tidak boleh tersimpan sebagian');
});

test('sync: hapus (tombstone) dan pull menyampaikannya', async () => {
  const { owner } = await siapkan();
  await owner.post('/api/sync', { ops: [trx('C1')] });
  const r = await owner.post('/api/sync', { ops: [{ coll: 'semuaTransaksiPOS', uid: 'C1', base: 1, del: true }] });
  assert.equal(r.status, 200);
  const p = await owner.get('/api/sync?since=0');
  const it = p.json.items.find(x => x.uid === 'C1');
  assert.equal(it.deleted, true); assert.equal(it.data, null);
});

test('izin per role dibaca server (Kasir tidak boleh tulis harga/masterbarang, boleh POS)', async () => {
  const { env, owner } = await siapkan();
  const kasir = await buatAkun(owner, env, 'kasir1@contoh.id', 'Kasir', '20.0.0.1');
  let r = await kasir.post('/api/sync', { ops: [trx('K1')] });
  assert.equal(r.status, 200);
  r = await kasir.post('/api/sync', { ops: [{ coll: '_kv', uid: 'HARGA', base: 0, data: { v: { x: 1 } } }] });
  assert.equal(r.status, 403);
  r = await kasir.post('/api/sync', { ops: [{ coll: 'masterSupplier', uid: 'S1', base: 0, data: { id: 'S1' } }] });
  assert.equal(r.status, 403);
  r = await kasir.post('/api/sync', { ops: [{ coll: '_kv', uid: 'permissionMatrix', base: 0, data: { v: {} } }] });
  assert.equal(r.status, 403);
  r = await kasir.post('/api/sync', { ops: [{ coll: 'koleksiAneh', uid: 'x', base: 0, data: {} }] });
  assert.equal(r.status, 400);
  r = await kasir.post('/api/sync', { ops: [{ coll: '_kv', uid: 'kunciAneh', base: 0, data: { v: 1 } }] });
  assert.equal(r.status, 403);
});

test('matriks permission yang diubah Owner berlaku untuk Admin', async () => {
  const { env, owner } = await siapkan();
  const admin = await buatAkun(owner, env, 'admin1@contoh.id', 'Admin', '20.0.0.2');
  let r = await admin.post('/api/sync', { ops: [{ coll: 'masterSupplier', uid: 'S1', base: 0, data: { id: 'S1' } }] });
  assert.equal(r.status, 200);
  const m = { Admin: { supplier: false, harga: true, user: true, pos: true }, Kasir: {} };
  r = await owner.post('/api/sync', { ops: [{ coll: '_kv', uid: 'permissionMatrix', base: 0, data: { v: m } }] });
  assert.equal(r.status, 200);
  r = await admin.post('/api/sync', { ops: [{ coll: 'masterSupplier', uid: 'S2', base: 0, data: { id: 'S2' } }] });
  assert.equal(r.status, 403);
  // harga & user tetap khusus Owner walau matriks "true"
  r = await admin.post('/api/sync', { ops: [{ coll: '_kv', uid: 'HARGA', base: 0, data: { v: {} } }] });
  assert.equal(r.status, 403);
  r = await admin.get('/api/users');
  assert.equal(r.status, 403);
});

test('data rahasia (bagi hasil) tidak terbaca Kasir', async () => {
  const { env, owner } = await siapkan();
  await owner.post('/api/sync', { ops: [
    { coll: '_kv', uid: 'BAGI_HASIL_PERSEN', base: 0, data: { v: 35 } },
    { coll: '_kv', uid: 'HARGA_GILING_PER_KG', base: 0, data: { v: 1200 } },
    { coll: 'karyawanPerHari', uid: 'kh1', base: 0, data: { tanggal: '2026-12-01', nama: 'Budi' } },
  ] });
  const kasir = await buatAkun(owner, env, 'kasir2@contoh.id', 'Kasir', '20.0.0.3');
  const r = await kasir.get('/api/sync?since=0');
  const kunci = r.json.items.map(x => x.coll + '|' + x.uid);
  assert.ok(!kunci.includes('_kv|BAGI_HASIL_PERSEN'));
  assert.ok(!kunci.includes('karyawanPerHari|kh1'));
  assert.ok(kunci.includes('_kv|HARGA_GILING_PER_KG'), 'tarif giling harus terbaca kasir');
});

test('sanitasi server: HTML, kutip, entitas & kunci berbahaya dibuang', async () => {
  assert.equal(cleanText('<img src=x onerror=alert(1)>'), 'img src=x onerror=alert(1)');
  assert.ok(!/[<>'"`\\]/.test(cleanText(`a'b"c\`d\\e<f>`)));
  assert.equal(cleanText('&#x27;'), '＆#x27;');
  assert.equal(cleanText('A & B'), 'A & B');
  assert.equal(cleanText('Toko A&B'), 'Toko A＆B');
  const o = sanitizeDeep(JSON.parse('{"__proto__":{"x":1},"n":"<b>x</b>","a":["\\"q\\""],"f":1e999}'));
  assert.equal(Object.keys(o).includes('__proto__'), false);
  assert.equal(o.n, 'bx/b');
  const { owner } = await siapkan();
  await owner.post('/api/sync', { ops: [{ coll: 'masterBarang', uid: 'X1', base: 0, data: { nama: '"><script>alert(1)</script>', barcode: "1'); alert(1);//" } }] });
  const r = await owner.get('/api/sync?since=0');
  const it = r.json.items.find(x => x.uid === 'X1');
  assert.ok(!it.data.nama.includes('<') && !it.data.nama.includes('"'));
  assert.ok(!it.data.barcode.includes("'"));
});

test('manajemen akun: hanya Owner, validasi, Owner terakhir terlindungi, sesi dicabut', async () => {
  const { env, owner } = await siapkan();
  let r = await owner.post('/api/users', { username: 'x', nama: 'X', password: 'password-xx', role: 'Kasir' });
  assert.equal(r.status, 400);
  r = await owner.post('/api/users', { username: 'kasira@contoh.id', nama: 'A', password: 'short', role: 'Kasir' });
  assert.equal(r.status, 400);
  r = await owner.post('/api/users', { username: 'kasira@contoh.id', nama: 'A', password: 'password-1', role: 'Raja' });
  assert.equal(r.status, 400);
  const kasir = await buatAkun(owner, env, 'kasirb@contoh.id', 'Kasir', '21.0.0.1');
  r = await kasir.get('/api/users'); assert.equal(r.status, 403);
  r = await kasir.post('/api/users', { username: 'hack@contoh.id', nama: 'H', password: 'password-hack', role: 'Owner' }); assert.equal(r.status, 403);
  r = await owner.post('/api/users', { username: 'kasirb@contoh.id', nama: 'dup', password: 'password-dup', role: 'Kasir' }); assert.equal(r.status, 409);
  // owner tidak bisa turun role / nonaktif / hapus diri sendiri
  assert.equal((await owner.patch('/api/users/owner@contoh.id', { role: 'Admin' })).status, 400);
  assert.equal((await owner.patch('/api/users/owner@contoh.id', { status: 'Nonaktif' })).status, 400);
  assert.equal((await owner.del('/api/users/owner@contoh.id')).status, 400);
  // ganti password → sesi kasir lama dicabut, login lama gagal, baru berhasil
  assert.equal((await owner.patch('/api/users/kasirb@contoh.id', { password: 'password-baru-1' })).status, 200);
  assert.equal((await kasir.get('/api/sync?since=0')).status, 401);
  const k2 = new Klien(env, '21.0.0.2');
  assert.equal((await k2.post('/api/login', { username: 'kasirb@contoh.id', password: 'password-kasirb' })).status, 401);
  assert.equal((await k2.post('/api/login', { username: 'kasirb@contoh.id', password: 'password-baru-1' })).status, 200);
  // nonaktifkan → sesi mati & login ditolak
  assert.equal((await owner.patch('/api/users/kasirb@contoh.id', { status: 'Nonaktif' })).status, 200);
  assert.equal((await k2.get('/api/me')).status, 401);
  assert.equal((await new Klien(env, '21.0.0.3').post('/api/login', { username: 'kasirb@contoh.id', password: 'password-baru-1' })).status, 403);
  assert.equal((await owner.del('/api/users/kasirb@contoh.id')).status, 200);
});

test('logout mencabut sesi', async () => {
  const { env, owner } = await siapkan();
  const salin = new Klien(env, '10.0.0.1'); salin.cookie = owner.cookie;
  assert.equal((await owner.post('/api/logout')).status, 200);
  assert.equal((await salin.get('/api/me')).status, 401);
});

test('header keamanan pada halaman & CSP', async () => {
  const { env } = buatServer();
  const raw = await import('../src/worker.js');
  const res = await raw.default.fetch(new Request('https://app.test/'), env);
  assert.match(res.headers.get('Content-Security-Policy') || '', /default-src 'self'/);
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.ok(res.headers.get('Strict-Transport-Security'));
});

test('push terlalu banyak / record raksasa ditolak', async () => {
  const { owner } = await siapkan();
  const banyak = Array.from({ length: 201 }, (_, i) => trx('M' + i));
  assert.equal((await owner.post('/api/sync', { ops: banyak })).status, 413);
  assert.equal((await owner.post('/api/sync', { ops: [trx('BIG', { x: 'a'.repeat(2000000) })] })).status, 413);
  assert.equal((await owner.post('/api/sync', { ops: [trx('D1'), trx('D1')] })).status, 400);
  assert.equal((await owner.post('/api/sync', { ops: [{ coll: 'semuaTransaksiPOS', uid: '../../x', base: 0, data: {} }] })).status, 400);
});

test('sesi lewat header Authorization (untuk tampilan di dalam GitHub Pages) & izin frame', async () => {
  const { env } = buatServer();
  const k = new Klien(env, '7.7.7.7');
  const r = await k.req('POST', '/api/setup', { nama: 'Pak Haji', username: 'owner@contoh.id', password: 'rahasia-123' });
  assert.equal(r.status, 200); assert.ok(r.json.token && r.json.token.length >= 20);
  const tanpa = new Klien(env, '7.7.7.8');
  assert.equal((await tanpa.req('GET', '/api/me')).status, 401);
  const pakai = await tanpa.req('GET', '/api/me', undefined, { Authorization: 'Bearer ' + r.json.token });
  assert.equal(pakai.status, 200); assert.equal(pakai.json.user.username, 'owner@contoh.id');
  assert.equal((await tanpa.req('GET', '/api/me', undefined, { Authorization: 'Bearer salah-salah-salah-salah-salah' })).status, 401);
  const res = await worker.fetch(new Request('https://app.test/'), env);
  assert.match(res.headers.get('Content-Security-Policy'), /frame-ancestors 'self' https:\/\/hsanss\.github\.io/);
  assert.equal(res.headers.get('X-Frame-Options'), null);
});

// ───────── fitur baru (versi email + absensi + foto) ─────────

test('username wajib email untuk akun baru; Owner bisa ganti username, sesi tetap berlaku', async () => {
  const { env, owner } = await siapkan();
  assert.equal((await owner.post('/api/users', { username: 'budi', nama: 'Budi', password: 'password-budi', role: 'Kasir' })).status, 400);
  const k = await buatAkun(owner, env, 'budi@contoh.id', 'Kasir', '30.0.0.1');
  await buatAkun(owner, env, 'sari@contoh.id', 'Admin', '30.0.0.2');
  // username bentrok
  assert.equal((await owner.patch('/api/users/budi@contoh.id', { username: 'sari@contoh.id' })).status, 409);
  assert.equal((await owner.patch('/api/users/budi@contoh.id', { username: 'bukan-email' })).status, 400);
  // ganti username akun sendiri
  let r = await owner.patch('/api/users/owner@contoh.id', { nama: 'Pak Haji', username: 'haji@contoh.id' });
  assert.equal(r.status, 200);
  r = await owner.get('/api/me'); assert.equal(r.status, 200); assert.equal(r.json.user.username, 'haji@contoh.id');
  assert.equal((await new Klien(env, '30.0.0.9').post('/api/login', { username: 'haji@contoh.id', password: 'rahasia-123' })).status, 200);
  // ganti username karyawan: sesi lamanya ikut pindah
  assert.equal((await owner.patch('/api/users/budi@contoh.id', { username: 'budi.baru@contoh.id' })).status, 200);
  r = await k.get('/api/me'); assert.equal(r.status, 200); assert.equal(r.json.user.username, 'budi.baru@contoh.id');
});

test('Kasir/Admin boleh ganti password sendiri, tidak boleh ubah data lain', async () => {
  const { env, owner } = await siapkan();
  const k = await buatAkun(owner, env, 'kasir9@contoh.id', 'Kasir', '31.0.0.1');
  assert.equal((await k.patch('/api/users/kasir9@contoh.id', { role: 'Owner' })).status, 403);
  assert.equal((await k.patch('/api/users/kasir9@contoh.id', { nama: 'X', password: 'password-baru-9' })).status, 403);
  assert.equal((await k.patch('/api/users/owner@contoh.id', { password: 'password-baru-9' })).status, 403);
  assert.equal((await k.patch('/api/users/kasir9@contoh.id', { password: 'pendek' })).status, 400);
  assert.equal((await k.patch('/api/users/kasir9@contoh.id', { password: 'password-baru-9' })).status, 200);
  assert.equal((await k.get('/api/me')).status, 200, 'sesi yang sedang dipakai tetap hidup');
  assert.equal((await new Klien(env, '31.0.0.2').post('/api/login', { username: 'kasir9@contoh.id', password: 'password-baru-9' })).status, 200);
});

test('lupa password: tanpa webhook email → 503; dengan webhook → kode terkirim, salah 5x terkunci, benar mengganti password', async () => {
  const { env, owner } = await siapkan();
  const k = await buatAkun(owner, env, 'lupa@contoh.id', 'Kasir', '32.0.0.1');
  const anon = new Klien(env, '32.0.0.2');
  assert.equal((await anon.post('/api/auth/kode', { email: 'lupa@contoh.id' })).status, 503);
  // webhook tiruan
  const terkirim = [];
  const asli = globalThis.fetch;
  globalThis.fetch = async (url, init) => { terkirim.push({ url, body: JSON.parse(init.body) }); return new Response('{"ok":true}'); };
  try {
    env.MAIL_WEBHOOK_URL = 'https://script.google.com/macros/s/x/exec'; env.MAIL_WEBHOOK_SECRET = 'rahasia-webhook';
    // email tidak terdaftar: jawaban sama, tidak ada email
    let r = await anon.post('/api/auth/kode', { email: 'siapa@contoh.id' });
    assert.equal(r.status, 200); assert.equal(terkirim.length, 0); assert.equal(r.json.demo, undefined);
    r = await anon.post('/api/auth/kode', { email: 'lupa@contoh.id' });
    assert.equal(r.status, 200); assert.equal(terkirim.length, 1);
    assert.equal(terkirim[0].body.to, 'lupa@contoh.id'); assert.equal(terkirim[0].body.secret, 'rahasia-webhook');
    const kode = /(\d{6})/.exec(terkirim[0].body.subject)[1];
    assert.ok(!JSON.stringify(r.json).includes(kode), 'kode tidak boleh ada di respons');
    // minta ulang < 1 menit: tidak mengirim email baru
    await anon.post('/api/auth/kode', { email: 'lupa@contoh.id' }); assert.equal(terkirim.length, 1);
    const salah = String((Number(kode) + 1) % 900000 + 100000);
    assert.equal((await anon.post('/api/auth/reset', { email: 'lupa@contoh.id', kode: salah, password: 'password-baru-x' })).status, 400);
    assert.equal((await anon.post('/api/auth/reset', { email: 'lupa@contoh.id', kode, password: 'pendek' })).status, 400);
    r = await anon.post('/api/auth/reset', { email: 'lupa@contoh.id', kode, password: 'password-baru-x' });
    assert.equal(r.status, 200);
    assert.equal((await k.get('/api/me')).status, 401, 'sesi lama dicabut');
    assert.equal((await new Klien(env, '32.0.0.3').post('/api/login', { username: 'lupa@contoh.id', password: 'password-baru-x' })).status, 200);
    // kode sekali pakai
    assert.equal((await anon.post('/api/auth/reset', { email: 'lupa@contoh.id', kode, password: 'password-lagi-x' })).status, 400);
    // 5x salah → kode mati walau benar
    env.DB; await env.DB.prepare('DELETE FROM reset_codes').run(); await env.DB.prepare('DELETE FROM login_attempts').run();
    const anon2 = new Klien(env, '32.0.0.4');
    await new Promise(r => setTimeout(r, 5));
    await env.DB.prepare('UPDATE reset_codes SET sent_at = 0').run();
    await anon2.post('/api/auth/kode', { email: 'lupa@contoh.id' });
    const kode2 = /(\d{6})/.exec(terkirim[terkirim.length - 1].body.subject)[1];
    const salah2 = kode2 === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) await new Klien(env, '33.0.0.' + i).post('/api/auth/reset', { email: 'lupa@contoh.id', kode: salah2, password: 'password-baru-y' });
    assert.equal((await new Klien(env, '33.0.1.1').post('/api/auth/reset', { email: 'lupa@contoh.id', kode: kode2, password: 'password-baru-y' })).status, 400);
  } finally { globalThis.fetch = asli; }
});

test('izin per akun (aksesAkun) dari Owner berlaku di server; gaji tidak terbaca Kasir', async () => {
  const { env, owner } = await siapkan();
  const k = await buatAkun(owner, env, 'kasir7@contoh.id', 'Kasir', '34.0.0.1');
  let r = await k.post('/api/sync', { ops: [{ coll: 'masterSupplier', uid: 'S9', base: 0, data: { id: 'S9' } }] });
  assert.equal(r.status, 403);
  await owner.post('/api/sync', { ops: [
    { coll: '_kv', uid: 'aksesAkun', base: 0, data: { v: { 'kasir7@contoh.id': { supplier: true, pos: false, riwayatpos: false, harga: true } } } },
    { coll: '_kv', uid: 'gajiSetelan', base: 0, data: { v: { orang: { 'kasir7@contoh.id': 2000000 } } } },
  ] });
  r = await k.post('/api/sync', { ops: [{ coll: 'masterSupplier', uid: 'S9', base: 0, data: { id: 'S9' } }] });
  assert.equal(r.status, 200);
  r = await k.post('/api/sync', { ops: [trx('P9')] });
  assert.equal(r.status, 403, 'POS dicabut khusus akun ini');
  r = await k.post('/api/sync', { ops: [{ coll: '_kv', uid: 'HARGA', base: 0, data: { v: {} } }] });
  assert.equal(r.status, 403, 'harga tetap khusus Owner');
  r = await k.post('/api/sync', { ops: [{ coll: 'absensi', uid: 'A1', base: 0, data: { id: 'A1' } }] });
  assert.equal(r.status, 200, 'absen default boleh');
  const p = await k.get('/api/sync?since=0');
  assert.ok(!p.json.items.some(x => x.uid === 'gajiSetelan'));
  assert.ok((await owner.get('/api/sync?since=0')).json.items.some(x => x.uid === 'gajiSetelan'));
});

test('foto besar (±1 MB) diterima; tarik data dipecah per ±6 MB tanpa memotong satu kiriman', async () => {
  const { owner } = await siapkan();
  const foto = 'data:image/webp;base64,' + 'A'.repeat(1000000);
  for (let n = 0; n < 4; n++) {
    const ops = [0, 1, 2].map(i => ({ coll: 'fotoBarang', uid: 'F' + n + '_' + i, base: 0, data: { id: 'F' + n + '_' + i, foto } }));
    assert.equal((await owner.post('/api/sync', { ops })).status, 200);
  }
  await owner.post('/api/sync', { ops: [trx('Z1'), trx('Z2')] });
  let since = 0, semua = [], hal = 0;
  for (;;) {
    const r = await owner.get('/api/sync?since=' + since + '&limit=1000');
    assert.equal(r.status, 200); hal++;
    semua = semua.concat(r.json.items); since = r.json.lastSeq;
    assert.ok(JSON.stringify(r.json).length < 8 * 1024 * 1024);
    if (!r.json.more) break;
  }
  assert.ok(hal >= 2, 'harus lebih dari satu halaman');
  assert.equal(semua.filter(x => x.coll === 'fotoBarang').length, 12);
  assert.ok(semua.some(x => x.uid === 'Z1') && semua.some(x => x.uid === 'Z2'));
  // limit kecil: grup satu kiriman tidak terpotong
  since = 0; const uids = new Set();
  for (let i = 0; i < 50; i++) {
    const r = await owner.get('/api/sync?since=' + since + '&limit=1');
    r.json.items.forEach(x => uids.add(x.uid)); since = r.json.lastSeq;
    if (!r.json.more) break;
  }
  assert.equal(uids.size, 14);
});

test('asisten AI: khusus Owner, tanpa binding AI → jawaban kosong (klien pakai hitungan lokal)', async () => {
  const { env, owner } = await siapkan();
  const k = await buatAkun(owner, env, 'kasir8@contoh.id', 'Kasir', '35.0.0.1');
  assert.equal((await k.post('/api/ai', { pertanyaan: 'laba?' })).status, 403);
  let r = await owner.post('/api/ai', { pertanyaan: 'cuaca besok?' });
  assert.equal(r.status, 200); assert.equal(r.json.jawaban, undefined);
  env.AI = { run: async (model, inp) => ({ response: 'Datanya tidak tersedia. ' + inp.messages.length }) };
  r = await owner.post('/api/ai', { pertanyaan: 'apa saja?', konteks: { tanggal: '2026-12-20' } });
  assert.equal(r.json.jawaban, 'Datanya tidak tersedia. 2');
  env.AI = { run: async () => { throw new Error('kuota'); } };
  r = await owner.post('/api/ai', { pertanyaan: 'apa saja?' });
  assert.equal(r.status, 200); assert.equal(r.json.jawaban, undefined);
});

test('header izin kamera & lokasi untuk absensi', async () => {
  const { env } = buatServer();
  const res = await worker.fetch(new Request('https://app.test/'), env);
  assert.match(res.headers.get('Permissions-Policy'), /camera=\(self/);
  assert.match(res.headers.get('Permissions-Policy'), /geolocation=\(self/);
});

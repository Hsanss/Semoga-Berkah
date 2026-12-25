/* Semoga Berkah: aplikasi langsung tampil dari simpanan HP, versi terbaru diambil di belakang layar.
   Yang disimpan hanya halaman aplikasinya. Data transaksi tidak pernah disimpan di sini. */
const SIMPANAN = 'semoga-berkah-2', RUMAH = self.registration.scope;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.delete('semoga-berkah-1').then(() => self.clients.claim())));
/* Pembaca tulisan kemasan (js/ocr) dan pengenal wajah (js/wajah): cukup diunduh sekali, sesudah itu dari simpanan HP */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !['js/ocr/', 'js/wajah/'].some(x => e.request.url.startsWith(RUMAH + x))) return;
  e.respondWith((async () => {
    const c = await caches.open('semoga-berkah-ocr-7'), ada = await c.match(e.request.url);
    if (ada) return ada;
    const r = await fetch(e.request);
    if (r.ok) e.waitUntil(c.put(e.request.url, r.clone()).catch(() => {}));
    return r;
  })());
});
self.addEventListener('fetch', e => {
  const u = e.request.url;
  if (e.request.mode !== 'navigate' || u.split(/[?#]/)[0] !== RUMAH) return;
  const baru = (async () => {
    const r = await fetch(RUMAH, { cache: 'no-cache' });   // tanya GitHub, jangan percaya salinan browser
    if (r.ok) { const salinan = r.clone(); await caches.open(SIMPANAN).then(c => c.put(RUMAH, salinan)).catch(() => {}); }
    return r;
  })();
  e.waitUntil(baru.catch(() => {}));
  e.respondWith((async () => {
    const lama = /[?&]v=/.test(u) ? null : await caches.open(SIMPANAN).then(c => c.match(RUMAH)).catch(() => null);
    if (lama) return lama;
    try { return await baru; } catch (err) {
      const ada = await caches.match(RUMAH);
      if (ada) return ada;
      throw err;
    }
  })());
});
/* Notifikasi PPOB untuk Owner: muncul walau aplikasi ditutup, ditekan langsung ke transaksinya */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (x) { /* kosong */ }
  e.waitUntil(self.registration.showNotification(d.judul || 'Transaksi PPOB baru', { body: d.isi || '', icon: RUMAH + 'ikon-penuh-512.png', badge: RUMAH + 'lencana.png', tag: d.kode || 'ppob', renotify: true, requireInteraction: !!d.kode, vibrate: [200, 100, 200], data: { kode: d.kode || '' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const kode = (e.notification.data || {}).kode || '';
  e.waitUntil((async () => {
    const buka = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(c => c.url.startsWith(RUMAH));
    const utama = buka.find(c => c.frameType !== 'nested') || buka[0];
    if (utama) {
      buka.forEach(c => c.postMessage({ ppob: kode }));
      try { await utama.focus(); return; } catch (x) { /* jendela sudah mati: buka baru */ }
    }
    await self.clients.openWindow(RUMAH + (kode ? '#ppob=' + encodeURIComponent(kode) : ''));
  })());
});
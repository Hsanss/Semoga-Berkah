/* Semoga Berkah: selalu ambil versi terbaru dari internet.
   Salinan terakhir hanya dipakai kalau HP sedang tidak ada sinyal. Data transaksi tidak pernah disimpan di sini. */
const SIMPANAN = 'semoga-berkah-1', RUMAH = self.registration.scope;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
/* Pembaca tulisan kemasan (js/ocr): cukup diunduh sekali, sesudah itu dari simpanan HP */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(RUMAH + 'js/ocr/')) return;
  e.respondWith((async () => {
    const c = await caches.open('semoga-berkah-ocr-7'), ada = await c.match(e.request.url);
    if (ada) return ada;
    const r = await fetch(e.request);
    if (r.ok) e.waitUntil(c.put(e.request.url, r.clone()).catch(() => {}));
    return r;
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate' || e.request.url.split(/[?#]/)[0] !== RUMAH) return;
  e.respondWith((async () => {
    try {
      const r = await fetch(RUMAH, { cache: 'no-cache' });   // selalu tanya GitHub, jangan pakai salinan browser
      if (r.ok) { const salinan = r.clone(); e.waitUntil(caches.open(SIMPANAN).then(c => c.put(RUMAH, salinan)).catch(() => {})); }
      return r;
    } catch (err) {
      const lama = await caches.match(RUMAH);
      if (lama) return lama;
      throw err;
    }
  })());
});

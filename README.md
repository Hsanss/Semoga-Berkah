# Semoga Berkah

Aplikasi penggilingan padi, kasir, sawah, traktor, dan absensi.

- **Aplikasi:** https://hsanss.github.io/Semoga-Berkah/ (GitHub Pages)
- **Server:** Cloudflare Worker `semoga-berkah-server` dengan database D1 `semoga-berkah-data`

| File | Isi |
|---|---|
| `index.html` | Aplikasi, semuanya dalam satu file (dibuat otomatis, jangan diedit langsung) |
| `sw.js`, `manifest.webmanifest`, `ikon-*.png` | Supaya bisa dipasang sebagai aplikasi di HP |
| `versi.json` | Penanda versi. Aplikasi memperbarui diri sendiri saat isinya berubah |
| `src/worker.js` | Server: login, izin, sinkron data, kode lupa password |
| `wrangler.jsonc` | Pengaturan Cloudflare |

Setiap perubahan di `main` otomatis terpasang di GitHub Pages dan Cloudflare (`npx wrangler deploy`).

Rahasia diisi di Cloudflare, jangan ditulis di sini: `OWNER_EMAIL` (wajib) dan `OWNER_WA` (opsional).

Folder `public`, `source`, `migrations`, `tests`, dan `tools` adalah versi lama dan tidak dipakai lagi.

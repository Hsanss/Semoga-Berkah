# Semoga Berkah

Aplikasi operasional jasa giling padi + kasir minimarket: giling & piutang, hasil giling (beras/sekam),
kasir POS & shift, master barang + foto, stok opname, supplier & pembelian, panen, absensi (kamera + lokasi),
gaji, pengeluaran, laporan, asisten data, dan manajemen akun (username = email).

- **Aplikasi:** https://semoga-berkah-app.hsansstore.workers.dev
- **Lewat GitHub Pages:** https://hsanss.github.io/Semoga-Berkah/ (membuka aplikasi yang sama di dalam halaman)
- **Database:** Cloudflare D1 `semoga-berkah-db` (akun Cloudflare Hsansstore)

## Susunan

| Folder | Isi |
|---|---|
| `source/app.html` | Sumber aplikasi (versi demo asli). **Edit di sini.** |
| `tools/build.py` | Membuat `public/index.html` dari sumber: membuang server tiruan & data contoh demo |
| `public/` | Yang disajikan Worker (hasil build + ikon + SheetJS lokal) |
| `src/worker.js` | Backend: login (PBKDF2), sesi, sinkron data per-record (versi + seq), hak akses per role & per akun, lupa password, asisten AI |
| `migrations/` | Skema D1 |
| `tests/` | Uji backend (`npm test`) dan server lokal untuk uji browser (`node tests/e2e/server.mjs`) |
| `index.html` | Halaman GitHub Pages (iframe ke aplikasi) |

## Alur kerja

1. Ubah `source/app.html`, lalu `python3 tools/build.py`.
2. `npm test`.
3. Commit & push ke `main` → Cloudflare Workers Builds otomatis menjalankan migrasi D1 dan deploy.

## Pertama kali dipakai

Buka aplikasi → layar **Buat Akun Owner** muncul (database masih kosong) → isi nama, email, dan password Anda sendiri.
Akun karyawan dibuat Owner di menu Pengaturan → Akun.

## Lupa password lewat email (opsional)

Akun Cloudflare ini tidak punya domain, jadi email dikirim lewat Google Apps Script.
Ikuti petunjuk di `tools/apps-script-email.gs`. Sebelum diaktifkan, tombol "Lupa password" memberi tahu
pengguna untuk meminta Owner mereset password lewat menu Akun.

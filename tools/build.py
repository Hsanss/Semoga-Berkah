#!/usr/bin/env python3
"""Membangun public/index.html dari source/app.html (versi demo buatan user).

Yang dilakukan:
- membuang server tiruan (mock /api) dan data contoh demo, supaya aplikasi memakai Worker + D1 sungguhan;
- memakai SheetJS lokal di /vendor (terverifikasi, dengan SRI);
- menghapus label "Mode demo";
- asisten AI: jawab dari hitungan aplikasi dulu, baru bertanya ke server (/api/ai) bila pertanyaan tidak dikenali.
Jangan edit public/index.html langsung — edit source/app.html lalu jalankan: python3 tools/build.py
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / 'source' / 'app.html').read_text(encoding='utf-8')
s = src


def ganti(lama, baru, n=1, wajib=True):
    global s
    c = s.count(lama)
    if wajib and c != n:
        sys.exit(f'GAGAL: pola ditemukan {c}x (harus {n}x): {lama[:80]!r}')
    s = s.replace(lama, baru)


def buang_blok(awal, akhir='</script>'):
    global s
    i = s.find(awal)
    if i < 0:
        sys.exit(f'GAGAL: blok tidak ditemukan: {awal[:60]!r}')
    j = s.find(akhir, i)
    s = s[:i] + s[j + len(akhir):]


# 1. meta pencarian artefak
s = re.sub(r'<meta name="claude:search"[^>]*>\n?', '', s)

# 2. SheetJS lokal + SRI
ganti('<script src="js/xlsx.full.min.js"></script>',
      '<script src="/vendor/xlsx.full.min.js" integrity="sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT" crossorigin="anonymous"></script>')

# 3. server tiruan & data contoh
buang_blok('<script>/* Server tiruan di dalam browser')
buang_blok('<script>/* Data contoh untuk demo')
s = re.sub(r'<div id="demo-label"[^>]*>[^<]*</div>', '', s)
ganti("'✓ Tersimpan (demo)'", "'✓ Tersimpan'", n=2)

# 4. asisten AI
ganti('Mode demo: jawaban dirangkai dari hitungan aplikasi. Versi asli memakai Cloudflare Workers AI dengan aturan yang sama.',
      'Jawaban dihitung langsung dari data aplikasi. Pertanyaan di luar pola dibantu Cloudflare Workers AI dengan aturan yang sama.')
lama_tanya = """  function tanya(pertanyaan){
    var k=konteks();
    return fetch('/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pertanyaan:pertanyaan,konteks:ringkasKonteksUntukServer(k)})})
      .then(function(r){ return r.ok?r.json():null; }).catch(function(){ return null; })
      .then(function(j){ if(j && j.jawaban) return {html:e(j.jawaban).replace(/\\n/g,'<br>'),sumber:'server'}; return {html:jawabLokal(pertanyaan),sumber:'lokal'}; });
  }"""
baru_tanya = """  function tanya(pertanyaan){
    var k=konteks(), lokal=jawabLokal(pertanyaan);
    /* hitungan aplikasi lebih akurat; server AI hanya untuk pertanyaan yang tidak dikenali */
    if(String(lokal).indexOf(TOLAK)!==0 || !window.SB || !SB.api) return Promise.resolve({html:lokal,sumber:'lokal'});
    return SB.api('/api/ai',{method:'POST',body:{pertanyaan:pertanyaan,konteks:ringkasKonteksUntukServer(k)}})
      .then(function(r){ return r.ok?r.body:null; }).catch(function(){ return null; })
      .then(function(j){ if(j && j.jawaban) return {html:e(j.jawaban).replace(/\\n/g,'<br>'),sumber:'server'}; return {html:lokal,sumber:'lokal'}; });
  }"""
ganti(lama_tanya, baru_tanya)

# 5. kode lupa password: jangan pernah tampilkan kode di layar
ganti("(j.demo ? '<div class=\"lupa-demo\">Mode demo — email tidak benar-benar dikirim. Kode: <b>' + j.demo + '</b></div>' : '')", "''")

# 6. kirim perubahan per potongan maks. 150 data ATAU ±4 MB (foto barang/nota bisa besar)
ganti("""          for(let i = 0; i < ops.length && !konflik; i += 150){
            const chunk = ops.slice(i, i + 150);""",
"""          const potong = []; { let cur = [], b = 0;
            for(const o of ops){ const n = o.del ? 64 : String(o._s || '').length + 64;
              if(cur.length && (cur.length >= 150 || b + n > 4000000)){ potong.push(cur); cur = []; b = 0; }
              cur.push(o); b += n; }
            if(cur.length) potong.push(cur); }
          for(let ci = 0; ci < potong.length && !konflik; ci++){
            const chunk = potong[ci];""")

# pemeriksaan akhir
for larang in ['Server tiruan', 'Data contoh untuk demo', 'demo-label', 'Tersimpan (demo)', 'js/xlsx.full.min.js', 'window.__kodeDemo']:
    if larang in s:
        sys.exit('GAGAL: masih ada sisa demo: ' + larang)

(ROOT / 'public' / 'index.html').write_text(s, encoding='utf-8')
print('OK public/index.html', len(s), 'byte (sumber', len(src), ')')

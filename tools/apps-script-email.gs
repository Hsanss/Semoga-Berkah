/**
 * Pengirim email "kode lupa password" untuk aplikasi Semoga Berkah.
 * Cara pakai (sekali saja):
 * 1. Buka https://script.google.com → Proyek baru → tempel kode ini.
 * 2. Project Settings → Script properties → tambah RAHASIA = (teks acak panjang, sama dengan MAIL_WEBHOOK_SECRET di Cloudflare).
 * 3. Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone → salin URL /exec.
 * 4. Cloudflare → Worker semoga-berkah-app → Settings → Variables and Secrets:
 *      MAIL_WEBHOOK_URL    = URL /exec tadi
 *      MAIL_WEBHOOK_SECRET = teks rahasia yang sama (tipe Secret)
 * Email dikirim dari akun Google pemilik skrip (kuota Gmail gratis ±100 email/hari).
 */
function doPost(e) {
  var out = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    var b = JSON.parse(e.postData.contents);
    var rahasia = PropertiesService.getScriptProperties().getProperty('RAHASIA');
    if (!rahasia || b.secret !== rahasia) return out({ ok: false, error: 'ditolak' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(b.to || ''))) return out({ ok: false, error: 'email tidak valid' });
    MailApp.sendEmail({ to: b.to, subject: String(b.subject || '').slice(0, 200), body: String(b.text || '').slice(0, 5000), name: 'Semoga Berkah' });
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

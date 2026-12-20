-- Kode verifikasi "Lupa password" (disimpan sebagai hash, berlaku 10 menit, maks. 5 percobaan)
CREATE TABLE IF NOT EXISTS reset_codes (
  email       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  expires_at  INTEGER NOT NULL,
  tries       INTEGER NOT NULL DEFAULT 0,
  sent_at     INTEGER NOT NULL
);

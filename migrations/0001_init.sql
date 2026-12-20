-- Skema awal Giling Padi Semoga Berkah
-- Semua data operasional disimpan per-item (satu baris per record) dengan versi
-- untuk optimistic locking dan nomor urut global (seq) untuk sinkronisasi antar perangkat.

CREATE TABLE IF NOT EXISTS users (
  username      TEXT PRIMARY KEY,
  nama          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('Owner','Admin','Kasir')),
  status        TEXT NOT NULL DEFAULT 'Aktif' CHECK (status IN ('Aktif','Nonaktif')),
  pw_hash       TEXT NOT NULL,
  pw_salt       TEXT NOT NULL,
  pw_iter       INTEGER NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash    TEXT PRIMARY KEY,
  username      TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(username);

CREATE TABLE IF NOT EXISTS login_attempts (
  k             TEXT PRIMARY KEY,
  fails         INTEGER NOT NULL,
  window_start  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY,
  v INTEGER NOT NULL
);
INSERT OR IGNORE INTO meta(k, v) VALUES ('seq', 0);

CREATE TABLE IF NOT EXISTS items (
  coll          TEXT NOT NULL,
  uid           TEXT NOT NULL,
  data          TEXT,
  ver           INTEGER NOT NULL,
  seq           INTEGER NOT NULL,
  deleted       INTEGER NOT NULL DEFAULT 0,
  updated_by    TEXT,
  updated_at    INTEGER,
  PRIMARY KEY (coll, uid)
);
CREATE INDEX IF NOT EXISTS idx_items_seq ON items(seq);

-- Tabel penjaga: CHECK(ok=1) membuat seluruh batch gagal (rollback) kalau ada versi yang tidak cocok.
CREATE TABLE IF NOT EXISTS sync_guard (
  ok INTEGER NOT NULL CHECK (ok = 1)
);

CREATE TABLE IF NOT EXISTS audit (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ts            INTEGER NOT NULL,
  username      TEXT,
  aksi          TEXT NOT NULL,
  detail        TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit(ts);

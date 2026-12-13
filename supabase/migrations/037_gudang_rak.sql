-- 037: bangunan, alamat rak, dan stok per rak (Mode Persewaan).
-- "Belum ditempatkan" tidak disimpan: stok_cabang.stok dikurangi jumlah stok_rak.
CREATE TABLE IF NOT EXISTS bangunan (
  id serial PRIMARY KEY,
  cabang varchar(50) NOT NULL DEFAULT 'Pusat',
  kode varchar(10) NOT NULL UNIQUE,
  nama varchar(100) NOT NULL,
  aktif boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS lokasi_rak (
  kode varchar(30) PRIMARY KEY,
  bangunan_id int NOT NULL REFERENCES bangunan(id),
  lorong varchar(5) NOT NULL,
  rak varchar(3) NOT NULL,
  tingkat int NOT NULL DEFAULT 0,
  posisi varchar(3) NOT NULL DEFAULT '',
  beban_maks_kg int CHECK (beban_maks_kg > 0),
  terakhir_opname timestamp
);
CREATE INDEX IF NOT EXISTS lokasi_rak_bangunan_idx ON lokasi_rak (bangunan_id, lorong, rak, tingkat);
CREATE TABLE IF NOT EXISTS stok_rak (
  sku varchar(50) NOT NULL,
  lokasi_kode varchar(30) NOT NULL REFERENCES lokasi_rak(kode),
  qty int NOT NULL CHECK (qty > 0),
  masuk_pada timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (sku, lokasi_kode)
);
CREATE INDEX IF NOT EXISTS stok_rak_lokasi_idx ON stok_rak (lokasi_kode);
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS berat_gram int;
ALTER TABLE stok_fisik_sesi ADD COLUMN IF NOT EXISTS lokasi_kode varchar(30);
ALTER TABLE bangunan ENABLE ROW LEVEL SECURITY;
ALTER TABLE lokasi_rak ENABLE ROW LEVEL SECURITY;
ALTER TABLE stok_rak ENABLE ROW LEVEL SECURITY;
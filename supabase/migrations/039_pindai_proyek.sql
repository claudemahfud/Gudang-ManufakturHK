-- 039: proyek pelanggan dan riwayat pindai lokasi alat.
CREATE TABLE IF NOT EXISTS proyek (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kontak_id uuid NOT NULL REFERENCES kontak(id),
  nama varchar(150) NOT NULL,
  alamat text NOT NULL DEFAULT '',
  aktif boolean NOT NULL DEFAULT true,
  UNIQUE (kontak_id, nama)
);
CREATE TABLE IF NOT EXISTS pindai_alat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alat_id uuid NOT NULL REFERENCES alat(id),
  kejadian varchar(10) NOT NULL CHECK (kejadian IN ('keluar', 'tiba', 'pindah', 'servis', 'kembali')),
  lokasi_kode varchar(30),
  proyek_id uuid REFERENCES proyek(id),
  tempat varchar(200),
  lat numeric(9,6) CHECK (lat BETWEEN -90 AND 90),
  lng numeric(9,6) CHECK (lng BETWEEN -180 AND 180),
  akurasi_m int,
  oleh varchar(100) NOT NULL,
  pada timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pindai_alat_terakhir_idx ON pindai_alat (alat_id, pada DESC);
ALTER TABLE proyek ENABLE ROW LEVEL SECURITY;
ALTER TABLE pindai_alat ENABLE ROW LEVEL SECURITY;
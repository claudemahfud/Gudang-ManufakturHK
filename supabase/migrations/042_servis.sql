-- 042: servis alat Mode Persewaan: jadwal servis, perintah kerja, suku cadang, jasa luar, ganti meter, BBM, surat berbiaya, klaim asuransi.

ALTER TABLE alat ADD COLUMN IF NOT EXISTS hm_awal numeric(10,1);
ALTER TABLE alat ADD COLUMN IF NOT EXISTS km_awal integer;
ALTER TABLE alat ADD COLUMN IF NOT EXISTS hm_tambah numeric(10,1) NOT NULL DEFAULT 0;
ALTER TABLE alat ADD COLUMN IF NOT EXISTS km_tambah integer NOT NULL DEFAULT 0;
ALTER TABLE alat ADD COLUMN IF NOT EXISTS meter_pada date;
-- Unit lama: titik awal jadwal adalah meter pertama yang tercatat
UPDATE alat a SET
  hm_awal = COALESCE((SELECT MIN(s.hour_meter) FROM serah_unit s JOIN kontrak_unit u ON u.id = s.kontrak_unit_id WHERE u.alat_id = a.id), a.hour_meter),
  km_awal = COALESCE((SELECT MIN(s.kilometer) FROM serah_unit s JOIN kontrak_unit u ON u.id = s.kontrak_unit_id WHERE u.alat_id = a.id), a.kilometer),
  meter_pada = (a.created_at + interval '7 hours')::date
WHERE a.meter_pada IS NULL AND (a.hour_meter IS NOT NULL OR a.kilometer IS NOT NULL);

CREATE TABLE IF NOT EXISTS jadwal_servis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jenis_id integer NOT NULL REFERENCES jenis_alat(id) ON DELETE CASCADE,
  nama varchar(100) NOT NULL,
  tiap_jam integer CHECK (tiap_jam > 0),
  tiap_km integer CHECK (tiap_km > 0),
  tiap_hari integer CHECK (tiap_hari > 0),
  CHECK (tiap_jam IS NOT NULL OR tiap_km IS NOT NULL OR tiap_hari IS NOT NULL),
  UNIQUE (jenis_id, nama)
);
INSERT INTO jadwal_servis (jenis_id, nama, tiap_jam) SELECT j.id, 'Servis ' || t.jam || ' jam', t.jam FROM jenis_alat j CROSS JOIN (VALUES (250), (500), (1000), (2000)) AS t(jam) WHERE j.awalan IN ('EXC', 'GST') AND j.pola = 'unit' AND NOT EXISTS (SELECT 1 FROM jadwal_servis);

CREATE TABLE IF NOT EXISTS perintah_kerja (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor varchar(30) NOT NULL UNIQUE,
  alat_id uuid NOT NULL REFERENCES alat(id),
  jenis varchar(12) NOT NULL CHECK (jenis IN ('rutin', 'perbaikan', 'pemeriksaan')),
  status varchar(8) NOT NULL DEFAULT 'buka' CHECK (status IN ('buka', 'selesai', 'batal')),
  keluhan varchar(500) NOT NULL DEFAULT '',
  tindakan varchar(1000) NOT NULL DEFAULT '',
  mekanik varchar(100) NOT NULL DEFAULT '',
  mulai date NOT NULL,
  selesai date,
  hour_meter numeric(10,1) CHECK (hour_meter >= 0),
  kilometer integer CHECK (kilometer >= 0),
  -- Umur total saat servis, termasuk jam pada meter yang sudah diganti
  jam_total numeric(10,1),
  km_total integer,
  penanggung varchar(8) NOT NULL DEFAULT 'pemilik' CHECK (penanggung IN ('pemilik', 'penyewa')),
  kontrak_unit_id uuid REFERENCES kontrak_unit(id),
  dari_inspeksi boolean NOT NULL DEFAULT false,
  ditagih numeric(15,0) NOT NULL DEFAULT 0 CHECK (ditagih >= 0),
  oleh varchar(100) NOT NULL,
  ditutup_oleh varchar(100),
  created_at timestamp NOT NULL DEFAULT now(),
  CHECK ((status = 'selesai') = (selesai IS NOT NULL)),
  CHECK (selesai IS NULL OR selesai >= mulai),
  CHECK (ditagih = 0 OR (penanggung = 'penyewa' AND kontrak_unit_id IS NOT NULL AND NOT dari_inspeksi AND status <> 'batal'))
);
-- Satu alat hanya punya satu perintah kerja terbuka
CREATE UNIQUE INDEX IF NOT EXISTS perintah_kerja_satu_terbuka ON perintah_kerja (alat_id) WHERE status = 'buka';
CREATE INDEX IF NOT EXISTS perintah_kerja_alat_idx ON perintah_kerja (alat_id, mulai DESC);
CREATE INDEX IF NOT EXISTS perintah_kerja_kontrak_idx ON perintah_kerja (kontrak_unit_id) WHERE kontrak_unit_id IS NOT NULL;

-- Jadwal yang dikerjakan di satu perintah kerja
CREATE TABLE IF NOT EXISTS wo_jadwal (
  wo_id uuid NOT NULL REFERENCES perintah_kerja(id) ON DELETE CASCADE,
  jadwal_id uuid NOT NULL REFERENCES jadwal_servis(id) ON DELETE CASCADE,
  PRIMARY KEY (wo_id, jadwal_id)
);
CREATE INDEX IF NOT EXISTS wo_jadwal_jadwal_idx ON wo_jadwal (jadwal_id);

CREATE TABLE IF NOT EXISTS wo_suku (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wo_id uuid NOT NULL REFERENCES perintah_kerja(id),
  sku varchar(50) NOT NULL,
  nama varchar(200) NOT NULL,
  qty numeric(14,4) NOT NULL CHECK (qty > 0),
  satuan varchar(20) NOT NULL,
  qty_dasar integer NOT NULL CHECK (qty_dasar > 0),
  nilai numeric(15,2) NOT NULL CHECK (nilai >= 0),
  cabang varchar(50) NOT NULL,
  jurnal_id uuid,
  batal_pada timestamp,
  oleh varchar(100) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wo_suku_wo_idx ON wo_suku (wo_id);

CREATE TABLE IF NOT EXISTS wo_jasa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wo_id uuid NOT NULL REFERENCES perintah_kerja(id),
  bengkel varchar(150) NOT NULL,
  uraian varchar(250) NOT NULL DEFAULT '',
  jumlah numeric(15,0) NOT NULL CHECK (jumlah > 0),
  tanggal timestamp NOT NULL,
  metode varchar(10) NOT NULL CHECK (metode IN ('tunai', 'transfer', 'hutang')),
  hutang_id uuid,
  jurnal_id uuid,
  batal_pada timestamp,
  oleh varchar(100) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wo_jasa_wo_idx ON wo_jasa (wo_id);

CREATE TABLE IF NOT EXISTS ganti_meter (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alat_id uuid NOT NULL REFERENCES alat(id),
  jenis varchar(3) NOT NULL CHECK (jenis IN ('jam', 'km')),
  lama numeric(10,1) NOT NULL CHECK (lama >= 0),
  baru numeric(10,1) NOT NULL CHECK (baru >= 0),
  alasan varchar(250) NOT NULL,
  oleh varchar(100) NOT NULL,
  pada timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ganti_meter_alat_idx ON ganti_meter (alat_id);

CREATE TABLE IF NOT EXISTS bbm_alat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alat_id uuid NOT NULL REFERENCES alat(id),
  tanggal date NOT NULL,
  liter numeric(8,2) NOT NULL CHECK (liter > 0),
  -- Umur total saat diisi, sama dengan perintah_kerja.jam_total
  jam_total numeric(10,1),
  asal varchar(8) NOT NULL CHECK (asal IN ('penyewa', 'stok', 'beli')),
  sku varchar(50),
  qty_dasar integer CHECK (qty_dasar > 0),
  cabang varchar(50),
  nilai numeric(15,2) NOT NULL DEFAULT 0 CHECK (nilai >= 0),
  metode varchar(10),
  jurnal_id uuid,
  batal_pada timestamp,
  oleh varchar(100) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  CHECK ((asal = 'stok') = (sku IS NOT NULL AND qty_dasar IS NOT NULL AND cabang IS NOT NULL)),
  CHECK (asal <> 'beli' OR (nilai > 0 AND metode IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS bbm_alat_alat_idx ON bbm_alat (alat_id, tanggal);

-- Surat alat dengan biaya: asuransi, STNK, KIR, izin. Biaya lebih dari satu bulan dibebankan bertahap
ALTER TABLE dokumen_alat ADD COLUMN IF NOT EXISTS penerbit varchar(150) NOT NULL DEFAULT '';
ALTER TABLE dokumen_alat ADD COLUMN IF NOT EXISTS cakupan varchar(500) NOT NULL DEFAULT '';
ALTER TABLE dokumen_alat ADD COLUMN IF NOT EXISTS mulai date;
ALTER TABLE dokumen_alat ADD COLUMN IF NOT EXISTS biaya numeric(15,0) NOT NULL DEFAULT 0 CHECK (biaya >= 0);
ALTER TABLE dokumen_alat ADD COLUMN IF NOT EXISTS bulan integer NOT NULL DEFAULT 0 CHECK (bulan >= 0);
ALTER TABLE dokumen_alat ADD COLUMN IF NOT EXISTS dibayar_pada timestamp;
ALTER TABLE dokumen_alat ADD COLUMN IF NOT EXISTS jurnal_id uuid;
CREATE INDEX IF NOT EXISTS dokumen_alat_alat_idx ON dokumen_alat (alat_id);

CREATE TABLE IF NOT EXISTS dimuka_alat (
  dokumen_id uuid NOT NULL REFERENCES dokumen_alat(id) ON DELETE CASCADE,
  bulan varchar(7) NOT NULL,
  nilai numeric(15,0) NOT NULL CHECK (nilai >= 0),
  jurnal_id uuid,
  PRIMARY KEY (dokumen_id, bulan)
);

CREATE TABLE IF NOT EXISTS klaim_alat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor varchar(30) NOT NULL UNIQUE,
  alat_id uuid NOT NULL REFERENCES alat(id),
  dokumen_id uuid NOT NULL REFERENCES dokumen_alat(id),
  tanggal date NOT NULL,
  kronologi varchar(1000) NOT NULL,
  status varchar(10) NOT NULL DEFAULT 'diajukan' CHECK (status IN ('diajukan', 'disetujui', 'ditolak', 'dibayar')),
  jumlah numeric(15,0) NOT NULL DEFAULT 0 CHECK (jumlah >= 0),
  catatan varchar(250) NOT NULL DEFAULT '',
  jurnal_id uuid,
  oleh varchar(100) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  CHECK ((status = 'dibayar') = (jumlah > 0))
);
CREATE INDEX IF NOT EXISTS klaim_alat_alat_idx ON klaim_alat (alat_id);

-- Status Servis selalu berarti ada perintah kerja terbuka, termasuk untuk unit yang sudah berstatus servis sebelum migrasi ini
INSERT INTO perintah_kerja (nomor, alat_id, jenis, keluhan, mulai, oleh)
SELECT 'WO-' || to_char(now(), 'YYMMDD') || '-' || a.kode, a.id, 'perbaikan', 'Servis yang sudah berjalan sebelum perintah kerja dipakai', (now() AT TIME ZONE 'Asia/Jakarta')::date, 'Otomatis'
FROM alat a WHERE a.status = 'servis' AND NOT EXISTS (SELECT 1 FROM perintah_kerja w WHERE w.alat_id = a.id AND w.status = 'buka');

ALTER TABLE jadwal_servis ENABLE ROW LEVEL SECURITY;
ALTER TABLE perintah_kerja ENABLE ROW LEVEL SECURITY;
ALTER TABLE wo_jadwal ENABLE ROW LEVEL SECURITY;
ALTER TABLE wo_suku ENABLE ROW LEVEL SECURITY;
ALTER TABLE wo_jasa ENABLE ROW LEVEL SECURITY;
ALTER TABLE ganti_meter ENABLE ROW LEVEL SECURITY;
ALTER TABLE bbm_alat ENABLE ROW LEVEL SECURITY;
ALTER TABLE dimuka_alat ENABLE ROW LEVEL SECURITY;
ALTER TABLE klaim_alat ENABLE ROW LEVEL SECURITY;

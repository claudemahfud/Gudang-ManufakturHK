-- 038: alat sewa: jenis, rencana beli, pembelian, unit, pinjaman, angsuran, penyusutan, dokumen.
CREATE TABLE IF NOT EXISTS jenis_alat (
  id serial PRIMARY KEY,
  nama varchar(100) NOT NULL UNIQUE,
  awalan varchar(5) NOT NULL UNIQUE,
  pola varchar(10) NOT NULL DEFAULT 'unit' CHECK (pola IN ('unit', 'jumlah')),
  wajib_k3 boolean NOT NULL DEFAULT false,
  wajib_lisensi boolean NOT NULL DEFAULT false,
  umur_bulan int CHECK (umur_bulan BETWEEN 1 AND 600)
);
-- umur_bulan sengaja kosong: diisi pemilik, karena masa manfaat pajaknya belum dipastikan
INSERT INTO jenis_alat (nama, awalan, pola, wajib_k3, wajib_lisensi) VALUES
  ('Excavator', 'EXC', 'unit', true, true),
  ('Dump Truck', 'DTR', 'unit', true, true),
  ('Forklift', 'FKL', 'unit', true, true),
  ('Molen', 'MLN', 'unit', false, false),
  ('Genset', 'GST', 'unit', false, false),
  ('Jack Hammer', 'JHM', 'unit', false, false),
  ('Bor', 'BOR', 'unit', false, false),
  ('Truk Kargo', 'TRK', 'unit', false, false),
  ('Scaffolding', 'SCF', 'jumlah', false, false)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS rencana_beli (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jenis_id int NOT NULL REFERENCES jenis_alat(id),
  spesifikasi varchar(200) NOT NULL DEFAULT '',
  kondisi varchar(10) NOT NULL DEFAULT 'bekas' CHECK (kondisi IN ('baru', 'bekas')),
  prioritas int NOT NULL DEFAULT 2 CHECK (prioritas BETWEEN 1 AND 3),
  alasan text NOT NULL DEFAULT '',
  permintaan_ditolak int NOT NULL DEFAULT 0 CHECK (permintaan_ditolak >= 0),
  simulasi jsonb,
  status varchar(10) NOT NULL DEFAULT 'rencana' CHECK (status IN ('rencana', 'dibeli', 'batal')),
  dibuat_oleh varchar(100),
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pembelian_alat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor varchar(30) NOT NULL UNIQUE,
  rencana_id uuid UNIQUE REFERENCES rencana_beli(id),
  penjual varchar(150) NOT NULL,
  tanggal timestamp NOT NULL,
  ongkos numeric(15,2) NOT NULL DEFAULT 0 CHECK (ongkos >= 0),
  biaya_lain numeric(15,2) NOT NULL DEFAULT 0 CHECK (biaya_lain >= 0),
  ppn numeric(15,2) NOT NULL DEFAULT 0 CHECK (ppn >= 0),
  total numeric(15,2) NOT NULL CHECK (total > 0),
  dibayar numeric(15,2) NOT NULL CHECK (dibayar >= 0 AND dibayar <= total),
  metode varchar(10) NOT NULL CHECK (metode IN ('tunai', 'transfer')),
  sumber_dana varchar(10) NOT NULL CHECK (sumber_dana IN ('sendiri', 'modal', 'bank', 'leasing', 'penjual')),
  status varchar(10) NOT NULL DEFAULT 'diajukan' CHECK (status IN ('diajukan', 'dibukukan', 'ditolak', 'dibatalkan')),
  pinjaman jsonb,
  alasan_tolak varchar(250),
  diajukan_oleh varchar(100),
  disetujui_oleh varchar(100),
  disetujui_pada timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pembelian_alat_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pembelian_id uuid NOT NULL REFERENCES pembelian_alat(id),
  urut int NOT NULL,
  jenis_id int NOT NULL REFERENCES jenis_alat(id),
  merek varchar(100) NOT NULL DEFAULT '',
  tipe varchar(100) NOT NULL DEFAULT '',
  harga numeric(15,2) NOT NULL CHECK (harga > 0),
  jumlah int NOT NULL CHECK (jumlah > 0),
  perolehan numeric(15,2)
);
CREATE INDEX IF NOT EXISTS pembelian_alat_baris_idx ON pembelian_alat_baris (pembelian_id);
CREATE TABLE IF NOT EXISTS alat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kode varchar(20) NOT NULL UNIQUE,
  baris_id uuid NOT NULL REFERENCES pembelian_alat_baris(id),
  urutan int NOT NULL,
  jenis_id int NOT NULL REFERENCES jenis_alat(id),
  merek varchar(100) NOT NULL DEFAULT '',
  tipe varchar(100) NOT NULL DEFAULT '',
  no_seri varchar(100),
  no_mesin varchar(100),
  tahun int,
  kondisi varchar(10) NOT NULL DEFAULT 'bekas' CHECK (kondisi IN ('baru', 'bekas')),
  jumlah int NOT NULL CHECK (jumlah >= 0),
  perolehan numeric(15,2) NOT NULL CHECK (perolehan >= 0),
  nilai_sisa numeric(15,2) NOT NULL DEFAULT 0 CHECK (nilai_sisa >= 0),
  akumulasi numeric(15,2) NOT NULL DEFAULT 0 CHECK (akumulasi >= 0),
  umur_bulan int NOT NULL CHECK (umur_bulan > 0),
  sisa_bulan int NOT NULL CHECK (sisa_bulan >= 0),
  siap_pakai_pada timestamp,
  hour_meter int CHECK (hour_meter >= 0),
  kilometer int CHECK (kilometer >= 0),
  cabang varchar(50) NOT NULL DEFAULT 'Pusat',
  lokasi_kode varchar(30),
  status varchar(15) NOT NULL DEFAULT 'disiapkan' CHECK (status IN ('disiapkan', 'tersedia', 'dijual', 'rusak', 'hilang')),
  created_at timestamp NOT NULL DEFAULT now(),
  UNIQUE (baris_id, urutan)
);
CREATE TABLE IF NOT EXISTS pinjaman_alat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pembelian_id uuid NOT NULL UNIQUE REFERENCES pembelian_alat(id),
  pemberi varchar(150) NOT NULL,
  no_kontrak varchar(100),
  akun_hutang varchar(10) NOT NULL CHECK (akun_hutang IN ('2-2100', '2-2200')),
  pokok numeric(15,2) NOT NULL CHECK (pokok > 0),
  bunga_persen numeric(6,3) NOT NULL DEFAULT 0 CHECK (bunga_persen >= 0),
  lama_bulan int NOT NULL CHECK (lama_bulan > 0),
  jaminan varchar(200),
  jadwal_lama jsonb, -- sisa jadwal sebelum pelunasan, dipakai bila pelunasan dibatalkan
  status varchar(10) NOT NULL DEFAULT 'berjalan' CHECK (status IN ('berjalan', 'lunas'))
);
CREATE TABLE IF NOT EXISTS angsuran_alat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pinjaman_id uuid NOT NULL REFERENCES pinjaman_alat(id),
  ke int NOT NULL CHECK (ke > 0),
  jatuh_tempo date NOT NULL,
  pokok numeric(15,2) NOT NULL CHECK (pokok >= 0),
  bunga numeric(15,2) NOT NULL DEFAULT 0 CHECK (bunga >= 0),
  denda numeric(15,2) NOT NULL DEFAULT 0 CHECK (denda >= 0),
  dibayar_pada timestamp,
  jurnal_id uuid,
  UNIQUE (pinjaman_id, ke)
);
CREATE INDEX IF NOT EXISTS angsuran_alat_tempo_idx ON angsuran_alat (jatuh_tempo) WHERE dibayar_pada IS NULL;
CREATE TABLE IF NOT EXISTS penyusutan_alat (
  alat_id uuid NOT NULL REFERENCES alat(id),
  bulan char(7) NOT NULL,
  nilai numeric(15,2) NOT NULL,
  jurnal_id uuid,
  PRIMARY KEY (alat_id, bulan)
);
CREATE TABLE IF NOT EXISTS dokumen_alat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alat_id uuid NOT NULL REFERENCES alat(id),
  jenis varchar(50) NOT NULL,
  nomor varchar(100) NOT NULL DEFAULT '',
  berlaku_sampai date
);
ALTER TABLE jenis_alat ENABLE ROW LEVEL SECURITY;
ALTER TABLE rencana_beli ENABLE ROW LEVEL SECURITY;
ALTER TABLE pembelian_alat ENABLE ROW LEVEL SECURITY;
ALTER TABLE pembelian_alat_baris ENABLE ROW LEVEL SECURITY;
ALTER TABLE alat ENABLE ROW LEVEL SECURITY;
ALTER TABLE pinjaman_alat ENABLE ROW LEVEL SECURITY;
ALTER TABLE angsuran_alat ENABLE ROW LEVEL SECURITY;
ALTER TABLE penyusutan_alat ENABLE ROW LEVEL SECURITY;
ALTER TABLE dokumen_alat ENABLE ROW LEVEL SECURITY;
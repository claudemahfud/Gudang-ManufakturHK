-- 041: transaksi sewa alat Mode Persewaan: penawaran, kontrak, serah terima, timesheet, tagihan, uang titipan, operator, jadwal kirim.
-- btree_gist dipakai larangan sewa ganda (satu alat, dua rentang tanggal) dan larangan truk bentrok.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE jenis_alat ADD COLUMN IF NOT EXISTS tarif numeric(15,2) CHECK (tarif > 0);
ALTER TABLE jenis_alat ADD COLUMN IF NOT EXISTS tarif_satuan varchar(10) NOT NULL DEFAULT 'hari' CHECK (tarif_satuan IN ('jam', 'hari', 'minggu', 'bulan', 'paket'));
ALTER TABLE jenis_alat ADD COLUMN IF NOT EXISTS min_pakai numeric(8,2) NOT NULL DEFAULT 0 CHECK (min_pakai >= 0);
ALTER TABLE jenis_alat ADD COLUMN IF NOT EXISTS dengan_operator boolean NOT NULL DEFAULT false;
ALTER TABLE jenis_alat ADD COLUMN IF NOT EXISTS periksa jsonb NOT NULL DEFAULT '[]';
ALTER TABLE jenis_alat ADD COLUMN IF NOT EXISTS perlengkapan jsonb NOT NULL DEFAULT '[]';
-- Alat berat (yang wajib surat K3) umumnya disewa per jam dengan operator; tetap bisa diubah di Templat
UPDATE jenis_alat SET tarif_satuan = 'jam', dengan_operator = true WHERE wajib_k3 AND pola = 'unit' AND tarif IS NULL AND tarif_satuan = 'hari';

ALTER TABLE alat DROP CONSTRAINT IF EXISTS alat_status_check;
ALTER TABLE alat ADD CONSTRAINT alat_status_check CHECK (status IN ('disiapkan', 'tersedia', 'disewa', 'inspeksi', 'servis', 'dijual', 'rusak', 'hilang'));
ALTER TABLE alat ALTER COLUMN hour_meter TYPE numeric(10,1);

ALTER TABLE pengaturan_perusahaan ADD COLUMN IF NOT EXISTS sewa_pasal text;
ALTER TABLE kontak ADD COLUMN IF NOT EXISTS bebas_pph23 boolean NOT NULL DEFAULT false;
ALTER TABLE faktur_penjualan ADD COLUMN IF NOT EXISTS pph23 numeric(15,2) NOT NULL DEFAULT 0 CHECK (pph23 >= 0);
ALTER TABLE piutang_mutasi ADD COLUMN IF NOT EXISTS pph23 numeric(15,2) NOT NULL DEFAULT 0 CHECK (pph23 >= 0);
ALTER TABLE piutang_mutasi ADD COLUMN IF NOT EXISTS bukti_potong varchar(100);
-- titipan dan dimuka: tagihan dilunasi dari uang yang sudah diterima sebelumnya
ALTER TABLE piutang_mutasi DROP CONSTRAINT IF EXISTS piutang_mutasi_metode_check;
ALTER TABLE piutang_mutasi ADD CONSTRAINT piutang_mutasi_metode_check CHECK (metode IN ('tunai', 'transfer', 'qris', 'titipan', 'dimuka'));

CREATE TABLE IF NOT EXISTS operator_alat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nama varchar(100) NOT NULL UNIQUE,
  telepon varchar(30) NOT NULL DEFAULT '',
  lisensi varchar(100) NOT NULL DEFAULT '',
  lisensi_sampai date,
  aktif boolean NOT NULL DEFAULT true
);

-- Penawaran dan kontrak adalah satu catatan; nomor kontrak lahir saat disetujui
CREATE TABLE IF NOT EXISTS kontrak_sewa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  no_penawaran varchar(30) NOT NULL UNIQUE,
  no_kontrak varchar(30) UNIQUE,
  no_timesheet varchar(30) UNIQUE,
  status varchar(12) NOT NULL DEFAULT 'penawaran' CHECK (status IN ('penawaran', 'dipesan', 'berjalan', 'selesai', 'ditolak', 'batal')),
  tanggal timestamp NOT NULL DEFAULT now(),
  berlaku_sampai date,
  kontak_id uuid NOT NULL REFERENCES kontak(id),
  pelanggan varchar(150) NOT NULL,
  proyek_id uuid REFERENCES proyek(id),
  alamat text NOT NULL DEFAULT '',
  mulai date NOT NULL,
  selesai date NOT NULL,
  deposit numeric(15,2) NOT NULL DEFAULT 0 CHECK (deposit >= 0),
  tempo_hari int NOT NULL DEFAULT 14 CHECK (tempo_hari BETWEEN 0 AND 365),
  bbm varchar(10) NOT NULL DEFAULT 'penyewa' CHECK (bbm IN ('penyewa', 'pemilik')),
  hujan_ditagih boolean NOT NULL DEFAULT false,
  henti_tagih varchar(10) NOT NULL DEFAULT 'tiba' CHECK (henti_tagih IN ('tiba', 'lapor')),
  denda_per_hari numeric(15,2) NOT NULL DEFAULT 0 CHECK (denda_per_hari >= 0),
  lapor_selesai date,
  material jsonb NOT NULL DEFAULT '[]',
  pesanan_id uuid REFERENCES pesanan_jual(id),
  pasal text NOT NULL DEFAULT '',
  catatan text NOT NULL DEFAULT '',
  alasan text,
  disetujui_pada timestamp,
  created_by varchar(100) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  CHECK (selesai >= mulai)
);
CREATE INDEX IF NOT EXISTS kontrak_sewa_status_idx ON kontrak_sewa (status, mulai);
CREATE INDEX IF NOT EXISTS kontrak_sewa_kontak_idx ON kontrak_sewa (kontak_id);

CREATE TABLE IF NOT EXISTS kontrak_unit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kontrak_id uuid NOT NULL REFERENCES kontrak_sewa(id),
  alat_id uuid NOT NULL REFERENCES alat(id),
  tunggal boolean NOT NULL,
  jumlah int NOT NULL CHECK (jumlah > 0),
  tarif numeric(15,2) NOT NULL CHECK (tarif >= 0),
  satuan varchar(10) NOT NULL CHECK (satuan IN ('jam', 'hari', 'minggu', 'bulan', 'paket')),
  minimum numeric(8,2) NOT NULL DEFAULT 0 CHECK (minimum >= 0),
  mobilisasi numeric(15,2) NOT NULL DEFAULT 0 CHECK (mobilisasi >= 0),
  demobilisasi numeric(15,2) NOT NULL DEFAULT 0 CHECK (demobilisasi >= 0),
  dengan_operator boolean NOT NULL DEFAULT false,
  operator_id uuid REFERENCES operator_alat(id),
  perlengkapan jsonb NOT NULL DEFAULT '[]',
  mulai date NOT NULL,
  selesai date NOT NULL,
  status varchar(10) NOT NULL DEFAULT 'tawar' CHECK (status IN ('tawar', 'dipesan', 'keluar', 'kembali', 'batal')),
  keluar_pada date,
  tagih_dari date,
  henti_pada date,
  pengganti_dari uuid REFERENCES kontrak_unit(id),
  CHECK (selesai >= mulai),
  CONSTRAINT kontrak_unit_tidak_ganda EXCLUDE USING gist (alat_id WITH =, daterange(mulai, selesai, '[]') WITH &&) WHERE (tunggal AND status IN ('dipesan', 'keluar')),
  CONSTRAINT kontrak_unit_operator_tidak_ganda EXCLUDE USING gist (operator_id WITH =, daterange(mulai, selesai, '[]') WITH &&) WHERE (operator_id IS NOT NULL AND status IN ('dipesan', 'keluar'))
);
CREATE INDEX IF NOT EXISTS kontrak_unit_kontrak_idx ON kontrak_unit (kontrak_id);
CREATE INDEX IF NOT EXISTS kontrak_unit_alat_idx ON kontrak_unit (alat_id, mulai);

CREATE TABLE IF NOT EXISTS adendum_sewa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kontrak_id uuid NOT NULL REFERENCES kontrak_sewa(id),
  urut int NOT NULL,
  jenis varchar(12) NOT NULL CHECK (jenis IN ('perpanjang', 'ganti', 'pindah', 'batal')),
  uraian text NOT NULL,
  oleh varchar(100) NOT NULL,
  pada timestamp NOT NULL DEFAULT now(),
  UNIQUE (kontrak_id, urut)
);

CREATE TABLE IF NOT EXISTS serah_terima (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor varchar(30) NOT NULL UNIQUE,
  kontrak_id uuid NOT NULL REFERENCES kontrak_sewa(id),
  arah varchar(6) NOT NULL CHECK (arah IN ('keluar', 'masuk')),
  tanggal date NOT NULL,
  petugas varchar(100) NOT NULL,
  penerima varchar(100) NOT NULL,
  catatan text NOT NULL DEFAULT '',
  pada timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS serah_terima_kontrak_idx ON serah_terima (kontrak_id);

CREATE TABLE IF NOT EXISTS serah_unit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  serah_id uuid NOT NULL REFERENCES serah_terima(id),
  kontrak_unit_id uuid NOT NULL REFERENCES kontrak_unit(id),
  jumlah int NOT NULL CHECK (jumlah > 0),
  hour_meter numeric(10,1),
  kilometer int,
  bbm int CHECK (bbm BETWEEN 0 AND 100),
  periksa jsonb NOT NULL DEFAULT '[]',
  perlengkapan jsonb NOT NULL DEFAULT '[]',
  catatan text NOT NULL DEFAULT '',
  inspeksi_pada timestamp,
  inspeksi_oleh varchar(100),
  jumlah_hilang int NOT NULL DEFAULT 0 CHECK (jumlah_hilang >= 0 AND jumlah_hilang <= jumlah),
  no_bar varchar(30) UNIQUE
);
CREATE INDEX IF NOT EXISTS serah_unit_kontrak_unit_idx ON serah_unit (kontrak_unit_id);
CREATE INDEX IF NOT EXISTS serah_unit_serah_idx ON serah_unit (serah_id);

CREATE TABLE IF NOT EXISTS temuan_sewa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  serah_unit_id uuid NOT NULL REFERENCES serah_unit(id),
  uraian varchar(250) NOT NULL,
  golongan varchar(8) NOT NULL CHECK (golongan IN ('lama', 'aus', 'baru', 'hilang')),
  biaya numeric(15,2) NOT NULL DEFAULT 0 CHECK (biaya >= 0)
);
CREATE INDEX IF NOT EXISTS temuan_sewa_serah_idx ON temuan_sewa (serah_unit_id);

-- Foto dan tanda tangan sebagai biner WebP kecil. ref_id = serah_terima, serah_unit, temuan_sewa, atau jadwal_kirim.
CREATE TABLE IF NOT EXISTS foto_sewa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_id uuid NOT NULL,
  jenis varchar(12) NOT NULL CHECK (jenis IN ('foto', 'ttd_petugas', 'ttd_penyewa')),
  data bytea NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS foto_sewa_ref_idx ON foto_sewa (ref_id);

CREATE TABLE IF NOT EXISTS timesheet_sewa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kontrak_unit_id uuid NOT NULL REFERENCES kontrak_unit(id),
  tanggal date NOT NULL,
  hm_awal numeric(10,1),
  hm_akhir numeric(10,1),
  jam_kerja numeric(5,2) NOT NULL DEFAULT 0 CHECK (jam_kerja >= 0),
  jam_henti numeric(5,2) NOT NULL DEFAULT 0 CHECK (jam_henti >= 0),
  sebab varchar(10) CHECK (sebab IN ('hujan', 'rusak', 'penyewa')),
  operator varchar(100) NOT NULL DEFAULT '',
  paraf varchar(100) NOT NULL DEFAULT '',
  catatan varchar(250) NOT NULL DEFAULT '',
  oleh varchar(100) NOT NULL,
  pada timestamp NOT NULL DEFAULT now(),
  UNIQUE (kontrak_unit_id, tanggal),
  CHECK (jam_kerja + jam_henti <= 24),
  CHECK (hm_akhir >= hm_awal),
  CHECK (jam_henti = 0 OR sebab IS NOT NULL)
);

-- Rancangan hanya menyimpan batas tanggal dan baris tambahan; baris otomatis dibekukan saat diterbitkan menjadi faktur
CREATE TABLE IF NOT EXISTS tagihan_sewa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kontrak_id uuid NOT NULL REFERENCES kontrak_sewa(id),
  sampai date NOT NULL,
  akhir boolean NOT NULL DEFAULT false,
  status varchar(10) NOT NULL DEFAULT 'rancangan' CHECK (status IN ('rancangan', 'terbit')),
  no_faktur varchar(100) UNIQUE,
  terbit_pada timestamp,
  created_by varchar(100) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  CHECK ((status = 'terbit') = (no_faktur IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS tagihan_sewa_satu_rancangan ON tagihan_sewa (kontrak_id) WHERE status = 'rancangan';
CREATE INDEX IF NOT EXISTS tagihan_sewa_kontrak_idx ON tagihan_sewa (kontrak_id, sampai);

CREATE TABLE IF NOT EXISTS tagihan_sewa_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tagihan_id uuid NOT NULL REFERENCES tagihan_sewa(id) ON DELETE CASCADE,
  urut int NOT NULL DEFAULT 0,
  kontrak_unit_id uuid REFERENCES kontrak_unit(id),
  jenis varchar(12) NOT NULL CHECK (jenis IN ('sewa', 'minimum', 'mobilisasi', 'demobilisasi', 'denda', 'ganti', 'hilang', 'lain')),
  uraian varchar(250) NOT NULL,
  qty numeric(12,2) NOT NULL,
  satuan varchar(20) NOT NULL DEFAULT '',
  harga numeric(15,2) NOT NULL,
  total numeric(15,2) NOT NULL,
  manual boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS tagihan_sewa_baris_tagihan_idx ON tagihan_sewa_baris (tagihan_id);
CREATE INDEX IF NOT EXISTS tagihan_sewa_baris_unit_idx ON tagihan_sewa_baris (kontrak_unit_id);

-- Uang titipan (deposit, 2-1600) dan sewa dibayar di muka (2-1650). Saldo = masuk - pakai - kembali yang tidak dibatalkan.
CREATE TABLE IF NOT EXISTS titipan_sewa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor varchar(30) NOT NULL UNIQUE,
  kontrak_id uuid NOT NULL REFERENCES kontrak_sewa(id),
  jenis varchar(8) NOT NULL CHECK (jenis IN ('deposit', 'dimuka')),
  arah varchar(8) NOT NULL CHECK (arah IN ('masuk', 'pakai', 'kembali')),
  jumlah numeric(15,2) NOT NULL CHECK (jumlah > 0),
  metode varchar(10),
  tanggal timestamp NOT NULL,
  no_faktur varchar(100),
  mutasi_id uuid UNIQUE,
  jurnal_id uuid,
  batal_pada timestamp,
  oleh varchar(100) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS titipan_sewa_kontrak_idx ON titipan_sewa (kontrak_id);
CREATE INDEX IF NOT EXISTS titipan_sewa_faktur_idx ON titipan_sewa (no_faktur) WHERE no_faktur IS NOT NULL;

CREATE TABLE IF NOT EXISTS jadwal_kirim (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  no_sj varchar(30) NOT NULL UNIQUE,
  jenis varchar(8) NOT NULL CHECK (jenis IN ('kirim', 'jemput')),
  mulai timestamp NOT NULL,
  selesai timestamp NOT NULL,
  kontrak_id uuid REFERENCES kontrak_sewa(id),
  tujuan varchar(250) NOT NULL,
  muatan varchar(500) NOT NULL,
  truk varchar(30) NOT NULL,
  sopir varchar(100) NOT NULL,
  status varchar(10) NOT NULL DEFAULT 'terjadwal' CHECK (status IN ('terjadwal', 'selesai', 'batal')),
  penerima varchar(100),
  selesai_pada timestamp,
  oleh varchar(100) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  CHECK (selesai > mulai),
  CONSTRAINT jadwal_kirim_truk_bentrok EXCLUDE USING gist (truk WITH =, tsrange(mulai, selesai) WITH &&) WHERE (status <> 'batal')
);
CREATE INDEX IF NOT EXISTS jadwal_kirim_mulai_idx ON jadwal_kirim (mulai);

ALTER TABLE operator_alat ENABLE ROW LEVEL SECURITY;
ALTER TABLE kontrak_sewa ENABLE ROW LEVEL SECURITY;
ALTER TABLE kontrak_unit ENABLE ROW LEVEL SECURITY;
ALTER TABLE adendum_sewa ENABLE ROW LEVEL SECURITY;
ALTER TABLE serah_terima ENABLE ROW LEVEL SECURITY;
ALTER TABLE serah_unit ENABLE ROW LEVEL SECURITY;
ALTER TABLE temuan_sewa ENABLE ROW LEVEL SECURITY;
ALTER TABLE foto_sewa ENABLE ROW LEVEL SECURITY;
ALTER TABLE timesheet_sewa ENABLE ROW LEVEL SECURITY;
ALTER TABLE tagihan_sewa ENABLE ROW LEVEL SECURITY;
ALTER TABLE tagihan_sewa_baris ENABLE ROW LEVEL SECURITY;
ALTER TABLE titipan_sewa ENABLE ROW LEVEL SECURITY;
ALTER TABLE jadwal_kirim ENABLE ROW LEVEL SECURITY;

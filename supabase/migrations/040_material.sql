-- 040: material Mode Persewaan: satuan, harga bertingkat, harga per pabrik, pesanan bertahap, kredit pelanggan, sertifikat.
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS satuan_dasar varchar(20);
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS satuan_utama varchar(20);
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS umur_maks_hari int CHECK (umur_maks_hari > 0);
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS tumpukan_maks int CHECK (tumpukan_maks > 0);
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS wajib_sertifikat boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS satuan_barang (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku varchar(50) NOT NULL REFERENCES inventory(sku) ON DELETE CASCADE,
  nama varchar(20) NOT NULL,
  isi numeric(14,4) CHECK (isi > 0),
  UNIQUE (sku, nama)
);
CREATE TABLE IF NOT EXISTS harga_tingkat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku varchar(50) NOT NULL REFERENCES inventory(sku) ON DELETE CASCADE,
  nama varchar(30) NOT NULL,
  min_qty int NOT NULL CHECK (min_qty > 1),
  harga numeric(15,2) NOT NULL CHECK (harga > 0),
  UNIQUE (sku, min_qty)
);
CREATE TABLE IF NOT EXISTS harga_khusus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku varchar(50) NOT NULL REFERENCES inventory(sku) ON DELETE CASCADE,
  kontak_id uuid NOT NULL REFERENCES kontak(id) ON DELETE CASCADE,
  proyek_id uuid REFERENCES proyek(id) ON DELETE CASCADE,
  harga numeric(15,2) NOT NULL CHECK (harga > 0),
  mulai date NOT NULL,
  sampai date CHECK (sampai >= mulai),
  created_by varchar(50) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS harga_khusus_sku_idx ON harga_khusus (sku, kontak_id);
CREATE TABLE IF NOT EXISTS harga_pabrik (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku varchar(50) NOT NULL REFERENCES inventory(sku) ON DELETE CASCADE,
  supplier varchar(150) NOT NULL,
  harga numeric(15,2) NOT NULL CHECK (harga > 0),
  satuan varchar(20) NOT NULL,
  isi numeric(14,4) NOT NULL CHECK (isi > 0),
  waktu_kirim_hari int CHECK (waktu_kirim_hari >= 0),
  berlaku_sejak date NOT NULL,
  created_by varchar(50) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS harga_pabrik_sku_idx ON harga_pabrik (sku, supplier, berlaku_sejak DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS pesanan_jual (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  no_pesanan varchar(50) NOT NULL UNIQUE,
  tanggal timestamp NOT NULL,
  kontak_id uuid NOT NULL REFERENCES kontak(id),
  pelanggan varchar(150) NOT NULL,
  proyek_id uuid REFERENCES proyek(id),
  alamat text NOT NULL DEFAULT '',
  salesman varchar(100),
  cabang varchar(50) NOT NULL DEFAULT 'Pusat',
  catatan text,
  batal_pada timestamp,
  created_by varchar(50) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pesanan_jual_baris (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pesanan_id uuid NOT NULL REFERENCES pesanan_jual(id) ON DELETE CASCADE,
  sku varchar(50) NOT NULL,
  nama_barang varchar(150) NOT NULL,
  qty int NOT NULL CHECK (qty > 0),
  satuan varchar(20) NOT NULL,
  isi numeric(14,4) NOT NULL CHECK (isi > 0),
  harga numeric(18,6) NOT NULL CHECK (harga >= 0),
  tingkat varchar(50) NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS pesanan_jual_baris_idx ON pesanan_jual_baris (pesanan_id);

ALTER TABLE faktur_penjualan ADD COLUMN IF NOT EXISTS pesanan_id uuid REFERENCES pesanan_jual(id);
ALTER TABLE faktur_penjualan ADD COLUMN IF NOT EXISTS proyek_id uuid REFERENCES proyek(id);
ALTER TABLE faktur_penjualan ADD COLUMN IF NOT EXISTS no_sj varchar(50);

ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS satuan_input varchar(20);
ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS qty_input numeric(14,4);
ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS tingkat_harga varchar(50);
ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS langsung boolean NOT NULL DEFAULT false;
ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS pesanan_baris_id uuid REFERENCES pesanan_jual_baris(id);
CREATE INDEX IF NOT EXISTS barang_keluar_pesanan_idx ON barang_keluar (pesanan_baris_id) WHERE pesanan_baris_id IS NOT NULL;

ALTER TABLE po_loading ADD COLUMN IF NOT EXISTS divisi varchar(30) NOT NULL DEFAULT 'MANUFAKTUR';
ALTER TABLE po_loading_items ADD COLUMN IF NOT EXISTS satuan_input varchar(20);
ALTER TABLE po_loading_items ADD COLUMN IF NOT EXISTS isi numeric(14,4);
ALTER TABLE po_loading_items ADD COLUMN IF NOT EXISTS harga numeric(15,2);

ALTER TABLE barang_masuk ADD COLUMN IF NOT EXISTS satuan_input varchar(20);
ALTER TABLE barang_masuk ADD COLUMN IF NOT EXISTS qty_input numeric(14,4);
ALTER TABLE barang_masuk ADD COLUMN IF NOT EXISTS ppn numeric(15,2) NOT NULL DEFAULT 0;
ALTER TABLE barang_masuk ADD COLUMN IF NOT EXISTS langsung boolean NOT NULL DEFAULT false;
ALTER TABLE barang_masuk ADD COLUMN IF NOT EXISTS faktur_jual varchar(100);
ALTER TABLE barang_masuk ADD COLUMN IF NOT EXISTS po_item_id uuid REFERENCES po_loading_items(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS barang_masuk_faktur_jual_idx ON barang_masuk (faktur_jual) WHERE faktur_jual IS NOT NULL;

CREATE TABLE IF NOT EXISTS sertifikat_material (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barang_masuk_id uuid NOT NULL REFERENCES barang_masuk(id) ON DELETE CASCADE,
  nama varchar(150) NOT NULL,
  data text NOT NULL,
  oleh varchar(50) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sertifikat_material_masuk_idx ON sertifikat_material (barang_masuk_id);

ALTER TABLE diskon_request ADD COLUMN IF NOT EXISTS divisi varchar(30) NOT NULL DEFAULT 'MANUFAKTUR';
ALTER TABLE diskon_request ADD COLUMN IF NOT EXISTS kontak_id uuid REFERENCES kontak(id) ON DELETE CASCADE;
ALTER TABLE diskon_request ADD COLUMN IF NOT EXISTS harga numeric(18,6) CHECK (harga > 0);
ALTER TABLE diskon_request ADD COLUMN IF NOT EXISTS dipakai varchar(100);

ALTER TABLE kontak ADD COLUMN IF NOT EXISTS batas_piutang numeric(15,2) CHECK (batas_piutang >= 0);
ALTER TABLE kontak ADD COLUMN IF NOT EXISTS status_kredit varchar(10) NOT NULL DEFAULT 'normal' CHECK (status_kredit IN ('normal', 'tahan', 'hitam'));
ALTER TABLE kontak ADD COLUMN IF NOT EXISTS catatan_kredit text;

ALTER TABLE satuan_barang ENABLE ROW LEVEL SECURITY;
ALTER TABLE harga_tingkat ENABLE ROW LEVEL SECURITY;
ALTER TABLE harga_khusus ENABLE ROW LEVEL SECURITY;
ALTER TABLE harga_pabrik ENABLE ROW LEVEL SECURITY;
ALTER TABLE pesanan_jual ENABLE ROW LEVEL SECURITY;
ALTER TABLE pesanan_jual_baris ENABLE ROW LEVEL SECURITY;
ALTER TABLE sertifikat_material ENABLE ROW LEVEL SECURITY;

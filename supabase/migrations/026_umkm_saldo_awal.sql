-- 026: Mode Gudang UMKM. Catatan Saldo Awal (stok, uang, hutang lama, bon lama) agar bisa dilihat dan dibatalkan.
-- Tabel baru, RLS aktif tanpa policy (hanya server yang mengakses). Aman diulang.
CREATE TABLE IF NOT EXISTS saldo_awal (
  id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  jenis           varchar(10)   NOT NULL CHECK (jenis IN ('stok', 'uang', 'hutang', 'bon', 'selesai')),
  uraian          varchar(250)  NOT NULL,
  sku             varchar(50),
  qty             integer,
  jumlah          numeric(15, 2) NOT NULL DEFAULT 0 CHECK (jumlah >= 0),
  rujukan         varchar(100),          -- hutang_supplier.id atau faktur_penjualan.no_faktur
  jurnal_id       uuid,
  dibuat_oleh     varchar(50),
  dibuat_pada     timestamp     NOT NULL DEFAULT now(),
  dibatalkan_pada timestamp,
  dibatalkan_oleh varchar(50)
);
CREATE INDEX IF NOT EXISTS saldo_awal_jenis_idx ON saldo_awal (jenis, dibuat_pada DESC);
ALTER TABLE saldo_awal ENABLE ROW LEVEL SECURITY;

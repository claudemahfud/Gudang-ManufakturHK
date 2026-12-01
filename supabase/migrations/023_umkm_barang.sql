-- 023: Mode Gudang UMKM. Kontak terpisah per usaha, asal pembelian dari pasar, dan cara bayar pembelian.
-- Hanya menambah kolom berbawaan (data lama tetap terbaca seperti sekarang). Aman diulang.
ALTER TABLE kontak ADD COLUMN IF NOT EXISTS divisi varchar(30) NOT NULL DEFAULT 'SEMUA';
ALTER TABLE barang_masuk ADD COLUMN IF NOT EXISTS nama_pasar varchar(150);
ALTER TABLE barang_masuk ADD COLUMN IF NOT EXISTS sumber_beli varchar(10) NOT NULL DEFAULT 'suplier';
ALTER TABLE barang_masuk ADD COLUMN IF NOT EXISTS metode_bayar varchar(10) NOT NULL DEFAULT 'tunai';
ALTER TABLE barang_masuk DROP CONSTRAINT IF EXISTS barang_masuk_sumber_beli_check;
ALTER TABLE barang_masuk ADD CONSTRAINT barang_masuk_sumber_beli_check CHECK (sumber_beli IN ('suplier', 'pasar'));
ALTER TABLE barang_masuk DROP CONSTRAINT IF EXISTS barang_masuk_metode_bayar_check;
ALTER TABLE barang_masuk ADD CONSTRAINT barang_masuk_metode_bayar_check CHECK (metode_bayar IN ('tunai', 'transfer'));

-- Kolom "diterima oleh" & foto penerimaan sudah ada di skema aplikasi (schema.ts) tetapi belum di database,
-- sehingga semua query barang_rusak dan mutasi_barang gagal. Aman dijalankan ulang.
ALTER TABLE barang_rusak
  ADD COLUMN IF NOT EXISTS diterima_oleh varchar(100),
  ADD COLUMN IF NOT EXISTS foto_penerimaan text;
ALTER TABLE mutasi_barang
  ADD COLUMN IF NOT EXISTS diterima_oleh varchar(100),
  ADD COLUMN IF NOT EXISTS foto_penerimaan text;

-- 029: Shift kasir F&B. Cash opname menjadi shift (status 'buka' sampai ditutup);
-- penjualan kasir mencatat cara bayar dan shift. Hanya menambah; aman diulang.
ALTER TABLE cash_opname ADD COLUMN IF NOT EXISTS cabang       varchar(50) NOT NULL DEFAULT 'Pusat';
ALTER TABLE cash_opname ADD COLUMN IF NOT EXISTS ditutup_pada timestamp;
CREATE UNIQUE INDEX IF NOT EXISTS cash_opname_satu_shift_buka ON cash_opname (created_by) WHERE status = 'buka';

ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS metode_bayar varchar(15);
ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS shift_id     uuid REFERENCES cash_opname (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS barang_keluar_shift_idx ON barang_keluar (shift_id) WHERE shift_id IS NOT NULL;

-- penjualan lama: cara bayar hanya tersimpan di keterangan
UPDATE barang_keluar SET metode_bayar = substring(keterangan from '^POS Checkout \(([A-Za-z]+)\)')
WHERE channel = 'POS' AND metode_bayar IS NULL;

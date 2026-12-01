-- 024: Mode Gudang UMKM. Penjualan & pembayaran bon lewat QRIS, dan pembatalan pembayaran bon.
-- Hanya melonggarkan aturan dan menambah kolom. Aman diulang.
ALTER TABLE faktur_penjualan DROP CONSTRAINT IF EXISTS faktur_penjualan_metode_bayar_check;
ALTER TABLE faktur_penjualan ADD CONSTRAINT faktur_penjualan_metode_bayar_check
  CHECK (metode_bayar IN ('tunai', 'transfer', 'qris', 'tempo'));

-- jurnal_id: jurnal milik satu pembayaran, agar bisa dibalik sendiri-sendiri
ALTER TABLE piutang_mutasi ADD COLUMN IF NOT EXISTS jurnal_id uuid;
ALTER TABLE piutang_mutasi ADD COLUMN IF NOT EXISTS pembalik_dari uuid;
-- satu pembayaran hanya bisa dibatalkan sekali, juga bila dua permintaan datang bersamaan
CREATE UNIQUE INDEX IF NOT EXISTS piutang_mutasi_pembalik_dari_key ON piutang_mutasi (pembalik_dari) WHERE pembalik_dari IS NOT NULL;

ALTER TABLE piutang_mutasi DROP CONSTRAINT IF EXISTS piutang_mutasi_metode_check;
ALTER TABLE piutang_mutasi ADD CONSTRAINT piutang_mutasi_metode_check CHECK (metode IN ('tunai', 'transfer', 'qris'));
ALTER TABLE piutang_mutasi DROP CONSTRAINT IF EXISTS piutang_mutasi_jenis_check;
ALTER TABLE piutang_mutasi ADD CONSTRAINT piutang_mutasi_jenis_check
  CHECK (jenis IN ('bayar', 'ubah_tempo', 'retur', 'refund', 'batal_retur', 'batal_refund', 'batal_bayar'));
ALTER TABLE piutang_mutasi DROP CONSTRAINT IF EXISTS piutang_mutasi_check;
ALTER TABLE piutang_mutasi ADD CONSTRAINT piutang_mutasi_check CHECK (
  (jenis = 'bayar' AND jumlah > 0 AND metode IS NOT NULL)
  OR (jenis = 'ubah_tempo' AND jumlah = 0 AND jatuh_tempo_baru IS NOT NULL)
  OR (jenis IN ('retur', 'batal_retur') AND jumlah > 0)
  OR (jenis IN ('refund', 'batal_refund') AND jumlah > 0 AND metode IS NOT NULL)
  OR (jenis = 'batal_bayar' AND jumlah > 0 AND metode IS NOT NULL AND pembalik_dari IS NOT NULL)
);

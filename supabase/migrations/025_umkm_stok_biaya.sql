-- 025: Mode Gudang UMKM. Barang dipakai sendiri/bonus, Stock Balancing, dan batal bayar hutang suplier.
-- Hanya menambah akun, kolom, dan penjaga riwayat. Aman diulang.
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan) VALUES
  ('5-1500', 'Barang Dipakai Sendiri & Bonus', 'BEBAN', 'D', '5-0000', 'Harga Pokok Penjualan', 'OPERASI', true, 735)
ON CONFLICT (kode) DO NOTHING;

ALTER TABLE stok_fisik_sesi ADD COLUMN IF NOT EXISTS divisi varchar(30) NOT NULL DEFAULT 'UMKM';
ALTER TABLE stok_fisik_sesi ADD COLUMN IF NOT EXISTS pembalik_dari uuid;
-- satu hitungan hanya bisa dibatalkan sekali
CREATE UNIQUE INDEX IF NOT EXISTS stok_fisik_sesi_pembalik_dari_key ON stok_fisik_sesi (pembalik_dari) WHERE pembalik_dari IS NOT NULL;
ALTER TABLE stok_fisik ADD COLUMN IF NOT EXISTS nilai numeric(15, 2) NOT NULL DEFAULT 0;
ALTER TABLE stok_fisik ADD COLUMN IF NOT EXISTS alasan varchar(20) NOT NULL DEFAULT 'belum_tahu';

-- Riwayat hitungan tidak boleh diubah atau dihapus. Reset Total memakai TRUNCATE, yang tidak memicu penjaga ini.
CREATE OR REPLACE FUNCTION stok_fisik_tak_boleh_diubah() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'Riwayat Stock Balancing tidak bisa diubah atau dihapus. Batalkan dengan catatan pembalik.';
END
$$;
DROP TRIGGER IF EXISTS stok_fisik_jaga ON stok_fisik;
CREATE TRIGGER stok_fisik_jaga BEFORE UPDATE OR DELETE ON stok_fisik FOR EACH ROW EXECUTE FUNCTION stok_fisik_tak_boleh_diubah();

ALTER TABLE hutang_bayar ADD COLUMN IF NOT EXISTS jurnal_id uuid;
ALTER TABLE hutang_bayar ADD COLUMN IF NOT EXISTS dibatalkan_pada timestamp;
ALTER TABLE hutang_bayar ADD COLUMN IF NOT EXISTS dibatalkan_oleh varchar(50);

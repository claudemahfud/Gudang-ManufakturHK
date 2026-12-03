-- 027: Menu F&B (kategori, grup varian, tambahan, metode stok, foto) dan pemakaian bahan per baris penjualan.
-- Hanya menambah kolom/tabel; data lama tidak berubah. Aman diulang.
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS kategori     varchar(50);
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS grup_menu    varchar(100);
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS metode_stok  varchar(15) NOT NULL DEFAULT 'stok_jadi'
  CHECK (metode_stok IN ('stok_jadi', 'saat_dipesan'));
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS tambahan     boolean NOT NULL DEFAULT false;
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS tampil_kasir boolean;            -- NULL = otomatis
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS foto_versi   integer NOT NULL DEFAULT 0; -- 0 = tanpa foto

-- {"bahan":[{"sku":"..","qty":1}],"biayaBahan":0,"biayaLain":0}; hanya untuk menu 'saat_dipesan'
ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS pakai_bahan jsonb;

CREATE TABLE IF NOT EXISTS menu_foto (
  sku  varchar(50) PRIMARY KEY REFERENCES inventory (sku) ON DELETE CASCADE ON UPDATE CASCADE,
  foto text        NOT NULL
);
ALTER TABLE menu_foto ENABLE ROW LEVEL SECURITY;

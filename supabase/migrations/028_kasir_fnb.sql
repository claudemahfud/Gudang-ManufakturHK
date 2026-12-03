-- 028: Kasir F&B (pajak, layanan, pembulatan, tipe pesanan, meja, pesanan tersimpan). Hanya menambah. Aman diulang.
ALTER TABLE pengaturan_perusahaan ADD COLUMN IF NOT EXISTS kasir_pajak_persen   numeric(5, 2) NOT NULL DEFAULT 0 CHECK (kasir_pajak_persen BETWEEN 0 AND 100);
ALTER TABLE pengaturan_perusahaan ADD COLUMN IF NOT EXISTS kasir_layanan_persen numeric(5, 2) NOT NULL DEFAULT 0 CHECK (kasir_layanan_persen BETWEEN 0 AND 100);
ALTER TABLE pengaturan_perusahaan ADD COLUMN IF NOT EXISTS kasir_pembulatan     integer       NOT NULL DEFAULT 0 CHECK (kasir_pembulatan IN (0, 100, 500, 1000));

ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS tipe_pesanan varchar(20);
ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS meja         varchar(30);
ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS biaya_kasir  jsonb; -- {"layanan":0,"pajak":0,"pembulatan":0}

CREATE TABLE IF NOT EXISTS pesanan_tahan (
  id          uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  cabang      varchar(50)  NOT NULL,
  tipe        varchar(20)  NOT NULL,
  meja        varchar(30),
  pelanggan   varchar(150),
  catatan     varchar(250),
  isi         jsonb        NOT NULL,
  dibuat_oleh varchar(50),
  dibuat_pada timestamp    NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pesanan_tahan_cabang_idx ON pesanan_tahan (cabang, dibuat_pada);
ALTER TABLE pesanan_tahan ENABLE ROW LEVEL SECURITY;

INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan) VALUES
  ('2-1250', 'Pajak Restoran (PB1)', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 325),
  ('4-1500', 'Pendapatan Biaya Layanan', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 645)
ON CONFLICT (kode) DO NOTHING;
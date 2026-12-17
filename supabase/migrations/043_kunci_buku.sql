-- 043: kunci bulan. Jurnal bertanggal sampai bulan `sampai` (YYYY-MM, WIB) ditolak untuk Mode tersebut.
-- Baris dibuat saat bulan pertama dikunci; tanpa baris berarti belum ada bulan yang terkunci.

CREATE TABLE IF NOT EXISTS kunci_buku (
  entitas varchar(12) PRIMARY KEY,
  sampai char(7) CHECK (sampai ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  diubah_oleh varchar(100),
  diubah_pada timestamp
);

ALTER TABLE kunci_buku ENABLE ROW LEVEL SECURITY;

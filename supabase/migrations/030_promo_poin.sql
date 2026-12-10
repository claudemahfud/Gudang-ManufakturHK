-- 030: Promo dan poin pelanggan kasir F&B. Hanya menambah; aman diulang.
CREATE TABLE IF NOT EXISTS promo (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  nama        varchar(80)   NOT NULL,
  kode        varchar(30),
  tipe        varchar(10)   NOT NULL CHECK (tipe IN ('persen', 'rupiah')),
  nilai       numeric(15,2) NOT NULL CHECK (nilai > 0 AND (tipe <> 'persen' OR nilai <= 100)),
  min_belanja numeric(15,2) NOT NULL DEFAULT 0 CHECK (min_belanja >= 0),
  mulai       date,
  selesai     date,
  aktif       boolean       NOT NULL DEFAULT true,
  dibuat_pada timestamp     NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS promo_kode_unik ON promo (upper(kode)) WHERE kode IS NOT NULL;
ALTER TABLE promo ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS poin_mutasi (
  id         uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  kontak_id  uuid         NOT NULL REFERENCES kontak (id) ON DELETE CASCADE,
  trx_id     varchar(50),
  poin       integer      NOT NULL,
  keterangan varchar(150),
  created_by varchar(50),
  created_at timestamp    NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS poin_mutasi_kontak_idx ON poin_mutasi (kontak_id);
ALTER TABLE poin_mutasi ENABLE ROW LEVEL SECURITY;

ALTER TABLE pengaturan_perusahaan ADD COLUMN IF NOT EXISTS poin_belanja integer NOT NULL DEFAULT 0 CHECK (poin_belanja >= 0);
ALTER TABLE pengaturan_perusahaan ADD COLUMN IF NOT EXISTS poin_nilai   integer NOT NULL DEFAULT 0 CHECK (poin_nilai >= 0);

ALTER TABLE barang_keluar ADD COLUMN IF NOT EXISTS promo_kasir jsonb;

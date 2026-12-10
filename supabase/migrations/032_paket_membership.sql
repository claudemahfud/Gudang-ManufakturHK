-- Paket per mode, paket aktif + masa aktif, dan daftar membership (pembeli langganan).
-- Kolom lama langganan.kunci tidak dipakai lagi (kunci dihitung dari paket & aktif);
-- tidak dihapus agar versi aplikasi lama tetap jalan selama deploy.
ALTER TABLE langganan ADD COLUMN IF NOT EXISTS paket jsonb NOT NULL DEFAULT '{}';
ALTER TABLE langganan ADD COLUMN IF NOT EXISTS aktif jsonb NOT NULL DEFAULT '{}';

-- Paket awal (bisa diubah Administrator). Belum ada yang diaktifkan: tidak ada yang terkunci.
UPDATE langganan SET paket = '{
  "MANUFAKTUR": [
    {"id":"basic","nama":"Basic","fitur":["laporan"]},
    {"id":"pro","nama":"Pro","fitur":["laporan","hutang-piutang","po-loading","ekspedisi","mutasi"]},
    {"id":"full","nama":"Full","fitur":["laporan","hutang-piutang","po-loading","ekspedisi","mutasi","salesman","akuntansi"]}
  ],
  "FNB": [
    {"id":"basic","nama":"Basic","fitur":["laporan","resep"]},
    {"id":"pro","nama":"Pro","fitur":["laporan","resep","hutang-piutang","promo","produksi"]},
    {"id":"full","nama":"Full","fitur":["laporan","resep","hutang-piutang","promo","produksi","franchise","mutasi","akuntansi"]}
  ],
  "UMKM": [
    {"id":"basic","nama":"Basic","fitur":["laporan"]},
    {"id":"pro","nama":"Pro","fitur":["laporan","hutang-piutang","kas"]},
    {"id":"full","nama":"Full","fitur":["laporan","hutang-piutang","kas","balancing"]}
  ]
}'::jsonb
WHERE id = 1 AND paket = '{}'::jsonb;

CREATE TABLE IF NOT EXISTS membership (
  id serial PRIMARY KEY,
  nama_usaha text NOT NULL,
  pemilik text NOT NULL DEFAULT '',
  hp text NOT NULL DEFAULT '',
  mode text NOT NULL CHECK (mode IN ('MANUFAKTUR', 'FNB', 'UMKM')),
  paket text NOT NULL DEFAULT '',
  mulai date,
  sampai date,
  alamat text NOT NULL DEFAULT '',
  catatan text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
ALTER TABLE membership ENABLE ROW LEVEL SECURITY;

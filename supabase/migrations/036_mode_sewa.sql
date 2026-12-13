-- 036: Mode Persewaan Alat & Material (SEWA), usaha terpisah dengan buku besar sendiri.
ALTER TABLE jurnal DROP CONSTRAINT IF EXISTS jurnal_entitas_check;
ALTER TABLE jurnal ADD CONSTRAINT jurnal_entitas_check CHECK (entitas IN ('MANUFAKTUR', 'FNB', 'UMKM', 'SEWA'));

-- Tabel membership hanya ada di database utama, tidak di database member.
DO $$
DECLARE nama text;
BEGIN
  IF to_regclass('public.membership') IS NOT NULL THEN
    FOR nama IN SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.membership'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%UMKM%'
    LOOP
      EXECUTE format('ALTER TABLE public.membership DROP CONSTRAINT %I', nama);
    END LOOP;
    ALTER TABLE public.membership ADD CONSTRAINT membership_mode_check CHECK (mode IN ('MANUFAKTUR', 'FNB', 'UMKM', 'SEWA'));
  END IF;
END $$;

INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan) VALUES
  ('1-1750', 'PPh 23 Dibayar Dimuka', 'ASET', 'D', '1-0000', 'Aset Lancar', 'OPERASI', true, 155),
  ('1-2150', 'Alat Disewakan', 'ASET', 'D', '1-0000', 'Aset Tetap', 'INVESTASI', true, 215),
  ('2-1600', 'Uang Titipan Penyewa', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 345),
  ('2-1650', 'Sewa Diterima Dimuka', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 346),
  ('2-2200', 'Hutang Pembelian Alat', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Jangka Panjang', 'PENDANAAN', true, 420),
  ('4-1600', 'Pendapatan Sewa Alat', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 646),
  ('4-1650', 'Pendapatan Mobilisasi & Operator', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 647),
  ('4-1700', 'Pendapatan Denda & Ganti Rugi', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 648),
  ('4-9100', 'Laba atau Rugi Pelepasan Alat', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Lain', 'INVESTASI', true, 695),
  ('6-2300', 'Beban Bunga', 'BEBAN', 'D', '5-0000', 'Beban Lain', 'OPERASI', true, 930)
ON CONFLICT (kode) DO NOTHING;

ALTER TABLE pengaturan_perusahaan ADD COLUMN IF NOT EXISTS sewa_ppn boolean NOT NULL DEFAULT false;
ALTER TABLE pengaturan_perusahaan ADD COLUMN IF NOT EXISTS sewa_pph23 boolean NOT NULL DEFAULT false;

-- Paket awal Persewaan; paket yang sudah diatur Administrator tidak disentuh.
UPDATE langganan SET paket = paket || '{
  "SEWA": [
    {"id":"basic","nama":"Standart","fitur":["laporan","alat"]},
    {"id":"pro","nama":"Profesional","fitur":["laporan","alat","rak","hutang-piutang","kas"]},
    {"id":"full","nama":"Platinum+","fitur":["laporan","alat","rak","hutang-piutang","kas","mutasi","akuntansi"]}
  ]
}'::jsonb
WHERE id = 1 AND NOT paket ? 'SEWA';
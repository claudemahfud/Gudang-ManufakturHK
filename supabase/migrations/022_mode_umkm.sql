-- 022: Mode Gudang UMKM. Buku besar menerima entitas UMKM (usaha terpisah dari MANUFAKTUR dan FNB).
-- Aman diulang.
ALTER TABLE jurnal DROP CONSTRAINT IF EXISTS jurnal_entitas_check;
ALTER TABLE jurnal ADD CONSTRAINT jurnal_entitas_check CHECK (entitas IN ('MANUFAKTUR', 'FNB', 'UMKM'));

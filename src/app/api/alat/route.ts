import { asc } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { jenisAlat } from '@/shared/lib/db/schema';
import { bolehHargaAlat, ROLES_PEMBUKUAN } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { daftarDokumen, daftarUnit } from '@/shared/lib/alat-lihat';
import { lokasiTerakhir } from '@/shared/lib/pindai';
import { ruteSewa } from '@/shared/lib/sewa-api';

// GET /api/alat: unit, dokumen, lokasi terakhir. Harga hanya untuk pimpinan dan Finance.
export const GET = ruteSewa('ALAT_GET', undefined, async ({ user }) => {
  const harga = bolehHargaAlat(user);
  const [unit, dokumen, lokasi, jenis] = await Promise.all([
    daftarUnit(db, harga), daftarDokumen(db), lokasiTerakhir(db),
    db.select({ id: jenisAlat.id, nama: jenisAlat.nama, pola: jenisAlat.pola, umurBulan: jenisAlat.umurBulan }).from(jenisAlat).orderBy(asc(jenisAlat.nama)),
  ]);
  return { unit, dokumen, lokasi, jenis, hak: { harga, pimpinan: punyaRole(user, ROLES_PEMBUKUAN), setuju: punyaRole(user, ['Direktur Utama']) } };
});

import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { barangMasuk, logs, sertifikatMaterial } from '@/shared/lib/db/schema';
import { bacaSertifikat, cabangLihat, ROLES_MATERIAL, ROLES_MATERIAL_TERIMA } from '@/shared/lib/material-api';
import { badan, ruteSewa, wajibUuid, type Konteks } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// Sertifikat satu penerimaan. GET lampiran | POST {berkas: []} tambah
async function wajibMasuk(id: string, user: Konteks['user']) {
  const cabang = cabangLihat(user);
  const [m] = await db.select({ id: barangMasuk.id, namaBarang: barangMasuk.namaBarang, noFaktur: barangMasuk.noFaktur }).from(barangMasuk)
    .where(and(eq(barangMasuk.id, wajibUuid(id, 'Barang masuk')), eq(barangMasuk.divisi, 'SEWA'), cabang ? eq(barangMasuk.cabang, cabang) : undefined)).limit(1);
  if (!m) throw new BusinessError('Barang masuk tidak ditemukan', 404);
  return m;
}

export const GET = ruteSewa('SERTIFIKAT_GET', ROLES_MATERIAL, async ({ user, params }) => {
  const m = await wajibMasuk(params.id, user);
  return db.select({ id: sertifikatMaterial.id, nama: sertifikatMaterial.nama, data: sertifikatMaterial.data }).from(sertifikatMaterial).where(eq(sertifikatMaterial.barangMasukId, m.id)).orderBy(asc(sertifikatMaterial.createdAt));
});

export const POST = ruteSewa('SERTIFIKAT_POST', ROLES_MATERIAL_TERIMA, async ({ req, user, pelaku, params }) => {
  const m = await wajibMasuk(params.id, user);
  const berkas = await bacaSertifikat((await badan(req)).berkas);
  if (!berkas.length) throw new BusinessError('Pilih berkas sertifikat');
  await db.transaction(async (tx) => {
    await tx.insert(sertifikatMaterial).values(berkas.map((s) => ({ barangMasukId: m.id, ...s, oleh: pelaku.nama.slice(0, 50) })));
    await tx.insert(logs).values({ user: pelaku.nama, aksi: 'TAMBAH_SERTIFIKAT', detail: `${berkas.length} berkas untuk ${m.namaBarang}, faktur ${m.noFaktur ?? '-'}` });
  });
});

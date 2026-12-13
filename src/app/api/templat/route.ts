import { asc, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { alat, jenisAlat, logs, pembelianAlatBaris, rencanaBeli } from '@/shared/lib/db/schema';
import { ROLES_PEMBUKUAN } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { angkaAtauNull, angka, badan, ruteSewa, teks } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// Templat jenis alat. Sakelar surat K3 dan lisensi hanya diubah Direktur Utama.
export const GET = ruteSewa('TEMPLAT_GET', ROLES_PEMBUKUAN, async ({ user }) => ({
  jenis: await db.select().from(jenisAlat).orderBy(asc(jenisAlat.nama)),
  bolehSakelar: punyaRole(user, ['Direktur Utama']),
}));

export const POST = ruteSewa('TEMPLAT_POST', ROLES_PEMBUKUAN, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  const nama = teks(b.nama, 100);
  if (!nama) throw new BusinessError('Nama jenis alat wajib diisi');
  const umurBulan = angkaAtauNull(b.umurBulan);
  if (umurBulan !== null && (!Number.isInteger(umurBulan) || umurBulan < 1 || umurBulan > 600)) throw new BusinessError('Umur pakai harus 1 sampai 600 bulan');
  const wajibK3 = b.wajibK3 === true;
  const wajibLisensi = b.wajibLisensi === true;
  const direktur = punyaRole(user, ['Direktur Utama']);

  return db.transaction(async (tx) => {
    const semua = await tx.select().from(jenisAlat);
    const id = b.id === undefined || b.id === null ? null : angka(b.id);
    const lama = id === null ? null : semua.find((j) => j.id === id);
    if (id !== null && !lama) throw new BusinessError('Jenis alat tidak ditemukan', 404);
    if (semua.some((j) => j.id !== id && j.nama.toLowerCase() === nama.toLowerCase())) throw new BusinessError(`Jenis ${nama} sudah ada`, 409);
    const sakelarBerubah = wajibK3 !== (lama?.wajibK3 ?? false) || wajibLisensi !== (lama?.wajibLisensi ?? false);
    if (sakelarBerubah && !direktur) throw new BusinessError('Hanya Direktur Utama yang boleh mengubah sakelar surat K3 dan lisensi', 403);
    const sakelar = `surat K3 ${wajibK3 ? 'ON' : 'OFF'}, lisensi ${wajibLisensi ? 'ON' : 'OFF'}`;

    if (lama) {
      await tx.update(jenisAlat).set({ nama, umurBulan, wajibK3, wajibLisensi }).where(eq(jenisAlat.id, lama.id));
      await tx.insert(logs).values({ user: pelaku.nama, aksi: 'UBAH_JENIS_ALAT', detail: `${nama}: ${sakelar}` });
      return { id: lama.id };
    }
    const awalan = teks(b.awalan, 5).toUpperCase();
    if (!/^[A-Z]{2,5}$/.test(awalan)) throw new BusinessError('Awalan kode harus 2 sampai 5 huruf');
    if (semua.some((j) => j.awalan === awalan)) throw new BusinessError(`Awalan ${awalan} sudah dipakai`, 409);
    if (b.pola !== 'unit' && b.pola !== 'jumlah') throw new BusinessError('Pilih cara mencatat');
    const [baru] = await tx.insert(jenisAlat).values({ nama, awalan, pola: b.pola, umurBulan, wajibK3, wajibLisensi }).returning({ id: jenisAlat.id });
    await tx.insert(logs).values({ user: pelaku.nama, aksi: 'TAMBAH_JENIS_ALAT', detail: `${nama} (${awalan}): ${sakelar}` });
    return baru;
  });
});

export const DELETE = ruteSewa('TEMPLAT_DELETE', ROLES_PEMBUKUAN, async ({ req, pelaku }) => {
  const id = angka((await badan(req)).id);
  if (!Number.isInteger(id)) throw new BusinessError('Jenis alat tidak ditemukan', 404);
  await db.transaction(async (tx) => {
    for (const t of [alat, pembelianAlatBaris, rencanaBeli]) {
      const [pakai] = await tx.select({ id: t.id }).from(t).where(eq(t.jenisId, id)).limit(1);
      if (pakai) throw new BusinessError('Jenis ini sudah dipakai, jadi tidak bisa dihapus', 409);
    }
    const [j] = await tx.delete(jenisAlat).where(eq(jenisAlat.id, id)).returning();
    if (!j) throw new BusinessError('Jenis alat tidak ditemukan', 404);
    await tx.insert(logs).values({ user: pelaku.nama, aksi: 'HAPUS_JENIS_ALAT', detail: j.nama });
  });
});

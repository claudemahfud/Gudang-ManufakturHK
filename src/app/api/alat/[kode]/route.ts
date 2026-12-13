import { and, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { alat, dokumenAlat, logs } from '@/shared/lib/db/schema';
import { bolehHargaAlat, ROLES_PEMBUKUAN } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { lepasAlat, siapPakai, tambahDokumen, type CaraLepas } from '@/shared/lib/alat';
import { rincianUnit } from '@/shared/lib/alat-lihat';
import { ROLE_MEKANIK } from '@/shared/lib/mode';
import { angka, angkaAtauNol, badan, ruteSewa, tanggalIsian, teks, teksAtauNull, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';
import type { UserRole } from '@/shared/types';

// GET /api/alat/[kode]: kartu unit | POST {aksi: siap|dokumen|hapus-dokumen|lepas}
const PERSIAPAN: UserRole[] = [...ROLES_PEMBUKUAN, 'Kepala Gudang', ROLE_MEKANIK];
const PENCATAT: UserRole[] = [...PERSIAPAN, 'Finance & Accounting'];
const kodeDari = (p: Record<string, string>) => decodeURIComponent(p.kode).toUpperCase().slice(0, 20);

export const GET = ruteSewa('ALAT_RINCIAN', undefined, async ({ params, user }) => {
  const unit = await rincianUnit(db, kodeDari(params), bolehHargaAlat(user));
  if (!unit) throw new BusinessError('Unit tidak ditemukan', 404);
  return {
    ...unit,
    hak: { harga: bolehHargaAlat(user), siap: punyaRole(user, PERSIAPAN), dokumen: punyaRole(user, PENCATAT), lepas: punyaRole(user, ROLES_PEMBUKUAN), izin: punyaRole(user, ['Direktur Utama']) },
  };
});

export const POST = ruteSewa('ALAT_POST', PENCATAT, async ({ req, params, user, pelaku }) => {
  const b = await badan(req);
  const aksi = teks(b.aksi);
  await db.transaction(async (tx) => {
    const [u] = await tx.select({ id: alat.id, kode: alat.kode }).from(alat).where(eq(alat.kode, kodeDari(params))).limit(1);
    if (!u) throw new BusinessError('Unit tidak ditemukan', 404);
    if (aksi === 'siap') {
      if (!punyaRole(user, PERSIAPAN)) throw new BusinessError('Akun Anda tidak boleh menandai alat siap dipakai', 403);
      return siapPakai(tx, u.id, tanggalIsian(b.tanggal), pelaku);
    }
    if (aksi === 'dokumen') return tambahDokumen(tx, { alatId: u.id, jenis: teks(b.jenis, 50), nomor: teks(b.nomor, 100), berlakuSampai: teksAtauNull(b.berlakuSampai, 10) }, pelaku);
    if (aksi === 'hapus-dokumen') {
      const [d] = await tx.delete(dokumenAlat).where(and(eq(dokumenAlat.id, wajibUuid(b.id, 'Dokumen')), eq(dokumenAlat.alatId, u.id))).returning();
      if (!d) throw new BusinessError('Dokumen tidak ditemukan', 404);
      await tx.insert(logs).values({ user: pelaku.nama, aksi: 'HAPUS_DOKUMEN_ALAT', detail: `${u.kode}: ${d.jenis} ${d.nomor}` });
      return;
    }
    if (aksi === 'lepas') {
      if (!punyaRole(user, ROLES_PEMBUKUAN)) throw new BusinessError('Hanya Direktur Utama dan Manager yang boleh melepas alat', 403);
      // izin menjual alat yang masih dijaminkan: hanya Direktur Utama
      const izin = punyaRole(user, ['Direktur Utama']) ? teksAtauNull(b.izin) : null;
      return lepasAlat(tx, {
        alatId: u.id, cara: teks(b.cara) as CaraLepas, jumlah: angka(b.jumlah), hargaJual: angkaAtauNol(b.hargaJual),
        metode: b.metode === 'tunai' ? 'tunai' : 'transfer', tanggal: tanggalIsian(b.tanggal), izin,
      }, pelaku);
    }
    throw new BusinessError('Aksi tidak dikenal');
  });
});

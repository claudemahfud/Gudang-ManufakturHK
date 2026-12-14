import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { alat } from '@/shared/lib/db/schema';
import { bolehHargaAlat, ROLES_PEMBUKUAN, ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { lepasAlat, siapPakai, type CaraLepas } from '@/shared/lib/alat';
import { rincianUnit } from '@/shared/lib/alat-lihat';
import { siapkanFoto } from '@/shared/lib/foto-sewa';
import { batalkanBbm, catatBbm, catatGantiMeter, catatMeter, koreksiMeter } from '@/shared/lib/servis';
import { angka, angkaAtauNol, angkaAtauNull, badan, ruteSewa, tanggalIsian, teks, teksAtauNull, wajibUuid } from '@/shared/lib/sewa-api';
import { ROLES_SERVIS_KERJA } from '@/shared/lib/sewa-isian';
import { BusinessError, normalizeSku, resolveRequestCabang } from '@/shared/lib/stock';
import { ajukanKlaim, hapusDokumen, tambahDokumen, ubahKlaim } from '@/shared/lib/surat-alat';
import type { UserRole } from '@/shared/types';

// GET /api/alat/[kode]: kartu unit | POST {aksi: siap|dokumen|hapus-dokumen|klaim|klaim-status|bbm|batal-bbm|meter|ganti-meter|koreksi-meter|lepas}
const PENCATAT: UserRole[] = [...ROLES_SERVIS_KERJA, 'Finance & Accounting'];
const kodeDari = (p: Record<string, string>) => decodeURIComponent(p.kode).toUpperCase().slice(0, 20);

export const GET = ruteSewa('ALAT_RINCIAN', undefined, async ({ params, user }) => {
  const unit = await rincianUnit(db, kodeDari(params), bolehHargaAlat(user));
  if (!unit) throw new BusinessError('Unit tidak ditemukan', 404);
  return {
    ...unit,
    hak: { uang: punyaRole(user, ROLES_UANG_SEWA), kerja: punyaRole(user, ROLES_SERVIS_KERJA), catat: punyaRole(user, PENCATAT), lepas: punyaRole(user, ROLES_PEMBUKUAN), izin: punyaRole(user, ['Direktur Utama']) },
  };
});

export const POST = ruteSewa('ALAT_POST', PENCATAT, async ({ req, params, user, pelaku }) => {
  const b = await badan(req);
  const aksi = teks(b.aksi, 20);
  const uang = punyaRole(user, ROLES_UANG_SEWA);
  if (['siap', 'meter', 'ganti-meter'].includes(aksi) && !punyaRole(user, ROLES_SERVIS_KERJA)) throw new BusinessError('Akun Anda tidak boleh melakukan ini', 403);
  if ((aksi === 'klaim-status' || (aksi === 'dokumen' && b.biaya) || (aksi === 'bbm' && b.asal === 'beli')) && !uang) throw new BusinessError('Pembayaran hanya dicatat Finance atau pimpinan', 403);
  const foto = aksi === 'klaim' ? await siapkanFoto(b.foto, 'foto') : [];
  const cabang = await resolveRequestCabang(user);
  await db.transaction(async (tx) => {
    const [u] = await tx.select({ id: alat.id }).from(alat).where(eq(alat.kode, kodeDari(params))).limit(1);
    if (!u) throw new BusinessError('Unit tidak ditemukan', 404);
    if (aksi === 'siap') return siapPakai(tx, u.id, tanggalIsian(b.tanggal), pelaku);
    if (aksi === 'dokumen') {
      return tambahDokumen(tx, {
        alatId: u.id, jenis: teks(b.jenis, 50), nomor: teks(b.nomor, 100), berlakuSampai: teksAtauNull(b.berlakuSampai, 10), mulai: teksAtauNull(b.mulai, 10), penerbit: teks(b.penerbit, 150), cakupan: teks(b.cakupan, 500),
        biaya: b.biaya ? { jumlah: angka(b.biaya), metode: teks(b.metode, 10), tanggal: tanggalIsian(b.dibayarPada) } : null,
      }, pelaku);
    }
    if (aksi === 'hapus-dokumen') return hapusDokumen(tx, u.id, wajibUuid(b.id, 'Surat'), pelaku, uang);
    if (aksi === 'klaim') return ajukanKlaim(tx, { alatId: u.id, dokumenId: wajibUuid(b.dokumenId, 'Polis'), tanggal: teks(b.tanggal, 10), kronologi: teks(b.kronologi, 1000), foto }, pelaku);
    if (aksi === 'klaim-status') return ubahKlaim(tx, u.id, wajibUuid(b.id, 'Klaim'), { status: teks(b.status, 20), jumlah: angkaAtauNol(b.jumlah), metode: teks(b.metode, 10), tanggal: tanggalIsian(b.tanggal), catatan: teks(b.catatan) }, pelaku);
    if (aksi === 'bbm') {
      return catatBbm(tx, u.id, { tanggal: teks(b.tanggal, 10), liter: angka(b.liter), hourMeter: angkaAtauNull(b.hourMeter), asal: teks(b.asal, 10), sku: b.sku ? normalizeSku(b.sku) : null, cabang, jumlah: angkaAtauNol(b.jumlah), metode: teks(b.metode, 10) }, pelaku);
    }
    if (aksi === 'batal-bbm') return batalkanBbm(tx, u.id, wajibUuid(b.id, 'Catatan BBM'), pelaku, uang);
    if (aksi === 'meter') return catatMeter(tx, u.id, { hourMeter: angkaAtauNull(b.hourMeter), kilometer: angkaAtauNull(b.kilometer) }, pelaku);
    if (aksi === 'ganti-meter') return catatGantiMeter(tx, u.id, { jenis: teks(b.jenis, 5), lama: angka(b.lama), baru: angkaAtauNol(b.baru), alasan: teks(b.alasan) }, pelaku);
    if (aksi === 'koreksi-meter') {
      if (!punyaRole(user, ROLES_PEMBUKUAN)) throw new BusinessError('Hanya Direktur Utama dan Manager yang boleh membetulkan meter', 403);
      return koreksiMeter(tx, u.id, { jenis: teks(b.jenis, 5), angka: angka(b.angka), alasan: teks(b.alasan) }, pelaku);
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

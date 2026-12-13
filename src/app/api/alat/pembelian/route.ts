import { db } from '@/shared/lib/db';
import { ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { ajukanPembelian, type SumberDana } from '@/shared/lib/alat';
import { daftarPembelian } from '@/shared/lib/alat-lihat';
import { getPengaturan } from '@/shared/lib/pengaturan';
import { angka, angkaAtauNol, badan, daftar, ruteSewa, tanggalIsian, teks, teksAtauNull, wajibUuid } from '@/shared/lib/sewa-api';

// Pembelian alat: pengajuan. Uang dan hutang baru dibukukan setelah disetujui Direktur Utama.
export const GET = ruteSewa('BELI_ALAT_GET', ROLES_UANG_SEWA, async () => ({ pembelian: await daftarPembelian(db), ppn: (await getPengaturan()).sewaPpn }));

export const POST = ruteSewa('BELI_ALAT_POST', ROLES_UANG_SEWA, async ({ req, pelaku }) => {
  const b = await badan(req);
  const q = b.pinjaman && typeof b.pinjaman === 'object' ? (b.pinjaman as Record<string, unknown>) : null;
  return db.transaction((tx) => ajukanPembelian(tx, {
    rencanaId: b.rencanaId ? wajibUuid(b.rencanaId, 'Rencana beli') : null,
    penjual: teks(b.penjual), tanggal: tanggalIsian(b.tanggal), ongkos: angkaAtauNol(b.ongkos), biayaLain: angkaAtauNol(b.biayaLain), ppn: angkaAtauNol(b.ppn),
    dibayar: angkaAtauNol(b.dibayar), metode: b.metode === 'tunai' ? 'tunai' : 'transfer', sumberDana: teks(b.sumberDana) as SumberDana,
    baris: daftar(b.baris).map((x) => ({ jenisId: angka(x.jenisId), merek: teks(x.merek, 100), tipe: teks(x.tipe, 100), harga: angka(x.harga), jumlah: angka(x.jumlah) })),
    pinjaman: q && {
      pemberi: teks(q.pemberi), noKontrak: teksAtauNull(q.noKontrak, 100), bungaPersen: angkaAtauNol(q.bungaPersen), lamaBulan: angka(q.lamaBulan),
      angsuranPertama: teks(q.angsuranPertama, 10), biayaAdmin: angkaAtauNol(q.biayaAdmin), jaminan: teksAtauNull(q.jaminan, 200),
    },
  }, pelaku));
});

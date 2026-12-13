import { and, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { pembelianAlatBaris } from '@/shared/lib/db/schema';
import { ROLES_PEMBUKUAN } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { batalkanPembelian, bukukanPembelian, terimaAlat, tolakPembelian } from '@/shared/lib/alat';
import { angka, angkaAtauNol, angkaAtauNull, badan, ruteSewa, teks, teksAtauNull, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// POST /api/alat/pembelian/[id] {aksi: setujui|tolak|batal (Direktur Utama) | terima (pimpinan)}
export const POST = ruteSewa('BELI_ALAT_AKSI', ROLES_PEMBUKUAN, async ({ req, params, user, pelaku }) => {
  const id = wajibUuid(params.id, 'Pembelian');
  const b = await badan(req);
  if (b.aksi !== 'terima' && !punyaRole(user, ['Direktur Utama'])) throw new BusinessError('Hanya Direktur Utama yang boleh memutuskan pembelian alat', 403);
  return db.transaction(async (tx) => {
    switch (b.aksi) {
      case 'setujui':
        return bukukanPembelian(tx, id, pelaku);
      case 'tolak':
        return tolakPembelian(tx, id, teks(b.alasan), pelaku);
      case 'batal':
        return batalkanPembelian(tx, id, teks(b.alasan), pelaku);
      case 'terima': {
        const barisId = wajibUuid(b.barisId, 'Baris pembelian');
        const [milik] = await tx.select({ id: pembelianAlatBaris.id }).from(pembelianAlatBaris).where(and(eq(pembelianAlatBaris.id, barisId), eq(pembelianAlatBaris.pembelianId, id))).limit(1);
        if (!milik) throw new BusinessError('Baris pembelian tidak ditemukan', 404);
        return terimaAlat(tx, {
          barisId, urutan: angka(b.urutan), noSeri: teksAtauNull(b.noSeri, 100), noMesin: teksAtauNull(b.noMesin, 100), tahun: angkaAtauNull(b.tahun),
          kondisi: teks(b.kondisi) as 'baru' | 'bekas', hourMeter: angkaAtauNull(b.hourMeter), kilometer: angkaAtauNull(b.kilometer),
          nilaiSisa: angkaAtauNol(b.nilaiSisa), umurBulan: angka(b.umurBulan),
        }, pelaku);
      }
      default:
        throw new BusinessError('Aksi tidak dikenal');
    }
  });
});

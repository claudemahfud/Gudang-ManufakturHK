import { db } from '@/shared/lib/db';
import { ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import { labaMaterial, periodeBawaan, type Menurut } from '@/shared/lib/laba-material';
import { catatBuktiPotong, laporanAlat, titipanDanBukti } from '@/shared/lib/laporan-alat';
import { badan, ruteSewa, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// GET /api/sewa/laporan?tahun=: Laporan Alat, titipan yang belum kembali, bukti potong yang belum ada
// GET /api/sewa/laporan?material=barang|tingkat|pabrik|pelanggan&dari=&sampai=: laba material
// POST {aksi: bukti-potong, id, nomor}
export const GET = ruteSewa('LAPORAN_ALAT', ROLES_UANG_SEWA, async ({ req }) => {
  const p = new URL(req.url).searchParams;
  const menurut = p.get('material');
  if (menurut) {
    const bawaan = periodeBawaan();
    return { material: await labaMaterial(db, { dari: p.get('dari') || bawaan.dari, sampai: p.get('sampai') || bawaan.sampai, menurut: menurut as Menurut }) };
  }
  const q = p.get('tahun');
  const tahun = q ? Number(q) : Number(tanggalWib(new Date()).slice(0, 4));
  return { alat: await laporanAlat(db, tahun), ...(await titipanDanBukti(db)) };
});

export const POST = ruteSewa('LAPORAN_ALAT_POST', ROLES_UANG_SEWA, async ({ req, pelaku }) => {
  const b = await badan(req);
  if (teks(b.aksi, 20) !== 'bukti-potong') throw new BusinessError('Aksi tidak dikenal');
  const id = wajibUuid(b.id, 'Pembayaran');
  const nomor = teks(b.nomor, 100);
  await db.transaction((tx) => catatBuktiPotong(tx, id, nomor, pelaku));
});

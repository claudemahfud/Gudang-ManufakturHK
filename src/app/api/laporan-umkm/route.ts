import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { requireUmkm } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import { labaUmkm, rincianPenjualan } from '@/shared/lib/laporan-umkm';
import { akhirHariWib, awalHariWib, hariIniWib, tanggalQuery } from '@/shared/lib/laporan-keuangan';

// GET /api/laporan-umkm?dari=YYYY-MM-DD&sampai=YYYY-MM-DD : laba, per barang, per cara bayar.
export async function GET(req: Request) {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const q = new URL(req.url).searchParams;
    const hari = hariIniWib();
    const dari = tanggalQuery(q.get('dari'), `${hari.slice(0, 8)}01`);
    const sampai = tanggalQuery(q.get('sampai'), hari);
    if (dari > sampai) throw new BusinessError('Tanggal awal melewati tanggal akhir');
    const mulai = awalHariWib(dari);
    const akhir = akhirHariWib(sampai);
    const [laba, rincian] = await Promise.all([labaUmkm(db, mulai, akhir), rincianPenjualan(db, mulai, akhir)]);
    return NextResponse.json({ success: true, data: { dari, sampai, laba, ...rincian } });
  } catch (err) {
    return errorResponse(err, 'LAPORAN_UMKM');
  }
}

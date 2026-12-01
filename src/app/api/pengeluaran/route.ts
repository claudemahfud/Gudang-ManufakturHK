import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { requireUmkm } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import { batalPengeluaran, catatPengeluaran, daftarPengeluaran } from '@/shared/lib/pengeluaran-umkm';
import { pilihanAkunBiaya } from '@/shared/lib/biaya';

// Pengeluaran Mode UMKM: langsung dibukukan.
// GET daftar + jenis; POST {tanggal?, akunKode, jumlah, metode: tunai|transfer, keterangan} | {batalkan: id}

export async function GET() {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const [items, akun] = await Promise.all([daftarPengeluaran(), pilihanAkunBiaya(db)]);
    return NextResponse.json({ success: true, data: { items, akun } });
  } catch (err) {
    return errorResponse(err, 'PENGELUARAN_GET');
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const body = await req.json();
    const username = String(auth.user?.username ?? '');
    const nama = String(auth.user?.name || username);

    if (body.batalkan) {
      if (typeof body.batalkan !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.batalkan)) throw new BusinessError('Pengeluaran tidak ditemukan', 404);
      await db.transaction((tx) => batalPengeluaran(tx, body.batalkan, nama, username));
      return NextResponse.json({ success: true, message: 'Pengeluaran dibatalkan' });
    }

    const data = await db.transaction((tx) =>
      catatPengeluaran(tx, {
        tanggal: body.tanggal ? new Date(`${String(body.tanggal).slice(0, 10)}T12:00:00+07:00`) : new Date(),
        akunKode: String(body.akunKode ?? ''),
        jumlah: Number(body.jumlah),
        metode: String(body.metode ?? 'tunai'),
        keterangan: String(body.keterangan ?? ''),
        username,
        nama,
      })
    );
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'PENGELUARAN_POST');
  }
}

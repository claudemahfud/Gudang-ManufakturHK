import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { hutangSupplier } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_PEMBUKUAN, denganUmkm } from '@/shared/lib/auth/rbac';
import { bolehDiUsaha } from '@/shared/lib/auth/roles';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import { batalBayarHutang, bayarHutang } from '@/shared/lib/hutang';
import { modeDiizinkan } from '@/shared/lib/mode';

// POST /api/hutang/[id]/bayar {jumlah, metode: tunai|transfer, tanggal, catatan} | {batalkan: bayarId} (UMKM)
// Kas keluar + jurnal Dr Hutang Usaha / Cr Kas; sisa hutang berkurang.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuthRole([...denganUmkm(ROLES_PEMBUKUAN), 'Administrator']);
    if (!auth.authorized) return auth.response;
    const user = auth.user?.name || auth.user?.username || 'System';
    const { id } = await params;
    const body = await req.json();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BusinessError('Hutang tidak ditemukan', 404);
    // Hutang milik Mode yang bukan hak akun diperlakukan seperti tidak ada
    const [pemilik] = await db.select({ divisi: hutangSupplier.divisi }).from(hutangSupplier).where(eq(hutangSupplier.id, id)).limit(1);
    if (!pemilik || !modeDiizinkan(auth.user, pemilik.divisi) || !bolehDiUsaha(auth.user, pemilik.divisi, ROLES_PEMBUKUAN)) throw new BusinessError('Hutang tidak ditemukan', 404);
    const pelaku = { nama: user, username: auth.user?.username ?? user };

    if (body.batalkan) {
      if (typeof body.batalkan !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.batalkan)) throw new BusinessError('Pembayaran tidak ditemukan', 404);
      const { hutang } = await db.transaction((tx) => batalBayarHutang(tx, id, body.batalkan, pelaku));
      return NextResponse.json({ success: true, data: hutang, message: 'Pembayaran dibatalkan' });
    }

    const { hutang: hasil } = await db.transaction((tx) =>
      bayarHutang(
        tx,
        id,
        {
          jumlah: Number(body.jumlah),
          metode: body.metode === 'transfer' ? 'transfer' : 'tunai',
          tanggal: body.tanggal ? new Date(`${String(body.tanggal).slice(0, 10)}T12:00:00+07:00`) : new Date(),
          catatan: body.catatan ? String(body.catatan).slice(0, 500) : null,
        },
        pelaku
      )
    );

    return NextResponse.json({ success: true, data: hasil });
  } catch (err) {
    return errorResponse(err, 'HUTANG_BAYAR');
  }
}

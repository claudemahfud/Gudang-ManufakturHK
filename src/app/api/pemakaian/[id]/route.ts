import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { requireUmkm } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import { batalPemakaian } from '@/shared/lib/barang-keluar-umkm';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BusinessError('Catatan tidak ditemukan', 404);
    const user = auth.user?.name || auth.user?.username || 'System';
    await db.transaction((tx) => batalPemakaian(tx, id, user));
    return NextResponse.json({ success: true, message: 'Catatan dibatalkan, stok dikembalikan' });
  } catch (err) {
    return errorResponse(err, 'PEMAKAIAN_BATAL');
  }
}

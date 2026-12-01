import { NextResponse } from 'next/server';
import { requireUmkm } from '@/shared/lib/auth/rbac';
import { errorResponse } from '@/shared/lib/stock';
import { berandaUmkm } from '@/shared/lib/laporan-umkm';

export async function GET() {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    return NextResponse.json({ success: true, data: await berandaUmkm() });
  } catch (err) {
    return errorResponse(err, 'BERANDA_UMKM');
  }
}

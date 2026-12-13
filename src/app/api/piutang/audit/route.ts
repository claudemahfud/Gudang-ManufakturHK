import { NextResponse } from 'next/server';
import { requireAuthRole, ROLES_FINANCE, tolakMode } from '@/shared/lib/auth/rbac';
import { errorResponse } from '@/shared/lib/stock';
import { modeDiizinkan } from '@/shared/lib/mode';
import { auditPiutang } from '@/shared/lib/piutang';

// GET /api/piutang/audit: cocokkan faktur, riwayat pembayaran, dan kas berreferensi faktur.
export async function GET() {
  try {
    const authResult = await requireAuthRole(ROLES_FINANCE);
    if (!authResult.authorized) return authResult.response;
    if (!modeDiizinkan(authResult.user, 'MANUFAKTUR')) return tolakMode(); // isinya faktur Manufaktur & F&B
    return NextResponse.json({ success: true, data: await auditPiutang() });
  } catch (err) {
    return errorResponse(err, 'PIUTANG_AUDIT');
  }
}

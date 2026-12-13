import { NextResponse } from 'next/server';
import { requireAuthRole, ROLES_PEMBUKUAN, tolakMode } from '@/shared/lib/auth/rbac';
import { errorResponse } from '@/shared/lib/stock';
import { modeDiizinkan } from '@/shared/lib/mode';
import { susutkanBilaPerlu } from '@/shared/lib/penyusutan-alat';
import { ringkasan } from '@/shared/lib/laporan-keuangan';

// GET /api/akuntansi/ringkasan?entitas=: kesehatan bisnis untuk dashboard pimpinan
export async function GET(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_PEMBUKUAN);
    if (!auth.authorized) return auth.response;
    const entitas = modeDiizinkan(auth.user, new URL(req.url).searchParams.get('entitas'));
    if (!entitas) return tolakMode();
    await susutkanBilaPerlu(entitas);
    const data = await ringkasan(entitas);
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return errorResponse(err, 'RINGKASAN_GET');
  }
}

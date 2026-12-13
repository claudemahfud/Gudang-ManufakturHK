import { NextResponse } from 'next/server';
import { requireAuthRole, ROLES_PEMBUKUAN, tolakMode } from '@/shared/lib/auth/rbac';
import { errorResponse } from '@/shared/lib/stock';
import { modeDiizinkan } from '@/shared/lib/mode';
import { susutkanBilaPerlu } from '@/shared/lib/penyusutan-alat';
import { hariIniWib, tanggalQuery } from '@/shared/lib/laporan-keuangan';
import { arusKas } from '@/shared/lib/laporan-keuangan';

// GET /api/akuntansi/arus-kas?entitas=&dari=&sampai= (metode langsung)
export async function GET(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_PEMBUKUAN);
    if (!auth.authorized) return auth.response;
    const entitas = modeDiizinkan(auth.user, new URL(req.url).searchParams.get('entitas'));
    if (!entitas) return tolakMode();
    await susutkanBilaPerlu(entitas);
    const q = new URL(req.url).searchParams;
    const hari = hariIniWib();
    const data = await arusKas(entitas, tanggalQuery(q.get('dari'), `${hari.slice(0, 8)}01`), tanggalQuery(q.get('sampai'), hari));
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return errorResponse(err, 'ARUS_KAS_GET');
  }
}

import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { fotoSewa, klaimAlat, perintahKerja } from '@/shared/lib/db/schema';
import { requireSewa } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { ROLE_MEKANIK } from '@/shared/lib/mode';
import { wajibUuid } from '@/shared/lib/sewa-api';
import { ROLES_KIRIM, ROLES_SEWA } from '@/shared/lib/sewa-isian';
import { BusinessError, errorResponse } from '@/shared/lib/stock';

// Foto kondisi, bukti terima, dan tanda tangan. Hanya untuk yang sudah masuk dan berhak, tidak pernah dari tautan publik.
// Mekanik hanya membuka foto perintah kerja dan klaim, bukan foto kontrak dan tanda tangan penyewa.
const PEMBACA = [...new Set([...ROLES_SEWA, ...ROLES_KIRIM])];
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSewa([...PEMBACA, ROLE_MEKANIK]);
    if (!auth.authorized) return auth.response;
    const [f] = await db.select({ data: fotoSewa.data, refId: fotoSewa.refId }).from(fotoSewa).where(eq(fotoSewa.id, wajibUuid((await params).id, 'Foto'))).limit(1);
    if (!f) throw new BusinessError('Foto tidak ditemukan', 404);
    if (!punyaRole(auth.user, PEMBACA)) {
      const [wo] = await db.select({ id: perintahKerja.id }).from(perintahKerja).where(eq(perintahKerja.id, f.refId)).limit(1);
      const [klaim] = wo ? [wo] : await db.select({ id: klaimAlat.id }).from(klaimAlat).where(eq(klaimAlat.id, f.refId)).limit(1);
      if (!klaim) throw new BusinessError('Akun Anda tidak boleh membuka foto ini', 403);
    }
    return new Response(new Uint8Array(f.data), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  } catch (err) {
    return errorResponse(err, 'FOTO_SEWA');
  }
}

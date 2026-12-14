import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { fotoSewa } from '@/shared/lib/db/schema';
import { requireSewa } from '@/shared/lib/auth/rbac';
import { wajibUuid } from '@/shared/lib/sewa-api';
import { ROLES_KIRIM, ROLES_SEWA } from '@/shared/lib/sewa-isian';
import { BusinessError, errorResponse } from '@/shared/lib/stock';

// Foto kondisi, bukti terima, dan tanda tangan. Hanya untuk yang sudah masuk dan berhak, tidak pernah dari tautan publik.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSewa([...new Set([...ROLES_SEWA, ...ROLES_KIRIM])]);
    if (!auth.authorized) return auth.response;
    const [f] = await db.select({ data: fotoSewa.data }).from(fotoSewa).where(eq(fotoSewa.id, wajibUuid((await params).id, 'Foto'))).limit(1);
    if (!f) throw new BusinessError('Foto tidak ditemukan', 404);
    return new Response(new Uint8Array(f.data), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  } catch (err) {
    return errorResponse(err, 'FOTO_SEWA');
  }
}

import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { menuFoto } from '@/shared/lib/db/schema';
import { requireAuthRole } from '@/shared/lib/auth/rbac';
import { errorResponse, normalizeSku } from '@/shared/lib/stock';

// GET /api/fnb/menu/foto/[sku]?v=n — gambar menu untuk kasir; v berubah setiap foto diganti.
export async function GET(_req: Request, { params }: { params: Promise<{ sku: string }> }) {
  try {
    const auth = await requireAuthRole();
    if (!auth.authorized) return auth.response;
    const { sku } = await params;
    const [row] = await db.select({ foto: menuFoto.foto }).from(menuFoto).where(eq(menuFoto.sku, normalizeSku(decodeURIComponent(sku)))).limit(1);
    if (!row) return new NextResponse(null, { status: 404 });
    return new NextResponse(Buffer.from(row.foto.slice(row.foto.indexOf(',') + 1), 'base64'), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=31536000, immutable' },
    });
  } catch (err) {
    return errorResponse(err, 'MENU_FOTO');
  }
}

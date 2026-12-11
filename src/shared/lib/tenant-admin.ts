// Administrator bekerja di dalam satu member (Edit member): memastikan pemanggilnya Administrator,
// lalu menjalankan `fn` dengan semua kueri `db` diarahkan ke database member itu.
import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { dbPusat } from '@/shared/lib/db/pusat';
import { requireAuthRole } from '@/shared/lib/auth/rbac';
import { denganTenant } from '@/shared/lib/tenant';

export async function denganMember(params: Promise<{ id: string }>, fn: () => Promise<Response>): Promise<Response> {
  const auth = await requireAuthRole(['Administrator']);
  if (!auth.authorized) return auth.response;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1 || id >= 2 ** 31) return NextResponse.json({ success: false, message: 'Member tidak ditemukan' }, { status: 404 });
  const [m] = (await dbPusat.execute(sql`SELECT slug, db_url_enc FROM membership WHERE id = ${id}`)) as unknown as { slug: string; db_url_enc: string }[];
  if (!m) return NextResponse.json({ success: false, message: 'Member tidak ditemukan' }, { status: 404 });
  if (!m.db_url_enc) return NextResponse.json({ success: false, message: 'Database member belum disambungkan. Isi bagian Supabase di Edit member.' }, { status: 409 });
  return denganTenant(m.slug, fn);
}
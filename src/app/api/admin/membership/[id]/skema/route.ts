import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { dbPusat } from '@/shared/lib/db/pusat';
import { logs } from '@/shared/lib/db/schema';
import { superuserSaja } from '@/shared/lib/keamanan-superuser';
import { denganDbMember, sinkronNamaPerusahaan } from '@/shared/lib/member-db';
import { terapkanSkema } from '@/shared/lib/skema-member';
import { errorResponse } from '@/shared/lib/stock';

// ============================================================
// POST /api/admin/membership/[id]/skema
// Siapkan database Supabase member: terapkan skema aplikasi yang belum ada, lalu samakan Nama Perusahaan.
// Aman diulang: hanya berkas baru yang dijalankan.
// ============================================================
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { galat, user } = await superuserSaja();
    if (galat) return galat;
    const id = Number((await params).id);
    if (!Number.isInteger(id) || id < 1 || id >= 2 ** 31) return NextResponse.json({ success: false, message: 'Member tidak ditemukan' }, { status: 404 });

    const hasil = await denganDbMember(id, (mdb) => terapkanSkema(mdb.$client));
    const [m] = (await dbPusat.execute(sql`SELECT nama_usaha FROM membership WHERE id = ${id}`)) as unknown as { nama_usaha: string }[];
    if (m) await sinkronNamaPerusahaan(id, m.nama_usaha);
    await dbPusat.insert(logs).values({
      user: user.username, aksi: 'SIAPKAN_DB_MEMBER',
      detail: `${m?.nama_usaha ?? id}: ${hasil.baru.length ? `${hasil.baru.length} berkas skema diterapkan` : 'skema sudah mutakhir'}`,
    });
    return NextResponse.json({
      success: true,
      message: hasil.baru.length ? `Database disiapkan: ${hasil.baru.length} dari ${hasil.total} berkas skema diterapkan.` : 'Database sudah mutakhir, tidak ada yang perlu diterapkan.',
      data: hasil,
    });
  } catch (err) {
    return errorResponse(err, 'ADMIN_MEMBER_SKEMA');
  }
}
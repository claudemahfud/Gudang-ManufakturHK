import { NextResponse } from 'next/server';
import { and, desc, gte, ilike, inArray, lt, or } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs } from '@/shared/lib/db/schema';
import { superuserSaja } from '@/shared/lib/keamanan-superuser';
import { aksiKategori, rapikanFilterLog } from '@/shared/lib/log-admin';
import { errorResponse } from '@/shared/lib/stock';

// ============================================================
// API: /api/admin/log — log kendali Administrator (akun, member, paket, backup, keamanan)
// GET ?kategori=&q=&dari=YYYY-MM-DD&sampai=YYYY-MM-DD&limit=&offset=
// Hanya aksi di daftar log-admin.ts; log transaksi usaha tidak pernah dikembalikan.
// Hari dihitung waktu Indonesia Barat (+07:00).
// shortcut: halaman memakai offset, bukan kursor; baris baru yang masuk saat membaca bisa menggeser halaman, dan offset dibatasi 100.000. Pindah ke kursor bila log melewati ratusan ribu baris.
// ============================================================

const awalHari = (tgl: string) => new Date(`${tgl}T00:00:00+07:00`);
const hariBerikut = (tgl: string) => new Date(awalHari(tgl).getTime() + 86_400_000);

export async function GET(req: Request) {
  try {
    const { galat } = await superuserSaja();
    if (galat) return galat;
    const f = rapikanFilterLog(new URL(req.url).searchParams);
    if ('galat' in f) return NextResponse.json({ success: false, message: f.galat }, { status: 400 });
    const { kategori, q, dari, sampai, limit, offset } = f.data;

    const cari = q.replace(/[\\%_]/g, '\\$&');
    const syarat = [
      inArray(logs.aksi, aksiKategori(kategori) ?? []),
      dari ? gte(logs.createdAt, awalHari(dari)) : undefined,
      sampai ? lt(logs.createdAt, hariBerikut(sampai)) : undefined,
      q ? or(ilike(logs.user, `%${cari}%`), ilike(logs.detail, `%${cari}%`), ilike(logs.aksi, `%${cari.replaceAll(' ', '_')}%`)) : undefined,
    ];
    // satu baris lebih untuk tahu masih ada halaman berikutnya
    const baris = await db
      .select({ id: logs.id, user: logs.user, aksi: logs.aksi, detail: logs.detail, waktu: logs.createdAt })
      .from(logs)
      .where(and(...syarat))
      .orderBy(desc(logs.createdAt), desc(logs.id))
      .limit(limit + 1)
      .offset(offset);
    return NextResponse.json({ success: true, data: { baris: baris.slice(0, limit), lagi: baris.length > limit } });
  } catch (err) {
    return errorResponse(err, 'ADMIN_LOG_GET');
  }
}

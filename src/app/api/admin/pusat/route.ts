import { NextResponse } from 'next/server';
import { desc, inArray, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs, masterCabang } from '@/shared/lib/db/schema';
import { superuserSaja } from '@/shared/lib/keamanan-superuser';
import { ambilLangganan, jumlahAkunAktif } from '@/shared/lib/langganan-server';
import { KUNCI_SAH } from '@/shared/lib/langganan';
import { errorResponse } from '@/shared/lib/stock';

// ============================================================
// API: /api/admin/pusat — data pusat kendali (tanpa data usaha)
// GET : paket, jumlah akun aktif, nama cabang, jejak tindakan kendali
// PUT : { batasAkun: number | null, kunci: string[] }
// ============================================================

// Log yang menyangkut akun & keamanan saja; log transaksi usaha tidak ditampilkan di sini
const AKSI_KENDALI = [
  'TAMBAH_USER', 'UPDATE_USER', 'HAPUS_USER', 'RESET_PASSWORD_USER', 'ATUR_PAKET', 'BACKUP', 'BACKUP_GAGAL',
  'PIN_RESET_DIATUR', 'PIN_RESET_ATUR_GAGAL', 'RESET_TOTAL', 'RESET_TOTAL_GAGAL',
];

export async function GET() {
  try {
    const { galat } = await superuserSaja();
    if (galat) return galat;
    const [paket, akunAktif, cabang, jejak] = await Promise.all([
      ambilLangganan(),
      jumlahAkunAktif(),
      db.select({ nama: masterCabang.namaCabang }).from(masterCabang).orderBy(masterCabang.namaCabang),
      db.select({ id: logs.id, user: logs.user, aksi: logs.aksi, detail: logs.detail, waktu: logs.createdAt })
        .from(logs).where(inArray(logs.aksi, AKSI_KENDALI)).orderBy(desc(logs.createdAt)).limit(50),
    ]);
    return NextResponse.json({ success: true, data: { ...paket, akunAktif, cabang: cabang.map((c) => c.nama), jejak } });
  } catch (err) {
    return errorResponse(err, 'ADMIN_PUSAT_GET');
  }
}

export async function PUT(req: Request) {
  try {
    const { galat, user } = await superuserSaja();
    if (galat) return galat;
    const body = await req.json().catch(() => null);
    const batas = body?.batasAkun === null ? null : Number(body?.batasAkun);
    if (!Array.isArray(body?.kunci) || (batas !== null && (!Number.isInteger(batas) || batas < 1 || batas > 10000))) {
      return NextResponse.json({ success: false, message: 'Batas akun harus angka 1-10000 atau kosong' }, { status: 400 });
    }
    const kunci = KUNCI_SAH.filter((k) => body.kunci.includes(k));
    const daftar = kunci.length ? sql`ARRAY[${sql.join(kunci.map((k) => sql`${k}`), sql`, `)}]::text[]` : sql`'{}'::text[]`;
    await db.execute(sql`
      INSERT INTO langganan (id, batas_akun, kunci, updated_at) VALUES (1, ${batas}, ${daftar}, now())
      ON CONFLICT (id) DO UPDATE SET batas_akun = excluded.batas_akun, kunci = excluded.kunci, updated_at = now()
    `);
    await db.insert(logs).values({
      user: user.username,
      aksi: 'ATUR_PAKET',
      detail: `Batas akun: ${batas ?? 'tanpa batas'}. Terkunci: ${kunci.join(', ') || 'tidak ada'}`,
    });
    return NextResponse.json({ success: true, message: 'Paket disimpan', data: { kunci, batasAkun: batas } });
  } catch (err) {
    return errorResponse(err, 'ADMIN_PUSAT_PUT');
  }
}

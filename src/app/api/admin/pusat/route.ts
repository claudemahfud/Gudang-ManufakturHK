import { NextResponse } from 'next/server';
import { desc, inArray, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs, masterCabang } from '@/shared/lib/db/schema';
import { superuserSaja } from '@/shared/lib/keamanan-superuser';
import { ambilLangganan, jumlahAkunAktif } from '@/shared/lib/langganan-server';
import { rapikanPaket } from '@/shared/lib/langganan';
import { errorResponse } from '@/shared/lib/stock';

// ============================================================
// API: /api/admin/pusat — data pusat kendali (tanpa data usaha)
// GET : paket, jumlah akun aktif, nama cabang, jejak tindakan kendali
// PUT : { paket } = isi paket yang dijual ke member
// ============================================================

// Log yang menyangkut akun & keamanan saja; log transaksi usaha tidak ditampilkan di sini
const AKSI_KENDALI = [
  'TAMBAH_USER', 'UPDATE_USER', 'HAPUS_USER', 'RESET_PASSWORD_USER', 'ATUR_PAKET', 'TAMBAH_MEMBER', 'UBAH_MEMBER', 'PERPANJANG_MEMBER', 'HAPUS_MEMBER', 'BACKUP', 'BACKUP_GAGAL',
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
    const tolak = (message: string) => NextResponse.json({ success: false, message }, { status: 400 });
    const body = await req.json().catch(() => null);
    const paket = rapikanPaket(body?.paket);
    if (!paket) return tolak('Paket tidak sah: nama wajib diisi dan tidak boleh kembar, maksimal 10 per mode');

    // ::text::jsonb: tanpa ::text driver meng-JSON-kan string untuk kedua kalinya
    await db.execute(sql`
      INSERT INTO langganan (id, paket, updated_at) VALUES (1, ${JSON.stringify(paket)}::text::jsonb, now())
      ON CONFLICT (id) DO UPDATE SET paket = excluded.paket, updated_at = now()
    `);
    await db.insert(logs).values({ user: user.username, aksi: 'ATUR_PAKET', detail: 'Isi paket diubah' });
    return NextResponse.json({ success: true, message: 'Disimpan' });
  } catch (err) {
    return errorResponse(err, 'ADMIN_PUSAT_PUT');
  }
}

import { NextResponse } from 'next/server';
import { desc, inArray, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs, masterCabang } from '@/shared/lib/db/schema';
import { superuserSaja } from '@/shared/lib/keamanan-superuser';
import { ambilLangganan, jumlahAkunAktif } from '@/shared/lib/langganan-server';
import { MODES, rapikanAktif, rapikanPaket } from '@/shared/lib/langganan';
import { errorResponse } from '@/shared/lib/stock';

// ============================================================
// API: /api/admin/pusat — data pusat kendali (tanpa data usaha)
// GET : paket, jumlah akun aktif, nama cabang, jejak tindakan kendali
// PUT : salah satu atau gabungan { paket, aktif, batasAkun }
// ============================================================

// Log yang menyangkut akun & keamanan saja; log transaksi usaha tidak ditampilkan di sini
const AKSI_KENDALI = [
  'TAMBAH_USER', 'UPDATE_USER', 'HAPUS_USER', 'RESET_PASSWORD_USER', 'ATUR_PAKET', 'TAMBAH_MEMBER', 'UBAH_MEMBER', 'HAPUS_MEMBER', 'BACKUP', 'BACKUP_GAGAL',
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
    if (!body || !['paket', 'aktif', 'batasAkun'].some((k) => k in body)) return tolak('Tidak ada yang disimpan');

    const lama = await ambilLangganan();
    const paket = 'paket' in body ? rapikanPaket(body.paket) : lama.paket;
    if (!paket) return tolak('Paket tidak sah: nama wajib diisi dan tidak boleh kembar, maksimal 10 per mode');
    const aktif = rapikanAktif('aktif' in body ? body.aktif : lama.aktif, paket);
    if (!aktif) return tolak('paket' in body ? 'Paket yang sedang aktif di tab Langganan tidak bisa dihapus' : 'Paket aktif atau tanggal tidak sah');
    const batas = !('batasAkun' in body) ? lama.batasAkun : body.batasAkun === null ? null : Number(body.batasAkun);
    if (batas !== null && (!Number.isInteger(batas) || batas < 1 || batas > 10000)) return tolak('Batas akun harus angka 1-10000 atau kosong');

    // ::text::jsonb: tanpa ::text driver meng-JSON-kan string untuk kedua kalinya
    await db.execute(sql`
      INSERT INTO langganan (id, batas_akun, paket, aktif, updated_at)
      VALUES (1, ${batas}, ${JSON.stringify(paket)}::text::jsonb, ${JSON.stringify(aktif)}::text::jsonb, now())
      ON CONFLICT (id) DO UPDATE SET batas_akun = excluded.batas_akun, paket = excluded.paket, aktif = excluded.aktif, updated_at = now()
    `);
    const ringkas = MODES.map((m) => {
      const a = aktif[m];
      const nama = a?.paket === 'TUTUP' ? 'ditutup' : paket[m]?.find((p) => p.id === a?.paket)?.nama ?? 'semua terbuka';
      return `${m}: ${nama}${a?.sampai ? ` s.d. ${a.sampai}` : ''}`;
    }).join('; ');
    await db.insert(logs).values({
      user: user.username,
      aksi: 'ATUR_PAKET',
      detail: `${'paket' in body ? 'Isi paket diubah. ' : ''}Batas akun: ${batas ?? 'tanpa batas'}. ${ringkas}`,
    });
    return NextResponse.json({ success: true, message: 'Disimpan' });
  } catch (err) {
    return errorResponse(err, 'ADMIN_PUSAT_PUT');
  }
}

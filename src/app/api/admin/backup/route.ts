import { gzipSync } from 'node:zlib';
import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs } from '@/shared/lib/db/schema';
import { verifyPassword } from '@/shared/lib/auth/password';
import { ambilJatah, kembalikanJatah } from '@/shared/lib/auth/percobaan';
import { BATAS_GAGAL, JENDELA_MS, superuserSaja, terkunci } from '@/shared/lib/keamanan-superuser';
import { errorResponse } from '@/shared/lib/stock';
import { buatZip, keCsv } from '@/shared/lib/backup-csv';

// ============================================================
// API: POST /api/admin/backup { pin, format } — unduh seluruh data (.json.gz, atau .zip berisi CSV)
// Hanya salinan: tidak mengubah apa pun. Kolom sandi/PIN/OTP tidak ikut.
// shortcut: seluruh data disusun di memori; ganti ke ekspor bertahap bila database mendekati ratusan MB.
// ============================================================

const RAHASIA = /password|_hash|otp|token|secret/i;

export async function POST(req: Request) {
  try {
    const { galat, user } = await superuserSaja();
    if (galat) return galat;
    if (!user.pinResetHash) {
      return NextResponse.json({ success: false, message: 'PIN Superuser belum diatur. Atur di tab Keamanan.' }, { status: 400 });
    }
    const body = await req.json().catch(() => ({}));
    const jatah = await ambilJatah(user.username, 'BACKUP_GAGAL', BATAS_GAGAL, JENDELA_MS, 'PIN salah saat backup');
    if (!jatah) return terkunci();
    const { ok } = await verifyPassword(typeof body?.pin === 'string' ? body.pin : '', user.pinResetHash);
    if (!ok) return NextResponse.json({ success: false, message: `PIN salah. Sisa ${jatah.sisa} percobaan.` }, { status: 401 });
    await kembalikanJatah(jatah.id);

    // Satu snapshot konsisten untuk semua tabel
    const isi = await db.transaction(async (tx) => {
      const tabel = (await tx.execute(sql`
        SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'otp_codes' ORDER BY tablename
      `)) as unknown as { tablename: string }[];
      const data: Record<string, Record<string, unknown>[]> = {};
      for (const { tablename } of tabel) {
        data[tablename] = (await tx.execute(sql`SELECT * FROM ${sql.identifier(tablename)}`)) as unknown as Record<string, unknown>[];
      }
      return data;
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });

    const csv = body?.format === 'csv';
    const berkas = csv
      ? buatZip(Object.entries(isi).map(([nama, baris]) => ({ nama: `${nama}.csv`, isi: keCsv(baris, RAHASIA) })))
      : gzipSync(JSON.stringify({ dibuat: new Date().toISOString(), tabel: isi }, (k, v) => (RAHASIA.test(k) ? undefined : v)));
    await db.insert(logs).values({ user: user.username, aksi: 'BACKUP', detail: `Mengunduh backup ${csv ? 'CSV' : 'JSON'} ${Object.keys(isi).length} tabel` });

    // Dikirim sebagai aliran agar tidak terkena batas ukuran respons biasa di Vercel
    const aliran = new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(berkas));
        c.close();
      },
    });
    return new Response(aliran, {
      headers: {
        'Content-Type': csv ? 'application/zip' : 'application/gzip',
        'Content-Disposition': `attachment; filename="backup-${new Date().toISOString().slice(0, 10)}.${csv ? 'csv.zip' : 'json.gz'}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return errorResponse(err, 'ADMIN_BACKUP');
  }
}

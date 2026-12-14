import { gzipSync } from 'node:zlib';
import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs } from '@/shared/lib/db/schema';
import { periksaPin, superuserSaja } from '@/shared/lib/keamanan-superuser';
import { denganDbMember } from '@/shared/lib/member-db';
import { buatZip, keCsv } from '@/shared/lib/backup-csv';
import { errorResponse } from '@/shared/lib/stock';

// ============================================================
// API: POST /api/admin/backup { pin, format, memberId? }
// Unduh seluruh data aplikasi ini, atau (memberId) seluruh data database milik satu member.
// format: json (.json.gz) | csv (.zip, satu berkas per tabel).
// Hanya salinan: tidak mengubah apa pun. Kolom sandi/PIN/OTP/sambungan tidak ikut.
// shortcut: seluruh data disusun di memori; ganti ke ekspor bertahap bila database mendekati ratusan MB.
// ============================================================

const RAHASIA = /password|_hash|otp|token|secret|_enc$/i;

type Eksekutor = { execute: (q: ReturnType<typeof sql>) => Promise<unknown> };
type Data = Record<string, Record<string, unknown>[]>;

/** Satu snapshot konsisten untuk semua tabel (public, tanpa otp_codes). */
async function ambilSemua(tx: Eksekutor): Promise<Data> {
  const tabel = (await tx.execute(sql`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'otp_codes' ORDER BY tablename
  `)) as unknown as { tablename: string }[];
  const data: Data = {};
  for (const { tablename } of tabel) {
    const baris = (await tx.execute(sql`SELECT * FROM ${sql.identifier(tablename)}`)) as unknown as Record<string, unknown>[];
    // Foto (bytea) ditulis sebagai base64; bawaan JSON menulis tiap byte sebagai angka
    data[tablename] = baris.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Buffer.isBuffer(v) ? v.toString('base64') : v])));
  }
  return data;
}

const opsiSnapshot = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;

export async function POST(req: Request) {
  try {
    const { galat, user } = await superuserSaja();
    if (galat) return galat;
    const body = await req.json().catch(() => ({}));
    const salah = await periksaPin(user, body?.pin, 'BACKUP_GAGAL', 'PIN salah saat backup');
    if (salah) return salah;

    const memberId = body?.memberId === undefined ? null : Number(body.memberId);
    if (memberId !== null && (!Number.isInteger(memberId) || memberId < 1)) {
      return NextResponse.json({ success: false, message: 'Member tidak sah' }, { status: 400 });
    }
    const isi = memberId === null
      ? await db.transaction((tx) => ambilSemua(tx), opsiSnapshot)
      : await denganDbMember(memberId, (mdb) => mdb.transaction((tx) => ambilSemua(tx), opsiSnapshot));

    const csv = body?.format === 'csv';
    const berkas = csv
      ? buatZip(Object.entries(isi).map(([nama, baris]) => ({ nama: `${nama}.csv`, isi: keCsv(baris, RAHASIA) })))
      : gzipSync(JSON.stringify({ dibuat: new Date().toISOString(), tabel: isi }, (k, v) => (RAHASIA.test(k) ? undefined : v)));
    await db.insert(logs).values({
      user: user.username,
      aksi: memberId === null ? 'BACKUP' : 'BACKUP_MEMBER',
      detail: `Mengunduh backup ${csv ? 'CSV' : 'JSON'} ${Object.keys(isi).length} tabel${memberId === null ? '' : ` milik member #${memberId}`}`,
    });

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
        'Content-Disposition': `attachment; filename="backup${memberId === null ? '' : `-member-${memberId}`}-${new Date().toISOString().slice(0, 10)}.${csv ? 'csv.zip' : 'json.gz'}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return errorResponse(err, 'ADMIN_BACKUP');
  }
}

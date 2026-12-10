import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs } from '@/shared/lib/db/schema';
import { superuserSaja } from '@/shared/lib/keamanan-superuser';
import { ambilLangganan } from '@/shared/lib/langganan-server';
import { rapikanMember } from '@/shared/lib/langganan';
import { errorResponse } from '@/shared/lib/stock';

// ============================================================
// API: /api/admin/membership — daftar pembeli langganan aplikasi (catatan Administrator)
// GET daftar · POST tambah · PUT { id, ... } ubah · DELETE ?id= hapus
// ============================================================

const catat = (user: string, aksi: string, detail: string) => db.insert(logs).values({ user, aksi, detail });

const tolak = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

const idSah = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 2 ** 31 ? Number(v) : null);

export async function GET() {
  try {
    const { galat } = await superuserSaja();
    if (galat) return galat;
    const data = await db.execute(sql`
      SELECT id, nama_usaha AS "namaUsaha", pemilik, hp, mode, paket,
             to_char(mulai, 'YYYY-MM-DD') AS mulai, to_char(sampai, 'YYYY-MM-DD') AS sampai, alamat, catatan
      FROM membership ORDER BY sampai ASC NULLS LAST, nama_usaha
    `);
    return NextResponse.json({ success: true, data: [...data] });
  } catch (err) {
    return errorResponse(err, 'ADMIN_MEMBERSHIP_GET');
  }
}

async function simpan(req: Request, ubah: boolean) {
  const { galat, user } = await superuserSaja();
  if (galat) return galat;
  const body = await req.json().catch(() => null);
  const hasil = rapikanMember(body, (await ambilLangganan()).paket);
  if ('galat' in hasil) return tolak(hasil.galat);
  const m = hasil.data;
  if (ubah) {
    const id = idSah(body?.id);
    const baris = id === null ? [] : await db.execute(sql`
      UPDATE membership SET nama_usaha = ${m.namaUsaha}, pemilik = ${m.pemilik}, hp = ${m.hp}, mode = ${m.mode}, paket = ${m.paket},
        mulai = ${m.mulai}, sampai = ${m.sampai}, alamat = ${m.alamat}, catatan = ${m.catatan}, updated_at = now()
      WHERE id = ${id} RETURNING id
    `);
    if (!baris.length) return tolak('Member tidak ditemukan', 404);
  } else {
    await db.execute(sql`
      INSERT INTO membership (nama_usaha, pemilik, hp, mode, paket, mulai, sampai, alamat, catatan)
      VALUES (${m.namaUsaha}, ${m.pemilik}, ${m.hp}, ${m.mode}, ${m.paket}, ${m.mulai}, ${m.sampai}, ${m.alamat}, ${m.catatan})
    `);
  }
  await catat(user.username, ubah ? 'UBAH_MEMBER' : 'TAMBAH_MEMBER', `${m.namaUsaha} (${m.mode}), berlaku sampai ${m.sampai ?? 'tanpa batas'}`);
  return NextResponse.json({ success: true, message: ubah ? 'Member diperbarui' : 'Member ditambahkan' });
}

export async function POST(req: Request) {
  try {
    return await simpan(req, false);
  } catch (err) {
    return errorResponse(err, 'ADMIN_MEMBERSHIP_POST');
  }
}

export async function PUT(req: Request) {
  try {
    return await simpan(req, true);
  } catch (err) {
    return errorResponse(err, 'ADMIN_MEMBERSHIP_PUT');
  }
}

export async function DELETE(req: Request) {
  try {
    const { galat, user } = await superuserSaja();
    if (galat) return galat;
    const id = idSah(new URL(req.url).searchParams.get('id'));
    const baris = id === null ? [] : await db.execute(sql`DELETE FROM membership WHERE id = ${id} RETURNING nama_usaha`);
    if (!baris.length) return tolak('Member tidak ditemukan', 404);
    await catat(user.username, 'HAPUS_MEMBER', String((baris[0] as { nama_usaha: string }).nama_usaha));
    return NextResponse.json({ success: true, message: 'Member dihapus' });
  } catch (err) {
    return errorResponse(err, 'ADMIN_MEMBERSHIP_DELETE');
  }
}

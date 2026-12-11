import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs } from '@/shared/lib/db/schema';
import { superuserSaja } from '@/shared/lib/keamanan-superuser';
import { ambilLangganan } from '@/shared/lib/langganan-server';
import { buatSlug, rapikanMember, slugTerlarang } from '@/shared/lib/langganan';
import { segel, sinkronNamaPerusahaan, ujiSambungan, uraiSambungan } from '@/shared/lib/member-db';
import { lupakanMember } from '@/shared/lib/tenant';
import { errorResponse } from '@/shared/lib/stock';

// ============================================================
// API: /api/admin/membership — daftar pembeli langganan aplikasi (catatan Administrator)
// GET daftar · POST tambah · PUT { id, ... } ubah · DELETE ?id= hapus
// Nama usaha menentukan slug (hikimori.com/<slug>) dan Nama Perusahaan di profil member.
// dbUrl (opsional) = sambungan Supabase member; disimpan terenkripsi, tidak pernah dikembalikan.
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
             to_char(mulai, 'YYYY-MM-DD') AS mulai, to_char(sampai, 'YYYY-MM-DD') AS sampai, alamat, catatan,
             slug, db_info AS "dbInfo", (db_url_enc <> '') AS "dbTersambung", batas_akun AS "batasAkun"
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

  const slug = buatSlug(m.namaUsaha);
  if (slugTerlarang(slug)) return tolak('Nama usaha menghasilkan alamat yang tidak bisa dipakai. Ubah nama usahanya.');

  // Sambungan Supabase: kosong = biarkan; dbHapus = putuskan; terisi = ganti (diuji dulu)
  const dbUrl = typeof body?.dbUrl === 'string' ? body.dbUrl.trim() : '';
  let sambungan: { enc: string; info: string } | null = null;
  let dbKosong = false;
  if (dbUrl) {
    const u = uraiSambungan(dbUrl);
    if ('galat' in u) return tolak(u.galat);
    const uji = await ujiSambungan(u.opsi);
    if ('galat' in uji) return tolak(uji.galat, 422);
    sambungan = { enc: segel(JSON.stringify(u.opsi)), info: u.info };
    dbKosong = !uji.siap;
  }
  const putus = body?.dbHapus === true && !sambungan;

  // Batas akun aktif member (kosong = tanpa batas)
  const mentahBatas = body?.batasAkun;
  const batas = mentahBatas === '' || mentahBatas === null || mentahBatas === undefined ? null : Number(mentahBatas);
  if (batas !== null && (!Number.isInteger(batas) || batas < 1 || batas > 100000)) return tolak('Batas akun harus bilangan bulat 1 sampai 100000, atau kosong');

  const id = ubah ? idSah(body?.id) : null;
  if (ubah && id === null) return tolak('Member tidak ditemukan', 404);
  try {
    let idMember = id;
    if (ubah) {
      const baris = await db.execute(sql`
        UPDATE membership SET nama_usaha = ${m.namaUsaha}, pemilik = ${m.pemilik}, hp = ${m.hp}, mode = ${m.mode}, paket = ${m.paket},
          mulai = ${m.mulai}, sampai = ${m.sampai}, alamat = ${m.alamat}, catatan = ${m.catatan}, slug = ${slug},
          db_url_enc = CASE WHEN ${sambungan !== null} THEN ${sambungan?.enc ?? ''} WHEN ${putus} THEN '' ELSE db_url_enc END,
          db_info = CASE WHEN ${sambungan !== null} THEN ${sambungan?.info ?? ''} WHEN ${putus} THEN '' ELSE db_info END,
          batas_akun = ${batas}, updated_at = now()
        WHERE id = ${id} RETURNING id
      `);
      if (!baris.length) return tolak('Member tidak ditemukan', 404);
    } else {
      const baris = await db.execute(sql`
        INSERT INTO membership (nama_usaha, pemilik, hp, mode, paket, mulai, sampai, alamat, catatan, slug, db_url_enc, db_info, batas_akun)
        VALUES (${m.namaUsaha}, ${m.pemilik}, ${m.hp}, ${m.mode}, ${m.paket}, ${m.mulai}, ${m.sampai}, ${m.alamat}, ${m.catatan},
                ${slug}, ${sambungan?.enc ?? ''}, ${sambungan?.info ?? ''}, ${batas}) RETURNING id
      `);
      idMember = Number((baris[0] as { id: number }).id);
    }
    lupakanMember();
    await catat(user.username, ubah ? 'UBAH_MEMBER' : 'TAMBAH_MEMBER',
      `${m.namaUsaha} /${slug} (${m.mode}), berlaku sampai ${m.sampai ?? 'tanpa batas'}${sambungan ? `, Supabase ${sambungan.info}` : putus ? ', Supabase diputus' : ''}`);

    // Nama Toko ikut mengubah Nama Perusahaan di database member; kegagalan di sini tidak membatalkan simpan
    let catatan = '';
    if (dbKosong) catatan = ' Database masih kosong: buka Edit member lalu tekan Siapkan database.';
    else if (idMember !== null && (sambungan || ubah)) {
      const [ada] = (await db.execute(sql`SELECT (db_url_enc <> '') AS ada FROM membership WHERE id = ${idMember}`)) as unknown as { ada: boolean }[];
      if (ada?.ada) {
        try {
          await sinkronNamaPerusahaan(idMember, m.namaUsaha);
        } catch (e) {
          catatan = ` Nama Perusahaan di database member belum ikut berubah: ${e instanceof Error ? e.message : 'gagal'}.`;
        }
      }
    }
    return NextResponse.json({ success: true, message: `${ubah ? 'Member diperbarui' : 'Member ditambahkan'}. Alamat: /${slug}.${catatan}` });
  } catch (err) {
    // Drizzle membungkus galat Postgres di properti cause
    const pg =((err as { cause?: unknown }).cause ?? err) as { code?: string; constraint_name?: string };
    if (pg.code === '23505') {
      const kolom = String(pg.constraint_name ?? '');
      return tolak(kolom.includes('db_info') ? 'Database Supabase itu sudah dipakai member lain' : `Alamat /${slug} sudah dipakai member lain. Ubah nama usahanya.`, 409);
    }
    throw err;
  }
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
    lupakanMember();
    await catat(user.username, 'HAPUS_MEMBER', String((baris[0] as { nama_usaha: string }).nama_usaha));
    return NextResponse.json({ success: true, message: 'Member dihapus' });
  } catch (err) {
    return errorResponse(err, 'ADMIN_MEMBERSHIP_DELETE');
  }
}
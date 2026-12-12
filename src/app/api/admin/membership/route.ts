import { NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs, users } from '@/shared/lib/db/schema';
import { hashPassword } from '@/shared/lib/auth/password';
import { terapkanSkema } from '@/shared/lib/skema-member';
import { superuserSaja } from '@/shared/lib/keamanan-superuser';
import { ambilLangganan } from '@/shared/lib/langganan-server';
import { buatSlug, perpanjangTanggal, rapikanMember, rapikanOwner, slugTerlarang } from '@/shared/lib/langganan';
import { denganDbMember, segel, sinkronNamaPerusahaan, ujiSambungan, uraiSambungan } from '@/shared/lib/member-db';
import { lupakanMember } from '@/shared/lib/tenant';
import { BusinessError, errorResponse } from '@/shared/lib/stock';

// ============================================================
// API: /api/admin/membership — daftar pembeli langganan aplikasi (catatan Administrator)
// GET daftar · POST tambah · PUT { id, ... } ubah · DELETE ?id= hapus
// Nama usaha menentukan slug (hikimori.com/<slug>) dan Nama Perusahaan di profil member.
// dbUrl (opsional) = sambungan Supabase member; disimpan terenkripsi, tidak pernah dikembalikan.
// Sambungan baru yang masih kosong langsung disiapkan; akun Owner (opsional) dibuat di database member.
// ============================================================

export const maxDuration = 60; // menyiapkan tabel di database baru perlu beberapa detik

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

  const owner = rapikanOwner(body, m.pemilik);
  if ('galat' in owner) return tolak(owner.galat);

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
  if (owner.data && !sambungan) return tolak('Akun Owner disimpan di database usaha itu: isi connection string Supabase, atau kosongkan username, sandi, dan email.');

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

    // Database baru: buat tabel lalu akun Owner. Kegagalan tidak membatalkan simpan member; pesan menyebutnya.
    let catatan = '';
    let dbSiap = !dbKosong;
    if (sambungan && idMember !== null && (dbKosong || owner.data)) {
      try {
        await denganDbMember(idMember, async (mdb) => {
          if (dbKosong) {
            await terapkanSkema(mdb.$client);
            dbSiap = true;
            catatan += ' Tabel database sudah dibuat.';
          }
          const o = owner.data;
          if (!o) return;
          const [ada] = await mdb.select({ id: users.id }).from(users).where(eq(users.username, o.username)).limit(1);
          if (ada) {
            catatan += ` Username ${o.username} sudah ada di database itu: akun Owner tidak diubah.`;
            return;
          }
          await mdb.insert(users).values({
            username: o.username, namaLengkap: m.pemilik, role: 'Direktur Utama', email: o.email,
            passwordHash: await hashPassword(o.sandi), divisiAssigned: 'ALL', cabang: 'Pusat', aktif: true,
          });
          catatan += ` Akun Owner ${o.username} dibuat, login di /${slug}/login.`;
          await catat(user.username, 'TAMBAH_AKUN_OWNER', `${m.namaUsaha}: ${o.username}`);
        });
      } catch (e) {
        // pesan mentah Drizzle memuat parameter query (hash sandi): jangan dikirim ke browser
        catatan += ` ${dbSiap ? 'Akun Owner belum dibuat' : 'Database belum siap'}: ${e instanceof BusinessError ? e.message : 'galat database'}. Buka Edit member untuk melanjutkan.`;
      }
    }

    // Nama Toko ikut mengubah Nama Perusahaan di database member; kegagalan di sini tidak membatalkan simpan
    if (dbSiap && idMember !== null && (sambungan || ubah)) {
      const [ada] = (await db.execute(sql`SELECT (db_url_enc <> '') AS ada FROM membership WHERE id = ${idMember}`)) as unknown as { ada: boolean }[];
      if (ada?.ada) {
        try {
          await sinkronNamaPerusahaan(idMember, m.namaUsaha);
        } catch (e) {
          catatan += ` Nama Perusahaan di database member belum ikut berubah: ${e instanceof Error ? e.message : 'gagal'}.`;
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

const BULAN_PERPANJANG = [1, 3, 6, 12];

// PATCH { id, bulan } = perpanjang masa berlaku saja (1, 3, 6, atau 12 bulan); bagian lain member tidak disentuh
export async function PATCH(req: Request) {
  try {
    const { galat, user } = await superuserSaja();
    if (galat) return galat;
    const body = await req.json().catch(() => null);
    const id = idSah(body?.id);
    const bulan = Number(body?.bulan);
    if (id === null || !BULAN_PERPANJANG.includes(bulan)) return tolak('Pilih member dan lama perpanjangan (1, 3, 6, atau 12 bulan)');
    const [m] = (await db.execute(sql`SELECT nama_usaha, to_char(sampai, 'YYYY-MM-DD') AS sampai FROM membership WHERE id = ${id}`)) as unknown as { nama_usaha: string; sampai: string | null }[];
    if (!m) return tolak('Member tidak ditemukan', 404);
    const baru = perpanjangTanggal(m.sampai, bulan);
    await db.execute(sql`UPDATE membership SET sampai = ${baru}, updated_at = now() WHERE id = ${id}`);
    lupakanMember();
    await catat(user.username, 'PERPANJANG_MEMBER', `${m.nama_usaha}: ${m.sampai ?? 'tanpa batas'} jadi ${baru} (+${bulan} bulan)`);
    return NextResponse.json({ success: true, message: `${m.nama_usaha} berlaku sampai ${baru}`, data: { sampai: baru } });
  } catch (err) {
    return errorResponse(err, 'ADMIN_MEMBERSHIP_PATCH');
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
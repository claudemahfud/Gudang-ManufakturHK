// Sambungan ke database Supabase milik member (satu member satu database). Hanya server.
// Alamat sambungan disimpan terenkripsi (AES-256-GCM, kunci turunan AUTH_SECRET); tidak pernah dikirim ke browser.
// Mengganti AUTH_SECRET membuat sambungan tersimpan tak terbaca: isi ulang di Edit member.
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { dbPusat } from '@/shared/lib/db/pusat';
import { buatKlien, buka, pesanGalatSambungan, type OpsiSambungan } from './member-sambungan';
import * as schema from '@/shared/lib/db/schema';
import { DEFAULT_IDENTITAS } from '@/shared/lib/identitas-perusahaan';
import type { ModeUsaha } from '@/shared/lib/mode';
import { BusinessError } from '@/shared/lib/stock';

export type DbMember = ReturnType<typeof drizzle<typeof schema>>;

/** Jalankan `fn` pada database member (Drizzle). Sambungan dibuka dan ditutup per permintaan. */
export async function denganDbMember<T>(id: number, fn: (mdb: DbMember, mode: ModeUsaha) => Promise<T>): Promise<T> {
  const [m] = (await dbPusat.execute(sql`SELECT mode, db_url_enc FROM membership WHERE id = ${id}`)) as unknown as { mode: ModeUsaha; db_url_enc: string }[];
  if (!m) throw new BusinessError('Member tidak ditemukan', 404);
  if (!m.db_url_enc) throw new BusinessError('Database member belum disambungkan. Isi bagian Supabase di Edit member.', 409);
  let opsi: OpsiSambungan;
  try {
    opsi = JSON.parse(buka(m.db_url_enc));
  } catch {
    throw new BusinessError('Sambungan tersimpan tidak terbaca (kunci server berubah). Isi ulang bagian Supabase.', 409);
  }
  const klien = buatKlien(opsi);
  try {
    return await fn(drizzle(klien, { schema }), m.mode);
  } catch (err) {
    const pesan = pesanGalatSambungan(err);
    if (pesan) throw new BusinessError(pesan, 502);
    throw err;
  } finally {
    await klien.end({ timeout: 3 });
  }
}

/** Samakan Nama Perusahaan di profil member (identitas_perusahaan mode-nya) dengan Nama Toko. */
export async function sinkronNamaPerusahaan(id: number, nama: string) {
  await denganDbMember(id, async (mdb, mode) => {
    const nilai = nama.slice(0, 150);
    const [ubah] = await mdb.update(schema.identitasPerusahaan).set({ namaPerusahaan: nilai, updatedAt: new Date() })
      .where(eq(schema.identitasPerusahaan.divisi, mode)).returning({ d: schema.identitasPerusahaan.divisi });
    if (!ubah) {
      await mdb.insert(schema.identitasPerusahaan).values({ ...DEFAULT_IDENTITAS[mode], namaPerusahaan: nilai, updatedAt: new Date() });
    }
  });
}

export * from './member-sambungan';

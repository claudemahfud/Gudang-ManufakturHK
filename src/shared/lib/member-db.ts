// Sambungan ke database Supabase milik member (satu member satu database). Hanya server.
// Alamat sambungan disimpan terenkripsi (AES-256-GCM, kunci turunan AUTH_SECRET); tidak pernah dikirim ke browser.
// Mengganti AUTH_SECRET membuat sambungan tersimpan tak terbaca: isi ulang di Edit member.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { db } from '@/shared/lib/db';
import * as schema from '@/shared/lib/db/schema';
import { DEFAULT_IDENTITAS } from '@/shared/lib/identitas-perusahaan';
import type { ModeUsaha } from '@/shared/lib/mode';
import { BusinessError } from '@/shared/lib/stock';

export type DbMember = ReturnType<typeof drizzle<typeof schema>>;

const kunci = () => {
  const rahasia = process.env.AUTH_SECRET;
  if (!rahasia) throw new BusinessError('AUTH_SECRET belum diatur di server', 500);
  return Buffer.from(hkdfSync('sha256', rahasia, 'gudang-member-db', 'v1', 32));
};

export function segel(teks: string): string {
  const iv = randomBytes(12);
  const sandi = createCipheriv('aes-256-gcm', kunci(), iv);
  const isi = Buffer.concat([sandi.update(teks, 'utf8'), sandi.final()]);
  return `v1.${Buffer.concat([iv, sandi.getAuthTag(), isi]).toString('base64')}`;
}

export function buka(segelan: string): string {
  const b = Buffer.from(segelan.replace(/^v1\./, ''), 'base64');
  const d = createDecipheriv('aes-256-gcm', kunci(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

export interface OpsiSambungan {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

/**
 * Hanya host Supabase yang diterima: sambungan ini dibuat dari server kita, jadi alamat bebas
 * akan membuka jalan ke jaringan lain (SSRF). MEMBER_DB_LOKAL=1 hanya untuk pengujian.
 */
export function uraiSambungan(alamat: string): { opsi: OpsiSambungan; info: string } | { galat: string } {
  let u: URL;
  try {
    u = new URL(alamat.trim());
  } catch {
    return { galat: 'Alamat sambungan tidak sah. Salin "Connection string" dari Supabase.' };
  }
  const lokal = process.env.MEMBER_DB_LOKAL === '1' && ['127.0.0.1', 'localhost'].includes(u.hostname);
  if (!/^postgres(ql)?:$/.test(u.protocol)) return { galat: 'Alamat sambungan harus diawali postgresql://' };
  if (!lokal && !/\.supabase\.(com|co)$/.test(u.hostname)) return { galat: 'Hanya database Supabase (host berakhiran supabase.com atau supabase.co)' };
  if (!u.username || !u.password) return { galat: 'Alamat sambungan harus memuat user dan sandi database' };
  const opsi = {
    host: u.hostname,
    port: Number(u.port) || 5432,
    username: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.slice(1)) || 'postgres',
  };
  return { opsi, info: `${opsi.username}@${opsi.host}:${opsi.port}` };
}

const buatKlien = (o: OpsiSambungan) =>
  postgres({ ...o, ssl: o.host === '127.0.0.1' || o.host === 'localhost' ? false : 'require', prepare: false, max: 1, idle_timeout: 5, connect_timeout: 10 });

/** Pesan galat yang berguna tanpa membocorkan alamat atau sandi. */
export function pesanGalatSambungan(err: unknown): string | null {
  const kode = (err as { code?: string })?.code ?? '';
  if (['28P01', '28000'].includes(kode)) return 'Sandi atau user database ditolak Supabase';
  if (['ENOTFOUND', 'ETIMEDOUT', 'ECONNREFUSED', 'CONNECT_TIMEOUT', 'ECONNRESET', '57P03'].includes(kode)) return 'Tidak bisa terhubung ke database member (cek alamat, atau proyek Supabase sedang tidur)';
  return null;
}

/** Periksa sambungan dan memastikan database sudah berisi tabel aplikasi. Null = siap. */
export async function ujiSambungan(opsi: OpsiSambungan): Promise<string | null> {
  const klien = buatKlien(opsi);
  try {
    const [r] = await klien`SELECT to_regclass('public.users') AS u, to_regclass('public.logs') AS l`;
    return r?.u && r?.l ? null : 'Database tersambung, tetapi belum berisi tabel aplikasi. Jalankan skema aplikasi di database itu dulu.';
  } catch (err) {
    return pesanGalatSambungan(err) ?? 'Sambungan gagal';
  } finally {
    await klien.end({ timeout: 3 });
  }
}

/** Jalankan `fn` pada database member (Drizzle). Sambungan dibuka dan ditutup per permintaan. */
export async function denganDbMember<T>(id: number, fn: (mdb: DbMember, mode: ModeUsaha) => Promise<T>): Promise<T> {
  const [m] = (await db.execute(sql`SELECT mode, db_url_enc FROM membership WHERE id = ${id}`)) as unknown as { mode: ModeUsaha; db_url_enc: string }[];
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
// Sambungan ke database Supabase milik member: enkripsi, penguraian, dan uji. Tanpa akses ke db utama,
// sehingga aman diimpor db/index.ts lewat tenant.ts. Hanya server.
// Alamat sambungan disimpan terenkripsi (AES-256-GCM, kunci turunan AUTH_SECRET); tidak pernah dikirim ke browser.
// Mengganti AUTH_SECRET membuat sambungan tersimpan tak terbaca: isi ulang di Edit member.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import postgres from 'postgres';
const kunci = () => {
  const rahasia = process.env.AUTH_SECRET;
  if (!rahasia) throw new Error('AUTH_SECRET belum diatur di server');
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
  if (/\[YOUR-PASSWORD\]/i.test(alamat)) return { galat: 'Ganti [YOUR-PASSWORD] di alamat dengan sandi database Supabase Anda' };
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

export const buatKlien = (o: OpsiSambungan) =>
  postgres({ ...o, ssl: o.host === '127.0.0.1' || o.host === 'localhost' ? false : 'require', prepare: false, max: 1, idle_timeout: 5, connect_timeout: 10 });

/** Pesan galat yang berguna tanpa membocorkan alamat atau sandi. */
export function pesanGalatSambungan(err: unknown): string | null {
  const kode = (err as { code?: string })?.code ?? '';
  if (['28P01', '28000'].includes(kode)) return 'Sandi atau user database ditolak Supabase';
  if (['ENOTFOUND', 'ETIMEDOUT', 'ECONNREFUSED', 'CONNECT_TIMEOUT', 'ECONNRESET', '57P03'].includes(kode)) return 'Tidak bisa terhubung ke database member (cek alamat, atau proyek Supabase sedang tidur)';
  return null;
}

/** Periksa sambungan. `siap` = database sudah berisi tabel aplikasi (bila belum: pakai tombol Siapkan database). */
export async function ujiSambungan(opsi: OpsiSambungan): Promise<{ galat: string } | { siap: boolean }> {
  const klien = buatKlien(opsi);
  try {
    const [r] = await klien`SELECT to_regclass('public.users') AS u, to_regclass('public.logs') AS l`;
    return { siap: !!(r?.u && r?.l) };
  } catch (err) {
    return { galat: pesanGalatSambungan(err) ?? 'Sambungan gagal' };
  } finally {
    await klien.end({ timeout: 3 });
  }
}

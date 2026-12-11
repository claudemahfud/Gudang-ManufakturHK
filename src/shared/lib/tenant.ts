// Konteks member (tenant) per permintaan. Hanya server.
// Satu aplikasi melayani banyak member: tiap member punya slug (hikimori.com/<slug>) dan Supabase sendiri.
// Slug berasal dari (1) konteks eksplisit denganTenant (login, OTP) atau (2) header x-tenant bertanda tangan
// yang dipasang middleware dari token sesi. Tanpa keduanya, permintaan memakai database utama.
import { AsyncLocalStorage } from 'node:async_hooks';
import { headers } from 'next/headers';
import postgres, { type Sql } from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import * as schema from './db/schema';
import { dbPusat, klienPusat } from './db/pusat';
import { buka, type OpsiSambungan } from './member-sambungan';
import { HEADER_TENANT, bukaTanda } from './tenant-tanda';
import { kunciMember, slugTerlarang, type DaftarPaket } from './langganan';
import type { ModeUsaha } from './mode';

export interface BarisMember {
  id: number;
  slug: string;
  namaUsaha: string;
  mode: ModeUsaha;
  paket: string;
  mulai: string | null;
  sampai: string | null;
  batasAkun: number | null;
  dbEnc: string;
}

/** Galat yang pesannya aman ditampilkan; status dipakai pemanggil bila ingin. */
export class TenantError extends Error {
  constructor(message: string, public status = 503) {
    super(message);
  }
}

const konteks = new AsyncLocalStorage<string>();

/** Jalankan `fn` dengan semua kueri `db` diarahkan ke database member `slug`. */
export const denganTenant = <T>(slug: string, fn: () => Promise<T>): Promise<T> => konteks.run(slug, fn);

const POLA_SLUG = /^[a-z0-9._-]{1,60}$/;
const MASA_CACHE_MS = 15_000;
const cacheMember = new Map<string, { baris: BarisMember | null; kadaluarsa: number }>();

/** Baris member dari database utama (cache pendek: perubahan paket berlaku dalam hitungan detik). */
export async function ambilMember(slug: string): Promise<BarisMember | null> {
  if (!POLA_SLUG.test(slug) || slugTerlarang(slug)) return null;
  const ada = cacheMember.get(slug);
  if (ada && ada.kadaluarsa > Date.now()) return ada.baris;
  const [r] = await klienPusat`
    SELECT id, slug, nama_usaha, mode, paket, mulai, sampai, batas_akun, db_url_enc FROM membership WHERE slug = ${slug}`;
  const baris: BarisMember | null = r
    ? { id: r.id, slug: r.slug, namaUsaha: r.nama_usaha, mode: r.mode, paket: r.paket, mulai: r.mulai, sampai: r.sampai, batasAkun: r.batas_akun, dbEnc: r.db_url_enc }
    : null;
  cacheMember.set(slug, { baris, kadaluarsa: Date.now() + MASA_CACHE_MS });
  if (cacheMember.size > 500) cacheMember.delete(cacheMember.keys().next().value as string);
  return baris;
}

/** Buang cache member (dipanggil setelah Administrator mengubah member di instance yang sama). */
export function lupakanMember(slug?: string) {
  if (slug) cacheMember.delete(slug);
  else cacheMember.clear();
}

/** Katalog paket per mode (diatur Administrator di database utama). */
export async function katalogPaket(): Promise<DaftarPaket> {
  const [r] = (await dbPusat.execute(sql`SELECT paket FROM langganan WHERE id = 1`)) as unknown as { paket: DaftarPaket }[];
  return r?.paket ?? {};
}

export async function kunciTenant(slug: string): Promise<string[]> {
  const m = await ambilMember(slug);
  return m ? kunciMember(m, await katalogPaket()) : [];
}

const klienTenantCache = new Map<string, { kunci: string; klien: Sql }>();
const MAKS_KLIEN = 30;

function alamatPooler(o: OpsiSambungan): OpsiSambungan {
  // Sama seperti database utama: pooler Supabase mode session (5432) cepat penuh di serverless
  return o.host.endsWith('.pooler.supabase.com') && o.port === 5432 && process.env.DB_POOLER_SESSION !== '1' ? { ...o, port: 6543 } : o;
}

/** Klien postgres milik member (dipakai ulang antarpermintaan selama sambungan tersimpan tidak berubah). */
export async function klienTenant(slug: string): Promise<Sql> {
  const m = await ambilMember(slug);
  if (!m) throw new TenantError('Alamat usaha tidak ditemukan', 404);
  if (!m.dbEnc) throw new TenantError('Database usaha ini belum disambungkan. Hubungi Administrator.');
  const ada = klienTenantCache.get(slug);
  if (ada && ada.kunci === m.dbEnc) return ada.klien;
  if (ada) void ada.klien.end({ timeout: 2 });
  let opsi: OpsiSambungan;
  try {
    opsi = alamatPooler(JSON.parse(buka(m.dbEnc)));
  } catch {
    throw new TenantError('Sambungan database usaha tidak terbaca. Hubungi Administrator.');
  }
  const lokal = opsi.host === '127.0.0.1' || opsi.host === 'localhost';
  const klien = postgres({
    ...opsi,
    ssl: lokal ? false : 'require',
    prepare: false,
    max: Number(process.env.MEMBER_DB_POOL_MAX) || 2,
    idle_timeout: 20,
    connect_timeout: 15,
  });
  drizzle(klien, { schema }); // memasang parser tanggal yang sama dengan database utama
  klienTenantCache.set(slug, { kunci: m.dbEnc, klien });
  if (klienTenantCache.size > MAKS_KLIEN) {
    const [tertua, entri] = klienTenantCache.entries().next().value as [string, { klien: Sql }];
    klienTenantCache.delete(tertua);
    void entri.klien.end({ timeout: 2 });
  }
  return klien;
}

/** Slug member untuk permintaan ini, atau null (database utama). */
export async function slugAktif(): Promise<string | null> {
  const eksplisit = konteks.getStore();
  if (eksplisit) return eksplisit;
  try {
    return await bukaTanda((await headers()).get(HEADER_TENANT));
  } catch (err) {
    // Sinyal internal Next (render dinamis) harus lolos; "di luar permintaan" (skrip, uji) berarti database utama
    if (err && typeof err === 'object' && 'digest' in err) throw err;
    return null;
  }
}

export async function klienTenantAktif(): Promise<Sql | null> {
  const slug = await slugAktif();
  return slug ? klienTenant(slug) : null;
}

/**
 * Jalankan `fn` di database member bila badan permintaan membawa `slug` (login, lupa sandi di /<slug>/...).
 * Slug yang tidak dikenal memanggil `tidakAda`; tanpa slug, `fn` berjalan di database utama.
 */
export async function denganSlugBadan(req: Request, fn: () => Promise<Response>, tidakAda: () => Response): Promise<Response> {
  const badan = (await req.clone().json().catch(() => null)) as { slug?: unknown } | null;
  if (!badan?.slug) return fn();
  const m = await sahkanSlug(badan.slug);
  return m ? denganTenant(m.slug, fn) : tidakAda();
}

/** Slug dari masukan pengguna (login, OTP): sah hanya bila member itu ada dan databasenya tersambung. */
export async function sahkanSlug(masukan: unknown): Promise<BarisMember | null> {
  const slug = typeof masukan === 'string' ? masukan.trim().toLowerCase() : '';
  const m = slug ? await ambilMember(slug) : null;
  return m && m.dbEnc ? m : null;
}
import { drizzle } from 'drizzle-orm/postgres-js';
import type { Sql } from 'postgres';
import * as schema from './schema';
import { klienPusat, dbPusat } from './pusat';
import { klienTenantAktif } from '../tenant';

// ============================================================
// DATABASE CLIENT — Drizzle ORM + PostgreSQL (Supabase)
// `db` memilih database PER PERMINTAAN: akun member (token berslug) memakai Supabase
// miliknya sendiri; selain itu (Administrator, akun pemilik) memakai database utama.
// Pemilihan terjadi di tingkat klien postgres, jadi seluruh kode yang memakai `db`
// tidak perlu berubah. Pusat kendali memakai `dbPusat` untuk membaca database utama.
// ============================================================

type Pilih = () => Promise<Sql>;

const pilihKlien: Pilih = async () => (await klienTenantAktif()) ?? klienPusat;

/** Hasil tertunda mirip PendingQuery postgres.js: bisa di-await dan punya .values(). */
function tunda(jalankan: (klien: Sql) => PromiseLike<unknown> & { values?: () => PromiseLike<unknown> }) {
  const hasil = {
    then: (ok?: (v: unknown) => unknown, gagal?: (e: unknown) => unknown) => pilihKlien().then((k) => jalankan(k)).then(ok, gagal),
    catch: (gagal: (e: unknown) => unknown) => hasil.then(undefined, gagal),
    values: () => tunda((k) => jalankan(k).values!()),
  };
  return hasil;
}

const penerus = new Proxy(klienPusat, {
  get(target, prop, penerima) {
    if (prop === 'unsafe') return (...a: Parameters<Sql['unsafe']>) => tunda((k) => k.unsafe(...a));
    if (prop === 'begin') return async (...a: unknown[]) => ((await pilihKlien()).begin as (...x: unknown[]) => unknown)(...a);
    return Reflect.get(target, prop, penerima);
  },
}) as Sql;

export const db = drizzle(penerus, { schema });
export { dbPusat, klienPusat };
export type Database = typeof db;
import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { kunciEfektif, type DaftarPaket, type PaketAktif } from './langganan';

export async function ambilLangganan(): Promise<{ paket: DaftarPaket; aktif: PaketAktif; batasAkun: number | null; kunci: string[] }> {
  const [r] = (await db.execute(sql`SELECT paket, aktif, batas_akun FROM langganan WHERE id = 1`)) as unknown as {
    paket: DaftarPaket;
    aktif: PaketAktif;
    batas_akun: number | null;
  }[];
  const paket = r?.paket ?? {};
  const aktif = r?.aktif ?? {};
  return { paket, aktif, batasAkun: r?.batas_akun ?? null, kunci: kunciEfektif(paket, aktif) };
}

/** Akun aktif yang dihitung ke kuota (Administrator tidak dihitung). */
export async function jumlahAkunAktif(): Promise<number> {
  const [r] = (await db.execute(sql`SELECT count(*)::int AS n FROM users WHERE aktif AND role <> 'Administrator'`)) as unknown as { n: number }[];
  return r.n;
}

/** Pesan penolakan bila menambah / mengaktifkan satu akun melewati kuota. */
export async function kuotaPenuh(): Promise<string | null> {
  const { batasAkun } = await ambilLangganan();
  if (batasAkun === null || (await jumlahAkunAktif()) < batasAkun) return null;
  return `Batas ${batasAkun} akun aktif sudah penuh. Naikkan batas di tab Akun atau nonaktifkan akun lain.`;
}

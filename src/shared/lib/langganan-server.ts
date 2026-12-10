import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';

export async function ambilLangganan(): Promise<{ kunci: string[]; batasAkun: number | null }> {
  const [r] = (await db.execute(sql`SELECT kunci, batas_akun FROM langganan WHERE id = 1`)) as unknown as {
    kunci: string[];
    batas_akun: number | null;
  }[];
  return { kunci: r?.kunci ?? [], batasAkun: r?.batas_akun ?? null };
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
  return `Batas ${batasAkun} akun aktif sudah penuh. Naikkan batas di Paket & Fitur atau nonaktifkan akun lain.`;
}

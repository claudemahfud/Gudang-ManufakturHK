import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { db } from '@/shared/lib/db';
import { kontak, poinMutasi, promo } from '@/shared/lib/db/schema';
import { BusinessError } from '@/shared/lib/stock';
import { kontakDalamMode } from '@/shared/lib/kontak-mode';
import { hariIniWib, type Promo } from '@/shared/lib/promo';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

export async function daftarPromo(ex: Executor): Promise<(Promo & { id: string })[]> {
  const rows = await ex.select().from(promo).orderBy(desc(promo.dibuatPada));
  return rows.map((p) => ({ ...p, tipe: p.tipe as Promo['tipe'], nilai: Number(p.nilai), minBelanja: Number(p.minBelanja) }));
}

/** Promo yang masih mungkin dipakai hari ini (untuk layar kasir). */
export const promoBerjalan = async (ex: Executor) => {
  const hari = hariIniWib();
  return (await daftarPromo(ex)).filter((p) => p.aktif && (!p.selesai || p.selesai >= hari));
};

/** 08xx, 628xx, dan +62 8xx dianggap nomor yang sama. */
export const rapikanTelepon = (t: unknown) => String(t ?? '').replace(/\D/g, '').replace(/^62/, '0').slice(0, 20);

const pelangganKasir = and(kontakDalamMode('FNB'), eq(kontak.aktif, true), inArray(kontak.tipe, ['pelanggan', 'keduanya']));

export async function saldoPoin(ex: Executor, kontakId: string): Promise<number> {
  const [r] = await ex
    .select({ saldo: sql<number>`coalesce(sum(${poinMutasi.poin}), 0)::int` })
    .from(poinMutasi)
    .where(eq(poinMutasi.kontakId, kontakId));
  return r?.saldo ?? 0;
}

export async function cariAnggota(ex: Executor, oleh: { id: string } | { telepon: string }) {
  const syarat =
    'id' in oleh
      ? eq(kontak.id, oleh.id)
      : sql`regexp_replace(regexp_replace(coalesce(${kontak.telepon}, ''), '[^0-9]', '', 'g'), '^62', '0') = ${rapikanTelepon(oleh.telepon)}`;
  const [k] = await ex.select({ id: kontak.id, nama: kontak.nama, telepon: kontak.telepon }).from(kontak).where(and(pelangganKasir, syarat)).limit(1);
  return k ? { ...k, saldo: await saldoPoin(ex, k.id) } : null;
}

/** Kunci pelanggan lalu pastikan poin cukup: dua kasir tidak bisa menukar poin yang sama. */
export async function pastikanSaldo(tx: Tx, kontakId: string, tukar: number) {
  await tx.select({ id: kontak.id }).from(kontak).where(eq(kontak.id, kontakId)).for('update');
  if ((await saldoPoin(tx, kontakId)) < tukar) throw new BusinessError('Poin pelanggan sudah berubah. Cari pelanggan lagi.', 409);
}

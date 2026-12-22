// Alat bersama uji rollback: migrasi + skenario di dalam SATU transaksi yang selalu dibatalkan.
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';

// Pengaman: tes ini menjalankan migrasi. Hanya database lokal yang boleh disentuh.
const inang = (() => { try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; } })();
if (!['127.0.0.1', 'localhost'].includes(inang)) {
  console.error('Tes database hanya boleh memakai DATABASE_URL di 127.0.0.1 atau localhost. Dihentikan.');
  process.exit(2);
}

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
class Batalkan extends Error {}
let lulus = 0, gagal = 0;
export const cek = (nama: string, ok: boolean, info: unknown = '') => {
  if (ok) lulus++; else gagal++;
  console.log(`${ok ? 'OK   ' : 'GAGAL'} ${nama}${ok ? '' : ' ' + JSON.stringify(info)}`);
};
/** Harus ditolak dengan pesan yang memuat `isi`; dijalankan di savepoint agar transaksi induk tetap sehat. */
export async function ditolak(tx: Tx, nama: string, isi: string, kerja: (sp: Tx) => Promise<unknown>) {
  try {
    await tx.transaction(async (sp) => { await kerja(sp as unknown as Tx); throw new Batalkan(); });
  } catch (e) {
    const pesan = `${(e as Error).message} ${String((e as { cause?: unknown }).cause ?? '')}`;
    return cek(nama, !(e instanceof Batalkan) && pesan.includes(isi), pesan.slice(0, 200));
  }
}
/** Skenario sampingan di savepoint yang selalu dibatalkan; galat selain pembatalan dicatat GAGAL, tidak ditelan. */
export async function diSavepoint(tx: Tx, nama: string, kerja: (sp: Tx) => Promise<unknown>) {
  try {
    await tx.transaction(async (sp) => { await kerja(sp as unknown as Tx); throw new Batalkan(); });
  } catch (e) {
    if (!(e instanceof Batalkan)) cek(nama, false, `${(e as Error).message}`.slice(0, 200));
  }
}
export const baris = async <T>(tx: Tx, q: ReturnType<typeof sql>) => (await tx.execute(q)) as unknown as T[];

export async function jalankan(migrasi: string[], skenario: (tx: Tx) => Promise<void>) {
  const perintah = migrasi.flatMap((f) => {
    const teks = readFileSync(`supabase/migrations/${f}`, 'utf8').split('\n').filter((b) => !b.startsWith('--')).join('\n');
    // blok $$ ... $$ (fungsi/trigger) tidak boleh dipecah pada titik koma
    return teks.split(/;(?=(?:[^$]*\$\$[^$]*\$\$)*[^$]*$)/).map((s) => s.trim()).filter(Boolean);
  });
  try {
    await db.transaction(async (tx) => {
      for (const putaran of [1, 2]) for (const s of perintah) await tx.execute(sql.raw(s));
      cek(`migrasi ${migrasi.join(', ')} dua kali tanpa galat`, true);
      await skenario(tx);
      throw new Batalkan();
    });
  } catch (e) {
    if (!(e instanceof Batalkan)) { gagal++; console.log('GALAT', (e as Error).message.slice(0, 400), String((e as { cause?: unknown }).cause ?? '').slice(0, 300)); }
  }
}
export function selesai() {
  console.log(`lulus ${lulus}, gagal ${gagal}`);
  process.exit(gagal ? 1 : 0);
}

import { asc, inArray } from 'drizzle-orm';
import type { Executor, Tx } from '@/shared/lib/alat';
import { fotoSewa } from '@/shared/lib/db/schema';
import { BusinessError } from '@/shared/lib/stock';
import { keWebp } from '@/shared/lib/webp';

// Foto dan tanda tangan Mode Persewaan: serah terima, temuan, kiriman, perintah kerja, dan klaim.
// Dikonversi lebih dulu dengan siapkanFoto, di luar transaksi.

export interface FotoSiap { jenis: 'foto' | 'ttd_petugas' | 'ttd_penyewa'; data: Buffer }
const MAKS_FOTO_UNIT = 4;

/** Foto kondisi dan tanda tangan kiriman browser menjadi WebP kecil. Berurutan agar memori server tetap rendah. */
export async function siapkanFoto(mentah: unknown, jenis: FotoSiap['jenis'], maks = MAKS_FOTO_UNIT): Promise<FotoSiap[]> {
  const daftar = mentah === undefined || mentah === null ? [] : mentah;
  if (!Array.isArray(daftar) || daftar.length > maks) throw new BusinessError(`Paling banyak ${maks} foto`);
  const hasil: FotoSiap[] = [];
  for (const f of daftar) {
    if (typeof f !== 'string' || f.length > 1_500_000) throw new BusinessError('Foto tidak valid atau terlalu besar');
    const w = await keWebp(f, jenis === 'foto' ? { lebar: 1000, tinggi: 1000, fit: 'inside', mutu: 70 } : { lebar: 500, tinggi: 250, fit: 'inside', mutu: 80 });
    hasil.push({ jenis, data: Buffer.from(w.slice(w.indexOf(',') + 1), 'base64') });
  }
  return hasil;
}

export const simpanFoto = async (tx: Tx, refId: string, foto: FotoSiap[]) => {
  if (foto.length) await tx.insert(fotoSewa).values(foto.map((f) => ({ refId, ...f })));
};

export const daftarFoto = (ex: Executor, refId: string[]) =>
  refId.length ? ex.select({ id: fotoSewa.id, refId: fotoSewa.refId, jenis: fotoSewa.jenis }).from(fotoSewa).where(inArray(fotoSewa.refId, refId)).orderBy(asc(fotoSewa.createdAt), asc(fotoSewa.id)) : Promise.resolve([]);

import { eq, notInArray } from 'drizzle-orm';
import { kontak } from '@/shared/lib/db/schema';
import { kelompokUsaha, modeDiizinkan, type ModeUsaha } from '@/shared/lib/mode';

// ============================================================
// Daftar Suplier & Pelanggan: UMKM dan SEWA punya daftar sendiri.
// kontak.divisi 'UMKM' / 'SEWA' = milik usaha itu; selain itu milik bersama Manufaktur & F&B.
// ============================================================

/** Nilai kontak.divisi untuk kontak baru. */
export const divisiKontak = (mode: ModeUsaha) => {
  const k = kelompokUsaha(mode);
  return k === 'UTAMA' ? 'SEMUA' : k;
};

/** Saringan daftar kontak sesuai Mode. */
export const kontakDalamMode = (mode: ModeUsaha) => {
  const k = kelompokUsaha(mode);
  return k === 'UTAMA' ? notInArray(kontak.divisi, ['UMKM', 'SEWA']) : eq(kontak.divisi, k);
};

/** Boleh tidaknya akun menyentuh satu catatan kontak (dipakai untuk akses lewat id). */
export function bolehKontak(user: Parameters<typeof modeDiizinkan>[0], divisi: string): boolean {
  const k = kelompokUsaha(divisi);
  return modeDiizinkan(user, k === 'UTAMA' ? 'MANUFAKTUR' : k) !== null;
}

import { eq, ne } from 'drizzle-orm';
import { kontak } from '@/shared/lib/db/schema';
import { modeDiizinkan, type ModeUsaha } from '@/shared/lib/mode';

// ============================================================
// Daftar Suplier & Pelanggan: UMKM punya daftar sendiri.
// kontak.divisi 'UMKM' = milik UMKM; selain itu milik bersama Manufaktur & F&B.
// ============================================================

/** Nilai kontak.divisi untuk kontak baru. */
export const divisiKontak = (mode: ModeUsaha) => (mode === 'UMKM' ? 'UMKM' : 'SEMUA');

/** Saringan daftar kontak sesuai Mode. */
export const kontakDalamMode = (mode: ModeUsaha) => (mode === 'UMKM' ? eq(kontak.divisi, 'UMKM') : ne(kontak.divisi, 'UMKM'));

/** Boleh tidaknya akun menyentuh satu catatan kontak (dipakai untuk akses lewat id). */
export function bolehKontak(user: Parameters<typeof modeDiizinkan>[0], divisi: string): boolean {
  return modeDiizinkan(user, divisi === 'UMKM' ? 'UMKM' : 'MANUFAKTUR') !== null;
}

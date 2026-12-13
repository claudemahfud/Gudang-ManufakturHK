import { and, eq, inArray, notInArray, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { db } from '@/shared/lib/db';
import { barangMasuk, hargaPabrik, hutangSupplier, inventory, kontak, poLoading } from '@/shared/lib/db/schema';
import { divisiKelompok, kelompokUsaha, modeDiizinkan, type ModeUsaha } from '@/shared/lib/mode';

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

/** Barang, hutang, riwayat, dan PO terhubung ke suplier lewat nama: ikut diganti, hanya di usaha yang sama. */
export async function gantiNamaSuplier(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], lama: string, baru: string, divisi: string) {
  const milik = divisiKelompok(divisi);
  const sama = (nama: AnyPgColumn, mode: AnyPgColumn) => and(sql`LOWER(TRIM(${nama})) = LOWER(TRIM(${lama}))`, inArray(mode, milik));
  await tx.update(inventory).set({ supplier: baru }).where(sama(inventory.supplier, inventory.divisi));
  await tx.update(hutangSupplier).set({ supplier: baru }).where(sama(hutangSupplier.supplier, hutangSupplier.divisi));
  await tx.update(barangMasuk).set({ supplier: baru }).where(sama(barangMasuk.supplier, barangMasuk.divisi));
  await tx.update(poLoading).set({ supplier: baru }).where(sama(poLoading.supplier, poLoading.divisi));
  if (kelompokUsaha(divisi) === 'SEWA') await tx.update(hargaPabrik).set({ supplier: baru }).where(sql`LOWER(TRIM(${hargaPabrik.supplier})) = LOWER(TRIM(${lama}))`);
}

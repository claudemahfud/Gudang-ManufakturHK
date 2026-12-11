// Menyiapkan skema database member. Hanya server.
// Database kosong dibuat dari supabase/skema-dasar.sql (potret struktur sampai nomor migrasi tertentu, dibuat oleh
// scripts/skema-dasar.mjs); migrasi bernomor lebih besar lalu diterapkan berurutan. Rantai migrasi 001.. tidak
// bisa dijalankan dari nol karena sebagian kolom lama ditambah manual. Dipakai tombol "Siapkan database" di Edit member.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Sql } from 'postgres';
import { BusinessError } from '@/shared/lib/stock';

const BERKAS = /^\d{3}_.+\.sql$/;

export async function daftarMigrasi(folder = path.join(/*turbopackIgnore: true*/ process.cwd(), 'supabase', 'migrations')) {
  return (await readdir(folder)).filter((f) => BERKAS.test(f)).sort().map((nama) => ({ nama, nomor: Number(nama.slice(0, 3)), jalur: path.join(/*turbopackIgnore: true*/ folder, nama) }));
}

/**
 * Database kosong: terapkan skema dasar lalu migrasi yang lebih baru. Database yang pernah disiapkan: hanya
 * migrasi yang belum tercatat di skema_migrasi, masing-masing dalam satu transaksi. Database yang sudah berisi
 * tabel aplikasi tetapi tanpa catatan ditolak (versinya tidak ditebak).
 */
export async function terapkanSkema(klien: Sql, folder?: string): Promise<{ baru: string[]; total: number }> {
  const berkas = await daftarMigrasi(folder);
  if (!berkas.length) throw new BusinessError('Berkas skema tidak ditemukan di server', 500);
  const dasar = await readFile(path.join(/*turbopackIgnore: true*/ folder ?? path.join(/*turbopackIgnore: true*/ process.cwd(), 'supabase', 'migrations'), '..', 'skema-dasar.sql'), 'utf8');
  const sampai = Number(/BASELINE-SAMPAI:\s*(\d+)/.exec(dasar)?.[1]);
  if (!sampai) throw new BusinessError('Skema dasar tidak sah di server', 500);

  // Tanpa kunci sesi: pooler Supabase mode transaksi tidak menjamin satu koneksi. Catatan skema_migrasi
  // (kunci utama nama berkas) + satu transaksi per berkas sudah mencegah penerapan ganda.
  await klien`CREATE TABLE IF NOT EXISTS skema_migrasi (nama text PRIMARY KEY, diterapkan timestamp NOT NULL DEFAULT now())`;
  await klien`ALTER TABLE skema_migrasi ENABLE ROW LEVEL SECURITY`;
  const sudah = new Set((await klien`SELECT nama FROM skema_migrasi`).map((r) => String(r.nama)));
  const baru: string[] = [];

  if (!sudah.size) {
    const [r] = await klien`SELECT to_regclass('public.users') AS u`;
    if (r?.u) throw new BusinessError('Database ini sudah berisi tabel aplikasi tetapi tanpa catatan skema. Pakai database Supabase yang masih kosong.', 409);
    try {
      await klien.begin(async (tx) => {
        await tx.unsafe(dasar);
        for (const f of berkas.filter((b) => b.nomor <= sampai)) await tx`INSERT INTO skema_migrasi (nama) VALUES (${f.nama})`;
      });
    } catch (err) {
      throw new BusinessError(`Skema dasar gagal diterapkan: ${err instanceof Error ? err.message : 'gagal'}`, 422);
    }
    for (const f of berkas.filter((b) => b.nomor <= sampai)) sudah.add(f.nama);
    baru.push('skema-dasar.sql');
  }

  for (const f of berkas) {
    if (sudah.has(f.nama)) continue;
    const isi = await readFile(f.jalur, 'utf8');
    try {
      await klien.begin(async (tx) => {
        await tx.unsafe(isi);
        await tx`INSERT INTO skema_migrasi (nama) VALUES (${f.nama})`;
      });
    } catch (err) {
      throw new BusinessError(`Berkas ${f.nama} gagal diterapkan: ${err instanceof Error ? err.message : 'gagal'}`, 422);
    }
    baru.push(f.nama);
  }
  return { baru, total: berkas.length };
}
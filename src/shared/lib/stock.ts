import { and, eq, gte, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { db } from '@/shared/lib/db';
import { bangunan, inventory, lokasiRak, stokCabang, stokRak } from '@/shared/lib/db/schema';
import { bagiPengambilan } from '@/shared/lib/rak-aturan';
import { roleUtamaDi } from '@/shared/lib/auth/roles';
import { kelompokUsaha } from '@/shared/lib/mode';

// ============================================================
// STOCK HELPERS — mutasi stok atomik (server only)
// Semua perubahan stok lewat UPDATE bersyarat di dalam transaksi,
// sehingga dua request bersamaan tidak bisa membuat stok minus.
// SKU di tabel inventory selalu disimpan UPPERCASE (lihat /api/inventory POST),
// jadi input wajib dinormalisasi dengan normalizeSku() sebelum dipakai.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

/** Error bisnis yang aman ditampilkan ke pengguna (dengan HTTP status). */
export class BusinessError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
    this.name = 'BusinessError';
  }
}

export function normalizeSku(sku: unknown): string {
  return typeof sku === 'string' ? sku.trim().toUpperCase() : '';
}

/**
 * Stok tidak mengenal Mode, jadi setiap jalur tulis yang menerima SKU dari klien wajib memanggil ini:
 * barang UMKM dan SEWA tidak boleh disentuh Mode lain, dan sebaliknya. SKU yang belum ada diloloskan.
 * Silang MANUFAKTUR - FNB sengaja dibiarkan seperti sebelumnya.
 */
export async function wajibSkuMode(ex: Executor, sku: string, mode: string) {
  const [inv] = await ex.select({ divisi: inventory.divisi }).from(inventory).where(eq(inventory.sku, sku)).limit(1);
  if (inv) wajibSatuUsaha(sku, inv.divisi, mode);
}

export function wajibSatuUsaha(sku: string, divisiBarang: string, mode: string) {
  if (kelompokUsaha(divisiBarang) !== kelompokUsaha(mode)) {
    throw new BusinessError(`SKU ${sku} sudah dipakai usaha lain. Pakai SKU lain.`);
  }
}

/**
 * Pembatalan transaksi lama mengembalikan stok lewat SKU saja. Karena itu SKU yang pernah dipakai
 * satu kelompok usaha tidak boleh didaftarkan ulang di kelompok lain, walaupun barangnya sudah dihapus.
 * Wajib dipanggil di setiap jalur yang MEMBUAT barang baru.
 */
export async function wajibSkuBebasRiwayat(ex: Executor, sku: string, mode: string) {
  if (await pernahDipakaiUsahaLain(ex, sku, mode)) {
    throw new BusinessError(`SKU ${sku} pernah dipakai usaha lain. Pakai SKU lain.`);
  }
}

async function pernahDipakaiUsahaLain(ex: Executor, sku: string, mode: string) {
  const rows = (await ex.execute(sql`
    SELECT 1 FROM (
      SELECT divisi FROM barang_masuk WHERE sku = ${sku}
      UNION ALL SELECT divisi FROM barang_keluar WHERE sku = ${sku}
      UNION ALL SELECT divisi FROM barang_rusak WHERE sku = ${sku}
    ) r WHERE (CASE WHEN r.divisi IN ('UMKM', 'SEWA') THEN r.divisi ELSE 'UTAMA' END) <> ${kelompokUsaha(mode)} LIMIT 1
  `)) as unknown as unknown[];
  return rows.length > 0;
}

/** SKU otomatis barang UMKM (UMKM-0001, ...). Nomor tidak pernah dipakai ulang. Panggil di dalam transaksi. */
export async function skuUmkmBaru(tx: Executor): Promise<string> {
  for (let i = 0; i < 100; i++) {
    const rows = await tx.execute(sql`
      INSERT INTO nomor_urut (prefix, tanggal, terakhir) VALUES ('SKUUMKM', '2000-01-01', 1)
      ON CONFLICT (prefix, tanggal) DO UPDATE SET terakhir = nomor_urut.terakhir + 1
      RETURNING terakhir`);
    const sku = `UMKM-${String((rows as unknown as { terakhir: number }[])[0].terakhir).padStart(4, '0')}`;
    const [ada] = await tx.select({ id: inventory.id }).from(inventory).where(eq(inventory.sku, sku)).limit(1);
    // nomor yang sudah diketik manual atau pernah dipakai usaha lain dilewati
    if (!ada && !(await pernahDipakaiUsahaLain(tx, sku, 'UMKM'))) return sku;
  }
  throw new BusinessError('Gagal membuat SKU otomatis. Isi SKU secara manual.');
}

/** Bilangan bulat > 0, selain itu null. */
export function parsePositiveInt(value: unknown): number | null {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
}

// Stok disimpan per cabang di tabel stok_cabang; inventory.stok = total semua
// cabang dan selalu diperbarui di transaksi yang sama (dipakai dashboard/laporan).

/**
 * Ikut mengurangi isi rak. Baris stok_cabang sudah terkunci oleh pemanggil, jadi dua pengambilan antre.
 * Barang yang tidak pernah ditempatkan di rak (semua Mode lama) langsung selesai.
 */
async function ambilDariRak(tx: Executor, sku: string, cabang: string, stokSebelum: number, qty: number) {
  const isi = await tx
    .select({ kode: stokRak.lokasiKode, qty: stokRak.qty, masukPada: stokRak.masukPada })
    .from(stokRak)
    .innerJoin(lokasiRak, eq(lokasiRak.kode, stokRak.lokasiKode))
    .innerJoin(bangunan, eq(bangunan.id, lokasiRak.bangunanId))
    .where(and(eq(stokRak.sku, sku), eq(bangunan.cabang, cabang)));
  if (!isi.length) return [];
  const ambil = bagiPengambilan(qty, stokSebelum - isi.reduce((s, r) => s + r.qty, 0), isi);
  for (const a of ambil) {
    const syarat = and(eq(stokRak.sku, sku), eq(stokRak.lokasiKode, a.kode));
    if (isi.find((r) => r.kode === a.kode)!.qty === a.qty) await tx.delete(stokRak).where(syarat);
    else await tx.update(stokRak).set({ qty: sql`${stokRak.qty} - ${a.qty}` }).where(syarat);
  }
  return ambil;
}

/** Kurangi stok cabang bila cukup; lempar BusinessError bila SKU tidak ada / stok kurang. */
export async function decrementStock(tx: Executor, sku: string, qty: number, cabang: string) {
  const [row] = await tx
    .update(stokCabang)
    .set({ stok: sql`${stokCabang.stok} - ${qty}`, updatedAt: new Date() })
    .where(and(eq(stokCabang.sku, sku), eq(stokCabang.cabang, cabang), gte(stokCabang.stok, qty)))
    .returning({ stok: stokCabang.stok });

  if (!row) {
    const [inv] = await tx
      .select({ namaBarang: inventory.namaBarang })
      .from(inventory)
      .where(eq(inventory.sku, sku))
      .limit(1);
    if (!inv) throw new BusinessError(`Barang dengan SKU ${sku} tidak ditemukan`, 404);
    const [sc] = await tx
      .select({ stok: stokCabang.stok })
      .from(stokCabang)
      .where(and(eq(stokCabang.sku, sku), eq(stokCabang.cabang, cabang)))
      .limit(1);
    throw new BusinessError(
      `Stok "${inv.namaBarang}" di cabang ${cabang} tidak mencukupi (Tersedia: ${sc?.stok ?? 0}, Diminta: ${qty})`
    );
  }

  const [inv] = await tx
    .update(inventory)
    .set({ stok: sql`${inventory.stok} - ${qty}`, updatedAt: new Date() })
    .where(eq(inventory.sku, sku))
    .returning({ sku: inventory.sku, namaBarang: inventory.namaBarang });
  return { ...inv, stok: row.stok, ambil: await ambilDariRak(tx, sku, cabang, row.stok + qty, qty) };
}

/** Tambah stok cabang; lempar BusinessError bila SKU tidak ada di master inventory. */
export async function incrementStock(tx: Executor, sku: string, qty: number, cabang: string) {
  const [ada] = await tx.select({ sku: inventory.sku }).from(inventory).where(eq(inventory.sku, sku)).limit(1);
  if (!ada) throw new BusinessError(`Barang dengan SKU ${sku} tidak ditemukan`, 404);

  // Urutan kunci sama dengan decrementStock (stok_cabang dulu) agar masuk & keluar bersamaan tidak saling mengunci
  const [row] = await tx
    .insert(stokCabang)
    .values({ sku, cabang, stok: qty })
    .onConflictDoUpdate({
      target: [stokCabang.sku, stokCabang.cabang],
      set: { stok: sql`${stokCabang.stok} + ${qty}`, updatedAt: new Date() },
    })
    .returning({ stok: stokCabang.stok });
  const [inv] = await tx
    .update(inventory)
    .set({ stok: sql`${inventory.stok} + ${qty}`, updatedAt: new Date() })
    .where(eq(inventory.sku, sku))
    .returning({ sku: inventory.sku, namaBarang: inventory.namaBarang });
  return { ...inv, stok: row.stok };
}

/**
 * Cabang tempat transaksi stok terjadi. Karyawan cabang dikunci ke cabangnya;
 * pimpinan / pengguna Pusat boleh memilih cabang (aturan yang sama dengan
 * isolasi cabang di route lain).
 */
export function resolveCabang(user: { role?: string; roles?: string[]; cabang?: string } | null | undefined, requested?: unknown) {
  const isExecutive = roleUtamaDi(user, ['Administrator', 'Direktur Utama', 'Manager', 'Manager Umum']);
  const userCabang = user?.cabang || 'Pusat';
  if (!isExecutive && userCabang !== 'ALL' && userCabang !== 'Pusat') return userCabang;
  return typeof requested === 'string' && requested.trim() && requested !== 'SEMUA' ? requested.trim() : 'Pusat';
}

/** resolveCabang dengan fallback ke cabang aktif di header aplikasi (cookie app_active_cabang). */
export async function resolveRequestCabang(user: Parameters<typeof resolveCabang>[0], requested?: unknown) {
  const active = (await cookies()).get('app_active_cabang')?.value;
  return resolveCabang(user, requested ?? (active ? decodeURIComponent(active) : undefined));
}

/** Ubah error menjadi respons JSON; error tak terduga tidak membocorkan detail DB. */
export function errorResponse(err: unknown, context: string) {
  if (err instanceof BusinessError) {
    return NextResponse.json({ success: false, message: err.message }, { status: err.status });
  }
  console.error(`[${context}]`, err);
  return NextResponse.json(
    { success: false, message: 'Terjadi kesalahan server. Coba lagi nanti.' },
    { status: 500 }
  );
}

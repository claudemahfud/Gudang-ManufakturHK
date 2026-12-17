import { sql } from 'drizzle-orm';
import type { Executor } from '@/shared/lib/alat';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import { persen } from '@/shared/lib/laporan-alat-hitung';
import { BusinessError } from '@/shared/lib/stock';

// ============================================================
// Laba material Mode Persewaan: per barang, tingkat harga, pabrik, atau pelanggan.
// Penjualan = barang_keluar SEWA (total baris setelah diskon baris, HPP tercatat saat terjual, sama dengan jurnal).
// shortcut: diskon tingkat faktur (akun 4-2200) tidak dibagi ke baris; jalur jual Mode Persewaan selalu memberi 0, bagi sebanding total bila suatu saat dipakai.
// Retur pelanggan mengurangi omset (tanpa bagian PPN) dan HPP (hanya retur layak; HPP barang rusak tetap biaya).
// Pabrik: kiriman langsung = pemasok kiriman itu. shortcut: penjualan dari stok dihitung ke pemasok di master
// barang, bukan ke lot pembeliannya; pakai lacak per lot bila perlu ketepatan per pemasok.
// ============================================================

export const MENURUT = ['barang', 'tingkat', 'pabrik', 'pelanggan'] as const;
export type Menurut = (typeof MENURUT)[number];
const KOLOM: Record<Menurut, string> = { barang: 'sku', tingkat: 'tingkat', pabrik: 'pabrik', pelanggan: 'pelanggan' };

type Baris = { kunci: string; nama: string; satuan: string | null; qty: number; omset: number; hpp: number };

export async function labaMaterial(ex: Executor, p: { dari: string; sampai: string; menurut: Menurut }) {
  const tgl = /^\d{4}-\d{2}-\d{2}$/;
  const sah = (d: string) => tgl.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  if (!sah(p.dari) || !sah(p.sampai) || p.dari > p.sampai) throw new BusinessError('Periode tidak valid');
  if (!MENURUT.includes(p.menurut)) throw new BusinessError('Pengelompokan tidak dikenal');
  const kolom = sql.raw(KOLOM[p.menurut]);

  const rows = (await ex.execute(sql`
    WITH semua AS (
      SELECT bk.id, bk.trx_id, bk.sku, bk.qty, (bk.tanggal + interval '7 hours')::date AS hari,
        COALESCE(bk.total, bk.harga_jual * bk.qty)::float8 AS omset,
        (CASE WHEN COALESCE(bk.hpp, 0) > 0 THEN bk.hpp ELSE COALESCE(i.harga_beli, 0) * bk.qty END)::float8 AS hpp,
        COALESCE(NULLIF(bk.tingkat_harga, ''), 'Harga biasa') AS tingkat,
        COALESCE(NULLIF(bk.pelanggan, ''), 'Umum') AS pelanggan,
        COALESCE(CASE WHEN bk.langsung THEN (SELECT bm.supplier FROM barang_masuk bm WHERE bm.langsung AND bm.faktur_jual = bk.trx_id AND bm.sku = bk.sku ORDER BY bm.tanggal LIMIT 1) END,
          NULLIF(i.supplier, ''), 'Tanpa pabrik') AS pabrik,
        COALESCE(i.nama_barang, bk.nama_barang) AS nama, i.satuan_dasar AS satuan
      FROM barang_keluar bk LEFT JOIN inventory i ON i.sku = bk.sku
      WHERE bk.divisi = 'SEWA' AND ((bk.tanggal + interval '7 hours')::date BETWEEN ${p.dari}::date AND ${p.sampai}::date
        OR bk.trx_id IN (SELECT no_faktur FROM retur_barang WHERE divisi = 'SEWA' AND (tanggal + interval '7 hours')::date BETWEEN ${p.dari}::date AND ${p.sampai}::date))
    ), gerak AS (
      SELECT sku, tingkat, pelanggan, pabrik, nama, satuan, qty, omset, hpp FROM semua WHERE hari BETWEEN ${p.dari}::date AND ${p.sampai}::date
      UNION ALL
      SELECT r.sku, COALESCE(asal.tingkat, 'Harga biasa'), COALESCE(NULLIF(r.pelanggan, ''), 'Umum'), COALESCE(asal.pabrik, NULLIF(i.supplier, ''), 'Tanpa pabrik'),
        COALESCE(i.nama_barang, r.nama_barang), i.satuan_dasar, -r.qty,
        -(r.nilai - CASE WHEN COALESCE(f.ppn, 0) > 0 AND f.grand_total - COALESCE(f.ongkir, 0) > 0 THEN ROUND(r.nilai * f.ppn / (f.grand_total - COALESCE(f.ongkir, 0)), 2) ELSE 0 END)::float8,
        -COALESCE(bm.total_beli, 0)::float8
      FROM retur_barang r
      LEFT JOIN inventory i ON i.sku = r.sku
      LEFT JOIN faktur_penjualan f ON f.no_faktur = r.no_faktur
      LEFT JOIN barang_masuk bm ON bm.id = r.barang_masuk_id
      LEFT JOIN LATERAL (SELECT s.tingkat, s.pabrik FROM semua s WHERE s.trx_id = r.no_faktur AND s.sku = r.sku ORDER BY s.id LIMIT 1) asal ON true
      WHERE r.divisi = 'SEWA' AND (r.barang_masuk_id IS NOT NULL OR r.barang_rusak_id IS NOT NULL)
        AND (r.tanggal + interval '7 hours')::date BETWEEN ${p.dari}::date AND ${p.sampai}::date
    )
    SELECT ${kolom} AS kunci, MIN(nama) AS nama, MIN(satuan) AS satuan, SUM(qty)::float8 AS qty, ROUND(SUM(omset)::numeric, 2)::float8 AS omset, ROUND(SUM(hpp)::numeric, 2)::float8 AS hpp
    FROM gerak GROUP BY 1 ORDER BY SUM(omset) - SUM(hpp) DESC`)) as unknown as Baris[];

  const baris = rows.map((r) => {
    const laba = r.omset - r.hpp;
    return {
      kunci: r.kunci, nama: p.menurut === 'barang' ? r.nama : r.kunci, satuan: p.menurut === 'barang' ? r.satuan : null,
      qty: p.menurut === 'barang' ? r.qty : null, omset: r.omset, hpp: r.hpp, laba, margin: persen(laba, r.omset),
    };
  });
  const omset = baris.reduce((s, x) => s + x.omset, 0), hpp = baris.reduce((s, x) => s + x.hpp, 0);
  return { ...p, baris, total: { omset, hpp, laba: omset - hpp, margin: persen(omset - hpp, omset) } };
}

/** Bawaan halaman: awal bulan ini sampai hari ini (WIB). */
export function periodeBawaan(kini = new Date()) {
  const sampai = tanggalWib(kini);
  return { dari: `${sampai.slice(0, 7)}-01`, sampai };
}

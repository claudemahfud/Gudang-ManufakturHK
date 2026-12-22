// Kriteria PRD: aplikasi tidak dibuka 3 bulan, lalu dibuka dua kali bersamaan: tiap unit contoh 6A.2 tetap mendapat tepat 3 penyusutan Rp6.250.000.
// Koneksi terpisah. Pakai database buangan yang sudah bermigrasi lengkap:
// DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/038-susut-serentak.ts
import { eq, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { jenisAlat } from '@/shared/lib/db/schema';
import { ajukanPembelian, bukukanPembelian, siapPakai, terimaAlat } from '@/shared/lib/alat';
import { bulanWib, jatuhTempoKe } from '@/shared/lib/alat-hitung';
import { kejarPenyusutan } from '@/shared/lib/penyusutan-alat';
import { type PelakuSewa } from '@/shared/lib/sewa-kontrak';
import { cek, selesai } from './alat';

const bos: PelakuSewa = { nama: 'Bos', username: 'bos', pimpinan: true, lihatModal: true };
// Sama dengan 038-alat: siap pakai pada bulan ke -4 menghasilkan tepat 3 bulan penyusutan yang tertinggal
const bulanKe = (n: number) => new Date(`${jatuhTempoKe(`${bulanWib(new Date())}-01`, n + 1)}T12:00:00+07:00`);

async function utama() {
  const [exc] = await db.select().from(jenisAlat).where(eq(jenisAlat.awalan, 'EXC'));
  const beli = bulanKe(-5);
  const ids: string[] = [];
  await db.transaction(async (tx) => {
    const b = await ajukanPembelian(tx, { rencanaId: null, penjual: 'Toko', tanggal: beli, ongkos: 0, biayaLain: 0, ppn: 0, dibayar: 1_840_000_000, metode: 'transfer', sumberDana: 'sendiri', pinjaman: null, baris: [{ jenisId: exc.id, merek: 'X', tipe: '', harga: 920_000_000, jumlah: 2 }] }, bos);
    await bukukanPembelian(tx, b.id, bos);
    const [r] = (await tx.execute(sql`SELECT id FROM pembelian_alat_baris WHERE pembelian_id = ${b.id}`)) as unknown as { id: string }[];
    for (const urutan of [1, 2]) {
      const a = await terimaAlat(tx, { barisId: r.id, urutan, noSeri: null, noMesin: null, tahun: null, kondisi: 'baru', hourMeter: null, kilometer: null, nilaiSisa: 320_000_000, umurBulan: 96 }, bos);
      await siapPakai(tx, a.id, bulanKe(-4), bos);
      ids.push(a.id);
    }
  });

  const rs = await Promise.allSettled([db.transaction((tx) => kejarPenyusutan(tx)), db.transaction((tx) => kejarPenyusutan(tx))]);
  cek('dua pembukaan bersamaan tanpa galat', rs.every((r) => r.status === 'fulfilled'), rs.map((r) => (r.status === 'rejected' ? String((r.reason as Error).message) : r.value)));
  const n = rs.reduce((t, r) => t + (r.status === 'fulfilled' ? r.value : 0), 0);
  cek('total yang dibukukan kedua pembukaan: 6 (3 per unit)', n === 6, n);
  for (const id of ids) {
    const [p] = (await db.execute(sql`SELECT COUNT(*)::int AS n, COUNT(DISTINCT bulan)::int AS b, MIN(nilai)::float8 AS min, MAX(nilai)::float8 AS max FROM penyusutan_alat WHERE alat_id = ${id}`)) as unknown as { n: number; b: number; min: number; max: number }[];
    cek('tiap unit tepat 3 penyusutan Rp6.250.000, bulan berbeda', p.n === 3 && p.b === 3 && p.min === 6_250_000 && p.max === 6_250_000, p);
  }
  cek('dibuka lagi: tidak ada tambahan', (await db.transaction((tx) => kejarPenyusutan(tx))) === 0);
  selesai();
  process.exit(0);
}
void utama();

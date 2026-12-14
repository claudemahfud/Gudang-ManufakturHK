// Dua orang bekerja bersamaan (koneksi terpisah). Data uji menetap, jadi pakai database buangan yang sudah bermigrasi lengkap:
// DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/041-sewa-serentak.ts
import { eq, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { jenisAlat, kontak, kontrakSewa, kontrakUnit, pembelianAlat } from '@/shared/lib/db/schema';
import { ajukanPembelian, bukukanPembelian, siapPakai, terimaAlat } from '@/shared/lib/alat';
import { hariIni, setujuiKontrak, simpanPenawaran, type PelakuSewa } from '@/shared/lib/sewa-kontrak';
import { geserHari } from '@/shared/lib/sewa-hitung';
import { buatJadwal } from '@/shared/lib/sewa-serah';
import { kejarTagihan } from '@/shared/lib/sewa-tagihan';
import { cek, selesai } from './alat';

const bos: PelakuSewa = { nama: 'Bos', username: 'bos', pimpinan: true, lihatModal: true };
const hari = hariIni();
const cap = String(Date.now()).slice(-6);

async function utama() {
  const [pl] = await db.insert(kontak).values({ nama: `PT Serentak ${cap}`, tipe: 'pelanggan', divisi: 'SEWA' }).returning();
  const jenis = await db.select().from(jenisAlat);
  const id = (awalan: string) => jenis.find((j) => j.awalan === awalan)!.id;
  const terima = (jenisId: number, jumlah: number) => db.transaction(async (tx) => {
    const b = await ajukanPembelian(tx, { rencanaId: null, penjual: 'Toko', tanggal: new Date(), ongkos: 0, biayaLain: 0, ppn: 0, dibayar: 1e6 * jumlah, metode: 'transfer', sumberDana: 'sendiri', pinjaman: null, baris: [{ jenisId, merek: 'X', tipe: '', harga: 1e6, jumlah }] }, bos);
    await bukukanPembelian(tx, b.id, bos);
    const [r] = (await tx.execute(sql`SELECT id FROM pembelian_alat_baris WHERE pembelian_id = ${b.id}`)) as unknown as { id: string }[];
    const a = await terimaAlat(tx, { barisId: r.id, urutan: 1, noSeri: null, noMesin: null, tahun: null, kondisi: 'baru', hourMeter: null, kilometer: null, nilaiSisa: 0, umurBulan: 96 }, bos);
    await siapPakai(tx, a.id, new Date(), bos);
    return a.id;
  });
  const tawar = (alatId: string, jumlah: number) => db.transaction((tx) => simpanPenawaran(tx, null, {
    kontakId: pl.id, proyekId: null, alamat: '', mulai: hari, selesai: geserHari(hari, 5), berlakuSampai: null, deposit: 0, tempoHari: 14, bbm: 'penyewa', hujanDitagih: false, hentiTagih: 'tiba', dendaPerHari: 0, catatan: '', material: [],
    unit: [{ alatId, jumlah, tarif: 1000, satuan: 'hari', minimum: 0, mobilisasi: 0, demobilisasi: 0, denganOperator: false, operatorId: null, perlengkapan: [] }],
  }, bos));
  const setuju = (k: { id: string }) => db.transaction((tx) => setujuiKontrak(tx, k.id, { izin: null, cabang: 'Pusat' }, bos));
  const serentak = async (kerja: (() => Promise<unknown>)[]) => (await Promise.allSettled(kerja.map((f) => f()))).filter((r) => r.status === 'fulfilled').length;

  const molen = await terima(id('MLN'), 1), rangka = await terima(id('SCF'), 100);
  const a = await Promise.all([1, 2, 3, 4].map(() => tawar(molen, 1)));
  cek('empat persetujuan bersamaan untuk alat yang sama: satu berhasil', (await serentak(a.map((k) => () => setuju(k)))) === 1);
  const b = await Promise.all([1, 2, 3].map(() => tawar(rangka, 60)));
  cek('tiga pemesanan 60 dari 100 bersamaan: satu berhasil', (await serentak(b.map((k) => () => setuju(k)))) === 1);
  const c = await tawar(rangka, 10);
  cek('tombol setujui ditekan dua kali: satu berhasil', (await serentak([() => setuju(c), () => setuju(c)])) === 1);

  const truk = `B ${cap} X`;
  const jadwal = () => db.transaction((tx) => buatJadwal(tx, { jenis: 'kirim', mulai: new Date('2030-01-01T02:00:00Z'), selesai: new Date('2030-01-01T04:00:00Z'), kontrakId: null, tujuan: 'A', muatan: 'B', truk, sopir: 'C' }, bos));
  cek('truk yang sama dijadwalkan bersamaan: satu berhasil', (await serentak([jadwal, jadwal, jadwal])) === 1);

  // Kontrak yang sudah berjalan sejak bulan lalu
  const [k] = await db.select({ id: kontrakUnit.kontrakId }).from(kontrakUnit).where(sql`${kontrakUnit.alatId} = ${molen} AND ${kontrakUnit.status} = 'dipesan'`);
  const lalu = geserHari(`${hari.slice(0, 7)}-01`, -10);
  await db.update(kontrakSewa).set({ status: 'berjalan', mulai: lalu }).where(eq(kontrakSewa.id, k.id));
  await db.update(kontrakUnit).set({ status: 'keluar', mulai: lalu, keluarPada: lalu, tagihDari: lalu }).where(eq(kontrakUnit.kontrakId, k.id));
  await Promise.all([1, 2, 3].map(() => db.transaction((tx) => kejarTagihan(tx))));
  const [t] = (await db.execute(sql`SELECT COUNT(*)::int AS n FROM tagihan_sewa WHERE kontrak_id = ${k.id}`)) as unknown as { n: number }[];
  cek('halaman dibuka tiga orang bersamaan: satu rancangan tagihan', t.n === 1, t);
  cek('pembelian uji tercatat', (await db.select().from(pembelianAlat)).length >= 2);
  selesai();
}
void utama();

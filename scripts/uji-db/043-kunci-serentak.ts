// Kunci bulan bersamaan dengan kunci lain, jurnal, dan penyusutan (koneksi terpisah). Pakai database buangan yang sudah bermigrasi lengkap:
// DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/043-kunci-serentak.ts
import { eq, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { jenisAlat, kunciBuku } from '@/shared/lib/db/schema';
import { ajukanPembelian, bukukanPembelian, siapPakai, terimaAlat } from '@/shared/lib/alat';
import { posting } from '@/shared/lib/jurnal';
import { cekBersih, kunciBulan, periksaBuku } from '@/shared/lib/kunci-buku';
import { kejarPenyusutan } from '@/shared/lib/penyusutan-alat';
import { geserHari } from '@/shared/lib/sewa-hitung';
import { hariIni, type PelakuSewa } from '@/shared/lib/sewa-kontrak';
import { cek, selesai } from './alat';

const bos: PelakuSewa = { nama: 'Bos', username: 'bos', pimpinan: true, lihatModal: true };
const hari = hariIni();
const akhirLalu = geserHari(`${hari.slice(0, 7)}-01`, -1);
const bulanLalu = akhirLalu.slice(0, 7);
const siang = (t: string) => new Date(`${t}T12:00:00+07:00`);
const pesan = (r: PromiseSettledResult<unknown>) => (r.status === 'rejected' ? `${(r.reason as Error).message} ${String((r.reason as { cause?: unknown }).cause ?? '')}` : 'ok');
const buntu = (rs: PromiseSettledResult<unknown>[]) => rs.some((r) => /deadlock|40P01/i.test(pesan(r)));

async function utama() {
  // Satu unit siap pakai sejak dua bulan lalu, agar ada penyusutan bulan lalu yang dikejar saat mengunci
  const lama = siang(geserHari(akhirLalu, -40));
  const [exc] = await db.select().from(jenisAlat).where(eq(jenisAlat.awalan, 'EXC'));
  await db.transaction(async (tx) => {
    const b = await ajukanPembelian(tx, { rencanaId: null, penjual: 'Toko', tanggal: lama, ongkos: 0, biayaLain: 0, ppn: 0, dibayar: 120e6, metode: 'transfer', sumberDana: 'sendiri', pinjaman: null, baris: [{ jenisId: exc.id, merek: 'X', tipe: '', harga: 120e6, jumlah: 1 }] }, bos);
    await bukukanPembelian(tx, b.id, bos);
    const [r] = (await tx.execute(sql`SELECT id FROM pembelian_alat_baris WHERE pembelian_id = ${b.id}`)) as unknown as { id: string }[];
    const a = await terimaAlat(tx, { barisId: r.id, urutan: 1, noSeri: null, noMesin: null, tahun: null, kondisi: 'baru', hourMeter: null, kilometer: null, nilaiSisa: 0, umurBulan: 96 }, bos);
    await siapPakai(tx, a.id, lama, bos);
  });

  const jurnal = (tanggal: Date) => db.transaction((tx) => posting(tx, { tanggal, divisi: 'SEWA', cabang: 'Pusat', sumber: 'MANUAL', referensi: null, keterangan: 'serentak', user: 'bos', manual: true, baris: [{ akun: '6-1900', debit: 1000 }, { akun: '1-1200', kredit: 1000 }] }));

  // Dua pimpinan mengunci bulan yang sama, sementara halaman lain mengejar penyusutan dan Finance mencatat jurnal bulan lalu
  const rs = await Promise.allSettled([
    db.transaction((tx) => kunciBulan(tx, 'SEWA', bulanLalu, bos)),
    db.transaction((tx) => kunciBulan(tx, 'SEWA', bulanLalu, bos)),
    db.transaction((tx) => kejarPenyusutan(tx)),
    jurnal(siang(akhirLalu)),
  ]);
  const kunci = rs.slice(0, 2);
  cek('tidak ada deadlock', !buntu(rs), rs.map(pesan));
  cek('tepat satu kunci berhasil, yang lain ditolak sopan', kunci.filter((r) => r.status === 'fulfilled').length === 1 && kunci.some((r) => /Belum ada bulan|bisa dikunci/.test(pesan(r))), kunci.map(pesan));
  cek('jurnal bulan lalu: tercatat sebelum kunci atau ditolak karena kunci', rs[3].status === 'fulfilled' || /sudah dikunci/.test(pesan(rs[3])), pesan(rs[3]));
  const [k] = await db.select().from(kunciBuku).where(eq(kunciBuku.entitas, 'SEWA'));
  cek('bulan lalu terkunci', k.sampai === bulanLalu, k);
  const susut = (await db.execute(sql`SELECT COUNT(*)::int AS n FROM penyusutan_alat WHERE bulan = ${bulanLalu}`)) as unknown as { n: number }[];
  cek('penyusutan bulan lalu tercatat sekali', susut[0].n === 1, susut);

  // Sesudah kunci: jurnal bulan lalu ditolak, bulan berjalan tetap jalan bersamaan
  const rs2 = await Promise.allSettled([jurnal(siang(akhirLalu)), jurnal(new Date()), jurnal(new Date())]);
  cek('jurnal bulan terkunci ditolak, bulan berjalan masuk', /sudah dikunci/.test(pesan(rs2[0])) && rs2[1].status === 'fulfilled' && rs2[2].status === 'fulfilled', rs2.map(pesan));
  const buku = await periksaBuku(db, 'SEWA');
  cek('buku tetap cocok', cekBersih(buku), buku.filter((x) => x.selisih));
  selesai();
  process.exit(0);
}
void utama();

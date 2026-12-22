// Tutup bulan dan Laporan Alat: kunci bulan, pemeriksaan buku, utilisasi, laba, bunga per unit, bukti potong. Pakai: DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/043-laporan.ts
import { and, eq, sql } from 'drizzle-orm';
import { fakturPenjualan, kontak, kontrakUnit, kunciBuku, masterCabang, pembelianAlatBaris, pengaturanPerusahaan, pinjamanAlat, tagihanSewa } from '@/shared/lib/db/schema';
import { ajukanPembelian, bukukanPembelian, siapPakai, terimaAlat } from '@/shared/lib/alat';
import { bulanWib } from '@/shared/lib/alat-hitung';
import { bayarAngsuran } from '@/shared/lib/angsuran-alat';
import { posting } from '@/shared/lib/jurnal';
import { bukaKunci, cekBersih, halangan, keadaanTutup, kunciBulan, periksaBuku } from '@/shared/lib/kunci-buku';
import { catatBuktiPotong, laporanAlat, modalKembaliAlat, titipanDanBukti } from '@/shared/lib/laporan-alat';
import { kejarPenyusutan } from '@/shared/lib/penyusutan-alat';
import { bayarPiutang } from '@/shared/lib/piutang';
import { bukaWo, tambahJasa } from '@/shared/lib/servis';
import { geserHari } from '@/shared/lib/sewa-hitung';
import { hariIni, setujuiKontrak, simpanPenawaran, type PelakuSewa } from '@/shared/lib/sewa-kontrak';
import { serahKeluar, type BarisSerah, type SerahInput } from '@/shared/lib/sewa-serah';
import { kejarTagihan, terbitkanTagihan } from '@/shared/lib/sewa-tagihan';
import { tambahDokumen } from '@/shared/lib/surat-alat';
import { baris, cek, ditolak, jalankan, selesai, type Tx } from './alat';

const bos: PelakuSewa = { nama: 'Bos', username: 'bos', pimpinan: true, lihatModal: true };
const kini = new Date();
const hari = hariIni();
const h = (n: number) => geserHari(hari, n);
const siang = (t: string) => new Date(`${t}T12:00:00+07:00`);
const akhirLalu = geserHari(`${hari.slice(0, 7)}-01`, -1);
const bulanLalu = akhirLalu.slice(0, 7);
const ttd = [{ jenis: 'ttd_petugas' as const, data: Buffer.from('a') }, { jenis: 'ttd_penyewa' as const, data: Buffer.from('b') }];
const isi = (kontrakUnitId: string): BarisSerah => ({ kontrakUnitId, jumlah: 1, hilang: 0, hourMeter: 1000, kilometer: null, bbm: null, periksa: [], perlengkapan: [], catatan: '', foto: [] });
const serah = (tanggal: string, b: BarisSerah[]): SerahInput => ({ tanggal, penerima: 'Budi', catatan: '', ttd, baris: b, izin: null });
const jurnalUji = (tanggal: Date) => ({ tanggal, divisi: 'SEWA', cabang: 'Pusat', sumber: 'MANUAL', referensi: null, keterangan: 'uji', user: 'bos', manual: true,
  baris: [{ akun: '6-1900', debit: 1000 }, { akun: '1-1200', kredit: 1000 }] });

async function utama() {
  await jalankan(['036_mode_sewa.sql', '037_gudang_rak.sql', '038_alat.sql', '039_pindai_proyek.sql', '040_material.sql', '041_sewa.sql', '042_servis.sql', '043_kunci_buku.sql'], async (tx) => {
    await tx.insert(masterCabang).values({ namaCabang: 'Pusat', kodeCabang: 'PST', tipe: 'PUSAT', divisi: 'ALL' } as typeof masterCabang.$inferInsert).onConflictDoNothing();
    await tx.insert(pengaturanPerusahaan).values({ id: 1 }).onConflictDoNothing();
    await tx.update(pengaturanPerusahaan).set({ sewaPph23: true }).where(eq(pengaturanPerusahaan.id, 1));
    const [pl] = await tx.insert(kontak).values({ nama: 'PT Bangun', tipe: 'pelanggan', divisi: 'SEWA', alamat: 'Jl. Kantor 1' }).returning();
    const EXC = (await baris<{ id: number }>(tx, sql`SELECT id FROM jenis_alat WHERE awalan = 'EXC'`))[0].id;
    const lama = siang(h(-60));

    // Pembelian tunai 2 unit, dan pembelian dengan pinjaman bank untuk 2 unit berharga 300 dan 100 juta
    const terima = async (pembelianId: string, b: number, urutan: number, siap: Date | null) => {
      const isiBeli = await tx.select().from(pembelianAlatBaris).where(eq(pembelianAlatBaris.pembelianId, pembelianId)).orderBy(pembelianAlatBaris.urut);
      const a = await terimaAlat(tx, { barisId: isiBeli[b].id, urutan, noSeri: null, noMesin: null, tahun: 2022, kondisi: 'bekas', hourMeter: 1000, kilometer: null, nilaiSisa: 0, umurBulan: 96 }, bos);
      if (siap) await siapPakai(tx, a.id, siap, bos);
      return a.id;
    };
    const tunai = await ajukanPembelian(tx, { rencanaId: null, penjual: 'Toko', tanggal: lama, ongkos: 0, biayaLain: 0, ppn: 0, dibayar: 800e6, metode: 'transfer', sumberDana: 'sendiri', pinjaman: null,
      baris: [{ jenisId: EXC, merek: 'Deere', tipe: 'E260', harga: 400e6, jumlah: 2 }] }, bos);
    await bukukanPembelian(tx, tunai.id, bos);
    const exc = await terima(tunai.id, 0, 1, lama);
    const bank = await ajukanPembelian(tx, { rencanaId: null, penjual: 'Toko', tanggal: lama, ongkos: 0, biayaLain: 0, ppn: 0, dibayar: 100e6, metode: 'transfer', sumberDana: 'bank',
      pinjaman: { pemberi: 'Bank Uji', noKontrak: null, bungaPersen: 12, lamaBulan: 12, angsuranPertama: h(20), biayaAdmin: 0, jaminan: null },
      baris: [{ jenisId: EXC, merek: 'Komat', tipe: 'PC300', harga: 300e6, jumlah: 1 }, { jenisId: EXC, merek: 'Komat', tipe: 'PC100', harga: 100e6, jumlah: 1 }] }, bos);
    await bukukanPembelian(tx, bank.id, bos);
    const besar = await terima(bank.id, 0, 1, lama), kecil = await terima(bank.id, 1, 1, lama);
    const [pj] = await tx.select().from(pinjamanAlat).where(eq(pinjamanAlat.pembelianId, bank.id));

    cek('buku bersih sesudah pembelian', cekBersih(await periksaBuku(tx, 'SEWA')), (await periksaBuku(tx, 'SEWA')).filter((x) => x.selisih));
    await terpisah(tx, async (sp) => {
      await sp.execute(sql`UPDATE alat SET akumulasi = akumulasi + 1000 WHERE id = ${exc}`);
      const c = (await periksaBuku(sp, 'SEWA')).find((x) => x.kode === 'susut')!;
      cek('pemeriksaan menemukan selisih penyusutan buatan', c.selisih === -1000, c);
    });

    // Sewa yang sudah berjalan sejak 50 hari lalu, ditagih per hari
    await tambahDokumen(tx, { alatId: exc, jenis: 'Surat K3', nomor: '1', berlakuSampai: h(200) }, bos);
    const k = await simpanPenawaran(tx, null, {
      kontakId: pl.id, proyekId: null, alamat: 'Proyek', mulai: h(-50), selesai: h(30), berlakuSampai: null, deposit: 0, tempoHari: 14, bbm: 'penyewa', hujanDitagih: false, hentiTagih: 'tiba', dendaPerHari: 0, catatan: '', material: [],
      unit: [{ alatId: exc, jumlah: 1, tarif: 1_000_000, satuan: 'hari', minimum: 0, mobilisasi: 0, demobilisasi: 0, denganOperator: false, operatorId: null, perlengkapan: [] }],
    }, bos);
    await setujuiKontrak(tx, k.id, { izin: null, cabang: 'Pusat' }, bos);
    const [ku] = await tx.select().from(kontrakUnit).where(eq(kontrakUnit.kontrakId, k.id));
    await serahKeluar(tx, k.id, serah(h(-50), [isi(ku.id)]), bos);

    // --- Kunci bulan ---
    await ditolak(tx, 'bulan berjalan tidak bisa dikunci', 'Yang bisa dikunci sekarang', (sp) => kunciBulan(sp, 'SEWA', hari.slice(0, 7), bos));
    await ditolak(tx, 'tagihan bulan lalu yang belum terbit menghalangi kunci', 'belum diterbitkan', (sp) => kunciBulan(sp, 'SEWA', bulanLalu, bos));
    const keadaan = await keadaanTutup(tx, 'SEWA');
    cek('tab tutup bulan menawarkan bulan lalu', keadaan.calon === bulanLalu && keadaan.sampai === null, keadaan);
    for (let i = 0; i < 4; i++) {
      await kejarTagihan(tx, kini);
      const [r] = await tx.select().from(tagihanSewa).where(and(eq(tagihanSewa.kontrakId, k.id), eq(tagihanSewa.status, 'rancangan')));
      if (!r) break;
      await terbitkanTagihan(tx, r.id, { tanggal: kini, izin: null }, bos);
    }
    await kunciBulan(tx, 'SEWA', bulanLalu, bos);
    const [kb] = await tx.select().from(kunciBuku).where(eq(kunciBuku.entitas, 'SEWA'));
    cek('bulan lalu terkunci', kb.sampai === bulanLalu, kb);
    const susut = await baris<{ n: number }>(tx, sql`SELECT COUNT(*)::int AS n FROM penyusutan_alat WHERE bulan = ${bulanLalu}`);
    cek('penyusutan bulan lalu dibukukan sebelum dikunci', susut[0].n === 3, susut);
    await ditolak(tx, 'jurnal bertanggal bulan terkunci ditolak', 'sudah dikunci', (sp) => posting(sp, jurnalUji(siang(akhirLalu))));
    await ditolak(tx, 'angsuran bertanggal bulan terkunci ditolak', 'sudah dikunci', (sp) => bayarAngsuran(sp, { pinjamanId: pj.id, ke: 1, denda: 0, metode: 'transfer', tanggal: siang(akhirLalu) }, bos));
    // Kriteria PRD: bila jurnal gagal dibuat, transaksinya tidak tersimpan
    const [a1] = await baris<{ dibayar: string | null; jurnal: string | null }>(tx, sql`SELECT dibayar_pada AS dibayar, jurnal_id AS jurnal FROM angsuran_alat WHERE pinjaman_id = ${pj.id} AND ke = 1`);
    cek('jurnal angsuran gagal: angsuran tetap belum dibayar', a1.dibayar === null && a1.jurnal === null, a1);
    await ditolak(tx, 'kunci yang sama tidak bisa diulang', 'Belum ada bulan yang bisa dikunci', (sp) => kunciBulan(sp, 'SEWA', bulanLalu, bos));
    cek('jurnal bulan berjalan tetap bisa', (await posting(tx, jurnalUji(kini))) !== null);
    await posting(tx, { ...jurnalUji(kini), baris: [{ akun: '1-1200', debit: 1000 }, { akun: '6-1900', kredit: 1000 }] });

    // Unit yang siap pakai di bulan terkunci: penyusutannya masuk ke bulan terbuka pertama, tidak menggagalkan halaman
    const susulan = await terima(tunai.id, 0, 2, lama);
    await kejarPenyusutan(tx, kini);
    const tgl = await baris<{ b: string }>(tx, sql`SELECT DISTINCT to_char(j.tanggal + interval '7 hours', 'YYYY-MM') AS b FROM jurnal j JOIN alat a ON a.kode = j.referensi WHERE a.id = ${susulan} AND j.sumber = 'SUSUT_ALAT'`);
    cek('penyusutan susulan untuk bulan terkunci masuk bulan berjalan', tgl.length === 1 && tgl[0].b === bulanWib(kini), tgl);

    await terpisah(tx, async (sp) => {
      await ditolak(sp, 'buka kunci wajib beralasan', 'Alasan wajib', (x) => bukaKunci(x, 'SEWA', bulanLalu, '', bos));
      await ditolak(sp, 'layar lama tidak membuka bulan lain', 'Muat ulang', (x) => bukaKunci(x, 'SEWA', '2000-01', 'x', bos));
      await bukaKunci(sp, 'SEWA', bulanLalu, 'Salah kunci', bos);
      await ditolak(sp, 'klik ganda buka kunci ditolak', 'Muat ulang', (x) => bukaKunci(x, 'SEWA', bulanLalu, 'Salah kunci', bos));
      await sp.execute(sql`INSERT INTO biaya_operasional (tanggal, kategori, jumlah, divisi, status) VALUES (${`${akhirLalu} 05:00`},'Lain', 1000, 'SEWA', 'menunggu')`);
      const hb = await halangan(sp, 'SEWA', bulanLalu, []);
      cek('biaya menunggu menghalangi kunci', hb.some((x) => x.includes('biaya')), hb);
      const [b] = await sp.select().from(kunciBuku).where(eq(kunciBuku.entitas, 'SEWA'));
      cek('buka kunci mundur satu bulan, jurnal bulan lalu bisa lagi', b.sampai !== bulanLalu && (await posting(sp, jurnalUji(siang(akhirLalu)))) !== null, b);
    });

    // --- Laporan Alat ---
    await bayarAngsuran(tx, { pinjamanId: pj.id, ke: 1, denda: 0, metode: 'transfer', tanggal: kini }, bos);
    const w = await bukaWo(tx, { alatId: kecil, jenis: 'perbaikan', keluhan: 'Bocor', mekanik: 'Joko', mulai: hari, jadwalId: [], penanggung: 'pemilik', foto: [] }, bos);
    await tambahJasa(tx, w.id, { bengkel: 'Bengkel', uraian: 'Las', jumlah: 2_000_000, tanggal: kini, metode: 'transfer', jatuhTempo: null }, bos);
    const lap = await laporanAlat(tx, Number(hari.slice(0, 4)));
    const r = (id: string) => lap.baris.find((x) => x.id === id)!;
    const sewaExc = (await baris<{ n: number }>(tx, sql`SELECT COALESCE(SUM(b.total), 0)::float8 AS n FROM tagihan_sewa_baris b JOIN tagihan_sewa t ON t.id = b.tagihan_id WHERE t.status = 'terbit' AND b.jenis = 'sewa'`))[0].n;
    cek('pendapatan unit sama dengan baris sewa tagihan yang terbit', sewaExc > 0 && r(exc).pendapatan === sewaExc, { r: r(exc), sewaExc });
    const bunga = [r(besar).biaya.bunga, r(kecil).biaya.bunga];
    cek('bunga angsuran dibagi sebanding harga beli', bunga[0] > 0 && Math.abs(bunga[0] - 3 * bunga[1]) <= 3, bunga);
    cek('biaya jasa bengkel masuk servis unitnya', r(kecil).biaya.servis === 2_000_000 && r(besar).biaya.servis === 0, r(kecil).biaya);
    const susutExc = (await baris<{ n: number }>(tx, sql`SELECT COALESCE(SUM(nilai), 0)::float8 AS n FROM penyusutan_alat WHERE alat_id = ${exc} AND bulan LIKE ${`${hari.slice(0, 4)}-%`}`))[0].n;
    cek('penyusutan unit sama dengan catatan penyusutannya', susutExc > 0 && r(exc).biaya.susut === susutExc, { susut: r(exc).biaya.susut, susutExc });
    const x = r(exc);
    cek('laba = pendapatan dikurangi semua biaya', x.laba === x.pendapatan - x.biaya.servis - x.biaya.bbm - x.biaya.surat - x.biaya.susut - x.biaya.bunga, x);
    cek('unit yang disewa punya utilisasi waktu, yang menganggur nol', (x.utilWaktu ?? 0) > 50 && r(besar).utilWaktu === 0, { a: x.utilWaktu, b: r(besar).utilWaktu });
    cek('modal kembali di kartu unit sama dengan laporan', (await modalKembaliAlat(tx, kecil)) === r(kecil).modalKembali && r(kecil).modalKembali < 0, r(kecil));

    // --- Bukti potong ---
    const [f] = await tx.select().from(fakturPenjualan).where(and(eq(fakturPenjualan.divisi, 'SEWA'), sql`${fakturPenjualan.pph23} > 0`)).limit(1);
    cek('tagihan sewa memotong PPh 23', !!f, f);
    const b = await bayarPiutang(tx, f.noFaktur, { jumlah: Number(f.sisaPiutang) - f.pph23, pph23: f.pph23, metode: 'transfer', tanggal: kini, username: 'bos', jatuhTempoBaru: null, catatan: '' }, 'bos');
    let tb = await titipanDanBukti(tx);
    cek('potongan tanpa nomor bukti potong terdaftar', tb.bukti.some((y) => y.id === b.mutasi.id) && tb.titipan.length === 0, tb);
    await ditolak(tx, 'nomor bukti potong wajib', 'wajib diisi', (sp) => catatBuktiPotong(sp, b.mutasi.id, '', bos));
    await catatBuktiPotong(tx, b.mutasi.id, 'BP-77', bos);
    tb = await titipanDanBukti(tx);
    cek('bukti potong yang sudah dicatat hilang dari daftar', !tb.bukti.some((y) => y.id === b.mutasi.id));
    await ditolak(tx, 'bukti potong tidak dicatat dua kali', 'sudah dicatat', (sp) => catatBuktiPotong(sp, b.mutasi.id, 'BP-78', bos));

    const akhir = await periksaBuku(tx, 'SEWA');
    cek('buku cocok dengan rinciannya di akhir', cekBersih(akhir), akhir.filter((y) => y.selisih));
  });
  selesai();
}

async function terpisah(tx: Tx, kerja: (sp: Tx) => Promise<void>) {
  const batal = new Error('kembali');
  await tx.transaction(async (sp) => { await kerja(sp as unknown as Tx); throw batal; }).catch((e) => { if (e !== batal) throw e; });
}
void utama();

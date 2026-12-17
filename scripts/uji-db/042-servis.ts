// Servis alat: jatuh tempo, perintah kerja, suku cadang, jasa, meter, BBM, surat berbiaya, klaim. Pakai: DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/042-servis.ts
import { cekBersih, periksaBuku } from '../../src/shared/lib/kunci-buku';
import { laporanAlat } from '../../src/shared/lib/laporan-alat';
import { and, eq, sql } from 'drizzle-orm';
import { alat, dokumenAlat, hutangSupplier, inventory, jadwalServis, klaimAlat, kontak, kontrakSewa, kontrakUnit, masterCabang, pembelianAlatBaris, pengaturanPerusahaan, perintahKerja, stokCabang, woJadwal, woJasa, woSuku } from '@/shared/lib/db/schema';
import { ajukanPembelian, bukukanPembelian, lepasAlat, siapPakai, terimaAlat } from '@/shared/lib/alat';
import { bulanWib, tanggalWib } from '@/shared/lib/alat-hitung';
import type { FotoSiap } from '@/shared/lib/foto-sewa';
import { batalBayarHutang, bayarHutang } from '@/shared/lib/hutang';
import { simpanAturan } from '@/shared/lib/material';
import { kejarDimuka } from '@/shared/lib/penyusutan-alat';
import { batalkanBbm, batalkanJasa, batalkanSuku, batalkanWo, bukaWo, catatBbm, catatGantiMeter, catatMeter, keadaanServis, koreksiMeter, selesaikanWo, simpanJadwal, tagihPenyewa, tambahJasa, tambahSuku, type BbmInput, type BukaWo, type SelesaiWo } from '@/shared/lib/servis';
import { geserHari } from '@/shared/lib/sewa-hitung';
import { hariIni, setujuiKontrak, simpanPenawaran, type PelakuSewa } from '@/shared/lib/sewa-kontrak';
import { rincianKontrak } from '@/shared/lib/sewa-lihat';
import { catatTimesheet, periksaKembali, serahKeluar, serahMasuk, type BarisSerah, type SerahInput } from '@/shared/lib/sewa-serah';
import { terbitkanTagihan } from '@/shared/lib/sewa-tagihan';
import { ajukanKlaim, hapusDokumen, tambahDokumen, ubahKlaim } from '@/shared/lib/surat-alat';
import { baris, cek, ditolak, jalankan, selesai, type Tx } from './alat';

const bos: PelakuSewa = { nama: 'Bos', username: 'bos', pimpinan: true, lihatModal: true };
const mek: PelakuSewa = { nama: 'Mek', username: 'mek', pimpinan: false, lihatModal: false };
const kini = new Date();
const hari = hariIni();
const h = (n: number) => geserHari(hari, n);
const siang = (t: string) => new Date(`${t}T12:00:00+07:00`);
const titik: FotoSiap = { jenis: 'foto', data: Buffer.from('foto') };
const ttd: FotoSiap[] = [{ jenis: 'ttd_petugas', data: Buffer.from('a') }, { jenis: 'ttd_penyewa', data: Buffer.from('b') }];
const isi = (kontrakUnitId: string, p: Partial<BarisSerah> = {}): BarisSerah => ({ kontrakUnitId, jumlah: 1, hilang: 0, hourMeter: null, kilometer: null, bbm: null, periksa: [], perlengkapan: [], catatan: '', foto: [], ...p });
const serah = (tanggal: string, b: BarisSerah[], p: Partial<SerahInput> = {}): SerahInput => ({ tanggal, penerima: 'Budi', catatan: '', ttd, baris: b, izin: null, ...p });
const saldo = async (tx: Tx, akun: string) => Number((await baris<{ s: string }>(tx, sql`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS s FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id WHERE j.entitas = 'SEWA' AND b.akun_kode = ${akun}`))[0].s);
const seimbang = async (tx: Tx) => Number((await baris<{ n: string }>(tx, sql`SELECT COUNT(*) AS n FROM (SELECT jurnal_id FROM jurnal_baris GROUP BY jurnal_id HAVING ABS(SUM(debit) - SUM(kredit)) > 0.009) x`))[0].n) === 0;
async function terpisah(tx: Tx, kerja: (sp: Tx) => Promise<void>) {
  const batal = new Error('kembali');
  await tx.transaction(async (sp) => { await kerja(sp as unknown as Tx); throw batal; }).catch((e) => { if (e !== batal) throw e; });
}

async function utama() {
  await jalankan(['036_mode_sewa.sql', '037_gudang_rak.sql', '038_alat.sql', '039_pindai_proyek.sql', '040_material.sql', '041_sewa.sql', '042_servis.sql', '043_kunci_buku.sql'], async (tx) => {
    await tx.insert(masterCabang).values({ namaCabang: 'Pusat', kodeCabang: 'PST', tipe: 'PUSAT', divisi: 'ALL' } as typeof masterCabang.$inferInsert).onConflictDoNothing();
    await tx.insert(pengaturanPerusahaan).values({ id: 1 }).onConflictDoNothing();
    const [pl] = await tx.insert(kontak).values({ nama: 'PT Bangun', tipe: 'pelanggan', divisi: 'SEWA', alamat: 'Jl. Kantor 1' }).returning();
    const barang = async (sku: string, nama: string, harga: number, satuan: string, stok: number) => {
      await tx.insert(inventory).values({ sku, namaBarang: nama, divisi: 'SEWA', hargaBeli: String(harga), hargaJual: String(harga * 2), stok, satuan } as typeof inventory.$inferInsert);
      await tx.insert(stokCabang).values({ sku, cabang: 'Pusat', stok });
      await simpanAturan(tx, sku, { satuanDasar: satuan, satuanUtama: satuan, satuan: [], ecer: { harga: harga * 2, satuan }, tingkat: [], umurMaksHari: null, tumpukanMaks: null }, bos);
    };
    await barang('FLT', 'Filter oli', 150_000, 'pcs', 10);
    await barang('SLR', 'Solar', 7_000, 'liter', 500);
    const stok = async (sp: Tx, sku: string) => (await sp.select({ n: stokCabang.stok }).from(stokCabang).where(and(eq(stokCabang.sku, sku), eq(stokCabang.cabang, 'Pusat'))))[0].n;

    const jenis = async (a: string) => (await baris<{ id: number }>(tx, sql`SELECT id FROM jenis_alat WHERE awalan = ${a}`))[0].id;
    const EXC = await jenis('EXC'), DTR = await jenis('DTR'), SCF = await jenis('SCF');
    const jadwalExc = await tx.select().from(jadwalServis).where(eq(jadwalServis.jenisId, EXC)).orderBy(jadwalServis.tiapJam);
    cek('jadwal bawaan excavator 250, 500, 1.000, 2.000 jam, sekali walau migrasi dua kali', jadwalExc.map((j) => j.tiapJam).join() === '250,500,1000,2000', jadwalExc);
    const [j250, j500] = jadwalExc;

    const lama = siang(h(-60));
    const beli = await ajukanPembelian(tx, { rencanaId: null, penjual: 'Toko', tanggal: lama, ongkos: 0, biayaLain: 0, ppn: 0, dibayar: 1_200e6, metode: 'transfer', sumberDana: 'sendiri', pinjaman: null,
      baris: [{ jenisId: EXC, merek: 'Deere', tipe: 'E260', harga: 400e6, jumlah: 2 }, { jenisId: DTR, merek: 'Hino', tipe: '500', harga: 300e6, jumlah: 1 }, { jenisId: SCF, merek: 'Set', tipe: '', harga: 1e6, jumlah: 100 }] }, bos);
    await bukukanPembelian(tx, beli.id, bos);
    const isiBeli = await tx.select().from(pembelianAlatBaris).where(eq(pembelianAlatBaris.pembelianId, beli.id)).orderBy(pembelianAlatBaris.urut);
    const terima = async (b: number, urutan: number, hm: number | null, km: number | null, siap = true) => {
      const a = await terimaAlat(tx, { barisId: isiBeli[b].id, urutan, noSeri: null, noMesin: null, tahun: 2022, kondisi: 'bekas', hourMeter: hm, kilometer: km, nilaiSisa: 0, umurBulan: 96 }, bos);
      if (siap) await siapPakai(tx, a.id, lama, bos);
      return a.id;
    };
    const exc = await terima(0, 1, 1000, null), exc2 = await terima(0, 2, null, null, false), dtr = await terima(1, 1, null, 50_000), scf = await terima(2, 1, null, null);
    const unit = async (sp: Tx, id: string) => (await sp.select().from(alat).where(eq(alat.id, id)))[0];
    const keadaan = async (sp: Tx, id: string) => (await keadaanServis(sp, { alatId: [id] }))[0];
    const wo = (alatId: string, p: Partial<BukaWo> = {}): BukaWo => ({ alatId, jenis: 'perbaikan', keluhan: 'Bocor', mekanik: 'Joko', mulai: hari, jadwalId: [], penanggung: 'pemilik', foto: [], ...p });
    const beres = (p: Partial<SelesaiWo> = {}): SelesaiWo => ({ selesai: hari, tindakan: 'Ganti oli', mekanik: '', jadwalId: [], hourMeter: null, kilometer: null, foto: [], ...p });
    const k3 = (sp: Tx, id: string) => tambahDokumen(sp, { alatId: id, jenis: 'Surat K3', nomor: '1', berlakuSampai: h(60) }, bos);
    const sewa = async (sp: Tx, alatId: string, satuan = 'jam') => {
      const k = await simpanPenawaran(sp, null, {
        kontakId: pl.id, proyekId: null, alamat: 'Proyek Timur', mulai: h(-9), selesai: h(5), berlakuSampai: null, deposit: 0, tempoHari: 14, bbm: 'penyewa', hujanDitagih: false, hentiTagih: 'tiba', dendaPerHari: 0, catatan: '', material: [],
        unit: [{ alatId, jumlah: 1, tarif: 100_000, satuan, minimum: 0, mobilisasi: 0, demobilisasi: 0, denganOperator: false, operatorId: null, perlengkapan: [] }],
      }, bos);
      await setujuiKontrak(sp, k.id, { izin: null, cabang: 'Pusat' }, bos);
      return { id: k.id, unit: (await sp.select().from(kontrakUnit).where(eq(kontrakUnit.kontrakId, k.id)))[0].id };
    };
    const jam = (sp: Tx, kontrakUnitId: string, tanggal: string, jamKerja: number, hm: [number, number] | null = null) =>
      catatTimesheet(sp, { kontrakUnitId, tanggal, hmAwal: hm?.[0] ?? null, hmAkhir: hm?.[1] ?? null, jamKerja, jamHenti: 0, sebab: null, operator: '', paraf: '', catatan: '' }, mek);

    // --- Contoh penerimaan PRD: 1.250 menolak keluar, 1.250 selesai lalu 1.500 ---
    await terpisah(tx, async (sp) => {
      await k3(sp, exc);
      cek('baru diterima di 1.000 jam: aman', (await keadaan(sp, exc)).keadaan === 'aman', await keadaan(sp, exc));
      await catatMeter(sp, exc, { hourMeter: 1210, kilometer: null }, mek);
      const s = await keadaan(sp, exc);
      cek('1.210 jam: segera, sisa 40 jam', s.keadaan === 'segera' && s.jadwal[0].teks === 'sisa 40 jam', s.jadwal);
      await ditolak(sp, 'meter mundur ditolak', 'tidak boleh lebih kecil', (x) => catatMeter(x, exc, { hourMeter: 1209, kilometer: null }, mek));
      const k = await sewa(sp, exc);
      const keluar = (hm: number, izin: string | null = null) => serah(h(-5), [isi(k.unit, { hourMeter: hm })], { izin });
      await ditolak(sp, 'servis lewat menolak keluar, dihitung dari meter yang baru dibaca', 'servis belum dikerjakan (Servis 250 jam lewat 10 jam)', (x) => serahKeluar(x, k.id, keluar(1260), mek));
      await terpisah(sp, async (x) => { await serahKeluar(x, k.id, keluar(1260, 'penyewa setuju'), bos); cek('pimpinan boleh melewati dengan alasan', (await unit(x, exc)).status === 'disewa'); });
      await terpisah(sp, async (x) => { await serahKeluar(x, k.id, keluar(1250), mek); cek('tepat 1.250 jam masih boleh keluar', (await unit(x, exc)).status === 'disewa'); });
      await catatMeter(sp, exc, { hourMeter: 1255, kilometer: null }, mek);
      const w = await bukaWo(sp, wo(exc, { jenis: 'rutin', keluhan: '', jadwalId: [j250.id], foto: [titik] }), mek);
      cek('perintah kerja terbuka: nomor WO, status servis, foto tersimpan', w.nomor.startsWith('WO') && (await unit(sp, exc)).status === 'servis' && Number((await baris<{ n: string }>(sp, sql`SELECT COUNT(*) AS n FROM foto_sewa WHERE ref_id = ${w.id}`))[0].n) === 1);
      await ditolak(sp, 'sedang servis ditolak keluar walau pimpinan', 'sedang servis', (x) => serahKeluar(x, k.id, keluar(1255, 'paksa'), bos));
      await ditolak(sp, 'dua perintah kerja sekaligus ditolak', `masih dikerjakan di ${w.nomor}`, (x) => bukaWo(x, wo(exc), mek));
      await ditolak(sp, 'siap pakai tidak bisa melompati perintah kerja', 'Selesaikan perintah kerjanya', (x) => siapPakai(x, exc, kini, bos));
      await ditolak(sp, 'alat yang sedang dikerjakan tidak bisa dijual', 'masih dikerjakan', (x) => lepasAlat(x, { alatId: exc, cara: 'dijual', jumlah: 1, hargaJual: 1e6, metode: 'tunai', tanggal: kini, izin: null }, bos));
      await ditolak(sp, 'hour meter wajib saat servis per jam', 'Hour meter saat servis wajib', (x) => selesaikanWo(x, w.id, beres({ jadwalId: [j250.id] }), mek));
      await ditolak(sp, 'servis rutin wajib dicentang', 'Centang servis', (x) => selesaikanWo(x, w.id, beres({ hourMeter: 1255 }), mek));
      await ditolak(sp, 'selesai sebelum mulai ditolak', 'Tanggal selesai', (x) => selesaikanWo(x, w.id, beres({ selesai: h(-1), hourMeter: 1255, jadwalId: [j250.id] }), mek));
      await selesaikanWo(sp, w.id, beres({ hourMeter: 1255, jadwalId: [j250.id] }), mek);
      const t = await keadaan(sp, exc);
      cek('selesai: tersedia, jatuh tempo berikutnya 1.505', (await unit(sp, exc)).status === 'tersedia' && t.jadwal[0].sisaJam === 250 && t.jadwal[0].terakhir?.nomor === w.nomor && t.jadwal[1].sisaJam === 245, t.jadwal);
      await ditolak(sp, 'selesai dua kali ditolak', 'sudah selesai', (x) => selesaikanWo(x, w.id, beres({ hourMeter: 1255, jadwalId: [j250.id] }), mek));
      await serahKeluar(sp, k.id, serah(h(0), [isi(k.unit, { hourMeter: 1255 })]), mek);
      cek('sesudah servis boleh keluar', (await unit(sp, exc)).status === 'disewa');
    });

    // --- Alat sedang disewa: meter dari timesheet, perbaikan di lapangan, tagih penyewa ---
    await terpisah(tx, async (sp) => {
      await k3(sp, exc);
      const k = await sewa(sp, exc);
      await serahKeluar(sp, k.id, serah(h(-9), [isi(k.unit, { hourMeter: 1000 })]), mek);
      await jam(sp, k.unit, h(-9), 0, [1000, 1020]);
      await jam(sp, k.unit, h(-8), 20);
      const a = await keadaan(sp, exc);
      cek('meter berjalan dari timesheet, penyewa dan lokasi terlihat', a.jam === 1040 && a.pelanggan === 'PT Bangun' && a.tempat === 'Proyek Timur' && a.kontrakId === k.id, a);
      await ditolak(sp, 'penyewa tidak bisa menanggung alat yang tidak disewa', 'tidak sedang disewa', (x) => bukaWo(x, wo(dtr, { penanggung: 'penyewa' }), mek));
      const w = await bukaWo(sp, wo(exc, { penanggung: 'penyewa', keluhan: 'Selang pecah' }), mek);
      cek('dikerjakan di lapangan: status tetap disewa', (await unit(sp, exc)).status === 'disewa');
      await ditolak(sp, 'meter servis di bawah timesheet ditolak', '1.020', (x) => selesaikanWo(x, w.id, beres({ hourMeter: 1010 }), mek));
      await tagihPenyewa(sp, w.id, 750_000, bos);
      await selesaikanWo(sp, w.id, beres({ hourMeter: 1045 }), mek);
      cek('selesai di lapangan: tetap disewa, meter kartu ikut naik', (await unit(sp, exc)).status === 'disewa' && (await unit(sp, exc)).hourMeter === 1045);
      await ditolak(sp, 'ganti meter saat disewa ditolak', 'sedang disewa', (x) => catatGantiMeter(x, exc, { jenis: 'jam', lama: 1050, baru: 0, alasan: 'rusak' }, mek));
      const w2 = await bukaWo(sp, wo(exc, { keluhan: 'Rantai kendor' }), mek);
      await serahMasuk(sp, k.id, serah(h(0), [isi(k.unit, { hourMeter: 1050 })]), mek);
      const masuk = (await rincianKontrak(sp, k.id, true))!.serah.find((s) => s.arah === 'masuk')!.unit[0];
      await periksaKembali(sp, masuk.id, { temuan: [], jumlahHilang: 0, perluServis: false }, mek);
      cek('perintah kerja yang belum selesai menahan alat di servis', (await unit(sp, exc)).status === 'servis');
      const r = (await rincianKontrak(sp, k.id, true))!.uang!.rancangan!;
      const ganti = r.baris.find((x) => x.jenis === 'ganti')!;
      cek('biaya penyewa masuk tagihan sebagai ganti rugi', ganti.total === 750_000 && ganti.uraian.includes(w.nomor) && ganti.uraian.includes('Selang pecah'), r.baris);
      await terbitkanTagihan(sp, r.id, { tanggal: kini, izin: 'jam mesin servis' }, bos);
      cek('ganti rugi menjadi pendapatan denda dan ganti rugi', (await saldo(sp, '4-1700')) === -750_000);
      await ditolak(sp, 'kontrak selesai: tagihan penyewa terkunci', 'sudah selesai', (x) => tagihPenyewa(x, w.id, 900_000, bos));
      await sp.update(kontrakSewa).set({ status: 'berjalan' }).where(eq(kontrakSewa.id, k.id));
      await ditolak(sp, 'menurunkan di bawah yang sudah terbit ditolak', 'Sudah terbit', (x) => tagihPenyewa(x, w.id, 500_000, bos));
      await batalkanWo(sp, w2.id, 'ternyata normal', mek);
      cek('batal perintah kerja: tersedia lagi', (await unit(sp, exc)).status === 'tersedia');
    });

    // --- Hasil pemeriksaan membuka perintah kerja, dan alat hilang menutupnya ---
    await terpisah(tx, async (sp) => {
      await k3(sp, exc);
      const k = await sewa(sp, exc);
      await serahKeluar(sp, k.id, serah(h(-5), [isi(k.unit, { hourMeter: 1000 })]), mek);
      const masuk = async (x: Tx, p: Partial<BarisSerah>) => {
        await serahMasuk(x, k.id, serah(h(0), [isi(k.unit, { hourMeter: 1000, ...p })]), mek);
        return (await rincianKontrak(x, k.id, true))!.serah.find((s) => s.arah === 'masuk')!.unit[0].id;
      };
      await terpisah(sp, async (x) => {
        await periksaKembali(x, await masuk(x, {}), { temuan: [{ uraian: 'Kaca retak', golongan: 'baru', biaya: 900_000, foto: [] }], jumlahHilang: 0, perluServis: true }, mek);
        const [w] = await x.select().from(perintahKerja).where(eq(perintahKerja.alatId, exc));
        cek('pemeriksaan membuka perintah kerja berisi temuannya', w.status === 'buka' && w.keluhan === 'Kaca retak' && w.penanggung === 'penyewa' && w.dariInspeksi && (await unit(x, exc)).status === 'servis', w);
        await ditolak(x, 'kerusakan dari pemeriksaan tidak ditagih dua kali', 'lewat berita acaranya', (y) => tagihPenyewa(y, w.id, 900_000, bos));
      });
      await terpisah(sp, async (x) => {
        const w = await bukaWo(x, wo(exc), mek);
        await periksaKembali(x, await masuk(x, { jumlah: 0, hilang: 1, hourMeter: null }), { temuan: [], jumlahHilang: 1, perluServis: false }, mek);
        const [t] = await x.select().from(perintahKerja).where(eq(perintahKerja.id, w.id));
        cek('alat hilang: perintah kerjanya ditutup otomatis', t.status === 'selesai' && (await unit(x, exc)).status === 'hilang', t);
      });
    });

    // --- Suku cadang, jasa, jurnal ---
    await terpisah(tx, async (sp) => {
      const kasAwal = await saldo(sp, '1-1200'), sediaAwal = await saldo(sp, '1-1500');
      const w = await bukaWo(sp, wo(exc), mek);
      await tambahSuku(sp, w.id, { sku: 'FLT', qty: 2, satuan: 'pcs', isi: null, cabang: 'Pusat' }, mek);
      cek('suku cadang: stok 8, beban 300.000, persediaan turun', (await stok(sp, 'FLT')) === 8 && (await saldo(sp, '6-1700')) === 300_000 && (await saldo(sp, '1-1500')) === sediaAwal - 300_000);
      await ditolak(sp, 'stok kurang ditolak', 'tidak mencukupi', (x) => tambahSuku(x, w.id, { sku: 'FLT', qty: 9, satuan: 'pcs', isi: null, cabang: 'Pusat' }, mek));
      await ditolak(sp, 'qty nol ditolak', 'lebih dari 0', (x) => tambahSuku(x, w.id, { sku: 'FLT', qty: 0, satuan: 'pcs', isi: null, cabang: 'Pusat' }, mek));
      const [s1] = await sp.select().from(woSuku).where(eq(woSuku.woId, w.id));
      await ditolak(sp, 'batal perintah kerja yang ada suku cadangnya ditolak', 'Batalkan dulu suku cadang', (x) => batalkanWo(x, w.id, 'x', mek));
      await terpisah(sp, async (x) => {
        await batalkanSuku(x, w.id, s1.id, mek);
        cek('batal suku cadang: stok 10, beban 0', (await stok(x, 'FLT')) === 10 && (await saldo(x, '6-1700')) === 0 && (await saldo(x, '1-1500')) === sediaAwal);
        await ditolak(x, 'batal suku cadang dua kali ditolak', 'sudah dibatalkan', (y) => batalkanSuku(y, w.id, s1.id, mek));
      });
      await tambahJasa(sp, w.id, { bengkel: 'Bengkel Maju', uraian: 'Las', jumlah: 200_000, tanggal: kini, metode: 'transfer', jatuhTempo: null }, bos);
      await selesaikanWo(sp, w.id, beres(), mek);
      await ditolak(sp, 'suku cadang sesudah selesai ditolak', 'sudah selesai', (x) => tambahSuku(x, w.id, { sku: 'FLT', qty: 1, satuan: 'pcs', isi: null, cabang: 'Pusat' }, mek));
      await ditolak(sp, 'batal suku cadang sesudah selesai ditolak', 'sudah selesai', (x) => batalkanSuku(x, w.id, s1.id, mek));
      await tambahJasa(sp, w.id, { bengkel: 'Bengkel Maju', uraian: 'Bubut', jumlah: 500_000, tanggal: kini, metode: 'hutang', jatuhTempo: null }, bos);
      const [hutang] = await sp.select().from(hutangSupplier).where(eq(hutangSupplier.noFaktur, w.nomor));
      cek('jasa hutang masuk menu Hutang, jatuh tempo 30 hari', Number(hutang.sisaHutang) === 500_000 && hutang.divisi === 'SEWA' && tanggalWib(hutang.jatuhTempo!) === h(30) && (await saldo(sp, '2-1100')) === -500_000, hutang);
      cek('beban servis total 1.000.000, kas turun 200.000', (await saldo(sp, '6-1700')) === 1_000_000 && (await saldo(sp, '1-1200')) === kasAwal - 200_000);
      const jasa = (await sp.select().from(woJasa).where(eq(woJasa.woId, w.id))).find((x) => x.metode === 'hutang')!;
      const b = await bayarHutang(sp, hutang.id, { jumlah: 100_000, metode: 'tunai', tanggal: kini, catatan: null }, bos);
      await ditolak(sp, 'jasa yang hutangnya sudah dibayar tidak bisa dibatalkan', 'sudah dibayar', (x) => batalkanJasa(x, w.id, jasa.id, bos));
      await batalBayarHutang(sp, hutang.id, b.bayarId, bos);
      const [{ n: riwayat }] = await baris<{ n: string }>(sp, sql`SELECT COUNT(*) AS n FROM hutang_bayar WHERE hutang_id = ${hutang.id}`);
      await batalkanJasa(sp, w.id, jasa.id, bos);
      cek('batal jasa: hutang hilang, beban 500.000', (await saldo(sp, '2-1100')) === 0 && (await saldo(sp, '6-1700')) === 500_000 && Number(riwayat) === 1);
      cek('jurnal seimbang', await seimbang(sp));
    });

    // --- Kilometer, tanggal, ganti meter, unit belum siap, pola jumlah ---
    await terpisah(tx, async (sp) => {
      await simpanJadwal(sp, DTR, [{ id: null, nama: 'Ganti oli', tiapJam: null, tiapKm: 10_000, tiapHari: 180 }]);
      const a = await keadaan(sp, dtr);
      cek('dump truck per km dan hari', a.jadwal[0].sisaKm === 10_000 && a.jadwal[0].sisaHari === 120 && a.keadaan === 'aman', a.jadwal);
      await catatMeter(sp, dtr, { hourMeter: null, kilometer: 59_000 }, mek);
      await catatGantiMeter(sp, dtr, { jenis: 'km', lama: 59_500, baru: 0, alasan: 'speedometer mati' }, mek);
      await catatMeter(sp, dtr, { hourMeter: null, kilometer: 600 }, mek);
      const b = await keadaan(sp, dtr);
      cek('ganti meter: umur total 60.100, servis lewat 100 km', b.km === 60_100 && b.kilometer === 600 && b.jadwal[0].teks === 'lewat 100 km', b.jadwal);
      const w = await bukaWo(sp, wo(dtr, { jenis: 'rutin', keluhan: '' }), mek);
      await selesaikanWo(sp, w.id, beres({ kilometer: 600, jadwalId: [a.jadwal[0].id] }), mek);
      cek('servis sesudah ganti meter: sisa 10.000 km lagi', (await keadaan(sp, dtr)).jadwal[0].sisaKm === 10_000, (await keadaan(sp, dtr)).jadwal);
      await simpanJadwal(sp, DTR, [{ id: a.jadwal[0].id, nama: 'Ganti oli mesin', tiapJam: null, tiapKm: 15_000, tiapHari: null }]);
      cek('mengubah jadwal tidak memutus riwayatnya', (await keadaan(sp, dtr)).jadwal[0].sisaKm === 15_000 && (await sp.select().from(woJadwal)).length === 1);
      await ditolak(sp, 'jadwal tanpa jarak ditolak', 'isi jarak', (x) => simpanJadwal(x, DTR, [{ id: null, nama: 'A', tiapJam: null, tiapKm: null, tiapHari: null }]));
      await ditolak(sp, 'nama jadwal ganda ditolak', 'nama servis yang sama', (x) => simpanJadwal(x, DTR, [{ id: null, nama: 'A', tiapJam: 1, tiapKm: null, tiapHari: null }, { id: null, nama: 'a', tiapJam: 2, tiapKm: null, tiapHari: null }]));
      await simpanJadwal(sp, EXC, jadwalExc.map((j) => ({ ...j, nama: j.id === j250.id ? j500.nama : j.id === j500.id ? j250.nama : j.nama })));
      cek('dua nama jadwal bisa bertukar', (await sp.select().from(jadwalServis).where(eq(jadwalServis.id, j250.id)))[0].nama === j500.nama);

      const c = await keadaan(sp, exc2);
      cek('hour meter kosong diberi tahu, bukan dianggap aman', c.keadaan === 'tanpa-meter' && c.jadwal[0].teks === 'hour meter belum diisi', c.jadwal);
      const w2 = await bukaWo(sp, wo(exc2), mek);
      await selesaikanWo(sp, w2.id, beres({ hourMeter: 800.04 }), mek);
      const d = await unit(sp, exc2);
      cek('unit yang belum siap pakai kembali ke persiapan; meter pertama jadi titik awal', d.status === 'disiapkan' && d.hourMeter === 800 && d.hmAwal === 800 && d.meterPada === hari, d);
      const w3 = await bukaWo(sp, wo(scf, { keluhan: '5 set bengkok' }), mek);
      cek('alat jumlahan tetap bisa disewa selama diperbaiki', (await unit(sp, scf)).status === 'tersedia');
      await ditolak(sp, 'alat jumlahan tidak punya meter', 'tidak punya meter', (x) => selesaikanWo(x, w3.id, beres({ hourMeter: 5 }), mek));
      await selesaikanWo(sp, w3.id, beres(), mek);
    });

    // --- BBM ---
    await terpisah(tx, async (sp) => {
      const bbm = (p: Partial<BbmInput>): BbmInput => ({ tanggal: hari, liter: 100, hourMeter: null, asal: 'penyewa', sku: null, cabang: 'Pusat', jumlah: 0, metode: 'tunai', ...p });
      await catatBbm(sp, exc, bbm({ hourMeter: 1010 }), mek);
      cek('BBM dari penyewa tanpa jurnal, meter ikut tercatat', (await saldo(sp, '6-1400')) === 0 && (await unit(sp, exc)).hourMeter === 1010);
      await catatBbm(sp, exc, bbm({ asal: 'stok', sku: 'SLR', liter: 60, hourMeter: 1015 }), mek);
      cek('BBM dari stok: stok 440, beban 420.000', (await stok(sp, 'SLR')) === 440 && (await saldo(sp, '6-1400')) === 420_000);
      await ditolak(sp, 'barang bukan liter ditolak', 'tidak dihitung per liter', (x) => catatBbm(x, exc, bbm({ asal: 'stok', sku: 'FLT', liter: 1 }), mek));
      await catatBbm(sp, exc, bbm({ asal: 'beli', liter: 10.5, jumlah: 105_000 }), bos);
      const rows = await baris<{ id: string; asal: string }>(sp, sql`SELECT id, asal FROM bbm_alat`);
      await ditolak(sp, 'BBM dibeli hanya dibatalkan role uang', 'Finance atau pimpinan', (x) => batalkanBbm(x, exc, rows.find((r) => r.asal === 'beli')!.id, mek, false));
      for (const r of rows) await batalkanBbm(sp, exc, r.id, bos, true);
      cek('batal BBM: stok dan beban pulih', (await stok(sp, 'SLR')) === 500 && (await saldo(sp, '6-1400')) === 0 && (await seimbang(sp)));
    });

    // --- Salah ketik meter, catatan menyusul ---
    await terpisah(tx, async (sp) => {
      await catatMeter(sp, exc, { hourMeter: 12_500, kilometer: null }, mek);
      const w = await bukaWo(sp, wo(exc, { jenis: 'rutin', keluhan: '' }), mek);
      await selesaikanWo(sp, w.id, beres({ jadwalId: [j250.id], hourMeter: 12_500 }), mek);
      await ditolak(sp, 'koreksi ke angka lebih besar ditolak', 'lebih kecil dari', (x) => koreksiMeter(x, exc, { jenis: 'jam', angka: 13_000, alasan: 'x' }, bos));
      await koreksiMeter(sp, exc, { jenis: 'jam', angka: 1250, alasan: 'Kelebihan nol' }, bos);
      const k = await keadaan(sp, exc);
      const j = k.jadwal.find((x) => x.id === j250.id)!;
      cek('koreksi meter: kartu, riwayat servis, dan jatuh tempo ikut benar', (await unit(sp, exc)).hourMeter === 1250 && k.jam === 1250 && j.sisaJam === 250 && k.jadwal.find((x) => x.id === j500.id)!.sisaJam === 250, k);
      await catatMeter(sp, exc, { hourMeter: 1300, kilometer: null }, mek);
      const w2 = await bukaWo(sp, wo(exc, { jenis: 'rutin', keluhan: '', mulai: h(-3) }), mek);
      await selesaikanWo(sp, w2.id, beres({ selesai: h(-3), jadwalId: [j500.id], hourMeter: 1270 }), mek);
      const k2 = await keadaan(sp, exc);
      cek('servis yang dicatat menyusul memakai meter hari itu, kartu tidak mundur', (await unit(sp, exc)).hourMeter === 1300 && k2.jadwal.find((x) => x.id === j500.id)!.sisaJam === 470, k2.jadwal);
      await catatGantiMeter(sp, exc, { jenis: 'jam', lama: 1300, baru: 0, alasan: 'Rusak' }, mek);
      const w3 = await bukaWo(sp, wo(exc, { jenis: 'rutin', keluhan: '', mulai: h(-1) }), mek);
      await selesaikanWo(sp, w3.id, beres({ selesai: h(-1), jadwalId: [jadwalExc[2].id], hourMeter: 1290 }), mek);
      cek('servis sebelum ganti meter dihitung dari umur total yang benar', (await unit(sp, exc)).hourMeter === 0 && (await keadaan(sp, exc)).jadwal.find((x) => x.id === jadwalExc[2].id)!.sisaJam === 990, await keadaan(sp, exc));
    });
    await terpisah(tx, async (sp) => { // jarak jam baru pada jadwal yang dulu hanya per hari
      await simpanJadwal(sp, EXC, [{ id: null, nama: 'Cek', tiapJam: null, tiapKm: null, tiapHari: 180 }]);
      const [c] = await sp.select().from(jadwalServis).where(eq(jadwalServis.jenisId, EXC));
      await catatMeter(sp, exc, { hourMeter: 1400, kilometer: null }, mek);
      const w = await bukaWo(sp, wo(exc, { jenis: 'rutin', keluhan: '' }), mek);
      await selesaikanWo(sp, w.id, beres({ jadwalId: [c.id] }), mek);
      await simpanJadwal(sp, EXC, [{ id: c.id, nama: 'Cek', tiapJam: 250, tiapKm: null, tiapHari: 180 }]);
      cek('jarak jam yang baru ditambahkan tidak langsung lewat', (await keadaan(sp, exc)).keadaan === 'aman', await keadaan(sp, exc));
    });
    await terpisah(tx, async (sp) => { // unit yang belum pernah siap pakai
      await bukaWo(sp, wo(exc2), mek);
      await ditolak(sp, 'unit belum siap pakai yang sedang servis tidak bisa dipesan', 'belum siap disewakan', (x) => sewa(x, exc2));
    });
    await terpisah(tx, async (sp) => { // nota bengkel menyusul
      await k3(sp, exc);
      const s = await sewa(sp, exc, 'hari');
      await serahKeluar(sp, s.id, serah(h(-5), [isi(s.unit, { hourMeter: 1000 })]), bos);
      const w = await bukaWo(sp, wo(exc, { penanggung: 'penyewa' }), mek);
      await selesaikanWo(sp, w.id, beres(), mek);
      await koreksiMeter(sp, exc, { jenis: 'jam', angka: 900, alasan: 'Salah baca' }, bos);
      await serahMasuk(sp, s.id, serah(hari, [isi(s.unit, { hourMeter: 950 })]), bos);
      cek('alat tersewa yang meternya dibetulkan bisa kembali', (await unit(sp, exc)).status === 'inspeksi');
      const su = (await baris<{ id: string }>(sp, sql`SELECT s.id FROM serah_unit s JOIN serah_terima b ON b.id = s.serah_id WHERE b.arah = 'masuk' AND s.kontrak_unit_id = ${s.unit}`))[0].id;
      await periksaKembali(sp, su, { temuan: [], jumlahHilang: 0, perluServis: false }, bos);
      const [t1] = await baris<{ id: string }>(sp, sql`SELECT id FROM tagihan_sewa WHERE kontrak_id = ${s.id} AND status = 'rancangan'`);
      await terbitkanTagihan(sp, t1.id, { tanggal: kini, izin: null }, bos);
      const status = async () => (await sp.select().from(kontrakSewa).where(eq(kontrakSewa.id, s.id)))[0].status;
      cek('kontrak menunggu servis yang ditanggung penyewa', (await status()) === 'berjalan');
      await tagihPenyewa(sp, w.id, 0, bos);
      cek('tidak jadi ditagih: ditanggung sendiri dan kontrak selesai', (await status()) === 'selesai' && (await sp.select().from(perintahKerja).where(eq(perintahKerja.id, w.id)))[0].penanggung === 'pemilik');
    });

    // --- Surat berbiaya: 12 juta setahun = 1 juta per bulan ---
    await terpisah(tx, async (sp) => {
      const mulai = `${bulanWib(siang(h(-50)))}-01`; // paling sedikit satu bulan penuh sudah lewat
      const setahun = `${Number(mulai.slice(0, 4)) + 1}-${mulai.slice(5)}`;
      const asuransi = (p: Partial<Parameters<typeof tambahDokumen>[1]> = {}) => ({ alatId: exc, jenis: 'Asuransi', nomor: 'P-1', berlakuSampai: geserHari(setahun, -1), mulai, penerbit: 'Jasindo', cakupan: 'All risk', biaya: { jumlah: 12_000_000, metode: 'transfer', tanggal: siang(h(-50)) }, ...p });
      const d = await tambahDokumen(sp, asuransi(), bos);
      const n = Number((await baris<{ n: string }>(sp, sql`SELECT COUNT(*) AS n FROM dimuka_alat WHERE dokumen_id = ${d.id}`))[0].n);
      const [dok] = await sp.select().from(dokumenAlat).where(eq(dokumenAlat.id, d.id));
      const perBulan = Math.round(12_000_000 / dok.bulan);
      cek('polis dibebankan per bulan, bulan berjalan belum', n >= 1 && (await saldo(sp, '6-1900')) === n * perBulan && (await saldo(sp, '1-1700')) === 12_000_000 - n * perBulan, { n, bulan: dok.bulan });
      cek('mengejar lagi tidak menggandakan', (await kejarDimuka(sp)) === 0);
      await kejarDimuka(sp, siang(h(500)));
      cek('sesudah masa berlaku: di muka habis tepat nol', (await saldo(sp, '1-1700')) === 0 && (await saldo(sp, '6-1900')) === 12_000_000);
      await hapusDokumen(sp, exc, d.id, bos, true);
      cek('hapus surat membalik semuanya', (await saldo(sp, '1-1700')) === 0 && (await saldo(sp, '6-1900')) === 0 && (await seimbang(sp)));

      const p = await tambahDokumen(sp, asuransi(), bos);
      const s = await tambahDokumen(sp, { alatId: exc, jenis: 'STNK', nomor: '', berlakuSampai: null, biaya: { jumlah: 300_000, metode: 'tunai', tanggal: kini } }, bos);
      cek('surat tanpa masa berlaku langsung jadi beban', (await sp.select().from(dokumenAlat).where(eq(dokumenAlat.id, s.id)))[0].bulan === 1 && (await saldo(sp, '1-1100')) === -300_000);
      await ditolak(sp, 'surat berbiaya tidak bisa dihapus mekanik', 'Finance atau pimpinan', (x) => hapusDokumen(x, exc, p.id, mek, false));
      await ditolak(sp, 'tanggal habis sebelum mulai ditolak', 'sebelum tanggal mulai', (x) => tambahDokumen(x, asuransi({ berlakuSampai: geserHari(mulai, -1) }), bos));

      // --- Klaim ---
      const klaim = (x: Tx, q: Partial<Parameters<typeof ajukanKlaim>[1]> = {}) => ajukanKlaim(x, { alatId: exc, dokumenId: p.id, tanggal: hari, kronologi: 'Terguling', foto: [titik], ...q }, mek);
      await ditolak(sp, 'kejadian sebelum polis berlaku ditolak', 'di luar masa berlaku', (x) => klaim(x, { tanggal: geserHari(mulai, -1) }));
      await ditolak(sp, 'klaim memakai STNK ditolak', 'Pilih polis', (x) => klaim(x, { dokumenId: s.id }));
      const c = await klaim(sp);
      const [row] = await sp.select().from(klaimAlat);
      const ubah = (x: Tx, status: string, q: Partial<Parameters<typeof ubahKlaim>[3]> = {}) => ubahKlaim(x, exc, row.id, { status, jumlah: 0, metode: 'transfer', tanggal: kini, catatan: '', ...q }, bos);
      await ditolak(sp, 'klaim tidak bisa langsung dibayar', 'sudah diajukan', (x) => ubah(x, 'dibayar', { jumlah: 1 }));
      await ditolak(sp, 'penolakan wajib beralasan', 'Alasan penolakan', (x) => ubah(x, 'ditolak'));
      await ubah(sp, 'disetujui');
      const servisUnit = async () => (await laporanAlat(sp, Number(hari.slice(0, 4)))).baris.find((x) => x.id === exc)!.biaya.servis;
      const servisAwal = await servisUnit();
      await ubah(sp, 'dibayar', { jumlah: 25e6 });
      cek('uang klaim mengurangi biaya servis unit di Laporan Alat', (await servisUnit()) === servisAwal - 25e6, { servisAwal, kini: await servisUnit() });
      cek('uang klaim masuk pendapatan lain, nomor BAR', c.nomor.startsWith('BAR') && (await saldo(sp, '4-9000')) === -25e6);
      await ditolak(sp, 'polis yang sudah dipakai klaim tidak bisa dihapus', 'dipakai klaim', (x) => hapusDokumen(x, exc, p.id, bos, true));
      await ubah(sp, 'disetujui');
      cek('salah catat uang klaim bisa dibalik', (await saldo(sp, '4-9000')) === 0 && (await sp.select().from(klaimAlat))[0].jumlah === 0);
      cek('klaim dibalik: biaya servis unit kembali', (await servisUnit()) === servisAwal);

      await lepasAlat(sp, { alatId: exc, cara: 'rusak', jumlah: 1, hargaJual: 0, metode: 'tunai', tanggal: kini, izin: null }, bos);
      cek('alat dilepas: sisa biaya di muka langsung jadi beban', (await saldo(sp, '1-1700')) === 0 && (await saldo(sp, '6-1900')) === 12_300_000, await saldo(sp, '6-1900'));
      const k2 = await klaim(sp, { kronologi: 'Rusak total' });
      cek('alat yang sudah dilepas masih bisa diklaim', k2.nomor !== c.nomor);
      cek('jurnal seimbang di akhir', await seimbang(sp));
    });
    // Stok suku cadang diisi langsung oleh persiapan uji, tanpa jurnal pembelian
    const buku = (await periksaBuku(tx, 'SEWA')).filter((x) => x.kode !== 'persediaan');
    cek('buku cocok dengan rinciannya', cekBersih(buku), buku.filter((x) => x.selisih));
  });
  selesai();
}
void utama();

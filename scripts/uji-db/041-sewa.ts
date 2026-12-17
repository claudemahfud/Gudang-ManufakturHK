// Transaksi sewa alat dari penawaran sampai titipan kembali. Pakai: DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/041-sewa.ts
import { cekBersih, periksaBuku } from '../../src/shared/lib/kunci-buku';
import { and, eq, sql } from 'drizzle-orm';
import { alat, fakturPenjualan, inventory, kontak, kontrakSewa, kontrakUnit, masterCabang, pembelianAlatBaris, pengaturanPerusahaan, piutangMutasi, proyek, serahUnit, tagihanSewa } from '@/shared/lib/db/schema';
import { ajukanPembelian, bukukanPembelian, lepasAlat, siapPakai, terimaAlat } from '@/shared/lib/alat';
import { rincianUnit } from '@/shared/lib/alat-lihat';
import { jatuhTempoKe } from '@/shared/lib/alat-hitung';
import { batalkanFakturPenjualan } from '@/shared/lib/faktur-penjualan';
import { simpanAturan, ubahKredit } from '@/shared/lib/material';
import { auditPiutang, batalBayarPiutang, bayarPiutang } from '@/shared/lib/piutang';
import { geserHari } from '@/shared/lib/sewa-hitung';
import { batalkanKontrak, gantiUnit, hariIni, laporSelesai, perpanjang, pindahLokasi, setujuiKontrak, simpanOperator, simpanPenawaran, tugaskanOperator, type PelakuSewa, type PenawaranInput, type UnitInput } from '@/shared/lib/sewa-kontrak';
import { daftarKontrak, daftarOperator, kalender, papanKirim, pekerjaanSewa, rekapTagihan, rincianKontrak, tagihanTerbit } from '@/shared/lib/sewa-lihat';
import { batalkanAlat, buatJadwal, catatTimesheet, periksaKembali, serahKeluar, serahMasuk, tutupJadwal, type BarisSerah, type FotoSiap, type SerahInput, type TimesheetInput } from '@/shared/lib/sewa-serah';
import { batalkanTagihan, batalkanTitipan, kejarTagihan, kembalikanTitipan, pakaiTitipan, saldoTitipan, simpanRancangan, terbitkanTagihan, terimaTitipan } from '@/shared/lib/sewa-tagihan';
import { tambahDokumen } from '@/shared/lib/surat-alat';
import { baris, cek, ditolak, jalankan, selesai, type Tx } from './alat';

const bos: PelakuSewa = { nama: 'Bos', username: 'bos', pimpinan: true, lihatModal: true };
const sales: PelakuSewa = { nama: 'Sal', username: 'sal', pimpinan: false, lihatModal: false };
const gudang: PelakuSewa = { nama: 'Gud', username: 'gud', pimpinan: false, lihatModal: false };
const kini = new Date();
const hari = hariIni();
const h = (n: number) => geserHari(hari, n);
const siang = (t: string) => new Date(`${t}T12:00:00+07:00`);

const titik: FotoSiap = { jenis: 'foto', data: Buffer.from('foto') };
const ttd: FotoSiap[] = [{ jenis: 'ttd_petugas', data: Buffer.from('a') }, { jenis: 'ttd_penyewa', data: Buffer.from('b') }];
const isi = (kontrakUnitId: string, p: Partial<BarisSerah> = {}): BarisSerah => ({ kontrakUnitId, jumlah: 1, hilang: 0, hourMeter: null, kilometer: null, bbm: 80, periksa: [{ nama: 'Mesin', baik: true }], perlengkapan: [], catatan: '', foto: [titik], ...p });
const serah = (tanggal: string, b: BarisSerah[], p: Partial<SerahInput> = {}): SerahInput => ({ tanggal, penerima: 'Pak Budi', catatan: '', ttd, baris: b, izin: null, ...p });
const jam = (kontrakUnitId: string, tanggal: string, jamKerja: number, p: Partial<TimesheetInput> = {}): TimesheetInput => ({ kontrakUnitId, tanggal, hmAwal: null, hmAkhir: null, jamKerja, jamHenti: 0, sebab: null, operator: '', paraf: 'Budi', catatan: '', ...p });
const u = (alatId: string, p: Partial<UnitInput> = {}): UnitInput => ({ alatId, jumlah: 1, tarif: 100_000, satuan: 'hari', minimum: 0, mobilisasi: 0, demobilisasi: 0, denganOperator: false, operatorId: null, perlengkapan: [], ...p });

const saldo = async (tx: Tx, akun: string) => Number((await baris<{ s: string }>(tx, sql`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS s FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id WHERE j.entitas = 'SEWA' AND b.akun_kode = ${akun}`))[0].s);
const seimbang = async (tx: Tx) => Number((await baris<{ n: string }>(tx, sql`SELECT COUNT(*) AS n FROM (SELECT jurnal_id FROM jurnal_baris GROUP BY jurnal_id HAVING ABS(SUM(debit) - SUM(kredit)) > 0.009) x`))[0].n) === 0;
/** Jalankan skenario lalu kembalikan semuanya. */
async function terpisah(tx: Tx, kerja: (sp: Tx) => Promise<void>) {
  const batal = new Error('kembali');
  await tx.transaction(async (sp) => { await kerja(sp as unknown as Tx); throw batal; }).catch((e) => { if (e !== batal) throw e; });
}

async function utama() {
  await jalankan(['036_mode_sewa.sql', '037_gudang_rak.sql', '038_alat.sql', '039_pindai_proyek.sql', '040_material.sql', '041_sewa.sql', '042_servis.sql', '043_kunci_buku.sql'], async (tx) => {
    await tx.insert(masterCabang).values({ namaCabang: 'Pusat', kodeCabang: 'PST', tipe: 'PUSAT', divisi: 'ALL' } as typeof masterCabang.$inferInsert).onConflictDoNothing();
    await tx.insert(pengaturanPerusahaan).values({ id: 1 }).onConflictDoNothing();
    const [pl] = await tx.insert(kontak).values({ nama: 'PT Bangun', tipe: 'pelanggan', divisi: 'SEWA', alamat: 'Jl. Kantor 1' }).returning();
    const [pl2] = await tx.insert(kontak).values({ nama: 'CV Lain', tipe: 'pelanggan', divisi: 'SEWA' }).returning();
    const [pr] = await tx.insert(proyek).values({ kontakId: pl.id, nama: 'Ruko A', alamat: 'Jl. Proyek 1' }).returning();
    await tx.insert(inventory).values({ sku: 'SMN', namaBarang: 'Semen', divisi: 'SEWA', hargaBeli: '50000', hargaJual: '70000', stok: 100, satuan: 'sak' } as typeof inventory.$inferInsert);
    await simpanAturan(tx, 'SMN', { satuanDasar: 'sak', satuanUtama: 'sak', satuan: [], ecer: { harga: 70_000, satuan: 'sak' }, tingkat: [], umurMaksHari: null, tumpukanMaks: null }, bos);
    const jenis = async (a: string) => (await baris<{ id: number; tarif_satuan: string; dengan_operator: boolean }>(tx, sql`SELECT id, tarif_satuan, dengan_operator FROM jenis_alat WHERE awalan = ${a}`))[0];
    const EXC = await jenis('EXC'), MOL = await jenis('MLN'), SCF = await jenis('SCF');
    cek('alat berat bawaannya per jam dengan operator, molen per hari', EXC.tarif_satuan === 'jam' && EXC.dengan_operator && MOL.tarif_satuan === 'hari' && !MOL.dengan_operator, { EXC, MOL });

    const lama = siang(h(-150));
    const beli = await ajukanPembelian(tx, { rencanaId: null, penjual: 'Toko', tanggal: lama, ongkos: 0, biayaLain: 0, ppn: 0, dibayar: 1_100e6, metode: 'transfer', sumberDana: 'sendiri', pinjaman: null,
      baris: [{ jenisId: EXC.id, merek: 'Deere', tipe: 'E260', harga: 400e6, jumlah: 2 }, { jenisId: MOL.id, merek: 'Tiger', tipe: 'M1', harga: 50e6, jumlah: 2 }, { jenisId: SCF.id, merek: 'Set', tipe: '', harga: 1e6, jumlah: 200 }] }, bos);
    await bukukanPembelian(tx, beli.id, bos);
    const isiBeli = await tx.select().from(pembelianAlatBaris).where(eq(pembelianAlatBaris.pembelianId, beli.id)).orderBy(pembelianAlatBaris.urut);
    const terima = async (b: number, urutan: number, hm: number | null) => {
      const a = await terimaAlat(tx, { barisId: isiBeli[b].id, urutan, noSeri: null, noMesin: null, tahun: 2022, kondisi: 'bekas', hourMeter: hm, kilometer: null, nilaiSisa: 0, umurBulan: 96 }, bos);
      await siapPakai(tx, a.id, lama, bos);
      return a.id;
    };
    const exc1 = await terima(0, 1, 1000), exc2 = await terima(0, 2, 500), mol1 = await terima(1, 1, null), mol2 = await terima(1, 2, null), scf = await terima(2, 1, null);
    const unit = async (id: string, sp = tx) => (await sp.select().from(alat).where(eq(alat.id, id)))[0];

    const tawar = (p: Partial<PenawaranInput>): PenawaranInput => ({
      kontakId: pl.id, proyekId: null, alamat: '', mulai: h(0), selesai: h(5), berlakuSampai: h(7), deposit: 0, tempoHari: 14, bbm: 'penyewa', hujanDitagih: false, hentiTagih: 'tiba', dendaPerHari: 0, catatan: '', unit: [u(mol1)], material: [], ...p,
    });
    const isiKontrak = async (sp: Tx, id: string) => sp.select().from(kontrakUnit).where(eq(kontrakUnit.kontrakId, id));
    /** Penawaran langsung disetujui; hasilnya id kontrak dan baris alatnya menurut urutan isian. */
    const sewa = async (sp: Tx, p: Partial<PenawaranInput>) => {
      const d = tawar(p);
      const k = await simpanPenawaran(sp, null, d, sales);
      await setujuiKontrak(sp, k.id, { izin: null, cabang: 'Pusat' }, bos);
      const rows = await isiKontrak(sp, k.id);
      return { id: k.id, unit: d.unit.map((x) => rows.find((r) => r.alatId === x.alatId)!.id) };
    };
    const rancangan = async (sp: Tx, kontrakId: string) => (await sp.select().from(tagihanSewa).where(and(eq(tagihanSewa.kontrakId, kontrakId), eq(tagihanSewa.status, 'rancangan'))))[0];
    const isiTagihan = async (sp: Tx, kontrakId: string) => (await rincianKontrak(sp, kontrakId, true))!.uang!.rancangan!;
    const periksaSemua = async (sp: Tx, kontrakId: string, p: Parameters<typeof periksaKembali>[2] = { temuan: [], jumlahHilang: 0, perluServis: false }) => {
      for (const x of (await rincianKontrak(sp, kontrakId, true))!.serah.filter((s) => s.arah === 'masuk').flatMap((s) => s.unit).filter((x) => !x.inspeksiPada)) await periksaKembali(sp, x.id, { ...p, jumlahHilang: p.jumlahHilang || x.jumlahHilang }, gudang);
    };

    // --- Penawaran ---
    await terpisah(tx, async (sp) => {
      const k = await simpanPenawaran(sp, null, tawar({ proyekId: pr.id, unit: [u(mol1), u(scf, { jumlah: 10, tarif: 2000 })] }), sales);
      cek('nomor penawaran PNW, alamat dari proyek', k.noPenawaran.startsWith('PNW') && (await rincianKontrak(sp, k.id, true))!.alamat === 'Jl. Proyek 1', k);
      cek('penawaran belum mengunci alat', (await kalender(sp, h(0), h(10))).every((a) => a.pakai.length === 0));
      await simpanPenawaran(sp, k.id, tawar({ unit: [u(mol2)] }), sales);
      cek('penawaran bisa diubah', (await isiKontrak(sp, k.id)).length === 1);
      await ditolak(sp, 'tarif nol ditolak', 'lebih dari 0', (x) => simpanPenawaran(x, null, tawar({ unit: [u(mol1, { tarif: 0 })] }), sales));
      await ditolak(sp, 'tanggal terbalik ditolak', 'sebelum tanggal mulai', (x) => simpanPenawaran(x, null, tawar({ selesai: h(-1) }), sales));
      await ditolak(sp, 'jumlah lebih dari milik ditolak', '1 sampai 200', (x) => simpanPenawaran(x, null, tawar({ unit: [u(scf, { jumlah: 201 })] }), sales));
      await ditolak(sp, 'proyek pelanggan lain ditolak', 'Proyek tidak ditemukan', (x) => simpanPenawaran(x, null, tawar({ kontakId: pl2.id, proyekId: pr.id }), sales));
      await sp.update(kontrakSewa).set({ berlakuSampai: h(-1) }).where(eq(kontrakSewa.id, k.id));
      await ditolak(sp, 'penawaran kedaluwarsa ditolak', 'hanya berlaku sampai', (x) => setujuiKontrak(x, k.id, { izin: null, cabang: 'Pusat' }, bos));
      await sp.update(kontrakSewa).set({ berlakuSampai: null }).where(eq(kontrakSewa.id, k.id));
      const s = await setujuiKontrak(sp, k.id, { izin: null, cabang: 'Pusat' }, sales);
      cek('disetujui: nomor KSW dan pasal tersalin', s.noKontrak.startsWith('KSW') && (await rincianKontrak(sp, k.id, true))!.uang!.pasal.includes('Pasal 1'));
      await ditolak(sp, 'kontrak disetujui tidak bisa diubah', 'sudah diputuskan', (x) => simpanPenawaran(x, k.id, tawar({}), bos));
      await ditolak(sp, 'setujui dua kali ditolak', 'sudah diputuskan', (x) => setujuiKontrak(x, k.id, { izin: null, cabang: 'Pusat' }, bos));
      const t2 = await simpanPenawaran(sp, null, tawar({ kontakId: pl2.id, unit: [u(mol2)], mulai: h(5), selesai: h(8) }), sales);
      await ditolak(sp, 'sewa ganda menyebut pemesannya', 'PT Bangun', (x) => setujuiKontrak(x, t2.id, { izin: null, cabang: 'Pusat' }, bos));
      const [r2] = await isiKontrak(sp, t2.id);
      await ditolak(sp, 'database juga menolak sewa ganda', 'kontrak_unit_tidak_ganda', (x) => x.update(kontrakUnit).set({ status: 'dipesan' }).where(eq(kontrakUnit.id, r2.id)));
      await simpanPenawaran(sp, t2.id, tawar({ kontakId: pl2.id, unit: [u(mol2)], mulai: h(6), selesai: h(8) }), sales);
      await setujuiKontrak(sp, t2.id, { izin: null, cabang: 'Pusat' }, bos);
      await ditolak(sp, 'perpanjang yang bentrok menampilkan pemesannya', 'CV Lain', (x) => perpanjang(x, k.id, h(7), sales));
      const kal = (await kalender(sp, h(0), h(10))).find((a) => a.id === mol2)!;
      cek('kalender menampilkan dua pesanan', kal.pakai.length === 2 && kal.pakai[0].pelanggan === 'PT Bangun', kal);
      await batalkanKontrak(sp, t2.id, 'batal proyek', sales);
      await perpanjang(sp, k.id, h(7), sales);
      const r = (await rincianKontrak(sp, k.id, false))!;
      cek('perpanjang membuat adendum 1', r.selesai === h(7) && r.adendum.length === 1 && r.unit[0].selesai === h(7), r.adendum);
      cek('tanpa hak tarif: tidak ada angka uang', !JSON.stringify(r).match(/"(tarif|deposit|mobilisasi|dendaPerHari|uang)":[^n]/), r);
      cek('daftar kontrak tanpa nilai untuk gudang', (await daftarKontrak(sp, 'kontrak', false)).every((x) => !('nilai' in x)));
      await ditolak(sp, 'alat yang dipesan tidak bisa dijual', 'masih dipesan', (x) => lepasAlat(x, { alatId: mol2, cara: 'dijual', jumlah: 1, hargaJual: 1e6, metode: 'tunai', tanggal: kini, izin: null }, bos));
    });

    // --- Alat jumlahan: puncak pemakaian ---
    await terpisah(tx, async (sp) => {
      await sewa(sp, { unit: [u(scf, { jumlah: 150, tarif: 1000 })], mulai: h(0), selesai: h(4) });
      await sewa(sp, { unit: [u(scf, { jumlah: 150, tarif: 1000 })], mulai: h(5), selesai: h(9) });
      await ditolak(sp, 'jumlah melebihi sisa ditolak', 'hanya tersisa 50', (x) => sewa(x, { kontakId: pl2.id, unit: [u(scf, { jumlah: 60, tarif: 1000 })], mulai: h(3), selesai: h(6) }));
      const k = await sewa(sp, { kontakId: pl2.id, unit: [u(scf, { jumlah: 50, tarif: 1000 })], mulai: h(3), selesai: h(6) });
      cek('sisa 50 masih bisa dipesan', Boolean(k.id));
      await ditolak(sp, 'lepas alat jumlahan dijaga pesanan', 'paling banyak 0', (x) => lepasAlat(x, { alatId: scf, cara: 'hilang', jumlah: 1, hargaJual: 0, metode: 'tunai', tanggal: kini, izin: null }, bos));
    });

    // --- Contoh PRD 5.5: per jam, minimum 50 ---
    const jamKe = async (sp: Tx, kontrakUnit: string, total: number) => {
      let hm = 1000;
      for (let n = -9; total > 0; n++) { const j = Math.min(total, 10); await catatTimesheet(sp, jam(kontrakUnit, h(n), 0, { hmAwal: hm, hmAkhir: hm + j, operator: 'Andi' }), gudang); hm += j; total -= j; }
      return hm;
    };
    const contoh = async (sp: Tx, total: number, pajak: boolean) => {
      await sp.update(pengaturanPerusahaan).set({ sewaPpn: pajak, sewaPph23: pajak }).where(eq(pengaturanPerusahaan.id, 1));
      const k = await sewa(sp, { mulai: h(-9), selesai: h(0), unit: [u(exc1, { tarif: 500_000, satuan: 'jam', minimum: 50, mobilisasi: 2_000_000, demobilisasi: 1_000_000 })] });
      await tambahDokumen(sp, { alatId: exc1, jenis: 'Surat K3', nomor: '1', berlakuSampai: h(30) }, bos);
      await serahKeluar(sp, k.id, serah(h(-9), [isi(k.unit[0], { hourMeter: 1000 })]), gudang);
      const hm = await jamKe(sp, k.unit[0], total);
      await serahMasuk(sp, k.id, serah(h(0), [isi(k.unit[0], { hourMeter: hm })]), gudang);
      await periksaSemua(sp, k.id);
      return { ...k, t: await isiTagihan(sp, k.id) };
    };
    await terpisah(tx, async (sp) => {
      const k = await contoh(sp, 62, true);
      cek('62 jam: total 37.740.000, PPh 680.000, diterima 37.060.000', k.t.subtotal === 34e6 && k.t.ppn === 3_740_000 && k.t.total === 37_740_000 && k.t.pph23 === 680_000 && k.t.diterima === 37_060_000, k.t);
      const f = await terbitkanTagihan(sp, k.t.id, { tanggal: kini, izin: null }, bos);
      cek('jurnal tagihan: sewa, mobilisasi, PPN, piutang', (await saldo(sp, '4-1600')) === -31e6 && (await saldo(sp, '4-1650')) === -3e6 && (await saldo(sp, '2-1200')) === -3_740_000 && (await saldo(sp, '1-1400')) === 37_740_000);
      await ditolak(sp, 'PPh lebih besar dari tagihan ditolak', 'PPh 23 tagihan ini tinggal', (x) => bayarPiutang(x, f.noFaktur, { jumlah: 1e6, pph23: 700_000, metode: 'transfer', tanggal: kini, username: 'bos', jatuhTempoBaru: null, catatan: '' }, 'bos'));
      const b = await bayarPiutang(sp, f.noFaktur, { jumlah: 37_060_000, pph23: 680_000, buktiPotong: 'BP-1', metode: 'transfer', tanggal: kini, username: 'bos', jatuhTempoBaru: null, catatan: '' }, 'bos');
      cek('lunas: kas 37.060.000, PPh dimuka 680.000, piutang 0', (await saldo(sp, '1-1400')) === 0 && (await saldo(sp, '1-1750')) === 680_000 && (await tagihanTerbit(sp, f.noFaktur))!.sisa === 0);
      cek('buku kas hanya mencatat uang yang masuk', Number((await baris<{ n: string }>(sp, sql`SELECT SUM(jumlah) AS n FROM keuangan WHERE referensi = ${f.noFaktur} AND jenis = 'masuk'`))[0].n) === 37_060_000);
      cek('audit piutang bersih', (await auditPiutang(sp)).temuan.length === 0, await auditPiutang(sp));
      await batalBayarPiutang(sp, f.noFaktur, b.mutasi.id, 'bos');
      cek('batal bayar memulihkan PPh dan piutang', (await saldo(sp, '1-1750')) === 0 && (await saldo(sp, '1-1400')) === 37_740_000);
      await sp.update(pengaturanPerusahaan).set({ sewaPpn: false, sewaPph23: false }).where(eq(pengaturanPerusahaan.id, 1));
      cek('mematikan sakelar tidak mengubah tagihan lama', (await tagihanTerbit(sp, f.noFaktur))!.ppn === 3_740_000 && (await tagihanTerbit(sp, f.noFaktur))!.pph23 === 680_000);
      cek('modal kembali dari pendapatan sewa', ((await rincianUnit(sp, (await unit(exc1, sp)).kode, true)) as { modalKembali: number }).modalKembali > 0);
      cek('jurnal seimbang', await seimbang(sp));
    });
    await terpisah(tx, async (sp) => {
      const k = await contoh(sp, 40, false);
      cek('40 jam: tetap ditagih 50 jam tanpa pajak', k.t.baris.filter((x) => x.jenis === 'sewa' || x.jenis === 'minimum').reduce((s, x) => s + x.total, 0) === 25e6 && k.t.total === 28e6 && k.t.ppn === 0, k.t);
    });
    await terpisah(tx, async (sp) => {
      await sp.update(kontak).set({ bebasPph23: true }).where(eq(kontak.id, pl.id));
      cek('penyewa perorangan tanpa PPh 23', (await contoh(sp, 62, true)).t.pph23 === 0);
    });

    // --- Penolakan serah terima ---
    await terpisah(tx, async (sp) => {
      const o = await simpanOperator(sp, null, { nama: 'Andi', telepon: '', lisensi: 'SIO', lisensiSampai: h(-5), aktif: true }, bos);
      const k = await sewa(sp, { deposit: 5e6, mulai: h(-3), selesai: h(3), unit: [u(exc1, { tarif: 500_000, satuan: 'jam', denganOperator: true, operatorId: o.id }), u(mol1)] });
      await ditolak(sp, 'operator ditugaskan ganda ditolak', 'Andi sudah bertugas', (x) => sewa(x, { kontakId: pl2.id, mulai: h(0), selesai: h(1), unit: [u(exc2, { satuan: 'jam', denganOperator: true, operatorId: o.id })] }));
      const keluar = (p: Partial<SerahInput> = {}, b: Partial<BarisSerah> = {}) => serah(h(-3), [isi(k.unit[0], { hourMeter: 1000, ...b })], p);
      await ditolak(sp, 'titipan belum diterima ditolak', 'titipan belum diterima penuh', (x) => serahKeluar(x, k.id, keluar(), gudang));
      await terimaTitipan(sp, k.id, { jenis: 'deposit', jumlah: 5e6, metode: 'tunai', tanggal: kini }, bos);
      await ditolak(sp, 'surat K3 belum ada ditolak', 'surat K3 belum dicatat', (x) => serahKeluar(x, k.id, keluar(), gudang));
      await tambahDokumen(sp, { alatId: exc1, jenis: 'Surat K3', nomor: '1', berlakuSampai: h(30) }, bos);
      await ditolak(sp, 'lisensi mati ditolak', 'lisensi Andi habis', (x) => serahKeluar(x, k.id, keluar({ izin: 'darurat' }), gudang));
      await simpanOperator(sp, o.id, { nama: 'Andi', telepon: '', lisensi: 'SIO', lisensiSampai: h(90), aktif: true }, bos);
      await ditolak(sp, 'tanpa tanda tangan ditolak', 'Tanda tangan', (x) => serahKeluar(x, k.id, keluar({ ttd: [] }), gudang));
      await ditolak(sp, 'hour meter kosong ditolak', 'wajib diisi', (x) => serahKeluar(x, k.id, keluar({}, { hourMeter: null }), gudang));
      await ditolak(sp, 'hour meter mundur ditolak', 'tidak boleh mundur', (x) => serahKeluar(x, k.id, keluar({}, { hourMeter: 999 }), gudang));
      await sp.update(alat).set({ status: 'servis' }).where(eq(alat.id, exc1));
      await ditolak(sp, 'alat servis ditolak walau pimpinan', 'sedang servis', (x) => serahKeluar(x, k.id, keluar({ izin: 'paksa' }), bos));
      await sp.update(alat).set({ status: 'tersedia' }).where(eq(alat.id, exc1));
      await serahKeluar(sp, k.id, keluar(), gudang);
      const a = await unit(exc1, sp);
      cek('keluar: status disewa, pindai tercatat, kontrak berjalan', a.status === 'disewa' && (await rincianKontrak(sp, k.id, false))!.status === 'berjalan' && Number((await baris<{ n: string }>(sp, sql`SELECT COUNT(*) AS n FROM pindai_alat WHERE alat_id = ${exc1}`))[0].n) === 1);
      await ditolak(sp, 'serah terima dua kali ditolak', 'sudah keluar', (x) => serahKeluar(x, k.id, keluar(), gudang));
      await ditolak(sp, 'kontrak berjalan tidak bisa dibatalkan', 'sudah keluar tidak bisa', (x) => batalkanKontrak(x, k.id, 'x', bos));
      await ditolak(sp, 'alat disewa tidak bisa dijual', 'sedang disewa', (x) => lepasAlat(x, { alatId: exc1, cara: 'dijual', jumlah: 1, hargaJual: 1e6, metode: 'tunai', tanggal: kini, izin: 'x' }, bos));
      // timesheet
      await ditolak(sp, 'hour meter akhir di bawah awal ditolak', 'tidak boleh lebih kecil dari awal', (x) => catatTimesheet(x, jam(k.unit[0], h(-2), 0, { hmAwal: 1010, hmAkhir: 1005 }), gudang));
      await ditolak(sp, 'timesheet sebelum alat keluar ditolak', 'Tanggal timesheet', (x) => catatTimesheet(x, jam(k.unit[0], h(-4), 5), gudang));
      await ditolak(sp, 'timesheet besok ditolak', 'Tanggal timesheet', (x) => catatTimesheet(x, jam(k.unit[0], h(1), 5), gudang));
      await catatTimesheet(sp, jam(k.unit[0], h(-3), 0, { hmAwal: 1000, hmAkhir: 1008, operator: 'Andi' }), gudang);
      await catatTimesheet(sp, jam(k.unit[0], h(-1), 0, { hmAwal: 1012, hmAkhir: 1020, operator: 'andi', jamHenti: 2, sebab: 'penyewa' }), gudang);
      await ditolak(sp, 'hour meter melompati hari berikutnya ditolak', 'melewati catatan', (x) => catatTimesheet(x, jam(k.unit[0], h(-2), 0, { hmAwal: 1008, hmAkhir: 1015 }), gudang));
      await ditolak(sp, 'berhenti tanpa sebab ditolak', 'Pilih sebab', (x) => catatTimesheet(x, jam(k.unit[0], h(-2), 4, { jamHenti: 2 }), gudang));
      await ditolak(sp, 'lebih dari 24 jam ditolak', '24 jam', (x) => catatTimesheet(x, jam(k.unit[0], h(-2), 20, { jamHenti: 5, sebab: 'hujan' }), gudang));
      const op = (await daftarOperator(sp)).find((x) => x.nama === 'Andi')!;
      cek('operator: penugasan dan jam kerja terlihat', op.tugas.length === 1 && (op.jamBulanIni === 16 || hari.slice(8) <= '03'), op);
      await serahKeluar(sp, k.id, serah(h(0), [isi(k.unit[1])]), gudang);
      const r = (await rincianKontrak(sp, k.id, true))!;
      cek('alat kedua bisa menyusul keluar', r.serah.length === 2 && r.unit.every((x) => x.status === 'keluar'), r.unit.map((x) => x.status));
    });

    // --- Titipan, ganti rugi, dan penutupan kontrak ---
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { deposit: 5e6, mulai: h(-9), selesai: h(0), unit: [u(mol1, { tarif: 100_000, perlengkapan: [{ nama: 'Selang', jumlah: 2 }, { nama: 'Mata bor', jumlah: 1, sku: 'SMN' }] })] });
      const d = await terimaTitipan(sp, k.id, { jenis: 'deposit', jumlah: 5e6, metode: 'transfer', tanggal: kini }, bos);
      cek('titipan bukan pendapatan', (await saldo(sp, '2-1600')) === -5e6 && (await saldo(sp, '4-1600')) === 0 && d.nomor.startsWith('DEP'));
      await serahKeluar(sp, k.id, serah(h(-9), [isi(k.unit[0])]), gudang);
      await ditolak(sp, 'titipan tidak dikembalikan selama alat di luar', 'belum kembali', (x) => kembalikanTitipan(x, k.id, { jenis: 'deposit', jumlah: 5e6, metode: 'transfer', tanggal: kini, izin: null }, bos));
      await serahMasuk(sp, k.id, serah(h(-8), [isi(k.unit[0], { perlengkapan: [{ nama: 'Selang', ada: 1 }] })]), gudang);
      cek('baru kembali: inspeksi, perlengkapan kurang tercatat, barang habis pakai tidak diperiksa', (await unit(mol1, sp)).status === 'inspeksi' && (await sp.select().from(serahUnit)).every((x) => x.perlengkapan.length === 1 && x.perlengkapan[0].nama === 'Selang') && (await sp.select().from(serahUnit)).some((x) => x.perlengkapan[0].ada === 1), await sp.select().from(serahUnit));
      const lain = await sewa(sp, { kontakId: pl2.id, unit: [u(mol1)] });
      await ditolak(sp, 'belum diperiksa tidak bisa keluar lagi', 'belum diperiksa', (x) => serahKeluar(x, lain.id, serah(h(0), [isi(lain.unit[0])]), gudang));
      await periksaSemua(sp, k.id, { jumlahHilang: 0, perluServis: true, temuan: [{ uraian: 'Baret', golongan: 'aus', biaya: 999, foto: [] }, { uraian: 'Roda patah', golongan: 'baru', biaya: 800_000, foto: [titik] }, { uraian: 'Selang 1', golongan: 'hilang', biaya: 200_000, foto: [] }] });
      const r = (await rincianKontrak(sp, k.id, true))!;
      cek('inspeksi: masuk servis, nomor BAR, aus wajar tidak ditagih', (await unit(mol1, sp)).status === 'servis' && Boolean(r.serah[1].unit[0].noBar) && r.uang!.rancangan!.total === 1_200_000 && r.langkah === 'tagihan', r.uang!.rancangan);
      const f = await terbitkanTagihan(sp, r.uang!.rancangan!.id, { tanggal: kini, izin: null }, bos);
      cek('ganti rugi: kerusakan 4-1700, kehilangan 4-9100', (await saldo(sp, '4-1700')) === -800_000 && (await saldo(sp, '4-9100')) === -200_000);
      await ditolak(sp, 'titipan belum boleh kembali sebelum lunas', 'belum lunas', (x) => kembalikanTitipan(x, k.id, { jenis: 'deposit', jumlah: 5e6, metode: 'transfer', tanggal: kini, izin: null }, bos));
      await pakaiTitipan(sp, k.id, { jenis: 'deposit', noFaktur: f.noFaktur, jumlah: 1_200_000 }, bos);
      cek('titipan dipakai 1.200.000 tanpa kas baru', (await saldoTitipan(sp, k.id)).deposit === 3_800_000 && (await tagihanTerbit(sp, f.noFaktur))!.sisa === 0 && Number((await baris<{ n: string }>(sp, sql`SELECT COUNT(*) AS n FROM keuangan WHERE referensi = ${f.noFaktur}`))[0].n) === 0);
      const [m] = await sp.select().from(piutangMutasi).where(and(eq(piutangMutasi.noFaktur, f.noFaktur), eq(piutangMutasi.jenis, 'bayar')));
      await terpisah(sp, async (x) => { await batalBayarPiutang(x, f.noFaktur, m.id, 'bos'); cek('batal pakai titipan memulihkan saldonya', (await saldoTitipan(x, k.id)).deposit === 5e6 && (await saldo(x, '2-1600')) === -5e6); });
      await ditolak(sp, 'kembali melebihi saldo ditolak', 'hanya', (x) => kembalikanTitipan(x, k.id, { jenis: 'deposit', jumlah: 4e6, metode: 'transfer', tanggal: kini, izin: null }, bos));
      await kembalikanTitipan(sp, k.id, { jenis: 'deposit', jumlah: 3_800_000, metode: 'transfer', tanggal: kini, izin: null }, bos);
      const akhir = (await rincianKontrak(sp, k.id, true))!;
      cek('kontrak selesai, titipan 0, saldo akun sama', akhir.status === 'selesai' && akhir.langkah === 'tidak-ada' && (await saldo(sp, '2-1600')) === 0 && (await saldo(sp, '1-1400')) === 0, { s: akhir.status, l: akhir.langkah });
      cek('audit piutang bersih sesudah titipan', (await auditPiutang(sp)).temuan.length === 0, await auditPiutang(sp));
      const [kembali] = akhir.uang!.titipan.filter((x) => x.arah === 'kembali');
      await batalkanTitipan(sp, k.id, kembali.id, 'salah', bos);
      cek('batal pengembalian membuka kontrak lagi', (await rincianKontrak(sp, k.id, true))!.status === 'berjalan' && (await saldo(sp, '2-1600')) === -3_800_000);
      cek('jurnal seimbang', await seimbang(sp));
    });
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { deposit: 1e6, unit: [u(mol1)] });
      const d = await terimaTitipan(sp, k.id, { jenis: 'deposit', jumlah: 1e6, metode: 'transfer', tanggal: kini }, bos);
      await batalkanKontrak(sp, k.id, 'proyek batal', sales);
      cek('batal sebelum keluar: langkah berikutnya kembalikan titipan', (await rincianKontrak(sp, k.id, true))!.langkah === 'kembalikan-titipan' && d.nomor.length > 5);
      await kembalikanTitipan(sp, k.id, { jenis: 'deposit', jumlah: 1e6, metode: 'transfer', tanggal: kini, izin: null }, bos);
      cek('titipan kembali penuh', (await saldo(sp, '2-1600')) === 0 && (await saldo(sp, '4-1600')) === 0);
      await ditolak(sp, 'kontrak batal tidak menerima uang', 'belum selesai', (x) => terimaTitipan(x, k.id, { jenis: 'deposit', jumlah: 1, metode: 'tunai', tanggal: kini }, bos));
    });

    // --- Kembali sebagian, hilang, dan denda telat ---
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { mulai: h(-9), selesai: h(-5), dendaPerHari: 50_000, unit: [u(scf, { jumlah: 200, tarif: 1000 })] });
      await serahKeluar(sp, k.id, serah(h(-9), [isi(k.unit[0], { jumlah: 200 })]), gudang);
      cek('alat jumlahan tetap tersedia statusnya', (await unit(scf, sp)).status === 'tersedia');
      await serahMasuk(sp, k.id, serah(h(-5), [isi(k.unit[0], { jumlah: 150 })]), gudang);
      let r = (await rincianKontrak(sp, k.id, true))!;
      cek('200 keluar, 150 kembali: 50 masih di penyewa dan terlambat', r.unit[0].sisa === 50 && r.unit[0].status === 'keluar' && r.terlambat, r.unit[0]);
      await ditolak(sp, 'kembali melebihi sisa ditolak', 'masih di penyewa 50', (x) => serahMasuk(x, k.id, serah(h(0), [isi(k.unit[0], { jumlah: 51 })]), gudang));
      await ditolak(sp, 'yang terlambat tetap dihitung terpakai hari ini', 'hanya tersisa 150', (x) => sewa(x, { kontakId: pl2.id, unit: [u(scf, { jumlah: 160, tarif: 1000 })] }));
      await serahMasuk(sp, k.id, serah(h(-2), [isi(k.unit[0], { jumlah: 45, hilang: 5 })]), gudang);
      const susut = (await unit(scf, sp)).perolehan;
      await periksaSemua(sp, k.id);
      const a = await unit(scf, sp);
      cek('hilang 5: kartu tinggal 195 dan nilainya dihapus', a.jumlah === 195 && a.perolehan === susut - Math.round((susut * 5) / 200), a);
      r = (await rincianKontrak(sp, k.id, true))!;
      const sewaRp = r.uang!.rancangan!.baris.find((b) => b.jenis === 'sewa')!.total;
      cek('nilai sewa per kelompok kembali', sewaRp === (150 * 5 + 50 * 8) * 1000, r.uang!.rancangan);
      cek('denda telat 3 hari', r.uang!.rancangan!.baris.find((b) => b.jenis === 'denda')?.total === 150_000, r.uang!.rancangan);
    });

    // --- Tagihan bulanan, batal, dan ganti unit ---
    await terpisah(tx, async (sp) => {
      const mulai = `${jatuhTempoKe(`${hari.slice(0, 7)}-01`, 1).slice(0, 7)}-01`;
      const awal = geserHari(mulai, -20), tutup = geserHari(mulai, -1);
      const k = await sewa(sp, { mulai: awal, selesai: h(10), unit: [u(mol1, { minimum: 500, mobilisasi: 300_000, demobilisasi: 300_000 })] });
      await serahKeluar(sp, k.id, serah(awal, [isi(k.unit[0])]), gudang);
      cek('tagihan bulanan disiapkan sekali', (await kejarTagihan(sp)) === 1 && (await kejarTagihan(sp)) === 0);
      const t = await isiTagihan(sp, k.id);
      cek('rancangan sampai akhir bulan lalu, tanpa minimum dan demobilisasi', t.sampai === tutup && t.total === 20 * 100_000 + 300_000 && !t.akhir, t);
      const tglTerbit = siang(hari);
      const f = await terbitkanTagihan(sp, t.id, { tanggal: tglTerbit, izin: null }, bos);
      const [fk] = await sp.select().from(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, f.noFaktur));
      cek('jatuh tempo 14 hari sejak terbit', fk.jatuhTempo?.toISOString().slice(0, 10) === h(14), fk.jatuhTempo);
      await ditolak(sp, 'terbit dua kali ditolak', 'sudah terbit', (x) => terbitkanTagihan(x, t.id, { tanggal: kini, izin: null }, bos));
      await ditolak(sp, 'kembali sebelum tanggal yang sudah ditagih ditolak', 'sudah terbit', (x) => serahMasuk(x, k.id, serah(geserHari(tutup, -3), [isi(k.unit[0])]), gudang));
      await ditolak(sp, 'timesheet pada masa yang sudah ditagih terkunci', 'terkunci', (x) => catatTimesheet(x, jam(k.unit[0], tutup, 0, { jamHenti: 8, sebab: 'rusak' }), gudang));
      await ditolak(sp, 'faktur sewa tidak bisa dibatalkan lewat penjualan', 'tagihan sewa', (x) => batalkanFakturPenjualan(x, f.noFaktur, 'bos', 'bos'));
      await ditolak(sp, 'batas piutang menolak tagihan', 'Batas piutang', async (x) => {
        await ubahKredit(x, pl.id, { status: 'normal', batas: 2_500_000, catatan: null }, bos);
        await simpanRancangan(x, k.id, { sampai: hari, tambahan: [{ jenis: 'lain', uraian: 'Antar BBM', jumlah: 500_000 }] }, bos);
        await terbitkanTagihan(x, (await rancangan(x, k.id)).id, { tanggal: kini, izin: null }, sales);
      });
      await simpanRancangan(sp, k.id, { sampai: hari, tambahan: [{ jenis: 'lain', uraian: 'Antar BBM', jumlah: 50_000 }] }, bos);
      const lanjut = await isiTagihan(sp, k.id);
      const n = Math.round((Date.parse(hari) - Date.parse(mulai)) / 86_400_000) + 1;
      cek('tagihan berikutnya hanya selisihnya', lanjut.total === n * 100_000 + 50_000, { lanjut, n });
      const f2 = await terbitkanTagihan(sp, lanjut.id, { tanggal: kini, izin: null }, bos);
      await ditolak(sp, 'hanya tagihan terbaru yang bisa dibatalkan', 'lebih baru', (x) => batalkanTagihan(x, f.noFaktur, 'salah', bos));
      await batalkanTagihan(sp, f2.noFaktur, 'salah', bos);
      cek('batal: kembali jadi rancangan dengan baris tambahannya, jurnal dibalik', (await isiTagihan(sp, k.id)).total === lanjut.total && (await saldo(sp, '1-1400')) === t.total && !(await tagihanTerbit(sp, f2.noFaktur)));
      // Ganti unit di tengah jalan: minimum dihitung untuk gabungan keduanya
      const jarak = mulai < h(-1) ? h(-1) : mulai;
      await gantiUnit(sp, { kontrakUnitId: k.unit[0], alatId: mol2, tanggal: jarak, alasan: 'mesin mati' }, bos);
      await ditolak(sp, 'ganti dua kali ditolak', 'sudah diganti', (x) => gantiUnit(x, { kontrakUnitId: k.unit[0], alatId: exc1, tanggal: jarak, alasan: 'x' }, bos));
      const baru = (await isiKontrak(sp, k.id)).find((x) => x.alatId === mol2)!;
      await serahKeluar(sp, k.id, serah(hari, [isi(baru.id)]), gudang);
      await serahMasuk(sp, k.id, serah(hari, [isi(k.unit[0]), isi(baru.id)]), gudang);
      await periksaSemua(sp, k.id);
      const akhir = await isiTagihan(sp, k.id);
      const seluruh = akhir.baris.filter((b) => b.jenis === 'sewa' || b.jenis === 'minimum').reduce((s, b) => s + b.total, 0) + 20 * 100_000;
      cek('ganti unit: minimum 500 hari dihitung sekali, demobilisasi sekali', akhir.akhir && seluruh === 500 * 100_000 && akhir.baris.filter((b) => b.jenis === 'demobilisasi').length === 1 && !akhir.baris.some((b) => b.jenis === 'mobilisasi'), akhir);
      const f3 = await terbitkanTagihan(sp, akhir.id, { tanggal: kini, izin: null }, bos);
      const rekap = (await rekapTagihan(sp, pl.id))!;
      cek('rekap pelanggan sama dengan saldo piutang', rekap.faktur.reduce((s, x) => s + x.sisa, 0) === (await saldo(sp, '1-1400')) && rekap.faktur.length === 2 && f3.noFaktur.startsWith('SWA'), rekap);
      cek('jurnal seimbang', await seimbang(sp));
    });

    // --- Lapor selesai, pindah lokasi, alat rusak, bayar di muka, dan penawaran gabungan ---
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { mulai: h(-9), selesai: h(0), hentiTagih: 'lapor', unit: [u(mol1), u(mol2, { satuan: 'paket', tarif: 750_000 })], material: [{ sku: 'SMN', qty: 10, satuan: 'sak', isi: null, harga: 70_000 }] });
      let r = (await rincianKontrak(sp, k.id, true))!;
      cek('baris material menjadi pesanan', Boolean(r.uang!.pesanan?.noPesanan), r.uang!.pesanan);
      await terimaTitipan(sp, k.id, { jenis: 'dimuka', jumlah: 500_000, metode: 'transfer', tanggal: kini }, bos);
      await serahKeluar(sp, k.id, serah(h(-9), [isi(k.unit[0]), isi(k.unit[1])]), gudang);
      await ditolak(sp, 'pindah lokasi hanya pimpinan', 'hanya disetujui', (x) => pindahLokasi(x, k.id, { proyekId: pr.id, alamat: '' }, sales));
      await pindahLokasi(sp, k.id, { proyekId: pr.id, alamat: '' }, bos);
      await catatTimesheet(sp, jam(k.unit[0], h(-8), 0, { jamHenti: 8, sebab: 'rusak' }), gudang);
      await laporSelesai(sp, k.id, h(-4), sales);
      await serahMasuk(sp, k.id, serah(h(0), [isi(k.unit[0]), isi(k.unit[1])]), gudang);
      await periksaSemua(sp, k.id);
      r = (await rincianKontrak(sp, k.id, true))!;
      cek('tagihan berhenti saat lapor, hari rusak tidak ditagih, paket sekali', r.uang!.rancangan!.total === 5 * 100_000 + 750_000 && r.proyek === 'Ruko A' && r.adendum[0].jenis === 'pindah', r.uang!.rancangan);
      const f = await terbitkanTagihan(sp, r.uang!.rancangan!.id, { tanggal: kini, izin: null }, bos);
      cek('bayar di muka otomatis mengurangi tagihan', (await tagihanTerbit(sp, f.noFaktur))!.sisa === 750_000 && (await saldo(sp, '2-1650')) === 0);
      cek('kontrak selesai walau tagihannya belum lunas', (await rincianKontrak(sp, k.id, true))!.status === 'selesai');
      await ditolak(sp, 'tagihan berisi pembayaran tidak bisa dibatalkan', 'sudah dibayar', (x) => batalkanTagihan(x, f.noFaktur, 'salah', bos));
    });
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { unit: [u(mol1)] });
      await serahKeluar(sp, k.id, serah(hari, [isi(k.unit[0])]), gudang);
      await serahMasuk(sp, k.id, serah(hari, [isi(k.unit[0])]), gudang);
      const r = (await rincianKontrak(sp, k.id, true))!;
      cek('keluar dan kembali hari yang sama: satu hari, sisa tanggal bebas', r.unit[0].selesai === hari && r.langkah === 'inspeksi', r.unit[0]);
      await periksaSemua(sp, k.id);
      cek('ditagih satu hari', (await isiTagihan(sp, k.id)).total === 100_000);
    });

    // --- Operator ditentukan atau diganti setelah disetujui, dan daftar kerja per hak ---
    await terpisah(tx, async (sp) => {
      const orang = async (nama: string, lisensiSampai: string | null) => (await simpanOperator(sp, null, { nama, telepon: '', lisensi: '', lisensiSampai, aktif: true }, bos)).id;
      const andi = await orang('Andi', h(90)), budi = await orang('Budi', null);
      await sp.execute(sql`UPDATE jenis_alat SET wajib_lisensi = true WHERE id = ${EXC.id}`);
      const k = await sewa(sp, { deposit: 1e6, unit: [u(exc1, { satuan: 'jam', denganOperator: true }), u(mol1)] });
      const k2 = await sewa(sp, { kontakId: pl2.id, unit: [u(exc2, { satuan: 'jam', denganOperator: true, operatorId: andi })] });
      const tugas = (x: Tx, unitId: string, operatorId: string | null, izin: string | null = null) => tugaskanOperator(x, { kontrakUnitId: unitId, operatorId, izin }, izin ? bos : sales);
      await ditolak(sp, 'operator yang bertugas di kontrak lain ditolak', 'sudah bertugas', (x) => tugas(x, k.unit[0], andi));
      await ditolak(sp, 'alat tanpa operator ditolak', 'tanpa operator', (x) => tugas(x, k.unit[1], budi));
      await tugas(sp, k2.unit[0], null);
      await tugas(sp, k.unit[0], andi);
      cek('operator ditetapkan setelah disetujui tanpa adendum', (await rincianKontrak(sp, k.id, true))!.unit.some((x) => x.operator === 'Andi') && (await rincianKontrak(sp, k.id, true))!.adendum.length === 0);
      const semua = { tarif: true, lapangan: true, uang: true, pimpinan: true, ganti: true, operator: true, kirim: true, servis: false }, tidak = { tarif: false, lapangan: false, uang: false, pimpinan: false, ganti: false, operator: false, kirim: false, servis: false };
      const judul = async (hak: typeof semua) => (await pekerjaanSewa(sp, hak)).map((x) => x.judul);
      cek('titipan yang belum diterima muncul di Finance', (await judul({ ...tidak, uang: true })).join() === 'Terima uang titipan', await judul({ ...tidak, uang: true }));
      await terimaTitipan(sp, k.id, { jenis: 'deposit', jumlah: 1e6, metode: 'transfer', tanggal: kini }, bos);
      await ditolak(sp, 'titipan melebihi kesepakatan ditolak', 'sewa di muka', (x) => terimaTitipan(x, k.id, { jenis: 'deposit', jumlah: 1, metode: 'transfer', tanggal: kini }, bos));
      cek('titipan diterima: tidak muncul lagi', (await judul({ ...tidak, uang: true })).length === 0);
      cek('gudang melihat alat yang harus diserahkan, tanpa hak tidak melihat apa pun', (await judul({ ...tidak, lapangan: true })).filter((x) => x === 'Serahkan alat ke penyewa').length === 3 && (await judul(tidak)).length === 0, await judul({ ...tidak, lapangan: true }));
      await serahKeluar(sp, k.id, serah(hari, [isi(k.unit[0], { hourMeter: 1000 }), isi(k.unit[1])], { izin: 'Surat K3 menyusul' }), bos);
      await ditolak(sp, 'operator tanpa lisensi untuk alat yang sudah keluar perlu izin', 'Lisensi Budi', (x) => tugas(x, k.unit[0], budi));
      await tugas(sp, k.unit[0], budi, 'SIO menyusul');
      cek('timesheet alat per jam diminta, lalu hilang setelah diisi', (await judul({ ...tidak, lapangan: true })).includes('Isi timesheet hari ini'));
      await catatTimesheet(sp, jam(k.unit[0], hari, 8), gudang);
      cek('timesheet terisi', !(await judul({ ...tidak, lapangan: true })).includes('Isi timesheet hari ini'));
      await serahMasuk(sp, k.id, serah(hari, [isi(k.unit[1])]), gudang);
      await ditolak(sp, 'alat yang sudah kembali tidak bisa diberi operator', 'tanpa operator', (x) => tugas(x, k.unit[1], budi));
      cek('alat kembali menunggu diperiksa', (await judul(semua)).includes('Periksa alat kembali'));
    });

    // --- Temuan tinjauan kode ---
    const total = async (sp: Tx, id: string, jenis: string) => (await isiTagihan(sp, id)).baris.filter((b) => b.jenis === jenis).reduce((s, b) => s + b.total, 0);
    /** Alat pertama diganti mol2 pada tanggal ganti, penggantinya diantar hari itu juga, keduanya kembali pada h(0). */
    const tukar = async (sp: Tx, p: Partial<UnitInput>) => {
      const k = await sewa(sp, { mulai: h(-9), selesai: h(0), unit: [u(mol1, p)] });
      await serahKeluar(sp, k.id, serah(h(-9), [isi(k.unit[0])]), gudang);
      await gantiUnit(sp, { kontrakUnitId: k.unit[0], alatId: mol2, tanggal: h(-5), alasan: 'rusak' }, bos);
      const baru = (await isiKontrak(sp, k.id)).find((x) => x.alatId === mol2)!.id;
      return { ...k, baru };
    };
    await terpisah(tx, async (sp) => {
      const k = await tukar(sp, {});
      await serahKeluar(sp, k.id, serah(h(-5), [isi(k.baru)]), gudang);
      await serahMasuk(sp, k.id, serah(h(0), [isi(k.unit[0]), isi(k.baru)]), gudang);
      await periksaSemua(sp, k.id);
      cek('hari penggantian tidak dihitung dua kali: 10 hari', (await total(sp, k.id, 'sewa')) === 1_000_000, await isiTagihan(sp, k.id));
    });
    await terpisah(tx, async (sp) => {
      const k = await tukar(sp, { satuan: 'paket', tarif: 10e6 });
      await serahKeluar(sp, k.id, serah(h(-5), [isi(k.baru)]), gudang);
      await serahMasuk(sp, k.id, serah(h(0), [isi(k.unit[0]), isi(k.baru)]), gudang);
      await periksaSemua(sp, k.id);
      cek('tarif paket ditagih sekali walau alatnya diganti', (await total(sp, k.id, 'sewa')) === 10e6, await isiTagihan(sp, k.id));
    });
    await terpisah(tx, async (sp) => {
      const k = await tukar(sp, { minimum: 20 });
      await perpanjang(sp, k.id, h(5), sales);
      const rows = await isiKontrak(sp, k.id);
      cek('perpanjang tidak menahan alat yang sudah diganti', rows.find((x) => x.id === k.unit[0])!.selesai === h(0) && rows.find((x) => x.id === k.baru)!.selesai === h(5), rows);
      await serahMasuk(sp, k.id, serah(h(0), [isi(k.unit[0])]), gudang);
      await periksaSemua(sp, k.id);
      cek('pengganti belum diantar: kontrak menunggu', !(await rancangan(sp, k.id)));
      await ditolak(sp, 'alat yang sudah keluar tidak bisa dibatalkan', 'belum keluar', (x) => batalkanAlat(x, k.id, { kontrakUnitId: k.unit[0], alasan: 'x' }, sales));
      await batalkanAlat(sp, k.id, { kontrakUnitId: k.baru, alasan: 'penyewa tidak perlu pengganti' }, sales);
      cek('pengganti dibatalkan: tagihan akhir terbit dengan minimumnya', (await rancangan(sp, k.id)).akhir && (await total(sp, k.id, 'sewa')) + (await total(sp, k.id, 'minimum')) === 20 * 100_000, await isiTagihan(sp, k.id));
    });
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { unit: [u(mol1), u(mol2)] });
      await batalkanAlat(sp, k.id, { kontrakUnitId: k.unit[1], alasan: 'cukup satu' }, sales);
      await ditolak(sp, 'alat terakhir dibatalkan lewat kontrak', 'Batalkan kontraknya', (x) => batalkanAlat(x, k.id, { kontrakUnitId: k.unit[0], alasan: 'x' }, sales));
      await sewa(sp, { kontakId: pl2.id, unit: [u(mol2)] });
      cek('alat yang dibatalkan bisa disewa orang lain', true);
    });
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { mulai: h(-9), selesai: h(-5), dendaPerHari: 50_000, unit: [u(mol1)] });
      await serahKeluar(sp, k.id, serah(h(-2), [isi(k.unit[0])]), gudang);
      await serahMasuk(sp, k.id, serah(h(-2), [isi(k.unit[0])]), gudang);
      await periksaSemua(sp, k.id);
      cek('terlambat diantar bukan denda penyewa', (await total(sp, k.id, 'denda')) === 0, await isiTagihan(sp, k.id));
    });
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { mulai: h(-9), selesai: h(-5), dendaPerHari: 50_000, unit: [u(mol1)] });
      await serahKeluar(sp, k.id, serah(h(-9), [isi(k.unit[0])]), gudang);
      await simpanRancangan(sp, k.id, { sampai: hari, tambahan: [] }, bos);
      const f = await terbitkanTagihan(sp, (await rancangan(sp, k.id)).id, { tanggal: kini, izin: null }, bos);
      await ditolak(sp, 'perpanjang setelah denda ditagih ditolak', 'Denda terlambat sudah ditagih', (x) => perpanjang(x, k.id, h(5), sales));
      await batalkanTagihan(sp, f.noFaktur, 'diperpanjang', bos);
      await perpanjang(sp, k.id, h(5), sales);
      cek('setelah diperpanjang tidak ada denda', (await total(sp, k.id, 'denda')) === 0);
    });
    await terpisah(tx, async (sp) => {
      await tambahDokumen(sp, { alatId: exc1, jenis: 'Surat K3', nomor: '1', berlakuSampai: h(30) }, bos);
      const k = await sewa(sp, { mulai: h(-4), selesai: h(0), unit: [u(exc1, { satuan: 'jam', tarif: 500_000 })] });
      await serahKeluar(sp, k.id, serah(h(-4), [isi(k.unit[0], { hourMeter: 1000 })]), gudang);
      await serahMasuk(sp, k.id, serah(h(0), [isi(k.unit[0], { hourMeter: 1040.5 })]), gudang);
      await periksaSemua(sp, k.id);
      const r = (await rincianKontrak(sp, k.id, true))!;
      cek('meter jalan 40 jam tanpa timesheet: kontrak tidak menutup diri', r.status === 'berjalan' && r.langkah === 'timesheet', { s: r.status, l: r.langkah });
      for (let n = 0; n < 2; n++) await catatTimesheet(sp, jam(k.unit[0], h(-4 + n), 0, { hmAwal: 1000 + n * 10, hmAkhir: 1010 + n * 10 }), gudang);
      const t = await isiTagihan(sp, k.id);
      await ditolak(sp, 'tagihan akhir dengan jam yang kurang ditolak', 'EXC-001 20,5 jam', (x) => terbitkanTagihan(x, t.id, { tanggal: kini, izin: null }, sales));
      for (let n = 2; n < 4; n++) await catatTimesheet(sp, jam(k.unit[0], h(-4 + n), 0, { hmAwal: 1000 + n * 10, hmAkhir: 1010 + n * 10 }), gudang);
      cek('timesheet susulan masuk tagihan akhir', (await total(sp, k.id, 'sewa')) === 40 * 500_000 && (await rincianKontrak(sp, k.id, true))!.langkah === 'tagihan');
      await terbitkanTagihan(sp, t.id, { tanggal: kini, izin: null }, sales);
      cek('selisih di bawah satu jam tidak menahan penutupan', (await rincianKontrak(sp, k.id, true))!.status === 'selesai');
    });
    await terpisah(tx, async (sp) => {
      await ditolak(sp, 'per jam untuk alat jumlahan ditolak', 'per unit', (x) => simpanPenawaran(x, null, tawar({ unit: [u(scf, { jumlah: 5, satuan: 'jam' })] }), sales));
      await sp.execute(sql`UPDATE jenis_alat SET tarif = 500000, tarif_satuan = 'jam' WHERE id = ${EXC.id}`);
      const k = await simpanPenawaran(sp, null, tawar({ unit: [u(exc1, { tarif: 1, satuan: 'hari' })] }), sales);
      await ditolak(sp, 'satuan beda dari daftar perlu pimpinan', 'tidak sesuai daftar', (x) => setujuiKontrak(x, k.id, { izin: null, cabang: 'Pusat' }, sales));
      await setujuiKontrak(sp, k.id, { izin: null, cabang: 'Pusat' }, bos);
    });
    await terpisah(tx, async (sp) => { // bermakna bila dijalankan dengan TZ=UTC seperti di Vercel
      const k = await sewa(sp, { mulai: h(-4), selesai: h(0), unit: [u(mol1)] });
      await serahKeluar(sp, k.id, serah(h(-4), [isi(k.unit[0])]), gudang);
      await simpanRancangan(sp, k.id, { sampai: h(-1), tambahan: [] }, bos);
      const f = await terbitkanTagihan(sp, (await rancangan(sp, k.id)).id, { tanggal: siang(h(-1)), izin: null }, bos);
      const dini = new Date(`${h(-1)}T00:30:00+07:00`);
      const b = await bayarPiutang(sp, f.noFaktur, { jumlah: 100_000, metode: 'transfer', tanggal: dini, username: 'bos', jatuhTempoBaru: null, catatan: '' }, 'bos');
      cek('bayar pukul 00.30 WIB pada hari faktur diterima', Boolean(b.mutasi.id));
    });
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { mulai: h(-9), selesai: h(5), unit: [u(scf, { jumlah: 200, tarif: 1000 })] });
      await serahKeluar(sp, k.id, serah(h(-9), [isi(k.unit[0], { jumlah: 200 })]), gudang);
      await serahMasuk(sp, k.id, serah(h(-5), [isi(k.unit[0], { jumlah: 150 })]), gudang);
      await periksaSemua(sp, k.id);
      const lepas = (x: Tx, jumlah: number) => lepasAlat(x, { alatId: scf, cara: 'rusak', jumlah, hargaJual: 0, metode: 'tunai', tanggal: kini, izin: null }, bos);
      await ditolak(sp, 'yang masih di penyewa tidak bisa dilepas', 'paling banyak 150', (x) => lepas(x, 151));
      await lepas(sp, 150);
      cek('150 yang sudah kembali bisa dilepas', (await unit(scf, sp)).jumlah === 50);
    });
    await terpisah(tx, async (sp) => {
      const andi = (await simpanOperator(sp, null, { nama: 'Andi Dua', telepon: '', lisensi: '', lisensiSampai: null, aktif: true }, bos)).id;
      const a = await sewa(sp, { mulai: h(2), selesai: h(4), unit: [u(mol1, { denganOperator: true, operatorId: andi })] });
      await sewa(sp, { kontakId: pl2.id, mulai: h(0), selesai: h(1), unit: [u(mol2, { denganOperator: true, operatorId: andi })] });
      await ditolak(sp, 'diantar lebih awal saat operatornya bertugas: sebabnya disebut', 'Andi Dua sudah bertugas', (x) => serahKeluar(x, a.id, serah(hari, [isi(a.unit[0])]), gudang));
    });
    await terpisah(tx, async (sp) => {
      const k = await sewa(sp, { mulai: h(-4), selesai: h(0), unit: [u(mol1)] });
      await ubahKredit(sp, pl.id, { status: 'normal', batas: 400_000, catatan: null }, bos);
      await terimaTitipan(sp, k.id, { jenis: 'dimuka', jumlah: 500_000, metode: 'transfer', tanggal: kini }, bos);
      const lebih = await terimaTitipan(sp, k.id, { jenis: 'dimuka', jumlah: 70_000, metode: 'transfer', tanggal: kini }, bos);
      await serahKeluar(sp, k.id, serah(h(-4), [isi(k.unit[0])]), gudang);
      await serahMasuk(sp, k.id, serah(h(0), [isi(k.unit[0])]), gudang);
      await periksaSemua(sp, k.id);
      await terbitkanTagihan(sp, (await rancangan(sp, k.id)).id, { tanggal: kini, izin: null }, sales);
      cek('tagihan yang lunas dari uang muka tidak kena batas piutang', (await saldo(sp, '1-1400')) === 0 && (await saldoTitipan(sp, k.id)).dimuka === 70_000);
      const salah = (await rincianKontrak(sp, k.id, true))!.uang!.titipan.find((x) => x.nomor === lebih.nomor)!;
      await batalkanTitipan(sp, k.id, salah.id, 'salah catat', bos);
      cek('membatalkan uang muka yang salah menutup kontrak', (await rincianKontrak(sp, k.id, true))!.status === 'selesai' && (await saldo(sp, '2-1650')) === 0);
      cek('jurnal seimbang', await seimbang(sp));
    });

    // --- Jadwal kirim ---
    const j = (truk: string, a: string, b: string) => ({ jenis: 'kirim', mulai: new Date(`${hari}T${a}:00+07:00`), selesai: new Date(`${hari}T${b}:00+07:00`), kontrakId: null, tujuan: 'Ruko A', muatan: 'Molen', truk, sopir: 'Joko' });
    await buatJadwal(tx, j('b 1234 xx', '09:00', '11:00'), gudang);
    await ditolak(tx, 'truk bentrok ditolak', 'sudah dijadwalkan', (x) => buatJadwal(x, j('B  1234 XX', '10:00', '12:00'), gudang));
    await buatJadwal(tx, j('B 1234 XX', '11:00', '12:00'), gudang);
    const papan = await papanKirim(tx, hari);
    cek('expedisi hanya melihat perjalanan', (await pekerjaanSewa(tx, { tarif: false, lapangan: false, uang: false, pimpinan: false, ganti: false, operator: false, kirim: true, servis: false })).every((x) => x.judul === 'Kirim' && x.href === '/jadwal-kirim'));
    cek('papan harian: dua perjalanan, truk tanpa ganda', papan.jadwal.length === 2 && papan.truk.length === 1 && (await papanKirim(tx, h(1))).jadwal.length === 0, papan.truk);
    await ditolak(tx, 'selesai tanpa foto ditolak', 'Foto bukti', (x) => tutupJadwal(x, papan.jadwal[0].id, { batal: false, penerima: 'Budi', foto: [] }, gudang));
    await tutupJadwal(tx, papan.jadwal[0].id, { batal: false, penerima: 'Budi', foto: [titik] }, gudang);
    await ditolak(tx, 'jadwal selesai tidak bisa dibatalkan', 'sudah selesai', (x) => tutupJadwal(x, papan.jadwal[0].id, { batal: true, penerima: '', foto: [] }, gudang));
    cek('bukti terima tersimpan', (await papanKirim(tx, hari)).jadwal[0].foto.length === 1);
    const buku = await periksaBuku(tx, 'SEWA');
    cek('buku cocok dengan rinciannya', cekBersih(buku), buku.filter((x) => x.selisih));
  });
  selesai();
}
void utama();

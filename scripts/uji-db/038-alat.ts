// Pembelian, angsuran, penyusutan, pelepasan alat. Pakai: DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/038-alat.ts
import { cekBersih, periksaBuku } from '../../src/shared/lib/kunci-buku';
import { asc, eq, sql } from 'drizzle-orm';
import { alat, angsuranAlat, pembelianAlat, pembelianAlatBaris, pengaturanPerusahaan, pinjamanAlat, rencanaBeli } from '@/shared/lib/db/schema';
import { ajukanPembelian, batalkanPembelian, bukukanPembelian, lepasAlat, siapPakai, terimaAlat, tolakPembelian, type AjuanBeli, type TerimaAlat } from '@/shared/lib/alat';
import { tambahDokumen } from '@/shared/lib/surat-alat';
import { batalBayarAngsuran, bayarAngsuran, daftarPinjaman, lunasiPinjaman, ubahJadwal } from '@/shared/lib/angsuran-alat';
import { rincianUnit } from '@/shared/lib/alat-lihat';
import { bulanWib, jatuhTempoKe, tanggalWib } from '@/shared/lib/alat-hitung';
import { arusKas, labaRugi, neraca } from '@/shared/lib/laporan-keuangan';
import { kejarPenyusutan } from '@/shared/lib/penyusutan-alat';
import { baris, cek, ditolak, jalankan, selesai, type Tx } from './alat';

const user = { nama: 'Uji', username: 'uji' };
const kini = new Date();
const hari = tanggalWib(kini);
/** Tanggal 1 pada bulan ke-n sesudah bulan ini, siang WIB. */
const bulanDepan = (n: number) => new Date(`${jatuhTempoKe(`${bulanWib(kini)}-01`, n + 1)}T12:00:00+07:00`);

async function saldo(tx: Tx, akun: string) {
  const [r] = await baris<{ n: number }>(tx, sql`SELECT COALESCE(SUM(b.debit - b.kredit), 0)::float8 AS n FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id WHERE j.entitas = 'SEWA' AND b.akun_kode = ${akun}`);
  return r.n;
}
const jenis = async (tx: Tx, awalan: string) => (await baris<{ id: number }>(tx, sql`SELECT id FROM jenis_alat WHERE awalan = ${awalan}`))[0].id;
const laba = async (tx: Tx) => (await labaRugi('SEWA', '2020-01-01', '2035-12-31', tx)).labaBersih;

const PINJAM = { pemberi: 'Bank Uji', noKontrak: null, bungaPersen: 12, lamaBulan: 36, angsuranPertama: jatuhTempoKe(hari, 2), biayaAdmin: 0, jaminan: null };
const ajuan = (jenisId: number, harga: number, p: Partial<AjuanBeli> = {}): AjuanBeli => ({
  rencanaId: null, penjual: 'Toko Alat', tanggal: kini, ongkos: 0, biayaLain: 0, ppn: 0, dibayar: harga, metode: 'transfer', sumberDana: 'sendiri',
  baris: [{ jenisId, merek: 'Merek', tipe: 'T1', harga, jumlah: 1 }], pinjaman: null, ...p,
});
async function beli(tx: Tx, p: AjuanBeli) {
  const b = await ajukanPembelian(tx, p, user);
  await bukukanPembelian(tx, b.id, user);
  const rows = await tx.select().from(pembelianAlatBaris).where(eq(pembelianAlatBaris.pembelianId, b.id)).orderBy(asc(pembelianAlatBaris.urut));
  return { ...b, baris: rows };
}
const TERIMA: Omit<TerimaAlat, 'barisId'> = { urutan: 1, noSeri: 'S1', noMesin: null, tahun: 2020, kondisi: 'bekas', hourMeter: 100, kilometer: null, nilaiSisa: 0, umurBulan: 96 };
const unit = async (tx: Tx, id: string) => (await tx.select().from(alat).where(eq(alat.id, id)))[0];
/** Jalankan skenario lalu kembalikan semuanya. */
async function terpisah(tx: Tx, kerja: (sp: Tx) => Promise<void>) {
  const batal = new Error('kembali');
  await tx.transaction(async (sp) => { await kerja(sp as unknown as Tx); throw batal; }).catch((e) => { if (e !== batal) throw e; });
}

async function utama() {
  await jalankan(['036_mode_sewa.sql', '037_gudang_rak.sql', '038_alat.sql', '039_pindai_proyek.sql', '040_material.sql', '041_sewa.sql', '042_servis.sql', '043_kunci_buku.sql'], async (tx) => {
    await tx.insert(pengaturanPerusahaan).values({ id: 1 }).onConflictDoNothing();
    const EXC = await jenis(tx, 'EXC'), SCF = await jenis(tx, 'SCF');

    await terpisah(tx, async (sp) => {
      await beli(sp, ajuan(EXC, 920e6));
      cek('lunas: alat naik, bank turun, laba tetap', (await saldo(sp, '1-2150')) === 920e6 && (await saldo(sp, '1-1200')) === -920e6 && (await laba(sp)) === 0);
      cek('lunas: tanpa pinjaman', (await sp.select().from(pinjamanAlat)).length === 0);
    });
    await terpisah(tx, async (sp) => {
      await beli(sp, ajuan(EXC, 920e6, { dibayar: 200e6, sumberDana: 'leasing', pinjaman: PINJAM }));
      cek('leasing memakai 2-2200', (await saldo(sp, '2-2200')) === -720e6 && (await saldo(sp, '2-2100')) === 0);
    });
    await terpisah(tx, async (sp) => {
      await beli(sp, ajuan(EXC, 100e6, { sumberDana: 'modal' }));
      cek('modal pemilik: modal naik, bank tetap', (await saldo(sp, '3-1000')) === -100e6 && (await saldo(sp, '1-1200')) === 0);
    });
    for (const on of [false, true]) {
      await terpisah(tx, async (sp) => {
        await sp.update(pengaturanPerusahaan).set({ sewaPpn: on });
        const b = await beli(sp, ajuan(EXC, 100e6, { ppn: 11e6, dibayar: 111e6 }));
        cek(`PPN ${on ? 'ON: pajak masukan' : 'OFF: ikut harga alat'}`, (await saldo(sp, '1-1600')) === (on ? 11e6 : 0) && b.baris[0].perolehan === (on ? 100e6 : 111e6), b.baris);
      });
    }
    await terpisah(tx, async (sp) => {
      const b = await beli(sp, ajuan(EXC, 0, { ongkos: 4e6, dibayar: 404e6, baris: [{ jenisId: EXC, merek: '', tipe: '', harga: 100e6, jumlah: 1 }, { jenisId: EXC, merek: '', tipe: '', harga: 300e6, jumlah: 1 }] }));
      cek('ongkos dibagi menurut harga', b.baris[0].perolehan === 101e6 && b.baris[1].perolehan === 303e6, b.baris);
    });

    await ditolak(tx, 'kurang bayar tanpa pinjaman ditolak', 'Masih kurang', (sp) => ajukanPembelian(sp, ajuan(EXC, 100e6, { dibayar: 50e6 }), user));
    await ditolak(tx, 'lunas dengan pinjaman ditolak', 'sudah lunas', (sp) => ajukanPembelian(sp, ajuan(EXC, 100e6, { sumberDana: 'bank', pinjaman: PINJAM }), user));
    await ditolak(tx, 'bayar lebih ditolak', 'melebihi total', (sp) => ajukanPembelian(sp, ajuan(EXC, 100e6, { dibayar: 101e6 }), user));
    await ditolak(tx, 'tanggal masa depan ditolak', 'masa depan', (sp) => ajukanPembelian(sp, ajuan(EXC, 100e6, { tanggal: bulanDepan(2) }), user));
    await ditolak(tx, 'harga pecahan ditolak', 'rupiah bulat', (sp) => ajukanPembelian(sp, ajuan(EXC, 100.5), user));

    // Rencana, tolak, ajukan lagi, batal
    const [r] = await tx.insert(rencanaBeli).values({ jenisId: EXC }).returning();
    const t = await ajukanPembelian(tx, ajuan(EXC, 100e6, { rencanaId: r.id }), user);
    await ditolak(tx, 'rencana yang sama tidak bisa diajukan dua kali', 'sudah diajukan', (sp) => ajukanPembelian(sp, ajuan(EXC, 100e6, { rencanaId: r.id }), user));
    await tolakPembelian(tx, t.id, 'mahal', user);
    cek('ditolak: tidak ada jurnal', (await saldo(tx, '1-2150')) === 0);
    const u = await beli(tx, ajuan(EXC, 100e6, { rencanaId: r.id }));
    await ditolak(tx, 'dibukukan dua kali ditolak', 'sudah dibukukan', (sp) => bukukanPembelian(sp, u.id, user));
    await batalkanPembelian(tx, u.id, 'salah isi', user);
    const [r2] = await tx.select().from(rencanaBeli).where(eq(rencanaBeli.id, r.id));
    cek('pembelian batal: saldo kembali nol, rencana terbuka lagi', (await saldo(tx, '1-2150')) === 0 && (await saldo(tx, '1-1200')) === 0 && r2.status === 'rencana', r2);

    // Skenario utama: contoh PRD dengan hutang bank
    const [m] = await tx.insert(rencanaBeli).values({ jenisId: EXC }).returning();
    const h = await beli(tx, ajuan(EXC, 920e6, { tanggal: bulanDepan(-4), rencanaId: m.id, dibayar: 200e6, sumberDana: 'bank', pinjaman: { ...PINJAM, biayaAdmin: 5e6 } }));
    const [pj] = await tx.select().from(pinjamanAlat).where(eq(pinjamanAlat.pembelianId, h.id));
    const jadwal = await tx.select().from(angsuranAlat).where(eq(angsuranAlat.pinjamanId, pj.id)).orderBy(asc(angsuranAlat.ke));
    cek('bank: hutang 720 juta dan 36 angsuran', (await saldo(tx, '2-2100')) === -720e6 && jadwal.length === 36 && jadwal.reduce((s, a) => s + a.pokok, 0) === 720e6);
    cek('biaya administrasi masuk beban, bukan harga alat', (await saldo(tx, '6-2200')) === 5e6 && h.baris[0].perolehan === 920e6);

    await ditolak(tx, 'urutan melebihi jumlah ditolak', 'hanya berisi 1', (sp) => terimaAlat(sp, { ...TERIMA, barisId: h.baris[0].id, urutan: 2 }, user));
    await ditolak(tx, 'nilai sisa melebihi harga ditolak', 'melebihi harga beli', (sp) => terimaAlat(sp, { ...TERIMA, barisId: h.baris[0].id, nilaiSisa: 921e6 }, user));
    const e1 = await terimaAlat(tx, { ...TERIMA, barisId: h.baris[0].id, nilaiSisa: 320e6 }, user);
    cek('kode unit EXC-001', e1.kode === 'EXC-001', e1);
    await ditolak(tx, 'unit yang sama diterima dua kali ditolak', 'sudah diterima', (sp) => terimaAlat(sp, { ...TERIMA, barisId: h.baris[0].id }, user));
    await ditolak(tx, 'pembelian dengan unit tidak bisa dibatalkan', 'sudah diterima', (sp) => batalkanPembelian(sp, h.id, 'x', user));
    cek('belum siap pakai: tidak disusutkan', (await kejarPenyusutan(tx, bulanDepan(4))) === 0);

    await ditolak(tx, 'angsuran lompat ditolak', 'ke-1 lebih dulu', (sp) => bayarAngsuran(sp, { pinjamanId: pj.id, ke: 2, denda: 0, metode: 'transfer', tanggal: kini }, user));
    const bank = await saldo(tx, '1-1200');
    const b1 = await bayarAngsuran(tx, { pinjamanId: pj.id, ke: 1, denda: 0, metode: 'transfer', tanggal: kini }, user);
    cek('angsuran pertama: pokok, bunga, bank', (await saldo(tx, '2-2100')) === -(720e6 - 16_714_303) && (await saldo(tx, '6-2300')) === 7_200_000 && bank - (await saldo(tx, '1-1200')) === 23_914_303 && b1.sisaPokok === 703_285_697, b1);
    const kartu = await rincianUnit(tx, 'EXC-001', true);
    cek('kartu unit menampilkan sisa hutang yang benar', !!kartu && 'pinjaman' in kartu && kartu.pinjaman?.sisaPokok === 703_285_697, kartu);
    await ditolak(tx, 'angsuran yang sama dua kali ditolak', 'sudah dibayar', (sp) => bayarAngsuran(sp, { pinjamanId: pj.id, ke: 1, denda: 0, metode: 'transfer', tanggal: kini }, user));
    await terpisah(tx, async (sp) => {
      await batalBayarAngsuran(sp, { pinjamanId: pj.id, ke: 1 }, user);
      cek('batal bayar: hutang dan bank kembali', (await saldo(sp, '2-2100')) === -720e6 && (await saldo(sp, '1-1200')) === bank);
      await bayarAngsuran(sp, { pinjamanId: pj.id, ke: 1, denda: 1000, metode: 'transfer', tanggal: kini }, user);
      cek('bisa dibayar lagi dengan denda', (await saldo(sp, '6-2300')) === 7_201_000);
    });
    await terpisah(tx, async (sp) => {
      for (let ke = 2; ke <= 36; ke++) await bayarAngsuran(sp, { pinjamanId: pj.id, ke, denda: 0, metode: 'transfer', tanggal: kini }, user);
      const [l] = await daftarPinjaman(sp);
      cek('36 kali bayar: hutang nol dan lunas', (await saldo(sp, '2-2100')) === 0 && l.status === 'lunas' && l.sisaPokok === 0);
      await ditolak(sp, 'pinjaman lunas tidak bisa dibayar lagi', 'sudah lunas', (s) => lunasiPinjaman(s, { pinjamanId: pj.id, bunga: 0, denda: 0, metode: 'transfer', tanggal: kini }, user));
    });
    await terpisah(tx, async (sp) => {
      await lunasiPinjaman(sp, { pinjamanId: pj.id, bunga: 3e6, denda: 1e6, metode: 'transfer', tanggal: kini }, user);
      const [l] = await daftarPinjaman(sp);
      cek('pelunasan: hutang nol, bunga sesuai isian, tidak ada sisa angsuran', (await saldo(sp, '2-2100')) === 0 && (await saldo(sp, '6-2300')) === 11_200_000 && l.angsuran.length === 2 && l.angsuran[1].pokok === 703_285_697 && l.status === 'lunas', l);
      await batalBayarAngsuran(sp, { pinjamanId: pj.id, ke: 2 }, user);
      const [k] = await daftarPinjaman(sp);
      const isiJadwal = (r: { ke: number; jatuhTempo: string; pokok: number; bunga: number }[]) => JSON.stringify(r.map((a) => [a.ke, a.jatuhTempo, a.pokok, a.bunga]));
      cek('pelunasan dibatalkan: jadwal semula kembali', isiJadwal(k.angsuran) === isiJadwal(jadwal) && k.status === 'berjalan' && k.sisaPokok === 703_285_697 && (await saldo(sp, '2-2100')) === -703_285_697, k);
      await bayarAngsuran(sp, { pinjamanId: pj.id, ke: 2, denda: 0, metode: 'transfer', tanggal: kini }, user);
      await batalBayarAngsuran(sp, { pinjamanId: pj.id, ke: 2 }, user);
      cek('sesudah itu bayar dan batal biasa tetap benar', isiJadwal((await daftarPinjaman(sp))[0].angsuran) === isiJadwal(jadwal));
    });
    const sisa = jadwal.slice(1).map(({ ke, jatuhTempo, pokok, bunga }) => ({ ke, jatuhTempo, pokok, bunga }));
    await ditolak(tx, 'jadwal dengan pokok berbeda ditolak', 'harus sama dengan sisa hutang', (sp) => ubahJadwal(sp, pj.id, sisa.map((b, i) => (i ? b : { ...b, pokok: b.pokok + 1 })), user));
    await ditolak(tx, 'jadwal yang sudah dibayar tidak bisa diubah', 'sudah dibayar tidak bisa', (sp) => ubahJadwal(sp, pj.id, [{ ...sisa[0], ke: 1 }, ...sisa], user));
    await terpisah(tx, async (sp) => {
      await ubahJadwal(sp, pj.id, [{ ke: 2, jatuhTempo: jatuhTempoKe(hari, 3), pokok: 703_285_697, bunga: 5 }], user);
      cek('jadwal diganti menjadi satu angsuran', (await daftarPinjaman(sp))[0].angsuran.length === 2);
    });

    await ditolak(tx, 'siap pakai sebelum tanggal beli ditolak', 'sebelum tanggal beli', (sp) => siapPakai(sp, e1.id, bulanDepan(-5), user));
    await ditolak(tx, 'dijual sebelum tanggal beli ditolak', 'sebelum tanggal beli', (sp) => lepasAlat(sp, { alatId: e1.id, cara: 'hilang', jumlah: 1, hargaJual: 0, metode: 'tunai', tanggal: bulanDepan(-5), izin: null }, user));
    await siapPakai(tx, e1.id, bulanDepan(-4), user);
    cek('3 bulan tidak dibuka: 3 penyusutan', (await kejarPenyusutan(tx)) === 3);
    cek('dipanggil lagi: 0', (await kejarPenyusutan(tx)) === 0);
    cek('beban dan akumulasi 18.750.000', (await saldo(tx, '6-1800')) === 18_750_000 && (await saldo(tx, '1-2900')) === -18_750_000);
    const a1 = await unit(tx, e1.id);
    cek('kartu unit ikut turun', a1.akumulasi === 18_750_000 && a1.sisaBulan === 93, a1);

    const jual = { alatId: e1.id, cara: 'dijual' as const, jumlah: 1, hargaJual: 800e6, metode: 'transfer' as const, tanggal: kini, izin: null };
    await ditolak(tx, 'unit yang dijaminkan tidak bisa dijual tanpa izin', 'masih dijaminkan', (sp) => lepasAlat(sp, jual, user));
    await ditolak(tx, 'dijual pada bulan sebelum penyusutan terakhir ditolak', 'sudah disusutkan', (sp) => lepasAlat(sp, { ...jual, tanggal: bulanDepan(-3), izin: 'x' }, user));
    await terpisah(tx, async (sp) => {
      await lepasAlat(sp, { ...jual, tanggal: bulanDepan(-1), izin: 'x' }, user);
      cek('dijual pada bulan penyusutan terakhir diterima', (await unit(sp, e1.id)).jumlah === 0);
    });
    await lepasAlat(tx, { ...jual, izin: 'disetujui pemilik' }, user);
    cek('dijual rugi 101.250.000', (await saldo(tx, '4-9100')) === 101_250_000 && (await saldo(tx, '1-2150')) === 0 && (await saldo(tx, '1-2900')) === 0);
    cek('penyusutan berhenti sesudah dijual', (await kejarPenyusutan(tx, bulanDepan(8))) === 0);
    await ditolak(tx, 'unit terjual tidak bisa dilepas lagi', 'sudah dijual', (sp) => lepasAlat(sp, { ...jual, izin: 'x' }, user));
    const [izin] = await baris<{ detail: string }>(tx, sql`SELECT detail FROM logs WHERE aksi = 'LEPAS_ALAT'`);
    cek('alasan izin tercatat', izin.detail.includes('disetujui pemilik'));

    // Pola jumlah: 200 scaffolding satu kartu
    const s = await beli(tx, ajuan(SCF, 60e6, { baris: [{ jenisId: SCF, merek: '', tipe: 'Main frame', harga: 300_000, jumlah: 200 }] }));
    const k = await terimaAlat(tx, { ...TERIMA, barisId: s.baris[0].id }, user);
    const a2 = await unit(tx, k.id);
    cek('scaffolding: satu kartu berisi 200', a2.jumlah === 200 && a2.perolehan === 60e6, a2);
    const rugi = await saldo(tx, '4-9100');
    await lepasAlat(tx, { alatId: k.id, cara: 'hilang', jumlah: 10, hargaJual: 0, metode: 'tunai', tanggal: kini, izin: null }, user);
    cek('10 hilang: nilai turun 3 juta, sisa 190', (await saldo(tx, '1-2150')) === 57e6 && (await saldo(tx, '4-9100')) - rugi === 3e6 && (await unit(tx, k.id)).jumlah === 190);
    await tambahDokumen(tx, { alatId: k.id, jenis: 'Asuransi', nomor: 'A1', berlakuSampai: hari }, user);
    await ditolak(tx, 'tanggal dokumen ngawur ditolak', 'tidak valid', (sp) => tambahDokumen(sp, { alatId: k.id, jenis: 'K3', nomor: '', berlakuSampai: '2027-02-30' }, user));

    const [sei] = await baris<{ n: number }>(tx, sql`SELECT COUNT(*)::int AS n FROM (SELECT jurnal_id FROM jurnal_baris GROUP BY jurnal_id HAVING ABS(SUM(debit) - SUM(kredit)) >= 0.01) x`);
    cek('semua jurnal seimbang', sei.n === 0);
    const kas = await arusKas('SEWA', '2020-01-01', '2035-12-31', tx);
    const saldoKas = (await saldo(tx, '1-1200')) + (await saldo(tx, '1-1100'));
    cek('arus kas bersih sama dengan perubahan saldo kas', kas.cocok && kas.saldoAkhir === saldoKas, { saldoKas, kas });
    const n = await neraca('SEWA', '2035-12-31', tx);
    cek('neraca seimbang', n.seimbang, n);
    cek('status pembelian akhir benar', (await tx.select().from(pembelianAlat)).every((p) => ['dibukukan', 'ditolak', 'dibatalkan'].includes(p.status)));
    const buku = await periksaBuku(tx, 'SEWA');
    cek('buku cocok dengan rinciannya', cekBersih(buku), buku.filter((x) => x.selisih));
  });
  selesai();
}
void utama();

// Uang, hutang, dan tagihan Mode Persewaan. Pakai: DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/uang.ts
import { eq, sql } from 'drizzle-orm';
import { fakturPenjualan, hutangSupplier, inventory, jenisAlat, jurnal, piutangMutasi, users } from '@/shared/lib/db/schema';
import { ajukanPembelian, bukukanPembelian } from '@/shared/lib/alat';
import { akhirBulanWib, bulanWib, tanggalWib } from '@/shared/lib/alat-hitung';
import { daftarPinjaman } from '@/shared/lib/angsuran-alat';
import { batalBayarHutang, bayarHutang } from '@/shared/lib/hutang';
import { hargaDariMaster } from '@/shared/lib/barang-masuk';
import { AKUN, posting } from '@/shared/lib/jurnal';
import { batalBayarPiutang, bayarPiutang } from '@/shared/lib/piutang';
import { batalMutasiUang, catatMutasiUang, ringkasanUang, saldoUang } from '@/shared/lib/uang';
import { baris, cek, ditolak, jalankan, selesai, type Tx } from './alat';

const user = { nama: 'Uji', username: 'uji' };
const kini = new Date();

async function utama() {
  await jalankan(['036_mode_sewa.sql', '037_gudang_rak.sql', '038_alat.sql', '039_pindai_proyek.sql', '040_material.sql', '041_sewa.sql', '042_servis.sql', '043_kunci_buku.sql'], async (tx) => {
    const mutasi = (sp: Tx, mode: 'UMKM' | 'SEWA', jenis: 'modal' | 'prive' | 'pindah', jumlah: number, dari?: 'tunai' | 'transfer', ke?: 'tunai' | 'transfer') =>
      catatMutasiUang(sp, { mode, jenis, dari, ke, jumlah, tanggal: kini, keterangan: null, user: 'uji' });

    // Saldo dua Mode tidak saling menyentuh
    await mutasi(tx, 'UMKM', 'modal', 5e6, undefined, 'tunai');
    const umkm = JSON.stringify(await saldoUang(tx, 'UMKM'));
    const modal = await mutasi(tx, 'SEWA', 'modal', 300e6, undefined, 'transfer');
    const pindah = await mutasi(tx, 'SEWA', 'pindah', 10e6, 'transfer', 'tunai');
    const s = await saldoUang(tx, 'SEWA');
    cek('saldo SEWA: bank 290 juta, tunai 10 juta', s.transfer === 290e6 && s.tunai === 10e6, s);
    cek('mutasi SEWA tidak mengubah saldo UMKM', JSON.stringify(await saldoUang(tx, 'UMKM')) === umkm);
    await ditolak(tx, 'batal dengan Mode yang salah: tidak ditemukan', 'tidak ditemukan', (sp) => batalMutasiUang(sp, 'UMKM', modal.id!, 'uji'));
    await ditolak(tx, 'Finance tidak bisa membatalkan modal', 'Direktur Utama', (sp) => batalMutasiUang(sp, 'SEWA', modal.id!, 'uji', true));
    await batalMutasiUang(tx, 'SEWA', pindah.id!, 'uji', true);
    await ditolak(tx, 'batal dua kali ditolak', 'sudah', (sp) => batalMutasiUang(sp, 'SEWA', pindah.id!, 'uji'));
    cek('pindah dibatalkan: saldo kembali', (await saldoUang(tx, 'SEWA')).transfer === 300e6);

    // Contoh PRD: alat Rp920 juta, uang muka Rp200 juta, 12% setahun, 36 bulan. Angsuran pertama akhir bulan ini.
    const [exc] = await tx.select().from(jenisAlat).where(eq(jenisAlat.awalan, 'EXC'));
    const beli = await ajukanPembelian(tx, {
      rencanaId: null, penjual: 'Toko Alat', tanggal: kini, ongkos: 0, biayaLain: 0, ppn: 0, dibayar: 200e6, metode: 'transfer', sumberDana: 'bank',
      baris: [{ jenisId: exc.id, merek: '', tipe: '', harga: 920e6, jumlah: 1 }],
      pinjaman: { pemberi: 'Bank Uji', noKontrak: null, bungaPersen: 12, lamaBulan: 36, angsuranPertama: tanggalWib(akhirBulanWib(bulanWib(kini))), biayaAdmin: 0, jaminan: null },
    }, user);
    await bukukanPembelian(tx, beli.id, user);
    const r1 = await ringkasanUang(tx, kini);
    cek('harus dibayar bulan ini = Rp23.914.303', r1.harusDibayarBulanIni === 23_914_303, r1);
    cek('uang kita = Rp100 juta', r1.uangKita === 100e6, r1);

    // Akun gudang menerima harga Rp 0 di formulir: nilai pembelian diambil dari Master Barang
    const barang = { namaBarang: 'Uji', divisi: 'SEWA', hargaJual: '0', stok: 0 };
    await tx.insert(inventory).values([
      { ...barang, sku: 'H-PCS', hargaBeli: '50000' },
      { ...barang, sku: 'H-KRT', hargaBeli: '1000', hargaBeliKarton: '11000', pakaiKarton: true, settingPcs: 12 },
      { ...barang, sku: 'H-NOL', hargaBeli: '0' },
    ]);
    const harga = (sku: string, satuan: string, isiKarton?: number) => hargaDariMaster(tx, { sku, satuan, harga: 0, isiKarton });
    cek('harga gudang: pcs dari master', (await harga('H-PCS', 'pcs')) === 50_000);
    cek('harga gudang: karton dari master', (await harga('H-KRT', 'karton')) === 11_000);
    cek('harga gudang: isi karton dari formulir', (await harga('H-PCS', 'karton', 10)) === 500_000);
    cek('harga gudang: tanpa harga di master dan barang baru', (await harga('H-NOL', 'pcs')) === 0 && (await hargaDariMaster(tx, { sku: 'H-BARU', satuan: 'pcs', harga: 700 })) === 700);

    // Hutang suplier ikut dihitung; jumlah halaman Hutang sama dengan buku besar
    const posHutang = { tanggal: kini, divisi: 'SEWA', cabang: 'Pusat', sumber: 'PEMBELIAN', referensi: 'F-1', keterangan: 'uji', user: 'uji' };
    await posting(tx, { ...posHutang, baris: [{ akun: '1-1500', debit: 4e6 }, { akun: '2-1100', kredit: 4e6 }] });
    const [h] = await tx.insert(hutangSupplier).values({ supplier: 'Semen Jaya', noFaktur: 'F-1', tanggal: kini, jatuhTempo: kini, totalHutang: '4000000', sisaHutang: '4000000', divisi: 'SEWA' }).returning();
    cek('hutang suplier jatuh tempo ikut dihitung', (await ringkasanUang(tx, kini)).harusDibayarBulanIni === 27_914_303);
    const bayar = await bayarHutang(tx, h.id, { jumlah: 1e6, metode: 'transfer', tanggal: kini, catatan: null }, user);
    const samaBuku = async () => {
      const [b] = await baris<{ n: number }>(tx, sql`SELECT SUM(b.kredit - b.debit)::float8 AS n FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id WHERE j.entitas = 'SEWA' AND b.akun_kode IN ('2-1100', '2-2100', '2-2200')`);
      const [p] = await baris<{ n: number }>(tx, sql`SELECT SUM(sisa_hutang)::float8 AS n FROM hutang_supplier WHERE divisi = 'SEWA'`);
      const pinjaman = (await daftarPinjaman(tx)).reduce((t, x) => t + x.sisaPokok, 0);
      return b.n === p.n + pinjaman;
    };
    cek('jumlah hutang di layar = buku besar', await samaBuku());
    await batalBayarHutang(tx, h.id, bayar.bayarId, user);
    const [h2] = await tx.select().from(hutangSupplier).where(eq(hutangSupplier.id, h.id));
    cek('batal bayar hutang: sisa pulih, buku tetap cocok', Number(h2.sisaHutang) === 4e6 && (await samaBuku()));

    // Tagihan: batal bayar hanya bila uangnya masuk langsung ke kas pusat
    await tx.insert(users).values({ namaLengkap: 'Penjual', username: 'uji.penjual', passwordHash: 'x', role: 'Salesman', divisiAssigned: 'SEWA', cabang: 'Pusat' });
    await posting(tx, { ...posHutang, sumber: 'PENJUALAN', referensi: 'J-1', baris: [{ akun: '1-1400', debit: 3e6 }, { akun: AKUN.PENJUALAN_FAKTUR, kredit: 3e6 }] });
    const lama = new Date(kini.getTime() - 3 * 86_400_000);
    await tx.insert(fakturPenjualan).values({ noFaktur: 'J-1', tanggal: lama, jatuhTempo: lama, pelanggan: 'PT Sewa', grandTotal: '3000000', sisaPiutang: '3000000', status: 'belum_lunas', metodeBayar: 'tempo', divisi: 'SEWA' });
    const r2 = await ringkasanUang(tx, kini);
    cek('akan diterima = saldo piutang, yang telat disebut', r2.akanDiterima === 3e6 && r2.terlambat[0]?.nama === 'PT Sewa' && r2.terlambat[0].jumlah === 3e6, r2);
    const terima = (username: string | null) => bayarPiutang(tx, 'J-1', { jumlah: 1e6, metode: 'tunai', username, tanggal: kini, jatuhTempoBaru: null, catatan: null }, 'Uji');
    const langsung = await terima(null);
    await batalBayarPiutang(tx, 'J-1', langsung.mutasi.id, 'Uji');
    cek('batal terima: piutang pulih', (await ringkasanUang(tx, kini)).akanDiterima === 3e6);
    const lewatPenjual = await terima('uji.penjual');
    cek('uang di tangan penjual: belum disetor', (await ringkasanUang(tx, kini)).belumDisetor === 1e6);
    await ditolak(tx, 'uang di tangan penjual tidak bisa dibatalkan dari Tagihan', 'Setoran', (sp) => batalBayarPiutang(sp, 'J-1', lewatPenjual.mutasi.id, 'Uji'));
    cek('riwayat pembayaran utuh', (await tx.select().from(piutangMutasi).where(eq(piutangMutasi.noFaktur, 'J-1'))).length === 3);
    const timpang = await baris(tx, sql`SELECT jurnal_id FROM jurnal_baris GROUP BY 1 HAVING SUM(debit) <> SUM(kredit)`);
    cek('semua jurnal seimbang', timpang.length === 0 && (await tx.select().from(jurnal)).length > 5);
  });
  selesai();
}
void utama();

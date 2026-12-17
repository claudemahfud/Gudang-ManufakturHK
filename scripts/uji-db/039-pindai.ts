// Pindai lokasi dan proyek. Pakai: DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/039-pindai.ts
import { eq, sql } from 'drizzle-orm';
import { alat, jenisAlat, kontak, pindaiAlat } from '@/shared/lib/db/schema';
import { ajukanPembelian, bukukanPembelian, terimaAlat } from '@/shared/lib/alat';
import { catatPindai, daftarProyek, lokasiTerakhir, riwayatPindai, simpanProyek } from '@/shared/lib/pindai';
import { buatArea, buatBangunan, hapusLorong } from '@/shared/lib/rak';
import { baris, cek, ditolak, jalankan, selesai, type Tx } from './alat';

const user = { nama: 'Uji', username: 'uji' };

async function utama() {
  await jalankan(['036_mode_sewa.sql', '037_gudang_rak.sql', '038_alat.sql', '039_pindai_proyek.sql', '040_material.sql', '041_sewa.sql', '042_servis.sql', '043_kunci_buku.sql'], async (tx) => {
    const [j] = await tx.select().from(jenisAlat).where(eq(jenisAlat.awalan, 'MLN'));
    const b = await ajukanPembelian(tx, { rencanaId: null, penjual: 'Toko', tanggal: new Date(), ongkos: 0, biayaLain: 0, ppn: 0, dibayar: 5e6, metode: 'tunai', sumberDana: 'sendiri', baris: [{ jenisId: j.id, merek: '', tipe: '', harga: 5e6, jumlah: 1 }], pinjaman: null }, user);
    await bukukanPembelian(tx, b.id, user);
    const [r] = await baris<{ id: string }>(tx, sql`SELECT id FROM pembelian_alat_baris WHERE pembelian_id = ${b.id}`);
    const u = await terimaAlat(tx, { barisId: r.id, urutan: 1, noSeri: null, noMesin: null, tahun: null, kondisi: 'baru', hourMeter: null, kilometer: null, nilaiSisa: 0, umurBulan: 48 }, user);
    const g = await buatBangunan(tx, { kode: 'G1', nama: 'Gudang', cabang: 'Pusat', user: 'uji' });
    await buatArea(tx, { bangunanId: g.id, area: 'LAP', jumlah: 2, user: 'uji' });
    const [pl] = await tx.insert(kontak).values({ nama: 'PT Sewa', tipe: 'pelanggan', divisi: 'SEWA' }).returning();
    const [lain] = await tx.insert(kontak).values({ nama: 'Toko Lama', tipe: 'pelanggan', divisi: 'SEMUA' }).returning();

    const pr = await simpanProyek(tx, { kontakId: pl.id, nama: 'Ruko A', alamat: 'Jl. Uji' }, user);
    await ditolak(tx, 'nama proyek ganda ditolak', 'sudah ada', (sp) => simpanProyek(sp, { kontakId: pl.id, nama: 'Ruko A', alamat: '' }, user));
    await ditolak(tx, 'pelanggan Mode lain ditolak', 'tidak ditemukan', (sp) => simpanProyek(sp, { kontakId: lain.id, nama: 'X', alamat: '' }, user));
    cek('daftar proyek', (await daftarProyek(tx, { kontakId: pl.id })).length === 1);

    const dasar = { kode: u.kode, lokasiKode: null, proyekId: null, tempat: null, titik: null };
    const ambil = async (sp: Tx) => (await sp.select().from(alat).where(eq(alat.id, u.id)))[0];
    await ditolak(tx, 'tanpa tempat ditolak', 'Isi tempat', (sp) => catatPindai(sp, { ...dasar, kejadian: 'tiba' }, user));
    await ditolak(tx, 'lintang 91 ditolak', 'tidak valid', (sp) => catatPindai(sp, { ...dasar, kejadian: 'tiba', tempat: 'x', titik: { lat: 91, lng: 0, akurasi: 5 } }, user));
    await ditolak(tx, 'titik bukan angka ditolak', 'tidak valid', (sp) => catatPindai(sp, { ...dasar, kejadian: 'tiba', tempat: 'x', titik: { lat: NaN, lng: 0, akurasi: 5 } }, user));
    await ditolak(tx, 'rak tidak ada ditolak', 'tidak ditemukan', (sp) => catatPindai(sp, { ...dasar, kejadian: 'kembali', lokasiKode: 'G9-LAP-01' }, user));
    await ditolak(tx, 'unit tidak ada ditolak', 'Kode tidak ditemukan', (sp) => catatPindai(sp, { ...dasar, kode: 'MLN-999', kejadian: 'tiba', tempat: 'x' }, user));

    await catatPindai(tx, { ...dasar, kejadian: 'kembali', lokasiKode: 'https://x.id/pindai/g1-lap-01' }, user);
    const a1 = await ambil(tx);
    cek('pindai ke rak mengubah letak, bukan status', a1.lokasiKode === 'G1-LAP-01' && a1.status === 'disiapkan', a1);
    await ditolak(tx, 'lorong berisi alat tidak bisa dihapus', 'masih terisi', (sp) => hapusLorong(sp, { bangunanId: g.id, lorong: 'LAP', user: 'uji' }));
    await catatPindai(tx, { ...dasar, kejadian: 'tiba', proyekId: pr.id, titik: { lat: -7.25, lng: 112.75, akurasi: 12.4 } }, user);
    const a2 = await ambil(tx);
    cek('pindai ke proyek mengosongkan rak, status tetap', a2.lokasiKode === null && a2.status === 'disiapkan', a2);
    cek('riwayat terbaru di atas', (await riwayatPindai(tx, u.id))[0].proyek === 'Ruko A' && (await riwayatPindai(tx, u.id)).length === 2);

    const [l1] = await lokasiTerakhir(tx);
    cek('lokasi terakhir: proyek, pemegang, titik', l1.terakhir?.pelanggan === 'PT Sewa' && l1.terakhir.lat === -7.25 && l1.terakhir.oleh === 'Uji' && l1.diLuar && !l1.lamaTidakDipindai, l1);
    const [l2] = await lokasiTerakhir(tx, new Date(Date.now() + 8 * 86_400_000));
    cek('lebih dari 7 hari di luar: diberi tanda', l2.lamaTidakDipindai);
    await catatPindai(tx, { ...dasar, kejadian: 'kembali', lokasiKode: 'G1-LAP-02' }, user);
    const [l3] = await lokasiTerakhir(tx, new Date(Date.now() + 80 * 86_400_000));
    cek('di gudang: tidak pernah diberi tanda', !l3.diLuar && !l3.lamaTidakDipindai, l3);
    cek('tanpa izin lokasi tetap tersimpan', (await tx.select().from(pindaiAlat)).some((p) => p.lat === null));
  });
  selesai();
}
void utama();

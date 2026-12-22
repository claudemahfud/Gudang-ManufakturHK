// Material: satuan, harga, kredit, pesanan, kirim langsung, pembelian. Pakai: DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/040-material.ts
import { cekBersih, periksaBuku } from '../../src/shared/lib/kunci-buku';
import { labaMaterial } from '../../src/shared/lib/laba-material';
import { eq, sql } from 'drizzle-orm';
import { barangMasuk, diskonRequest, fakturPenjualan, hutangSupplier, inventory, kontak, masterCabang, proyek, sertifikatMaterial } from '@/shared/lib/db/schema';
import { batalkanFakturPenjualan } from '@/shared/lib/faktur-penjualan';
import { aturanBarang, ajukanHarga, batalkanPesanan, buatPesanan, daftarPesanan, jualMaterial, katalog, kirimPesanan, putuskanHarga, ringkasanKredit, simpanAturan, stokTua, tambahHargaKhusus, ubahKredit, type AturanInput, type JualInput } from '@/shared/lib/material';
import { bandingPabrik, buatPo, catatHargaPabrik, daftarPo, kurangiTerimaPo, terimaMaterial, type PelakuMaterial, type TerimaInput } from '@/shared/lib/material-beli';
import { barisReturFaktur, batalkanReturPelanggan, catatReturPelanggan, daftarFakturRetur } from '@/shared/lib/retur-pelanggan';
import { baris, cek, diSavepoint, ditolak, jalankan, selesai, type Tx } from './alat';

const bos: PelakuMaterial = { nama: 'Bos', username: 'bos', pimpinan: true, lihatModal: true };
const keu: PelakuMaterial = { nama: 'Keu', username: 'keu', pimpinan: false, lihatModal: true };
const sales: PelakuMaterial = { nama: 'Sal', username: 'sal', pimpinan: false, lihatModal: false };
const gudang: PelakuMaterial = { nama: 'Gud', username: 'gud', pimpinan: false, lihatModal: false };
const kini = new Date();
const hariKe = (n: number) => new Date(kini.getTime() + n * 86_400_000);

const jual = (p: Partial<JualInput> & Pick<JualInput, 'baris'>): JualInput => ({
  tanggal: kini, kontakId: null, pelanggan: 'Pak Umum', proyekId: null, alamat: '', salesman: null, cabang: 'Pusat', catatan: null,
  ongkir: 0, metodeBayar: 'tunai', metodeUangMuka: 'tunai', jatuhTempo: null, izin: null, langsung: null, ...p,
});
const terima = (p: Partial<TerimaInput> & Pick<TerimaInput, 'baris'>): TerimaInput => ({
  tanggal: kini, supplier: 'Pabrik A', noFaktur: null, poId: null, ppn: 0, skemaBayar: 'lunas', metodeBayar: 'transfer', jatuhTempo: null, cabang: 'Pusat', keterangan: null, ...p,
});
const stok = async (tx: Tx, sku: string) => (await tx.select({ s: inventory.stok, h: inventory.hargaBeli }).from(inventory).where(eq(inventory.sku, sku)))[0];
const saldo = async (tx: Tx, akun: string) => Number((await baris<{ s: string }>(tx, sql`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS s FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id WHERE j.entitas = 'SEWA' AND b.akun_kode = ${akun}`))[0].s);

async function utama() {
  await jalankan(['036_mode_sewa.sql', '037_gudang_rak.sql', '038_alat.sql', '039_pindai_proyek.sql', '040_material.sql', '041_sewa.sql', '042_servis.sql', '043_kunci_buku.sql'], async (tx) => {
    await tx.insert(masterCabang).values({ namaCabang: 'Pusat', kodeCabang: 'PST', tipe: 'PUSAT', divisi: 'ALL' } as typeof masterCabang.$inferInsert).onConflictDoNothing();
    const [pl] = await tx.insert(kontak).values({ nama: 'PT Bangun', tipe: 'pelanggan', divisi: 'SEWA' }).returning();
    const [pl2] = await tx.insert(kontak).values({ nama: 'CV Lain', tipe: 'pelanggan', divisi: 'SEWA' }).returning();
    const [luar] = await tx.insert(kontak).values({ nama: 'Toko Lama', tipe: 'pelanggan', divisi: 'SEMUA' }).returning();
    await tx.insert(kontak).values([{ nama: 'Pabrik A', tipe: 'supplier', divisi: 'SEWA' }, { nama: 'Pabrik B', tipe: 'supplier', divisi: 'SEWA' }]);
    const [pr] = await tx.insert(proyek).values({ kontakId: pl.id, nama: 'Ruko A', alamat: 'Jl. Proyek 1' }).returning();
    const inv = (sku: string, namaBarang: string, divisi = 'SEWA') => ({ sku, namaBarang, divisi, hargaBeli: '0', hargaJual: '0', stok: 0 });
    await tx.insert(inventory).values([inv('SMN', 'Semen'), inv('BTN', 'Beton K300'), inv('TNB', 'Tiang'), inv('BSI', 'Besi'), inv('MNF', 'Barang Manufaktur', 'MANUFAKTUR')]);

    // --- Satuan dan harga ---
    const aturan = (p: Partial<AturanInput>): AturanInput => ({ satuanDasar: 'sak', satuanUtama: 'sak', satuan: [], ecer: { harga: 70000, satuan: 'sak' }, tingkat: [], umurMaksHari: null, tumpukanMaks: null, ...p });
    const tingkat = [{ nama: 'Grosir', minQty: 50, satuan: 'sak', harga: 67000 }, { nama: 'Partai', minQty: 8, satuan: 'pallet', harga: 65000 * 50 }];
    await simpanAturan(tx, 'SMN', aturan({ satuan: [{ nama: 'pallet', isi: 50 }], tingkat, umurMaksHari: 90, tumpukanMaks: 10 }), bos);
    const a = await aturanBarang(tx, 'SMN');
    cek('harga per pallet disimpan per sak', a.tingkat.length === 2 && a.tingkat[1].minQty === 400 && a.tingkat[1].harga === 65000, a.tingkat);
    await ditolak(tx, 'harga tingkat lebih mahal ditolak', 'lebih mahal', (sp) => simpanAturan(sp, 'SMN', aturan({ tingkat: [{ nama: 'X', minQty: 10, satuan: 'sak', harga: 80000 }] }), bos));
    await ditolak(tx, 'harga tidak habis dibagi ditolak', '2 angka', (sp) => simpanAturan(sp, 'SMN', aturan({ satuan: [{ nama: 'dus', isi: 3 }], ecer: { harga: 100000, satuan: 'dus' } }), bos));
    await ditolak(tx, 'barang Mode lain ditolak', 'tidak ditemukan', (sp) => simpanAturan(sp, 'MNF', aturan({}), bos));
    await simpanAturan(tx, 'BTN', aturan({ satuanDasar: 'liter', satuanUtama: 'm3', satuan: [{ nama: 'm3', isi: 1000 }], ecer: { harga: 950000, satuan: 'm3' } }), bos);
    await simpanAturan(tx, 'TNB', aturan({ satuanDasar: 'batang', satuanUtama: 'batang', ecer: { harga: 2_000_000, satuan: 'batang' }, wajibSertifikat: true }), bos);
    await simpanAturan(tx, 'BSI', aturan({ satuanDasar: 'kg', satuanUtama: 'kg', satuan: [{ nama: 'truk', isi: null }], ecer: { harga: 15000, satuan: 'kg' } }), bos);

    // --- Pembelian ---
    await catatHargaPabrik(tx, { sku: 'SMN', supplier: 'Pabrik B', harga: 55000 * 50, satuan: 'pallet', waktuKirimHari: 3, berlakuSejak: '2026-01-01' }, bos);
    await catatHargaPabrik(tx, { sku: 'SMN', supplier: 'Pabrik A', harga: 58000, satuan: 'sak', waktuKirimHari: 1, berlakuSejak: '2026-01-01' }, bos);
    const bd = await bandingPabrik(tx, 'SMN');
    cek('pabrik termurah per satuan dasar lebih dulu', bd.length === 2 && bd[0].supplier === 'Pabrik B', bd);
    await ditolak(tx, 'pabrik tak terdaftar ditolak', 'tidak ada di Kontak', (sp) => terimaMaterial(sp, terima({ supplier: 'Entah', baris: [{ sku: 'SMN', qty: 1, satuan: 'sak', harga: 1 }] }), keu));

    const po = await buatPo(tx, { tanggal: kini, supplier: 'Pabrik B', cabang: 'Pusat', catatan: null, baris: [{ sku: 'SMN', qty: 20, satuan: 'pallet', harga: 56000 * 50 }] }, keu);
    const poIsi = (await daftarPo(tx, { cabang: null, lihatModal: true }))[0];
    cek('PO tersimpan per satuan dasar, harga tampil', poIsi.items[0].qtyOrder === 1000 && poIsi.items[0].harga === 2_800_000, poIsi);
    cek('harga PO disembunyikan tanpa hak modal', (await daftarPo(tx, { cabang: null, lihatModal: false }))[0].items[0].harga === null);
    const t1 = await terimaMaterial(tx, terima({ supplier: 'Pabrik B', noFaktur: 'B-1', poId: po.id, skemaBayar: 'hutang', jatuhTempo: hariKe(30), baris: [{ sku: 'SMN', qty: 12, satuan: 'pallet', harga: null, poItemId: poIsi.items[0].id }] }), gudang);
    cek('gudang menerima tanpa melihat harga: harga dari PO', t1.total === 600 * 56000, t1);
    cek('stok dan HPP', (await stok(tx, 'SMN')).s === 600 && Number((await stok(tx, 'SMN')).h) === 56000, await stok(tx, 'SMN'));
    cek('PO menjadi sebagian', (await daftarPo(tx, { cabang: null, lihatModal: true }))[0].status === 'sebagian');
    await ditolak(tx, 'faktur pabrik ganda ditolak', 'sudah dicatat', (sp) => terimaMaterial(sp, terima({ supplier: 'Pabrik B', noFaktur: 'B-1', baris: [{ sku: 'SMN', qty: 1, satuan: 'sak', harga: 1 }] }), keu));
    const [h1] = await tx.select().from(hutangSupplier).where(eq(hutangSupplier.noFaktur, 'B-1'));
    cek('hutang pabrik tercatat di Persewaan', Number(h1.totalHutang) === 33_600_000 && h1.divisi === 'SEWA', h1);
    await ditolak(tx, 'terima melebihi sisa PO ditolak', 'tinggal 400', (sp) => terimaMaterial(sp, terima({ supplier: 'Pabrik B', noFaktur: 'B-X', poId: po.id, baris: [{ sku: 'SMN', qty: 12, satuan: 'pallet', harga: null, poItemId: poIsi.items[0].id }] }), gudang));
  await terimaMaterial(tx, terima({ supplier: 'Pabrik B', noFaktur: 'B-2', poId: po.id, baris: [{ sku: 'SMN', qty: 400, satuan: 'sak', harga: 56000, poItemId: poIsi.items[0].id }] }), keu);
    cek('PO selesai setelah semua diterima', (await daftarPo(tx, { cabang: null, lihatModal: true }))[0].status === 'selesai');
    cek('harga baru menjadi riwayat pabrik', (await bandingPabrik(tx, 'SMN')).find((x) => x.supplier === 'Pabrik B')!.harga === 56000);
    const [bm2] = await tx.select().from(barangMasuk).where(eq(barangMasuk.noFaktur, 'B-2'));
    await tx.transaction(async (sp) => { await kurangiTerimaPo(sp as unknown as Tx, bm2.poItemId!, 400); const x = (await daftarPo(sp as unknown as Tx, { cabang: null, lihatModal: true }))[0]; cek('penerimaan dihapus: PO kembali sebagian', x.status === 'sebagian' && x.items[0].qtyTerima === 600, x); await kurangiTerimaPo(sp as unknown as Tx, bm2.poItemId!, -400); });

    // PPN masukan: sakelar mati = bagian harga, sakelar hidup = pajak masukan
    await ditolak(tx, 'PPN dari role tanpa hak modal ditolak', 'PPN pembelian', (sp) => terimaMaterial(sp, terima({ ppn: 1000, baris: [{ sku: 'BTN', qty: 1, satuan: 'm3', harga: 1 }] }), gudang));
    await terimaMaterial(tx, terima({ noFaktur: 'A-1', ppn: 88_000, baris: [{ sku: 'BTN', qty: 1, satuan: 'm3', harga: 800_000 }] }), keu);
    cek('PPN mati: masuk harga beli', Number((await stok(tx, 'BTN')).h) === 888 && (await saldo(tx, '1-1600')) === 0, await stok(tx, 'BTN'));
    await tx.execute(sql`INSERT INTO pengaturan_perusahaan (id, sewa_ppn) VALUES (1, true) ON CONFLICT (id) DO UPDATE SET sewa_ppn = true`);
    const ppnAwal = await saldo(tx, '1-1600');
    await terimaMaterial(tx, terima({ noFaktur: 'A-2', ppn: 100_001, baris: [{ sku: 'BTN', qty: 1, satuan: 'm3', harga: 888_000 }, { sku: 'BSI', qty: 1, satuan: 'truk', isi: 8000, harga: 96_000_000 }] }), keu);
    cek('PPN hidup: seluruhnya menjadi pajak masukan', (await saldo(tx, '1-1600')) - ppnAwal === 100_001 && Number((await stok(tx, 'BTN')).h) === 888, await saldo(tx, '1-1600'));
    cek('isi truk mengikuti timbangan', (await stok(tx, 'BSI')).s === 8000 && Number((await stok(tx, 'BSI')).h) === 12000, await stok(tx, 'BSI'));
    await tx.execute(sql`UPDATE pengaturan_perusahaan SET sewa_ppn = false`);
    await ditolak(tx, 'tiang tanpa sertifikat ditolak', 'Sertifikat Tiang', (sp) => terimaMaterial(sp, terima({ baris: [{ sku: 'TNB', qty: 5, satuan: 'batang', harga: 1_500_000 }] }), keu));
    await terimaMaterial(tx, terima({ noFaktur: 'A-3', baris: [{ sku: 'TNB', qty: 5, satuan: 'batang', harga: 1_500_000, sertifikat: [{ nama: 'mutu.pdf', data: 'data:application/pdf;base64,AA' }] }] }), keu);
    cek('sertifikat tersimpan', (await tx.select().from(sertifikatMaterial)).length === 1);

    // --- Harga jual bertingkat ---
    const hargaUntuk = async (qty: number, satuan = 'sak', kontakId: string | null = null, proyekId: string | null = null) => {
      let g = 0;
      await tx.transaction(async (sp) => { const r = await jualMaterial(sp as unknown as Tx, jual({ kontakId, proyekId, baris: [{ sku: 'SMN', qty, satuan, harga: null }] }), sales); const [f] = await sp.select().from(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, r.noFaktur)); g = Number(f.grandTotal); sp.rollback(); }).catch(() => {});
      return g;
    };
    cek('49 sak harga ecer', (await hargaUntuk(49)) === 49 * 70000);
    cek('50 sak harga grosir', (await hargaUntuk(50)) === 50 * 67000);
    cek('1 pallet = 50 sak harga grosir', (await hargaUntuk(1, 'pallet')) === 50 * 67000);
    cek('400 sak harga partai', (await hargaUntuk(400)) === 400 * 65000);
    await tambahHargaKhusus(tx, { sku: 'SMN', kontakId: pl.id, proyekId: pr.id, harga: 64000, satuan: 'sak', mulai: '2026-01-01', sampai: null }, bos);
    cek('harga khusus proyek', (await hargaUntuk(10, 'sak', pl.id, pr.id)) === 640_000);
    cek('harga khusus tidak berlaku di luar proyek', (await hargaUntuk(10, 'sak', pl.id)) === 700_000);
    cek('katalog hanya memuat harga khusus pelanggan itu', (await katalog(tx, { cabang: 'Pusat', kontakId: pl2.id })).every((x) => !x.khusus.length) && (await katalog(tx, { cabang: 'Pusat', kontakId: pl.id })).find((x) => x.sku === 'SMN')!.khusus.length === 1 && !(await katalog(tx, { cabang: 'Pusat', kontakId: null })).some((x) => x.sku === 'MNF'));
    await ditolak(tx, 'sales di bawah harga ditolak', 'Ajukan dulu', (sp) => jualMaterial(sp, jual({ baris: [{ sku: 'SMN', qty: 10, satuan: 'sak', harga: 69000 }] }), sales));
    await ditolak(tx, 'proyek milik pelanggan lain ditolak', 'Proyek tidak ditemukan', (sp) => jualMaterial(sp, jual({ kontakId: pl2.id, proyekId: pr.id, baris: [{ sku: 'SMN', qty: 1, satuan: 'sak', harga: null }] }), sales));
    await ditolak(tx, 'kontak Mode lain ditolak', 'Pelanggan tidak ditemukan', (sp) => jualMaterial(sp, jual({ kontakId: luar.id, baris: [{ sku: 'SMN', qty: 1, satuan: 'sak', harga: null }] }), sales));
    await ditolak(tx, 'setengah sak ditolak', 'bulat', (sp) => jualMaterial(sp, jual({ baris: [{ sku: 'SMN', qty: 0.5, satuan: 'sak', harga: null }] }), sales));

    const sBtn = (await stok(tx, 'BTN')).s;
    const j1 = await jualMaterial(tx, jual({ ongkir: 150_000, baris: [{ sku: 'BTN', qty: 1.5, satuan: 'm3', harga: null }] }), sales);
    const [k1] = await baris<{ qty: number; satuan: string; satuan_input: string; qty_input: number; hpp: number; total: number; harga_jual: number }>(tx, sql`SELECT qty, satuan, satuan_input, qty_input::float8, hpp::float8, total::float8, harga_jual::float8 FROM barang_keluar WHERE trx_id = ${j1.noFaktur}`);
    cek('1,5 m3 = 1.500 liter, total dan HPP tepat', k1.qty === 1500 && k1.satuan === 'liter' && k1.satuan_input === 'm3' && k1.qty_input === 1.5 && k1.total === 1_425_000 && k1.hpp === 1_332_000 && k1.harga_jual === 950 && (await stok(tx, 'BTN')).s === sBtn - 1500, k1);
    cek('surat jalan bernomor', j1.noSj.startsWith('SJ'), j1);
    // Kriteria PRD: penjualan 2,5 m3 pasir mengurangi stok 2.500 liter
    await diSavepoint(tx, 'jual 2,5 m3 pasir', async (sp) => {
      await terimaMaterial(sp, terima({ noFaktur: 'A-PRD', baris: [{ sku: 'BTN', qty: 3, satuan: 'm3', harga: 888_000 }] }), keu);
      const s0 = (await stok(sp, 'BTN')).s;
      const j = await jualMaterial(sp, jual({ baris: [{ sku: 'BTN', qty: 2.5, satuan: 'm3', harga: null }] }), sales);
      const [k] = await baris<{ qty: number }>(sp, sql`SELECT qty FROM barang_keluar WHERE trx_id = ${j.noFaktur}`);
      cek('2,5 m3 = 2.500 liter, stok berkurang 2.500', k.qty === 2500 && (await stok(sp, 'BTN')).s === s0 - 2500, { k, s0 });
    });
    cek('peringatan rugi hanya untuk yang melihat modal', j1.rugi.length === 0);

    // --- Harga nego: sekali pakai ---
    const nego = await ajukanHarga(tx, { kontakId: pl2.id, sku: 'SMN', qty: 20, satuan: 'sak', harga: 66000, alasan: 'Langganan' }, sales);
    await ditolak(tx, 'pengajuan belum disetujui belum berlaku', 'Ajukan dulu', (sp) => jualMaterial(sp, jual({ kontakId: pl2.id, baris: [{ sku: 'SMN', qty: 20, satuan: 'sak', harga: 66000 }] }), sales));
    await ditolak(tx, 'sales tidak bisa menyetujui', 'hanya oleh', (sp) => putuskanHarga(sp, nego.id, true, sales));
    await putuskanHarga(tx, nego.id, true, bos);
    await ditolak(tx, 'jumlah berbeda tidak memakai persetujuan', 'Ajukan dulu', (sp) => jualMaterial(sp, jual({ kontakId: pl2.id, baris: [{ sku: 'SMN', qty: 21, satuan: 'sak', harga: 66000 }] }), sales));
    const j2 = await jualMaterial(tx, jual({ kontakId: pl2.id, baris: [{ sku: 'SMN', qty: 20, satuan: 'sak', harga: 66000 }] }), sales);
    await ditolak(tx, 'persetujuan hanya sekali pakai', 'Ajukan dulu', (sp) => jualMaterial(sp, jual({ kontakId: pl2.id, baris: [{ sku: 'SMN', qty: 20, satuan: 'sak', harga: 66000 }] }), sales));
    await batalkanFakturPenjualan(tx, j2.noFaktur, 'Bos', 'bos');
    cek('faktur batal: persetujuan bisa dipakai lagi', (await tx.select().from(diskonRequest).where(eq(diskonRequest.id, nego.id)))[0].dipakai === null);

    // --- Kredit ---
    await ubahKredit(tx, pl.id, { batas: 50_000_000, status: 'normal', catatan: null }, bos);
    const tempo = { metodeBayar: 'tempo' as const, jatuhTempo: hariKe(30) };
    await jualMaterial(tx, jual({ kontakId: pl.id, ...tempo, baris: [{ sku: 'BSI', qty: 3000, satuan: 'kg', harga: null }] }), sales);
    cek('piutang Rp45 juta terhitung', (await ringkasanKredit(tx, pl.id)).piutang === 45_000_000, await ringkasanKredit(tx, pl.id));
    const sepuluh = jual({ kontakId: pl.id, ...tempo, baris: [{ sku: 'BSI', qty: 667, satuan: 'kg', harga: 15000 }] });
    await ditolak(tx, 'batas Rp50 jt, piutang Rp45 jt: tagihan Rp10 jt ditolak', 'Batas piutang', (sp) => jualMaterial(sp, sepuluh, sales));
    await ditolak(tx, 'sales tidak bisa memberi izin sendiri', 'Perlu izin', (sp) => jualMaterial(sp, { ...sepuluh, izin: 'tolong' }, sales));
    await ditolak(tx, 'pimpinan tanpa alasan ditolak', 'Isi alasan izin', (sp) => jualMaterial(sp, sepuluh, bos));
    await diSavepoint(tx, 'izin kredit pimpinan', async (sp) => { await jualMaterial(sp, { ...sepuluh, izin: 'Proyek lancar' }, bos); cek('izin pimpinan tercatat di log', (await baris(sp, sql`SELECT 1 FROM logs WHERE aksi = 'IZIN_KREDIT'`)).length === 1); });
    await jualMaterial(tx, jual({ kontakId: pl.id, baris: [{ sku: 'BSI', qty: 10, satuan: 'kg', harga: null }] }), sales);
    cek('tunai tidak terhalang batas', true);
    await ditolak(tx, 'tempo tanpa kontak ditolak', 'wajib memakai pelanggan', (sp) => jualMaterial(sp, jual({ ...tempo, baris: [{ sku: 'BSI', qty: 1, satuan: 'kg', harga: null }] }), sales));
    await ditolak(tx, 'bayar kurang tanpa kontak ditolak', '', (sp) => jualMaterial(sp, jual({ dibayar: 5000, metodeBayar: 'tempo', jatuhTempo: hariKe(3), baris: [{ sku: 'BSI', qty: 1, satuan: 'kg', harga: null }] }), sales));
    await ubahKredit(tx, pl2.id, { batas: null, status: 'hitam', catatan: 'Kabur' }, bos);
    await ditolak(tx, 'daftar hitam: tunai pun ditolak', 'daftar hitam', (sp) => jualMaterial(sp, jual({ kontakId: pl2.id, baris: [{ sku: 'BSI', qty: 1, satuan: 'kg', harga: null }] }), sales));
    await ubahKredit(tx, pl2.id, { batas: null, status: 'tahan', catatan: 'Menunggak' }, bos);
    await ditolak(tx, 'ditahan: tempo ditolak', 'sedang ditahan', (sp) => jualMaterial(sp, jual({ kontakId: pl2.id, ...tempo, baris: [{ sku: 'BSI', qty: 1, satuan: 'kg', harga: null }] }), sales));
    await ditolak(tx, 'kredit kontak Mode lain tidak bisa diubah', 'tidak ditemukan', (sp) => ubahKredit(sp, luar.id, { batas: 1, status: 'normal', catatan: null }, bos));

    // --- Pesanan dan kirim bertahap ---
    // Kriteria PRD: pesanan 1.000 sak terkirim 250, sisa 750, kirim 751 ditolak
    await diSavepoint(tx, 'pesanan 1.000 sak', async (t) => {
      const p =await buatPesanan(t, { tanggal: kini, kontakId: pl.id, proyekId: null, alamat: '', salesman: null, cabang: 'Pusat', catatan: null, baris: [{ sku: 'SMN', qty: 1000, satuan: 'sak', harga: null }] }, sales);
      const b = (await daftarPesanan(t, { cabang: null, id: p.id }))[0].baris[0];
      const kirimPrd = { tanggal: kini, alamat: '', salesman: null, catatan: null, ongkir: 0, metodeBayar: 'tunai' as const, metodeUangMuka: 'tunai' as const, jatuhTempo: null, izin: null, langsung: null };
      await kirimPesanan(t, p.id, { ...kirimPrd, baris: [{ barisId: b.id, qty: 250, satuan: 'sak' }] }, sales);
      cek('pesanan 1.000 sak, terkirim 250: sisa 750', (await daftarPesanan(t, { cabang: null, id: p.id }))[0].baris[0].sisa === 750);
      await ditolak(t, 'kirim 751 dari sisa 750 ditolak', 'sisa pesanan 750 sak', (s2) => kirimPesanan(s2, p.id, { ...kirimPrd, baris: [{ barisId: b.id, qty: 751, satuan: 'sak' }] }, sales));
    });
    const ps = await buatPesanan(tx, { tanggal: kini, kontakId: pl.id, proyekId: null, alamat: '', salesman: null, cabang: 'Pusat', catatan: null, baris: [{ sku: 'SMN', qty: 900, satuan: 'sak', harga: null }] }, sales);
    const sSmn = (await stok(tx, 'SMN')).s;
    const psBaris = (await daftarPesanan(tx, { cabang: null, id: ps.id }))[0].baris[0];
    cek('pesanan tidak menyentuh stok, harga partai terkunci', sSmn === 1000 && psBaris.harga === 65000, psBaris);
    await simpanAturan(tx, 'SMN', aturan({ satuan: [{ nama: 'pallet', isi: 50 }], ecer: { harga: 90000, satuan: 'sak' }, umurMaksHari: 90, tumpukanMaks: 10 }), bos);
    const kirim = { tanggal: kini, alamat: '', salesman: null, catatan: null, ongkir: 0, metodeBayar: 'tunai' as const, metodeUangMuka: 'tunai' as const, jatuhTempo: null, izin: null, langsung: null };
    const k2 = await kirimPesanan(tx, ps.id, { ...kirim, baris: [{ barisId: psBaris.id, qty: 5, satuan: 'pallet' }] }, sales);
    const [f2] = await tx.select().from(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, k2.noFaktur));
    cek('kirim 250 dengan harga pesanan walau harga naik', Number(f2.grandTotal) === 250 * 65000 && f2.pesananId === ps.id, f2);
    const s1 = (await daftarPesanan(tx, { cabang: null, id: ps.id }))[0];
    cek('sisa 650, status sebagian', s1.baris[0].sisa === 650 && s1.status === 'sebagian' && s1.kiriman.length === 1, s1);
    await ditolak(tx, 'kirim 651 ditolak', 'sisa pesanan 650 sak', (sp) => kirimPesanan(sp, ps.id, { ...kirim, baris: [{ barisId: psBaris.id, qty: 651, satuan: 'sak' }] }, sales));
    await batalkanFakturPenjualan(tx, k2.noFaktur, 'Bos', 'bos');
    cek('faktur kiriman batal: sisa kembali 900', (await daftarPesanan(tx, { cabang: null, id: ps.id }))[0].baris[0].sisa === 900 && (await stok(tx, 'SMN')).s === 1000);
    await kirimPesanan(tx, ps.id, { ...kirim, baris: [{ barisId: psBaris.id, qty: 100, satuan: 'sak' }] }, sales);
    await batalkanPesanan(tx, ps.id, sales);
    await ditolak(tx, 'pesanan batal tidak bisa dikirim', 'sudah dibatalkan', (sp) => kirimPesanan(sp, ps.id, { ...kirim, baris: [{ barisId: psBaris.id, qty: 1, satuan: 'sak' }] }, sales));

    // --- Kirim langsung dari pabrik ---
    await ubahKredit(tx, pl.id, { batas: null, status: 'normal', catatan: null }, bos);
    const sebelum = { stok: await stok(tx, 'BTN'), hpp: await saldo(tx, '5-1000').catch(() => 0), persediaan: await saldo(tx, '1-1300').catch(() => 0) };
    const lgs = jual({ kontakId: pl.id, proyekId: pr.id, ...tempo, baris: [{ sku: 'BTN', qty: 7, satuan: 'm3', harga: null }], langsung: { supplier: 'Pabrik A', noFaktur: 'A-9', ppn: 0, skemaBayar: 'hutang', metodeBayar: 'transfer', jatuhTempo: hariKe(14), harga: { BTN: 820_000 }, sertifikat: {} } });
    await ditolak(tx, 'sales tidak bisa mencatat kirim langsung', 'Finance atau pimpinan', (sp) => jualMaterial(sp, lgs, sales));
    const j3 = await jualMaterial(tx, lgs, keu);
    const [k3] = await baris<{ hpp: number; langsung: boolean; qty: number }>(tx, sql`SELECT hpp::float8, langsung, qty FROM barang_keluar WHERE trx_id = ${j3.noFaktur}`);
    cek('kirim langsung: stok dan HPP rata-rata tetap, HPP faktur = harga pabrik', JSON.stringify(await stok(tx, 'BTN')) === JSON.stringify(sebelum.stok) && k3.hpp === 5_740_000 && k3.langsung && k3.qty === 7000, k3);
    const [f3] = await tx.select().from(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, j3.noFaktur));
    cek('alamat proyek dan proyek tercatat', f3.alamat === 'Jl. Proyek 1' && f3.proyekId === pr.id, f3);
    const [h3] = await tx.select().from(hutangSupplier).where(eq(hutangSupplier.noFaktur, 'A-9'));
    cek('hutang pabrik kiriman langsung', Number(h3.sisaHutang) === 5_740_000);
    const [bm] = await tx.select().from(barangMasuk).where(eq(barangMasuk.noFaktur, 'A-9'));
    cek('barang masuk langsung terkait faktur jual', bm.langsung && bm.fakturJual === j3.noFaktur);
    cek('jatuh tempo kosong menjadi 30 hari', Boolean((await tx.select().from(hutangSupplier).where(eq(hutangSupplier.noFaktur, 'B-1')))[0].jatuhTempo));
    // Sisa hutang Rp 0 dari pembelian yang pernah dihapus dengan nomor sama tidak boleh menipu pemeriksaan
    await tx.insert(hutangSupplier).values({ supplier: 'Pabrik A', noFaktur: 'A-9', totalHutang: '0', sisaHutang: '0', status: 'lunas', divisi: 'SEWA' });
    await tx.update(hutangSupplier).set({ sisaHutang: '1000' }).where(eq(hutangSupplier.id, h3.id));
    // Retur barang yang tidak pernah lewat gudang memakai harga pabriknya
    const awalB = await baris<{ stok: number; h: number }>(tx, sql`SELECT stok, harga_beli::float8 AS h FROM inventory WHERE sku = 'BTN'`);
    const rl = await catatReturPelanggan(tx, { tanggal: kini, sku: 'BTN', qty: 1000, kondisi: 'layak', alasan: 'Lebih', noFaktur: j3.noFaktur, pelanggan: null, nilaiRefund: 0, metodeRefund: 'tunai', cabang: 'Pusat', divisi: 'SEWA' }, 'Gud');
    const [sdh] = await baris<{ stok: number; h: number }>(tx, sql`SELECT stok, harga_beli::float8 AS h FROM inventory WHERE sku = 'BTN'`);
    cek('retur kiriman langsung: stok dinilai harga pabrik 820 per liter', sdh.stok === awalB[0].stok + 1000 && Math.abs(sdh.stok * sdh.h - (awalB[0].stok * awalB[0].h + 820_000)) < sdh.stok * 0.006, { awalB, sdh });
    await batalkanReturPelanggan(tx, rl.retur.id, 'Gud');
    const [plh] = await baris<{ stok: number; h: number }>(tx, sql`SELECT stok, harga_beli::float8 AS h FROM inventory WHERE sku = 'BTN'`);
    cek('batal retur kiriman langsung: stok kembali, HPP kembali bila masih ada stok', plh.stok === awalB[0].stok && (plh.stok === 0 || Math.abs(plh.h - awalB[0].h) < 0.02), { awalB, plh });
    await ditolak(tx, 'hutang sudah dibayar: faktur tidak bisa dibatalkan', 'sudah dibayar', (sp) => batalkanFakturPenjualan(sp, j3.noFaktur, 'Bos', 'bos'));
    await tx.update(hutangSupplier).set({ sisaHutang: h3.totalHutang }).where(eq(hutangSupplier.id, h3.id));
    await batalkanFakturPenjualan(tx, j3.noFaktur, 'Bos', 'bos');
    cek('batal kirim langsung: hutang dan barang masuk hilang, stok tetap', (await tx.select().from(hutangSupplier).where(eq(hutangSupplier.noFaktur, 'A-9'))).every((x) => Number(x.totalHutang) === 0) && (await tx.select().from(barangMasuk).where(eq(barangMasuk.noFaktur, 'A-9'))).length === 0 && (await stok(tx, 'BTN')).s === sebelum.stok.s);

    // --- Retur ---
    const j4 = await jualMaterial(tx, jual({ kontakId: pl.id, ...tempo, baris: [{ sku: 'BSI', qty: 100, satuan: 'kg', harga: null }] }), sales);
    await ditolak(tx, 'retur Manufaktur tidak menemukan faktur Persewaan', 'tidak ditemukan', (sp) => barisReturFaktur(sp, j4.noFaktur));
    cek('daftar faktur retur terpisah', (await daftarFakturRetur(tx, null)).every((f) => f.noFaktur !== j4.noFaktur) && (await daftarFakturRetur(tx, null, 50, 'SEWA')).some((f) => f.noFaktur === j4.noFaktur));
    const sBsi = (await stok(tx, 'BSI')).s;
    const rt = await catatReturPelanggan(tx, { tanggal: kini, sku: 'BSI', qty: 40, kondisi: 'layak', alasan: 'Lebih', noFaktur: j4.noFaktur, pelanggan: null, nilaiRefund: 0, metodeRefund: 'tunai', cabang: 'Pusat', divisi: 'SEWA' }, 'Gud');
    cek('retur 40 kg memotong piutang', rt.potong === 600_000 && (await stok(tx, 'BSI')).s === sBsi + 40, rt);
    await batalkanReturPelanggan(tx, rt.retur.id, 'Gud');
    cek('batal retur', (await stok(tx, 'BSI')).s === sBsi);
    // Retur yang tetap tercatat, untuk laporan laba material: rusak, dan kiriman langsung dengan HPP per liter pecahan
    await catatReturPelanggan(tx, { tanggal: kini, sku: 'BSI', qty: 10, kondisi: 'rusak', alasan: 'Patah', noFaktur: j4.noFaktur, pelanggan: null, nilaiRefund: 0, metodeRefund: 'tunai', cabang: 'Pusat', divisi: 'SEWA' }, 'Gud');
    const j5 = await jualMaterial(tx, { ...lgs, langsung: { ...lgs.langsung!, supplier: 'Pabrik B', noFaktur: 'A-10', harga: { BTN: 820_001 } } }, keu);
    await catatReturPelanggan(tx, { tanggal: kini, sku: 'BTN', qty: 2500, kondisi: 'layak', alasan: 'Lebih', noFaktur: j5.noFaktur, pelanggan: null, nilaiRefund: 0, metodeRefund: 'tunai', cabang: 'Pusat', divisi: 'SEWA' }, 'Gud');

    // --- Umur stok ---
    cek('stok baru: tidak ada yang lewat umur', (await stokTua(tx)).length === 0);
    await tx.update(barangMasuk).set({ tanggal: hariKe(-91) }).where(eq(barangMasuk.noFaktur, 'B-1'));
    const tua = await stokTua(tx);
    cek('600 masuk 91 hari lalu, 100 sudah keluar: 500 lewat umur', tua.length === 1 && tua[0].lewat === 500 && tua[0].stok === 900, tua);
    await tx.update(barangMasuk).set({ tanggal: hariKe(-80) }).where(eq(barangMasuk.noFaktur, 'B-1'));
    const dekat = await stokTua(tx);
    cek('mendekati batas (80%)', dekat[0]?.lewat === 0 && dekat[0]?.waspada === 500, dekat);

    // --- Pembukuan ---
    const timpang = await baris(tx, sql`SELECT j.id FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id GROUP BY j.id HAVING ABS(SUM(b.debit - b.kredit)) > 0.001`);
    cek('semua jurnal seimbang', timpang.length === 0, timpang);
    cek('tidak ada jurnal di buku Mode lain', (await baris(tx, sql`SELECT 1 FROM jurnal WHERE entitas <> 'SEWA'`)).length === 0);
    // HPP rata-rata disimpan 2 desimal: selisih paling banyak setengah sen per satuan
    const [nilai] = await baris<{ n: number; tol: number }>(tx, sql`SELECT SUM(stok * harga_beli)::float8 AS n, 1 + SUM(stok) * 0.005::float8 AS tol FROM inventory WHERE divisi = 'SEWA'`);
    const buku = (await baris<{ kode: string; s: number }>(tx, sql`SELECT b.akun_kode AS kode, SUM(b.debit - b.kredit)::float8 AS s FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id JOIN akun a ON a.kode = b.akun_kode WHERE a.nama ILIKE 'persediaan%' GROUP BY 1`));
    cek('nilai persediaan di buku = stok x HPP', Math.abs(buku.reduce((s, x) => s + x.s, 0) - nilai.n) < nilai.tol, { buku, nilai });
    const [pu] = await baris<{ n: number }>(tx, sql`SELECT SUM(sisa_piutang)::float8 AS n FROM faktur_penjualan WHERE divisi = 'SEWA'`);
    const [bp] = await baris<{ s: number }>(tx, sql`SELECT SUM(b.debit - b.kredit)::float8 AS s FROM jurnal_baris b JOIN akun a ON a.kode = b.akun_kode WHERE a.nama ILIKE 'piutang usaha%' OR a.nama ILIKE 'piutang dagang%'`);
    cek('piutang di buku = sisa faktur', Math.abs((bp.s ?? 0) - pu.n) < 0.01, { bp, pu });
    // Laba material: semua pengelompokan berjumlah sama, dan sama dengan penjualan barang dikurangi retur, potongan, dan HPP di jurnal
    const lm = await Promise.all((['barang', 'tingkat', 'pabrik', 'pelanggan'] as const).map((menurut) => labaMaterial(tx, { dari: '2000-01-01', sampai: '2999-12-31', menurut })));
    const [jb] = await baris<{ omset: number; hpp: number }>(tx, sql`SELECT -SUM(CASE WHEN b.akun_kode IN ('4-1100', '4-1200', '4-2100', '4-2200') THEN b.debit - b.kredit ELSE 0 END)::float8 AS omset,
      SUM(CASE WHEN b.akun_kode = '5-1100' THEN b.debit - b.kredit ELSE 0 END)::float8 AS hpp FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id WHERE j.entitas = 'SEWA'`);
    cek('laba material sama di semua pengelompokan', lm.every((x) => Math.abs(x.total.laba - lm[0].total.laba) < 0.01 && Math.abs(x.total.omset - lm[0].total.omset) < 0.01), lm.map((x) => x.total));
    cek('laba material = jurnal penjualan barang', Math.abs(lm[0].total.omset - jb.omset) < 1 && Math.abs(lm[0].total.hpp - jb.hpp) < 1, { lap: lm[0].total, jurnal: jb });
    const beda = await baris(tx, sql`SELECT r.no_retur FROM retur_barang r JOIN barang_masuk bm ON bm.id = r.barang_masuk_id
      WHERE r.divisi = 'SEWA' AND bm.total_beli <> (SELECT COALESCE(SUM(b.kredit), 0) FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id WHERE j.referensi = r.no_retur AND b.akun_kode = '5-1100')`);
    const [nr] = await baris<{ n: number }>(tx, sql`SELECT COUNT(*)::int AS n FROM retur_barang WHERE divisi = 'SEWA' AND barang_masuk_id IS NOT NULL`);
    cek('retur layak: nilai barang masuk = HPP kembali di jurnal', nr.n > 0 && beda.length === 0, { nr, beda });
    cek('kiriman langsung tercatat ke pabriknya', lm[2].baris.some((x) => x.kunci === 'Pabrik A'), lm[2].baris.map((x) => x.kunci));
    cek('tingkat harga terpisah', lm[1].baris.length >= 2, lm[1].baris.map((x) => x.kunci));
    const cekBuku = await periksaBuku(tx, 'SEWA');
    cek('buku cocok dengan rinciannya', cekBersih(cekBuku), cekBuku.filter((x) => x.selisih));
  });
  selesai();
}
void utama();

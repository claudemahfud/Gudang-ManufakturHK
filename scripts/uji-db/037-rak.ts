// Stok per rak. Pakai: DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/037-rak.ts
import { and, eq, sql } from 'drizzle-orm';
import { inventory, masterCabang, stokCabang, stokRak } from '@/shared/lib/db/schema';
import { batalkanFakturPenjualan, buatFakturPenjualan } from '@/shared/lib/faktur-penjualan';
import { antreanOpname, belumDitempatkan, buatArea, buatBangunan, buatRak, denah, hapusLorong, opnameRak, pindahRak, rincianRak, tempatkan } from '@/shared/lib/rak';
import { decrementStock, incrementStock } from '@/shared/lib/stock';
import { baris, cek, ditolak, jalankan, selesai, type Tx } from './alat';

const A = 'G1-A-01-1-01', B = 'G1-A-01-1-02', user = 'uji';
const isi = async (tx: Tx, sku: string, kode: string) => (await tx.select().from(stokRak).where(and(eq(stokRak.sku, sku), eq(stokRak.lokasiKode, kode))))[0]?.qty ?? 0;
const belum = async (tx: Tx, sku: string) => (await belumDitempatkan(tx, 'Pusat')).find((b) => b.sku === sku)?.qty ?? 0;
/** Isi rak tidak pernah melebihi stok cabang. */
async function cocok(tx: Tx, nama: string) {
  const salah = await baris(tx, sql`
    SELECT sc.sku, sc.cabang, sc.stok, COALESCE(SUM(s.qty), 0) AS rak FROM stok_cabang sc
    LEFT JOIN (stok_rak s JOIN lokasi_rak l ON l.kode = s.lokasi_kode JOIN bangunan b ON b.id = l.bangunan_id) ON s.sku = sc.sku AND b.cabang = sc.cabang
    GROUP BY sc.sku, sc.cabang, sc.stok HAVING COALESCE(SUM(s.qty), 0) > sc.stok`);
  cek(`isi rak tidak melebihi stok: ${nama}`, salah.length === 0, salah);
}

async function utama() {
  await jalankan(['036_mode_sewa.sql', '037_gudang_rak.sql', '038_alat.sql', '039_pindai_proyek.sql', '040_material.sql', '041_sewa.sql', '042_servis.sql', '043_kunci_buku.sql'], async (tx) => {
    await tx.insert(inventory).values([
      { sku: 'X', namaBarang: 'Semen', divisi: 'SEWA', hargaBeli: '1000', beratGram: 50_000 },
      { sku: 'M', namaBarang: 'Barang Pabrik', divisi: 'MANUFAKTUR', hargaBeli: '1000' },
    ]);
    const masuk = await incrementStock(tx, 'X', 10, 'Pusat');
    cek('incrementStock mengembalikan stok baru', masuk.stok === 10 && masuk.namaBarang === 'Semen', masuk);
    await incrementStock(tx, 'M', 10, 'Pusat');

    const g = await buatBangunan(tx, { kode: 'g1', nama: 'Gudang Satu', cabang: 'Pusat', user });
    await ditolak(tx, 'kode bangunan ganda ditolak', 'sudah dipakai', (sp) => buatBangunan(sp, { kode: 'G1', nama: 'Lain', cabang: 'Pusat', user }));
    const pola = { bangunanId: g.id, lorong: 'A', rakDari: 1, rakSampai: 10, tingkat: 4, posisi: 8, user };
    cek('320 alamat dibuat', (await buatRak(tx, { ...pola, bebanMaksKg: 1500 })).dibuat === 320);
    cek('dibuat ulang: tidak ganda', (await buatRak(tx, { ...pola, bebanMaksKg: null })).dibuat === 0);
    cek('batas beban tidak hilang', (await rincianRak(tx, A))?.bebanMaksKg === 1500);
    await ditolak(tx, 'pola terlalu besar ditolak', 'Paling banyak', (sp) => buatRak(sp, { ...pola, rakSampai: 99, tingkat: 20, bebanMaksKg: null }));

    cek('belum ditempatkan 10', (await belum(tx, 'X')) === 10);
    await tempatkan(tx, { sku: 'X', kode: A, qty: 10, user });
    await ditolak(tx, 'menempatkan melebihi stok ditolak', 'belum ditempatkan', (sp) => tempatkan(sp, { sku: 'X', kode: A, qty: 1, user }));
    await ditolak(tx, 'barang Manufaktur tidak bisa ditempatkan', 'tidak ditemukan', (sp) => tempatkan(sp, { sku: 'M', kode: A, qty: 1, user }));
    await ditolak(tx, 'alamat tidak ada ditolak', 'tidak ditemukan', (sp) => tempatkan(sp, { sku: 'X', kode: 'G9-A-01-1-01', qty: 1, user }));

    const k = await decrementStock(tx, 'X', 4, 'Pusat');
    cek('ambil 4 dari rak A', JSON.stringify(k.ambil) === JSON.stringify([{ kode: A, qty: 4 }]) && (await isi(tx, 'X', A)) === 6, k);
    const m = await decrementStock(tx, 'M', 4, 'Pusat');
    cek('barang tanpa rak: hasil sama seperti dulu', m.stok === 6 && m.ambil.length === 0, m);
    await cocok(tx, 'setelah keluar');

    const f = await buatFakturPenjualan(tx, {
      noFaktur: 'UJI-1', tanggal: new Date(), jatuhTempo: null, pelanggan: 'Budi', pelangganId: null, telepon: null, alamat: null, salesman: null,
      baris: [{ sku: 'X', qty: 1, hargaJual: 1500, diskon: 0, satuan: 'pcs' }], diskonFaktur: 0, ppnPersen: 0, ongkir: 0, metodeBayar: 'tunai', divisi: 'SEWA', cabang: 'Pusat', catatan: null, user,
    });
    cek('faktur memberi tahu rak asal', f.ambil[0]?.kode === A && f.ambil[0].qty === 1 && (await isi(tx, 'X', A)) === 5, f.ambil);
    await cocok(tx, 'setelah faktur');
    await batalkanFakturPenjualan(tx, 'UJI-1', user, null);
    cek('faktur batal: kembali sebagai belum ditempatkan', (await belum(tx, 'X')) === 1 && (await isi(tx, 'X', A)) === 5);
    await cocok(tx, 'setelah batal');
    await tempatkan(tx, { sku: 'X', kode: A, qty: 1, user });

    await ditolak(tx, 'hitungan basi ditolak', 'berubah sejak dihitung', (sp) => opnameRak(sp, { kode: A, items: [{ sku: 'X', tercatat: 9, aktual: 5 }], user }));
    const o = await opnameRak(tx, { kode: A, items: [{ sku: 'X', tercatat: 6, aktual: 5 }], user });
    const [sc] = await tx.select().from(stokCabang).where(eq(stokCabang.sku, 'X'));
    cek('opname 6 menjadi 5: stok turun 1', o.kurang === 1000 && o.lebih === 0 && sc.stok === 5 && (await isi(tx, 'X', A)) === 5 && (await belum(tx, 'X')) === 0, { o, sc });
    const j = await baris<{ akun_kode: string; d: number; k: number }>(tx, sql`SELECT b.akun_kode, b.debit::float8 AS d, b.kredit::float8 AS k FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id WHERE j.sumber = 'OPNAME_RAK' ORDER BY 1`);
    cek('jurnal opname 1-1500 dan 5-1200', j.length === 2 && j[0].akun_kode === '1-1500' && j[0].k === 1000 && j[1].akun_kode === '5-1200' && j[1].d === 1000, j);
    await opnameRak(tx, { kode: A, items: [{ sku: 'X', tercatat: 5, aktual: 7 }], user });
    cek('opname lebih: isi rak dan stok naik', (await isi(tx, 'X', A)) === 7 && (await belum(tx, 'X')) === 0);

    await incrementStock(tx, 'X', 3, 'Pusat'); // 3 belum ditempatkan
    const kurangRak = await opnameRak(tx, { kode: A, items: [{ sku: 'X', tercatat: 7, aktual: 2 }], user });
    cek('opname kurang tidak memakan yang belum ditempatkan', (await isi(tx, 'X', A)) === 2 && (await belum(tx, 'X')) === 3 && kurangRak.kurang === 5000);
    await cocok(tx, 'setelah opname');

    await pindahRak(tx, { sku: 'X', dari: A, ke: B, qty: 2, user });
    cek('pindah seluruh isi', (await isi(tx, 'X', A)) === 0 && (await isi(tx, 'X', B)) === 2);
    await ditolak(tx, 'pindah melebihi isi ditolak', 'hanya 2', (sp) => pindahRak(sp, { sku: 'X', dari: B, ke: A, qty: 3, user }));

    await incrementStock(tx, 'X', 37, 'Pusat');
    const beban = await tempatkan(tx, { sku: 'X', kode: 'G1-A-01-1-03', qty: 38, user });
    cek('peringatan beban satu tingkat, tetap tersimpan', beban.peringatanBeban === 'Beban tingkat ini 2.000 kg dari batas 1.500 kg' && (await isi(tx, 'X', 'G1-A-01-1-03')) === 38, beban);
    const d = await denah(tx, g.id);
    cek('denah: 320 kotak dengan beban tingkat', d.length === 320 && d.find((x) => x.kode === B)?.bebanKg === 2000, d.find((x) => x.kode === B));
    const q = await antreanOpname(tx, 'Pusat', 10);
    cek('antrean: yang belum pernah dihitung di atas, nilai tertinggi dulu', q[0].kode === 'G1-A-01-1-03' && q.length === 2, q);

    await ditolak(tx, 'lorong terisi tidak bisa dihapus', 'masih terisi', (sp) => hapusLorong(sp, { bangunanId: g.id, lorong: 'A', user }));
    await buatArea(tx, { bangunanId: g.id, area: 'LAP', jumlah: 3, user });
    cek('lorong kosong bisa dihapus', (await hapusLorong(tx, { bangunanId: g.id, lorong: 'LAP', user })).dihapus === 3);

    await tx.insert(masterCabang).values({ kodeCabang: 'CB2', namaCabang: 'Dua', divisi: 'SEWA' });
    const g2 = await buatBangunan(tx, { kode: 'G2', nama: 'Gudang Dua', cabang: 'Dua', user });
    await buatArea(tx, { bangunanId: g2.id, area: 'A', jumlah: 1, user });
    await ditolak(tx, 'pindah rak antar cabang ditolak', 'Mutasi Barang', (sp) => pindahRak(sp, { sku: 'X', dari: B, ke: 'G2-A-01', qty: 1, user }));
    const keluar = await decrementStock(tx, 'X', 5, 'Pusat');
    await incrementStock(tx, 'X', 5, 'Dua');
    await ditolak(tx, 'stok cabang lain tidak bisa ditempatkan di sini', 'belum ditempatkan', (sp) => tempatkan(sp, { sku: 'X', kode: A, qty: 5, user }));
    cek('mutasi antar cabang mengambil yang belum ditempatkan dulu', keluar.ambil.reduce((s, r) => s + r.qty, 0) === 3, keluar);
    await cocok(tx, 'setelah mutasi');
  });
  selesai();
}
void utama();

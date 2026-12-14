import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { barangKeluar, diskonRequest, fakturPenjualan, inventory, keuangan, logs, tagihanSewa } from '@/shared/lib/db/schema';
import { BusinessError, decrementStock, incrementStock, wajibSkuMode } from '@/shared/lib/stock';
import { hitungFaktur, LABEL_METODE, type MetodeBayar, PELANGGAN_UMUM, type MetodeUang } from '@/shared/lib/faktur-hitung';
import { fakturPunyaRetur } from '@/shared/lib/retur-pelanggan';
import { AKUN, balikJurnal, barisJurnalAktif, penerimaKas, posting } from '@/shared/lib/jurnal';
import { tanggungKantor } from '@/shared/lib/setoran';
import { batalkanPembelianLangsung } from '@/shared/lib/material-beli';

const rp = (n: number) => Math.round(n * 100) / 100;

// ============================================================
// Faktur Penjualan (grosir). Wajib dipanggil di dalam db.transaction.
// Header di faktur_penjualan; baris barang di barang_keluar (trx_id = no_faktur).
// Pembayaran (tunai / transfer / DP) = kas masuk; sisa = piutang di header.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface BarisInput {
  sku: string; // sudah dinormalisasi
  qty: number; // dalam satuan yang dipilih
  hargaJual: number; // per satuan yang dipilih
  diskon: number;
  satuan: 'pcs' | 'karton';
  isiKarton?: number | null;
  /** Material Persewaan: jumlah dalam satuan dasar bila `qty` memakai satuan lain (mis. 2,5 m3 = 2500 liter). */
  qtyDasar?: number;
  /** Dikirim pabrik ke proyek: stok tidak disentuh, HPP = nilai pembeliannya. */
  hppLangsung?: number;
  ekstra?: Partial<typeof barangKeluar.$inferInsert>;
}

export interface FakturPenjualanInput {
  noFaktur: string;
  tanggal: Date;
  jatuhTempo: Date | null;
  pelanggan: string;
  pelangganId: string | null;
  telepon: string | null;
  alamat: string | null;
  salesman: string | null;
  baris: BarisInput[];
  diskonFaktur: number;
  ppnPersen: number;
  ongkir: number;
  metodeBayar: MetodeBayar;
  dibayar?: number;
  /** Cara uang muka diterima bila metodeBayar 'tempo' (bawaan tunai). */
  metodeUangMuka?: MetodeUang;
  divisi: string;
  cabang: string;
  catatan: string | null;
  user: string;
  /** Akun pendapatan; bawaan Penjualan Faktur (Grosir). Order franchise memakai Penjualan Franchise. */
  akunPendapatan?: string;
  /** Username pembuat faktur: tunai yang diterima akun sales dicatat di Kas di Tangan Sales. */
  username?: string | null;
  ekstra?: Partial<typeof fakturPenjualan.$inferInsert>;
}

export async function buatFakturPenjualan(tx: Tx, f: FakturPenjualanInput) {
  const h = hitungFaktur(f.baris, f);
  if (f.divisi === 'UMKM' && h.sisaPiutang > 0) {
    const nama = f.pelanggan.trim();
    if (!nama || nama.toLowerCase() === PELANGGAN_UMUM.toLowerCase()) {
      throw new BusinessError('Nama pelanggan wajib diisi untuk ngebon (belum lunas)');
    }
  }
  // Cara uang yang benar-benar diterima saat ini
  const caraTerima = f.metodeBayar === 'tempo' ? f.metodeUangMuka ?? 'tunai' : f.metodeBayar;
  // Tempo tanpa jatuh tempo: 30 hari dari tanggal faktur
  const jatuhTempo =
    h.sisaPiutang > 0 ? f.jatuhTempo ?? new Date(f.tanggal.getTime() + 30 * 24 * 60 * 60 * 1000) : null;

  const rows: (typeof barangKeluar.$inferSelect)[] = [];
  const ambil: { sku: string; namaBarang: string; kode: string; qty: number }[] = []; // dari rak mana barang diambil
  let totalHpp = 0;
  for (let i = 0; i < f.baris.length; i++) {
    const b = f.baris[i];
    // Beli kartonan: isi per karton diambil dari master barang, bukan dari klien.
    let isi = 1;
    const [p] = await tx
      .select({ namaBarang: inventory.namaBarang, settingPcs: inventory.settingPcs, pakaiKarton: inventory.pakaiKarton, hargaBeli: inventory.hargaBeli })
      .from(inventory)
      .where(eq(inventory.sku, b.sku));
    if (b.satuan === 'karton') {
      const isiMaster = p?.pakaiKarton && p.settingPcs > 1 ? p.settingPcs : 0;
      const isiForm = Math.floor(Number(b.isiKarton) || 0);
      isi = isiMaster > 1 ? isiMaster : isiForm;
      if (!Number.isFinite(isi) || isi <= 1) {
        throw new BusinessError(`Isi per karton untuk ${b.sku} belum diatur (minimal 2 pcs).`);
      }
      if (isiMaster <= 1 && p) {
        await tx
          .update(inventory)
          .set({ pakaiKarton: true, settingPcs: isi, updatedAt: new Date() })
          .where(eq(inventory.sku, b.sku));
      }
    }
    // Stok & baris barang_keluar selalu dalam pcs (laporan dan pembatalan bergantung pada ini).
    const qtyPcs = b.qtyDasar ?? b.qty * isi;
    // HPP aktual = harga beli rata-rata saat ini x qty pcs
    const langsung = b.hppLangsung !== undefined;
    const hpp = b.hppLangsung ?? rp(qtyPcs * (Number(p?.hargaBeli ?? 0) || 0));
    totalHpp = rp(totalHpp + hpp);
    // Kurangi stok hanya bila masih cukup (aman dari transaksi bersamaan)
    await wajibSkuMode(tx, b.sku, f.divisi);
    const inv = langsung ? { namaBarang: p.namaBarang, ambil: [] } : await decrementStock(tx, b.sku, qtyPcs, f.cabang);
    ambil.push(...inv.ambil.map((a) => ({ sku: b.sku, namaBarang: inv.namaBarang, ...a })));
    const [row] = await tx
      .insert(barangKeluar)
      .values({
        trxId: f.noFaktur,
        tanggal: f.tanggal,
        sku: b.sku,
        namaBarang: inv.namaBarang,
        qty: qtyPcs,
        satuan: 'pcs',
        hargaJual: String(Math.round(((b.hargaJual * b.qty) / qtyPcs) * 100) / 100),
        total: String(h.totalBaris[i]),
        hpp: String(hpp),
        pelanggan: f.pelanggan,
        salesman: f.salesman,
        diskon: String(b.diskon),
        divisi: f.divisi,
        cabang: f.cabang,
        channel: 'GROSIR',
        keterangan: f.catatan,
        createdBy: f.user,
        ...b.ekstra,
        langsung,
      })
      .returning();
    rows.push(row);
  }

  const [faktur] = await tx
    .insert(fakturPenjualan)
    .values({
      noFaktur: f.noFaktur,
      tanggal: f.tanggal,
      jatuhTempo,
      pelanggan: f.pelanggan,
      pelangganId: f.pelangganId,
      telepon: f.telepon,
      alamat: f.alamat,
      salesman: f.salesman,
      subtotal: String(h.subtotal),
      diskonFaktur: String(h.diskonFaktur),
      ppnPersen: String(Math.min(100, Math.max(0, f.ppnPersen || 0))),
      ppn: String(h.ppn),
      ongkir: String(h.ongkir),
      grandTotal: String(h.grandTotal),
      metodeBayar: f.metodeBayar,
      dibayar: String(h.dibayar),
      sisaPiutang: String(h.sisaPiutang),
      status: h.status,
      divisi: f.divisi,
      cabang: f.cabang,
      catatan: f.catatan,
      createdBy: f.user,
      ...f.ekstra,
    })
    .returning();

  if (h.dibayar > 0) {
    await tx.insert(keuangan).values({
      tanggal: f.tanggal,
      jenis: 'masuk',
      kategori: 'Penjualan Grosir',
      jumlah: String(h.dibayar),
      divisi: f.divisi,
      cabang: f.cabang,
      keterangan: `${h.status === 'lunas' ? 'Pelunasan' : 'Uang muka'} faktur ${f.noFaktur} (${LABEL_METODE[caraTerima]}) dari ${f.pelanggan}`,
      referensi: f.noFaktur,
      createdBy: f.user,
    });
  }

  // Jurnal: kas (uang muka/lunas) + piutang + potongan = penjualan + PPN + ongkir; HPP keluar dari persediaan
  const terima = await penerimaKas(tx, f.username, caraTerima, f.divisi);
  await posting(tx, {
    tanggal: f.tanggal,
    divisi: f.divisi,
    cabang: f.cabang,
    sumber: 'FAKTUR',
    referensi: f.noFaktur,
    keterangan: `Faktur ${f.noFaktur} ke ${f.pelanggan} (${LABEL_METODE[f.metodeBayar]})`,
    user: f.user,
    baris: [
      { akun: terima.akun, debit: h.dibayar, sales: terima.sales },
      { akun: AKUN.PIUTANG, debit: h.sisaPiutang },
      { akun: AKUN.POTONGAN_PENJUALAN, debit: h.diskonFaktur },
      { akun: f.akunPendapatan ?? AKUN.PENJUALAN_FAKTUR, kredit: h.subtotal },
      { akun: AKUN.PPN_KELUARAN, kredit: h.ppn },
      { akun: AKUN.PENDAPATAN_ONGKIR, kredit: h.ongkir },
      { akun: AKUN.HPP, debit: totalHpp },
      { akun: AKUN.PERSEDIAAN, kredit: totalHpp },
    ],
  });

  await tx.insert(logs).values({
    user: f.user,
    aksi: 'FAKTUR_PENJUALAN',
    detail: `Faktur ${f.noFaktur} ke ${f.pelanggan}: ${f.baris.length} barang, total Rp ${h.grandTotal.toLocaleString('id-ID')}, dibayar Rp ${h.dibayar.toLocaleString('id-ID')} (${LABEL_METODE[f.metodeBayar]}), sisa piutang Rp ${h.sisaPiutang.toLocaleString('id-ID')}`,
  });

  return { faktur, rows, hitung: h, ambil };
}

/**
 * Batalkan seluruh faktur: semua barisnya dihapus, stok dikembalikan,
 * kas yang sudah diterima dibalik. Return null bila trxId bukan faktur penjualan.
 */
export async function batalkanFakturPenjualan(tx: Tx, noFaktur: string, user: string, username: string | null) {
  const [sewa] = await tx.select({ id: tagihanSewa.id }).from(tagihanSewa).where(eq(tagihanSewa.noFaktur, noFaktur)).limit(1);
  if (sewa) throw new BusinessError(`${noFaktur} adalah tagihan sewa. Batalkan dari halaman kontraknya.`, 409);
  // Stok & uang yang sudah diretur akan terhitung dua kali bila faktur dibatalkan utuh
  if (await fakturPunyaRetur(tx, noFaktur)) {
    const [f] = await tx.select({ divisi: fakturPenjualan.divisi }).from(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, noFaktur)).limit(1);
    throw new BusinessError(`Faktur ${noFaktur} punya retur pelanggan. Batalkan returnya dulu di menu ${f?.divisi === 'SEWA' ? 'Barang Masuk atau Barang Rusak' : 'Retur Barang'}.`);
  }
  // Hapus header dulu & ambil barisnya: dua pembatalan bersamaan, hanya satu yang jalan
  const [faktur] = await tx.delete(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, noFaktur)).returning();
  if (!faktur) return null;

  const rows = await tx.delete(barangKeluar).where(eq(barangKeluar.trxId, noFaktur)).returning();
  for (const r of rows) if (!r.langsung) await incrementStock(tx, r.sku, r.qty, r.cabang);
  if (rows.some((r) => r.langsung)) await batalkanPembelianLangsung(tx, noFaktur, username ?? user);
  await tx.update(diskonRequest).set({ dipakai: null }).where(eq(diskonRequest.dipakai, noFaktur)); // harga nego bisa dipakai lagi

  // dibayar di header sudah termasuk semua cicilan, jadi seluruh kas faktur ikut dibalik
  const dibayar = Number(faktur.dibayar) || 0;
  if (dibayar > 0) {
    await tx.insert(keuangan).values({
      tanggal: new Date(),
      jenis: 'keluar',
      kategori: 'Pembatalan Penjualan Grosir',
      jumlah: String(dibayar),
      divisi: faktur.divisi,
      cabang: faktur.cabang,
      keterangan: `Pembatalan faktur ${noFaktur} (${faktur.pelanggan}): pengembalian pembayaran`,
      referensi: noFaktur,
      createdBy: username,
    });
  }

  // Tunai faktur yang sudah disetor penjual dikembalikan dari Kas kantor, bukan dari saldonya
  const SUMBER_FAKTUR = ['FAKTUR', 'BAYAR_PIUTANG', 'VERIFIKASI'];
  const dipegang = new Map<string, number>();
  for (const b of await barisJurnalAktif(tx, noFaktur, SUMBER_FAKTUR)) {
    if (b.akunKode === AKUN.KAS_SALES && b.sales) {
      dipegang.set(b.sales, (dipegang.get(b.sales) ?? 0) + Number(b.debit) - Number(b.kredit));
    }
  }
  // urut: dua pembatalan bersamaan mengunci penjual dengan urutan yang sama
  for (const sales of [...dipegang.keys()].sort()) {
    await tanggungKantor(tx, { divisi: faktur.divisi, cabang: faktur.cabang, referensi: noFaktur, user: username ?? user }, sales, dipegang.get(sales)!);
  }

  // Balik jurnal faktur & semua pembayaran piutangnya (kas yang dibalik = dibayar di header)
  await balikJurnal(tx, {
    referensi: noFaktur,
    sumber: SUMBER_FAKTUR,
    keterangan: `Pembatalan faktur ${noFaktur} (${faktur.pelanggan})`,
    user: username ?? user,
  });

  await tx.insert(logs).values({
    user,
    aksi: 'BATAL_FAKTUR_PENJUALAN',
    detail: `Membatalkan faktur ${noFaktur} (${faktur.pelanggan}): ${rows.length} barang dikembalikan ke stok, Rp ${dibayar.toLocaleString('id-ID')} dibalik dari kas`,
  });

  return { faktur, rows };
}

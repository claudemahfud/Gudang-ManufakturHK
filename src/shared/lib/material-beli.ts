import { and, asc, desc, eq, getTableColumns, gt, inArray, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { barangMasuk, hargaPabrik, hutangSupplier, inventory, keuangan, kontak, logs, poLoading, poLoadingItems, satuanBarang, sertifikatMaterial } from '@/shared/lib/db/schema';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import { catatBarangMasuk, catatPembayaranPembelian, resolveJatuhTempo, type MetodeBeli } from '@/shared/lib/barang-masuk';
import { hapusHutang } from '@/shared/lib/hutang';
import { AKUN, akunKas, posting } from '@/shared/lib/jurnal';
import { daftarSatuan, keDasar, tulisJumlah } from '@/shared/lib/material-hitung';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { getPengaturan } from '@/shared/lib/pengaturan';
import { PO_STATUS } from '@/shared/lib/po-status';
import { BusinessError } from '@/shared/lib/stock';

// ============================================================
// Pembelian material Mode Persewaan: PO, harga per pabrik, penerimaan, sertifikat.
// Stok, HPP, kas, hutang, dan jurnal tetap lewat barang-masuk.ts. Fungsi tulis wajib di dalam db.transaction.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

export interface PelakuMaterial {
  nama: string;
  username: string;
  /** Direktur Utama / Manager: boleh menyetujui harga dan kredit di luar ketentuan. */
  pimpinan: boolean;
  lihatModal: boolean;
}

const rp = (n: number) => Math.round(n * 100) / 100;
export const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

/** Barang Persewaan beserta satuannya. */
export async function wajibBarang(ex: Executor, sku: string) {
  const [b] = await ex.select().from(inventory).where(and(eq(inventory.sku, sku), eq(inventory.divisi, 'SEWA'))).limit(1);
  if (!b) throw new BusinessError(`Barang ${sku || '(kosong)'} tidak ditemukan`, 404);
  return { ...b, satuan: await ex.select({ nama: satuanBarang.nama, isi: satuanBarang.isi }).from(satuanBarang).where(eq(satuanBarang.sku, sku)).orderBy(asc(satuanBarang.nama)) };
}
export type BarangMaterial = Awaited<ReturnType<typeof wajibBarang>>;

/** Jumlah dan satuan dari formulir menjadi satuan dasar. Isi dari formulir hanya dipakai satuan yang isinya berubah-ubah. */
export function ukur(b: BarangMaterial, p: { qty: number; satuan: string; isi?: number | null }) {
  const s = daftarSatuan(b).find((x) => x.nama === p.satuan);
  if (!s) throw new BusinessError(`Satuan ${p.satuan || '(kosong)'} tidak ada untuk ${b.namaBarang}`);
  const isi = s.isi ?? p.isi;
  if (!isi || !(isi > 0) || isi > 1e9) throw new BusinessError(`Isi 1 ${s.nama} ${b.namaBarang} wajib diisi`);
  const dasar = b.satuanDasar || 'pcs';
  const qtyDasar = keDasar(p.qty, isi);
  if (qtyDasar === null) throw new BusinessError(`Jumlah ${b.namaBarang} harus lebih dari 0 dan menjadi ${dasar} bulat`);
  return { qty: p.qty, satuan: s.nama, isi, qtyDasar };
}

async function wajibPabrik(ex: Executor, nama: string) {
  const [s] = await ex.select({ nama: kontak.nama }).from(kontak).where(and(eq(kontak.nama, nama), eq(kontak.divisi, 'SEWA'), inArray(kontak.tipe, ['supplier', 'keduanya']))).limit(1);
  if (!s) throw new BusinessError('Pabrik / suplier tidak ada di Kontak');
  return s.nama;
}

// ---------- Harga per pabrik ----------

/** Harga terbaru tiap pabrik, termurah per satuan dasar lebih dulu. Hanya untuk role yang melihat harga modal. */
export async function bandingPabrik(ex: Executor, sku: string) {
  const semua = await ex.selectDistinctOn([hargaPabrik.supplier]).from(hargaPabrik)
    .where(and(eq(hargaPabrik.sku, sku), sql`${hargaPabrik.berlakuSejak} <= (now() AT TIME ZONE 'Asia/Jakarta')::date`))
    .orderBy(hargaPabrik.supplier, desc(hargaPabrik.berlakuSejak), desc(hargaPabrik.createdAt));
  return semua.sort((a, b) => a.harga / a.isi - b.harga / b.isi);
}

export const riwayatPabrik = (ex: Executor, sku: string) =>
  ex.select().from(hargaPabrik).where(eq(hargaPabrik.sku, sku)).orderBy(desc(hargaPabrik.berlakuSejak), desc(hargaPabrik.createdAt)).limit(50);

export async function catatHargaPabrik(tx: Tx, p: { sku: string; supplier: string; harga: number; satuan: string; isi?: number | null; waktuKirimHari: number | null; berlakuSejak: string }, pelaku: PelakuMaterial) {
  const b = await wajibBarang(tx, p.sku);
  const u = ukur(b, { qty: 1e4, satuan: p.satuan, isi: p.isi });
  if (!(p.harga > 0) || p.harga > 1e12) throw new BusinessError('Harga pabrik harus lebih dari 0');
  if (p.waktuKirimHari !== null && (!Number.isInteger(p.waktuKirimHari) || p.waktuKirimHari < 0 || p.waktuKirimHari > 365)) throw new BusinessError('Waktu kirim harus 0 sampai 365 hari');
  const supplier = await wajibPabrik(tx, p.supplier);
  await tx.insert(hargaPabrik).values({ sku: p.sku, supplier, harga: rp(p.harga), satuan: u.satuan, isi: u.isi, waktuKirimHari: p.waktuKirimHari, berlakuSejak: p.berlakuSejak, createdBy: pelaku.nama.slice(0, 50) });
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'HARGA_PABRIK', detail: `${b.namaBarang} dari ${supplier}: ${rupiah(p.harga)} per ${u.satuan}` });
}

/** Harga untuk yang tidak boleh melihat modal: harga pabrik terbaru, lalu harga beli di Master Barang. Per satuan dasar. */
async function hargaOtomatis(ex: Executor, b: BarangMaterial, supplier: string) {
  const h = (await bandingPabrik(ex, b.sku)).find((x) => x.supplier === supplier);
  return h ? h.harga / h.isi : Number(b.hargaBeli) || 0;
}

// ---------- PO ----------

export interface BarisBeli { sku: string; qty: number; satuan: string; isi?: number | null; /** per satuan; null = diisi sistem */ harga: number | null }

async function hargaBaris(tx: Tx, b: BarangMaterial, u: { satuan: string; isi: number }, harga: number | null, supplier: string, pelaku: PelakuMaterial) {
  if (harga !== null && pelaku.lihatModal) {
    if (!(harga > 0) || harga > 1e12) throw new BusinessError(`Harga beli ${b.namaBarang} harus lebih dari 0`);
    return harga;
  }
  return (await hargaOtomatis(tx, b, supplier)) * u.isi;
}

export async function buatPo(tx: Tx, p: { tanggal: Date; supplier: string; cabang: string; catatan: string | null; baris: BarisBeli[] }, pelaku: PelakuMaterial) {
  if (!p.baris.length || p.baris.length > 100) throw new BusinessError('Isi 1 sampai 100 barang');
  const supplier = await wajibPabrik(tx, p.supplier);
  const noPo = await nomorUrut(tx, 'PO', p.tanggal);
  const [po] = await tx.insert(poLoading).values({ noPo, tanggal: p.tanggal, supplier, status: PO_STATUS.PROSES, cabang: p.cabang, catatan: p.catatan, divisi: 'SEWA', createdBy: pelaku.nama.slice(0, 50) }).returning();
  for (const r of p.baris) {
    const b = await wajibBarang(tx, r.sku);
    const u = ukur(b, r);
    await tx.insert(poLoadingItems).values({
      poLoadingId: po.id, sku: b.sku, namaBarang: b.namaBarang, qtyOrder: u.qtyDasar, satuan: 'pcs',
      satuanInput: u.satuan, isi: u.isi, harga: rp(await hargaBaris(tx, b, u, r.harga, supplier, pelaku)),
    });
  }
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'BUAT_PO_LOADING', detail: `Menerbitkan ${noPo} ke ${supplier} (Persewaan)` });
  return { id: po.id, noPo };
}

export async function daftarPo(ex: Executor, p: { cabang: string | null; lihatModal: boolean }) {
  const po = await ex.select().from(poLoading).where(and(eq(poLoading.divisi, 'SEWA'), p.cabang ? eq(poLoading.cabang, p.cabang) : undefined)).orderBy(desc(poLoading.createdAt)).limit(100);
  const item = po.length ? await ex.select({ ...getTableColumns(poLoadingItems), dasar: inventory.satuanDasar }).from(poLoadingItems).leftJoin(inventory, eq(inventory.sku, poLoadingItems.sku)).where(inArray(poLoadingItems.poLoadingId, po.map((x) => x.id))) : [];
  return po.map((x) => ({ ...x, items: item.filter((i) => i.poLoadingId === x.id).map((i) => ({ ...i, harga: p.lihatModal ? i.harga : null })) }));
}

export async function batalkanPo(tx: Tx, id: string, pelaku: PelakuMaterial) {
  const [po] = await tx.select().from(poLoading).where(and(eq(poLoading.id, id), eq(poLoading.divisi, 'SEWA'))).for('update').limit(1);
  if (!po) throw new BusinessError('PO tidak ditemukan', 404);
  if (po.status !== PO_STATUS.PROSES && po.status !== PO_STATUS.SEBAGIAN) throw new BusinessError('PO ini sudah selesai atau dibatalkan');
  await tx.update(poLoading).set({ status: PO_STATUS.BATAL, updatedAt: new Date() }).where(eq(poLoading.id, id));
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'UPDATE_PO_LOADING', detail: `Batalkan ${po.noPo}` });
}

/** Status PO mengikuti jumlah diterima. Dipanggil setelah menerima atau menghapus penerimaan. */
async function segarkanPo(tx: Tx, poId: string) {
  const [po] = await tx.select().from(poLoading).where(eq(poLoading.id, poId)).for('update').limit(1);
  if (!po || po.status === PO_STATUS.BATAL) return;
  const item = await tx.select().from(poLoadingItems).where(eq(poLoadingItems.poLoadingId, poId));
  const status = item.every((i) => i.qtyTerima >= i.qtyOrder) ? PO_STATUS.SELESAI : item.some((i) => i.qtyTerima > 0) ? PO_STATUS.SEBAGIAN : PO_STATUS.PROSES;
  await tx.update(poLoading).set({ status, updatedAt: new Date() }).where(eq(poLoading.id, poId));
}

/** Penerimaan dihapus: jumlah diterima di PO ikut berkurang. */
export async function kurangiTerimaPo(tx: Tx, poItemId: string, qty: number) {
  const [i] = await tx.update(poLoadingItems).set({ qtyTerima: sql`GREATEST(0, ${poLoadingItems.qtyTerima} - ${qty})` }).where(eq(poLoadingItems.id, poItemId)).returning();
  if (i) await segarkanPo(tx, i.poLoadingId);
}

// ---------- Penerimaan ----------

export interface TerimaInput {
  tanggal: Date;
  supplier: string;
  noFaktur: string | null;
  poId: string | null;
  baris: (BarisBeli & { poItemId?: string | null; sertifikat?: { nama: string; data: string }[] })[];
  /** Nilai PPN di faktur pajak pabrik, di luar harga barang. */
  ppn: number;
  skemaBayar: 'lunas' | 'hutang';
  metodeBayar: MetodeBeli;
  jatuhTempo: Date | null;
  cabang: string;
  keterangan: string | null;
  /** Nomor faktur penjualan bila barang dikirim pabrik langsung ke proyek. */
  fakturJual?: string;
}

export async function terimaMaterial(tx: Tx, p: TerimaInput, pelaku: PelakuMaterial) {
  if (!p.baris.length || p.baris.length > 100) throw new BusinessError('Isi 1 sampai 100 barang yang diterima');
  if (!(p.ppn >= 0) || p.ppn > 1e12) throw new BusinessError('Nilai PPN tidak valid');
  if (p.ppn > 0 && !pelaku.lihatModal) throw new BusinessError('PPN pembelian diisi oleh Finance atau pimpinan', 403);
  const supplier = await wajibPabrik(tx, p.supplier);
  const jatuhTempo = resolveJatuhTempo(p.skemaBayar, p.tanggal, p.jatuhTempo);
  const noFaktur = p.noFaktur?.slice(0, 100) || (await nomorUrut(tx, 'BM', p.tanggal));
  // Hutang dan pembatalan dicari lewat pabrik + nomor faktur, jadi nomor yang sama tidak boleh dicatat dua kali
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`beli-sewa:${supplier}:${noFaktur}`}))`);
  const [ada] = await tx.select({ id: barangMasuk.id }).from(barangMasuk).where(and(eq(barangMasuk.divisi, 'SEWA'), eq(barangMasuk.supplier, supplier), eq(barangMasuk.noFaktur, noFaktur))).limit(1);
  const [adaHutang] = await tx.select({ id: hutangSupplier.id }).from(hutangSupplier).where(and(eq(hutangSupplier.divisi, 'SEWA'), eq(hutangSupplier.supplier, supplier), eq(hutangSupplier.noFaktur, noFaktur), gt(hutangSupplier.totalHutang, '0'))).limit(1);
  if (ada || adaHutang) throw new BusinessError(`Faktur ${noFaktur} dari ${supplier} sudah dicatat`, 409);

  let poItem: (typeof poLoadingItems.$inferSelect)[] = [];
  if (p.poId) {
    const [po] = await tx.select().from(poLoading).where(and(eq(poLoading.id, p.poId), eq(poLoading.divisi, 'SEWA'))).for('update').limit(1);
    if (!po) throw new BusinessError('PO tidak ditemukan', 404);
    if (po.status !== PO_STATUS.PROSES && po.status !== PO_STATUS.SEBAGIAN) throw new BusinessError('PO ini sudah selesai atau dibatalkan');
    if (po.supplier !== supplier || po.cabang !== p.cabang) throw new BusinessError('Pabrik atau cabang berbeda dengan PO');
    poItem = await tx.select().from(poLoadingItems).where(eq(poLoadingItems.poLoadingId, p.poId));
  }

  const kreditPpn = p.ppn > 0 && (await getPengaturan(tx)).sewaPpn;
  const siap: { b: BarangMaterial; u: ReturnType<typeof ukur>; r: TerimaInput['baris'][number]; item?: typeof poItem[number]; nilai: number; harga: number }[] = [];
  // urut SKU: dua penerimaan bersamaan mengunci barang dengan urutan yang sama
  for (const r of [...p.baris].sort((x, y) => x.sku.localeCompare(y.sku))) {
    const b = await wajibBarang(tx, r.sku);
    const u = ukur(b, r);
    const item = r.poItemId ? poItem.find((i) => i.id === r.poItemId && i.sku === b.sku) : undefined;
    if (r.poItemId && !item) throw new BusinessError(`${b.namaBarang} tidak ada di PO ini`);
    // Satuan yang isinya berubah (mis. rit) boleh lebih dari pesanan; lainnya tidak, agar penerimaan ganda tertolak
    if (item && daftarSatuan(b).find((s) => s.nama === u.satuan)?.isi !== null) {
      const sudah = siap.filter((x) => x.item?.id === item.id).reduce((s, x) => s + x.u.qtyDasar, item.qtyTerima);
      if (sudah + u.qtyDasar > item.qtyOrder) throw new BusinessError(`${b.namaBarang} tinggal ${tulisJumlah(Math.max(0, item.qtyOrder - sudah), b.satuanDasar || 'pcs')} di PO ini. Catat kelebihannya sebagai barang masuk tanpa PO.`, 409);
    }
    if (b.wajibSertifikat && !r.sertifikat?.length) throw new BusinessError(`Sertifikat ${b.namaBarang} wajib dilampirkan`);
    const dariPo = r.harga === null || !pelaku.lihatModal ? item?.harga && item.isi ? (item.harga / item.isi) * u.isi : null : null;
    const harga = dariPo ?? (await hargaBaris(tx, b, u, r.harga, supplier, pelaku));
    siap.push({ b, u, r, item, harga, nilai: rp(harga * u.qty) });
  }
  const nilaiBarang = rp(siap.reduce((s, x) => s + x.nilai, 0));
  const total = rp(nilaiBarang + p.ppn);

  let sisaPpn = rp(p.ppn);
  const hasil: { sku: string; namaBarang: string; qty: number; nilai: number }[] = [];
  for (const [i, x] of siap.entries()) {
    // PPN dibagi menurut nilai; sisa pembulatan masuk baris terakhir
    const ppn = i === siap.length - 1 ? sisaPpn : nilaiBarang > 0 ? rp((p.ppn * x.nilai) / nilaiBarang) : 0;
    sisaPpn = rp(sisaPpn - ppn);
    const nilai = rp(x.nilai + (kreditPpn ? 0 : ppn)); // sakelar PPN mati: PPN menjadi bagian harga beli
    const { row } = await catatBarangMasuk(tx, {
      tanggal: p.tanggal, sku: x.b.sku, namaBarang: x.b.namaBarang, qty: x.u.qtyDasar, satuan: 'pcs', hargaBeli: nilai / x.u.qtyDasar, totalBeli: nilai,
      supplier, noFaktur, skemaBayar: p.skemaBayar, jatuhTempo, metodeBayar: p.metodeBayar, divisi: 'SEWA', cabang: p.cabang,
      keterangan: p.keterangan, user: pelaku.nama.slice(0, 50), langsung: Boolean(p.fakturJual),
      ekstra: { satuan: x.b.satuanDasar || 'pcs', satuanInput: x.u.satuan, qtyInput: x.u.qty, ppn: kreditPpn ? ppn : 0, fakturJual: p.fakturJual ?? null, poItemId: x.item?.id ?? null },
    });
    for (const s of x.r.sertifikat ?? []) await tx.insert(sertifikatMaterial).values({ barangMasukId: row.id, nama: s.nama.slice(0, 150), data: s.data, oleh: pelaku.nama.slice(0, 50) });
    if (x.item) await tx.update(poLoadingItems).set({ qtyTerima: sql`${poLoadingItems.qtyTerima} + ${x.u.qtyDasar}` }).where(eq(poLoadingItems.id, x.item.id));
    // Harga yang diketik menjadi riwayat harga pabrik bila berbeda dengan yang terakhir
    if (pelaku.lihatModal && x.r.harga !== null && x.harga > 0) {
      const lama = (await bandingPabrik(tx, x.b.sku)).find((h) => h.supplier === supplier);
      if (!lama || Math.abs(lama.harga / lama.isi - x.harga / x.u.isi) > 1e-6) {
        await tx.insert(hargaPabrik).values({ sku: x.b.sku, supplier, harga: rp(x.harga), satuan: x.u.satuan, isi: x.u.isi, waktuKirimHari: lama?.waktuKirimHari ?? null, berlakuSejak: tanggalWib(p.tanggal), createdBy: pelaku.nama.slice(0, 50) });
      }
    }
    hasil.push({ sku: x.b.sku, namaBarang: x.b.namaBarang, qty: x.u.qtyDasar, nilai });
  }
  if (p.poId) await segarkanPo(tx, p.poId);

  const uraian = siap.map((x) => `${x.b.namaBarang} ${x.u.qty.toLocaleString('id-ID')} ${x.u.satuan}`).join(', ');
  await catatPembayaranPembelian(tx, {
    tanggal: p.tanggal, total, ppn: kreditPpn ? rp(p.ppn) : 0, supplier, noFaktur, skemaBayar: p.skemaBayar, jatuhTempo,
    metodeBayar: p.metodeBayar, divisi: 'SEWA', cabang: p.cabang, uraian, user: pelaku.nama.slice(0, 50),
  });
  await tx.insert(logs).values({ user: pelaku.nama, aksi: p.fakturJual ? 'KIRIM_LANGSUNG_PABRIK' : 'TAMBAH_BARANG_MASUK', detail: `${noFaktur} dari ${supplier}: ${uraian}${p.fakturJual ? `, langsung untuk faktur ${p.fakturJual}` : ''}` });
  return { noFaktur, supplier, total, baris: hasil, hargaNol: hasil.some((h) => h.nilai === 0) };
}

/** Faktur kiriman langsung dibatalkan: pembelian dari pabriknya ikut dibatalkan. Stok tidak pernah berubah. */
export async function batalkanPembelianLangsung(tx: Tx, fakturJual: string, user: string) {
  const rows = await tx.delete(barangMasuk).where(and(eq(barangMasuk.fakturJual, fakturJual), eq(barangMasuk.langsung, true))).returning();
  if (!rows.length) return;
  const r = rows[0]; // satu faktur penjualan langsung = satu faktur pabrik
  const ppn = rp(rows.reduce((s, x) => s + x.ppn, 0));
  const barang = rp(rows.reduce((s, x) => s + Number(x.totalBeli), 0));
  const total = rp(barang + ppn);
  for (const x of rows) if (x.poItemId) await kurangiTerimaPo(tx, x.poItemId, x.qty);
  if (total <= 0) return;
  let akunLawan: string = akunKas(r.metodeBayar);
  if (r.skemaBayar === 'hutang') {
    const [h] = await tx.select({ id: hutangSupplier.id }).from(hutangSupplier)
      .where(and(eq(hutangSupplier.divisi, 'SEWA'), eq(hutangSupplier.supplier, r.supplier), eq(hutangSupplier.noFaktur, r.noFaktur ?? ''), gt(hutangSupplier.totalHutang, '0'))).limit(1);
    if (!h || !(await hapusHutang(tx, h.id, 'Penerimaan dibatalkan'))) throw new BusinessError(`Hutang ke ${r.supplier} untuk kiriman ini sudah dibayar. Batalkan pembayarannya dulu di menu Hutang.`);
    akunLawan = AKUN.HUTANG_USAHA;
  } else {
    await tx.insert(keuangan).values({
      tanggal: new Date(), jenis: 'masuk', kategori: 'Pembatalan Pembelian', jumlah: String(total), divisi: 'SEWA', cabang: r.cabang,
      keterangan: `Pembatalan kiriman langsung ${r.noFaktur} dari ${r.supplier} (faktur ${fakturJual})`, createdBy: user.slice(0, 50),
    });
  }
  await posting(tx, {
    tanggal: new Date(), divisi: 'SEWA', cabang: r.cabang, sumber: 'BATAL_PEMBELIAN', referensi: r.noFaktur ?? r.id,
    keterangan: `Batal kiriman langsung ${r.noFaktur} dari ${r.supplier}, faktur ${fakturJual}`, user,
    baris: [{ akun: akunLawan, debit: total }, { akun: AKUN.PERSEDIAAN, kredit: barang }, { akun: AKUN.PPN_MASUKAN, kredit: ppn }],
  });
}

import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { fakturPenjualan, hutangBayar, hutangSupplier, inventory, logs, saldoAwal } from '@/shared/lib/db/schema';
import { BusinessError, decrementStock, incrementStock, wajibSkuMode } from '@/shared/lib/stock';
import { AKUN, akunKas, balikSatuJurnal, posting, type BarisJurnal } from '@/shared/lib/jurnal';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { rp, rupiah, wajibAkunUang, wajibNominal, type AkunUang } from '@/shared/lib/uang';

// ============================================================
// SALDO AWAL (Mode UMKM). Tidak mengubah laba (lawannya ekuitas). Saldo & mutasi uang: lihat uang.ts.
// Fungsi tulis wajib dipanggil di dalam db.transaction.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

async function jurnalUmkm(tx: Tx, p: { sumber: string; referensi: string | null; keterangan: string; tanggal: Date; user: string; baris: BarisJurnal[] }) {
  return posting(tx, { ...p, divisi: 'UMKM', cabang: 'Pusat' });
}

// ---------- Saldo Awal ----------

async function simpanSaldoAwal(tx: Tx, v: { jenis: string; uraian: string; sku?: string; qty?: number; jumlah: number; rujukan?: string; jurnalId?: string | null; user: string }) {
  const [row] = await tx
    .insert(saldoAwal)
    .values({ jenis: v.jenis, uraian: v.uraian.slice(0, 250), sku: v.sku, qty: v.qty, jumlah: String(v.jumlah), rujukan: v.rujukan, jurnalId: v.jurnalId ?? null, dibuatOleh: v.user.slice(0, 50) })
    .returning();
  await tx.insert(logs).values({ user: v.user, aksi: 'SALDO_AWAL', detail: `${v.jenis}: ${v.uraian}`.slice(0, 500) });
  return row;
}

export async function saldoAwalStok(tx: Tx, p: { sku: string; qtyPcs: number; hargaBeliPcs: number; user: string }) {
  if (!Number.isInteger(p.qtyPcs) || p.qtyPcs <= 0) throw new BusinessError('Jumlah stok harus lebih dari 0');
  const harga = rp(p.hargaBeliPcs);
  if (!Number.isFinite(harga) || harga < 0) throw new BusinessError('Harga modal tidak valid');
  await wajibSkuMode(tx, p.sku, 'UMKM');
  const [inv] = await tx.select().from(inventory).where(eq(inventory.sku, p.sku)).for('update').limit(1);
  if (!inv) throw new BusinessError(`Barang dengan SKU ${p.sku} tidak ditemukan`, 404);
  // HPP rata-rata tertimbang, sama seperti Barang Masuk
  const stokLama = Math.max(0, Number(inv.stok) || 0);
  const hargaLama = Number(inv.hargaBeli) || 0;
  const hargaBaru = stokLama > 0 && hargaLama > 0 ? rp((stokLama * hargaLama + p.qtyPcs * harga) / (stokLama + p.qtyPcs)) : harga;
  await tx.update(inventory).set({ hargaBeli: String(hargaBaru), updatedAt: new Date() }).where(eq(inventory.sku, p.sku));
  await incrementStock(tx, p.sku, p.qtyPcs, 'Pusat');
  const nilai = rp(p.qtyPcs * harga);
  const jurnalId = await jurnalUmkm(tx, {
    sumber: 'SALDO_AWAL', referensi: p.sku, keterangan: `Saldo awal stok ${inv.namaBarang} x${p.qtyPcs}`, tanggal: new Date(), user: p.user,
    baris: [{ akun: AKUN.PERSEDIAAN, debit: nilai }, { akun: AKUN.MODAL, kredit: nilai }],
  });
  return simpanSaldoAwal(tx, { jenis: 'stok', uraian: `${inv.namaBarang} x${p.qtyPcs} @ ${rupiah(harga)}`, sku: p.sku, qty: p.qtyPcs, jumlah: nilai, jurnalId, user: p.user });
}

export async function saldoAwalUang(tx: Tx, p: { akun: AkunUang; jumlah: number; user: string }) {
  const akun = wajibAkunUang(p.akun);
  const jumlah = wajibNominal(p.jumlah);
  const nama = akun === 'tunai' ? 'Tunai' : akun === 'transfer' ? 'Bank' : 'QRIS';
  const jurnalId = await jurnalUmkm(tx, {
    sumber: 'SALDO_AWAL', referensi: null, keterangan: `Saldo awal uang ${nama}`, tanggal: new Date(), user: p.user,
    baris: [{ akun: akunKas(akun), debit: jumlah }, { akun: AKUN.MODAL, kredit: jumlah }],
  });
  return simpanSaldoAwal(tx, { jenis: 'uang', uraian: `Uang ${nama}`, jumlah, jurnalId, user: p.user });
}

const tempoDari = (tanggal: Date, jatuhTempo: Date | null) => jatuhTempo ?? new Date(tanggal.getTime() + 30 * 24 * 60 * 60 * 1000);

export async function saldoAwalHutang(tx: Tx, p: { supplier: string; jumlah: number; tanggal: Date; jatuhTempo: Date | null; user: string }) {
  const supplier = p.supplier.trim().slice(0, 150);
  if (!supplier) throw new BusinessError('Nama suplier wajib diisi');
  if (Number.isNaN(p.tanggal.getTime())) throw new BusinessError('Tanggal tidak valid');
  const jumlah = wajibNominal(p.jumlah);
  const noFaktur = await nomorUrut(tx, 'SAW', p.tanggal);
  const [h] = await tx
    .insert(hutangSupplier)
    .values({ supplier, noFaktur, tanggal: p.tanggal, jatuhTempo: tempoDari(p.tanggal, p.jatuhTempo), totalHutang: String(jumlah), sisaHutang: String(jumlah), status: 'belum_lunas', divisi: 'UMKM', catatan: 'Saldo awal' })
    .returning({ id: hutangSupplier.id });
  const jurnalId = await jurnalUmkm(tx, {
    sumber: 'SALDO_AWAL', referensi: noFaktur, keterangan: `Saldo awal hutang ke ${supplier}`, tanggal: p.tanggal, user: p.user,
    baris: [{ akun: AKUN.MODAL, debit: jumlah }, { akun: AKUN.HUTANG_USAHA, kredit: jumlah }],
  });
  return simpanSaldoAwal(tx, { jenis: 'hutang', uraian: `Hutang lama ke ${supplier} (${noFaktur})`, jumlah, rujukan: h.id, jurnalId, user: p.user });
}

/** Bon lama pelanggan = faktur tanpa barang, sehingga bisa dicicil di Hutang Pelanggan seperti biasa. */
export async function saldoAwalBon(tx: Tx, p: { pelanggan: string; telepon: string | null; jumlah: number; tanggal: Date; jatuhTempo: Date | null; user: string }) {
  const pelanggan = p.pelanggan.trim().slice(0, 150);
  if (!pelanggan || pelanggan.toLowerCase() === 'umum') throw new BusinessError('Nama pelanggan wajib diisi');
  if (Number.isNaN(p.tanggal.getTime())) throw new BusinessError('Tanggal tidak valid');
  const jumlah = wajibNominal(p.jumlah);
  const noFaktur = await nomorUrut(tx, 'SAW', p.tanggal);
  await tx.insert(fakturPenjualan).values({
    noFaktur, tanggal: p.tanggal, jatuhTempo: tempoDari(p.tanggal, p.jatuhTempo), pelanggan, telepon: p.telepon?.trim().slice(0, 30) || null,
    subtotal: String(jumlah), grandTotal: String(jumlah), metodeBayar: 'tempo', dibayar: '0', sisaPiutang: String(jumlah),
    status: 'belum_lunas', divisi: 'UMKM', cabang: 'Pusat', catatan: 'Saldo awal bon', createdBy: p.user.slice(0, 50),
  });
  const jurnalId = await jurnalUmkm(tx, {
    sumber: 'SALDO_AWAL', referensi: noFaktur, keterangan: `Saldo awal bon ${pelanggan}`, tanggal: p.tanggal, user: p.user,
    baris: [{ akun: AKUN.PIUTANG, debit: jumlah }, { akun: AKUN.MODAL, kredit: jumlah }],
  });
  return simpanSaldoAwal(tx, { jenis: 'bon', uraian: `Bon lama ${pelanggan} (${noFaktur})`, jumlah, rujukan: noFaktur, jurnalId, user: p.user });
}

/** Batalkan satu isian saldo awal, apa pun jenisnya. */
export async function batalSaldoAwal(tx: Tx, id: string, user: string) {
  // FOR UPDATE: klik ganda hanya sekali berlaku
  const [r] = await tx.select().from(saldoAwal).where(eq(saldoAwal.id, id)).for('update').limit(1);
  if (!r || r.jenis === 'selesai') throw new BusinessError('Catatan tidak ditemukan', 404);
  if (r.dibatalkanPada) throw new BusinessError('Isian ini sudah dibatalkan', 409);

  if (r.jenis === 'stok') {
    try {
      await decrementStock(tx, r.sku!, r.qty!, 'Pusat');
    } catch {
      throw new BusinessError('Tidak bisa dibatalkan: sebagian stoknya sudah keluar. Perbaiki lewat Stock Balancing.');
    }
  } else if (r.jenis === 'hutang') {
    const [h] = await tx.select().from(hutangSupplier).where(eq(hutangSupplier.id, r.rujukan!)).for('update').limit(1);
    if (!h || Number(h.sisaHutang) + 0.009 < Number(h.totalHutang)) throw new BusinessError('Batalkan dulu pembayaran hutangnya di menu Hutang');
    const [pernah] = await tx.select({ id: hutangBayar.id }).from(hutangBayar).where(eq(hutangBayar.hutangId, h.id)).limit(1);
    // riwayat pembayaran yang sudah dibatalkan tetap disimpan, hutangnya dinolkan
    if (pernah) await tx.update(hutangSupplier).set({ totalHutang: '0', sisaHutang: '0', status: 'lunas', catatan: 'Saldo awal dibatalkan', updatedAt: new Date() }).where(eq(hutangSupplier.id, h.id));
    else await tx.delete(hutangSupplier).where(eq(hutangSupplier.id, h.id));
  } else if (r.jenis === 'bon') {
    const [f] = await tx.select().from(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, r.rujukan!)).for('update').limit(1);
    if (!f || Number(f.dibayar) > 0.009) throw new BusinessError('Batalkan dulu pembayaran bonnya di menu Hutang Pelanggan');
    await tx.delete(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, r.rujukan!));
  }
  if (r.jurnalId) await balikSatuJurnal(tx, r.jurnalId, 'Batal saldo awal', user);
  await tx.update(saldoAwal).set({ dibatalkanPada: new Date(), dibatalkanOleh: user.slice(0, 50) }).where(eq(saldoAwal.id, id));
  await tx.insert(logs).values({ user, aksi: 'BATAL_SALDO_AWAL', detail: r.uraian });
}

export async function saldoAwalSelesai(ex: Executor) {
  const [r] = await ex.select({ id: saldoAwal.id }).from(saldoAwal).where(and(eq(saldoAwal.jenis, 'selesai'), isNull(saldoAwal.dibatalkanPada))).limit(1);
  return !!r;
}

export async function tandaiSaldoAwal(tx: Tx, selesai: boolean, user: string) {
  const sudah = await saldoAwalSelesai(tx);
  if (selesai && !sudah) await simpanSaldoAwal(tx, { jenis: 'selesai', uraian: 'Saldo awal ditandai selesai', jumlah: 0, user });
  if (!selesai && sudah) {
    await tx.update(saldoAwal).set({ dibatalkanPada: new Date(), dibatalkanOleh: user.slice(0, 50) }).where(and(eq(saldoAwal.jenis, 'selesai'), isNull(saldoAwal.dibatalkanPada)));
  }
}

export async function daftarSaldoAwal(ex: Executor) {
  return (await ex.select().from(saldoAwal).orderBy(desc(saldoAwal.dibuatPada)).limit(1000)).filter((r) => r.jenis !== 'selesai');
}

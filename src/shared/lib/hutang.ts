import { and, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { hutangBayar, hutangSupplier, keuangan, logs } from '@/shared/lib/db/schema';
import { BusinessError } from '@/shared/lib/stock';
import { AKUN, akunKas, balikSatuJurnal, posting } from '@/shared/lib/jurnal';

// ============================================================
// Hutang Suplier: bayar (lunas / cicil) dan batal satu pembayaran (Mode UMKM & Persewaan).
// Fungsi wajib dipanggil di dalam db.transaction.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const rp = (n: number) => Math.round(n * 100) / 100;

/** FOR UPDATE: dua pembayaran / pembatalan bersamaan antre, sisa tidak bisa minus. */
async function kunciHutang(tx: Tx, id: string) {
  const [h] = await tx.select().from(hutangSupplier).where(eq(hutangSupplier.id, id)).for('update').limit(1);
  if (!h) throw new BusinessError('Hutang tidak ditemukan', 404);
  return h;
}

/**
 * Hapus hutang yang sumbernya dibatalkan. False = masih ada pembayaran yang berlaku.
 * Bila pernah dibayar lalu dibatalkan, barisnya dinolkan agar riwayat pembayarannya tetap tersimpan.
 */
export async function hapusHutang(tx: Tx, id: string, catatan: string): Promise<boolean> {
  const [h] = await tx.select().from(hutangSupplier).where(eq(hutangSupplier.id, id)).for('update').limit(1);
  if (!h || Number(h.sisaHutang) + 0.009 < Number(h.totalHutang)) return false;
  const [pernah] = await tx.select({ id: hutangBayar.id }).from(hutangBayar).where(eq(hutangBayar.hutangId, id)).limit(1);
  if (pernah) await tx.update(hutangSupplier).set({ totalHutang: '0', sisaHutang: '0', status: 'lunas', catatan, updatedAt: new Date() }).where(eq(hutangSupplier.id, id));
  else await tx.delete(hutangSupplier).where(eq(hutangSupplier.id, id));
  return true;
}

export async function bayarHutang(
  tx: Tx,
  id: string,
  p: { jumlah: number; metode: 'tunai' | 'transfer'; tanggal: Date; catatan: string | null },
  user: { nama: string; username: string }
) {
  const jumlah = rp(p.jumlah);
  if (!Number.isFinite(jumlah) || jumlah <= 0) throw new BusinessError('Jumlah pembayaran harus lebih dari 0');
  if (Number.isNaN(p.tanggal.getTime())) throw new BusinessError('Tanggal tidak valid');
  const h = await kunciHutang(tx, id);
  const sisa = rp(Number(h.sisaHutang));
  if (sisa <= 0) throw new BusinessError('Hutang ini sudah lunas');
  if (jumlah > sisa) throw new BusinessError(`Pembayaran melebihi sisa hutang Rp ${sisa.toLocaleString('id-ID')}`);
  const sisaBaru = rp(sisa - jumlah);
  const uraian = `${sisaBaru <= 0 ? 'Pelunasan' : 'Cicilan'} hutang ${h.supplier} faktur ${h.noFaktur || '-'} (${p.metode})`;

  const [hasil] = await tx
    .update(hutangSupplier)
    .set({ sisaHutang: String(sisaBaru), status: sisaBaru <= 0 ? 'lunas' : 'belum_lunas', updatedAt: new Date() })
    .where(eq(hutangSupplier.id, id))
    .returning();
  const [bayar] = await tx
    .insert(hutangBayar)
    .values({ hutangId: id, tanggal: p.tanggal, jumlah: String(jumlah), metode: p.metode, catatan: p.catatan, createdBy: user.username })
    .returning({ id: hutangBayar.id });
  await tx.insert(keuangan).values({
    tanggal: p.tanggal, jenis: 'keluar', kategori: 'Pembayaran Hutang Supplier', jumlah: String(jumlah),
    divisi: h.divisi, cabang: 'Pusat', keterangan: uraian, createdBy: user.username,
  });
  const jurnalId = await posting(tx, {
    tanggal: p.tanggal, divisi: h.divisi, cabang: 'Pusat', sumber: 'BAYAR_HUTANG', referensi: h.noFaktur, keterangan: uraian, user: user.nama,
    baris: [
      { akun: AKUN.HUTANG_USAHA, debit: jumlah },
      { akun: akunKas(p.metode), kredit: jumlah },
    ],
  });
  if (jurnalId) await tx.update(hutangBayar).set({ jurnalId }).where(eq(hutangBayar.id, bayar.id));
  await tx.insert(logs).values({
    user: user.nama,
    aksi: sisaBaru <= 0 ? 'PELUNASAN_HUTANG' : 'CICILAN_HUTANG',
    detail: `Bayar hutang ${h.supplier} faktur ${h.noFaktur || '-'}: Rp ${jumlah.toLocaleString('id-ID')} (${p.metode}), sisa Rp ${sisaBaru.toLocaleString('id-ID')}`,
  });
  return { hutang: hasil, bayarId: bayar.id };
}

export async function batalBayarHutang(tx: Tx, hutangId: string, bayarId: string, user: { nama: string; username: string }) {
  const h = await kunciHutang(tx, hutangId);
  if (h.divisi !== 'UMKM' && h.divisi !== 'SEWA') throw new BusinessError('Pembatalan pembayaran hanya tersedia di Mode UMKM dan Persewaan');
  const [b] = await tx.select().from(hutangBayar).where(and(eq(hutangBayar.id, bayarId), eq(hutangBayar.hutangId, hutangId))).limit(1);
  if (!b) throw new BusinessError('Pembayaran tidak ditemukan', 404);
  if (b.dibatalkanPada) throw new BusinessError('Pembayaran ini sudah dibatalkan', 409);
  if (!b.jurnalId) throw new BusinessError('Pembayaran ini tidak bisa dibatalkan otomatis');
  const jumlah = rp(Number(b.jumlah));
  const sisa = rp(Number(h.sisaHutang) + jumlah);

  const [hasil] = await tx.update(hutangSupplier).set({ sisaHutang: String(sisa), status: 'belum_lunas', updatedAt: new Date() }).where(eq(hutangSupplier.id, hutangId)).returning();
  await tx.update(hutangBayar).set({ dibatalkanPada: new Date(), dibatalkanOleh: user.username.slice(0, 50) }).where(eq(hutangBayar.id, bayarId));
  await tx.insert(keuangan).values({
    tanggal: new Date(), jenis: 'masuk', kategori: 'Pembatalan Pembayaran Hutang', jumlah: String(jumlah),
    divisi: h.divisi, cabang: 'Pusat', keterangan: `Pembatalan pembayaran hutang ${h.supplier} faktur ${h.noFaktur || '-'}`, createdBy: user.username,
  });
  await balikSatuJurnal(tx, b.jurnalId, `Batal pembayaran hutang ${h.supplier}`, user.nama);
  await tx.insert(logs).values({ user: user.nama, aksi: 'BATAL_BAYAR_HUTANG', detail: `Hutang ${h.supplier}: batalkan pembayaran Rp ${jumlah.toLocaleString('id-ID')}, sisa Rp ${sisa.toLocaleString('id-ID')}` });
  return { hutang: hasil };
}

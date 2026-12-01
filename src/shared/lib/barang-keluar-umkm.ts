import { and, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { barangKeluar, inventory, logs } from '@/shared/lib/db/schema';
import { BusinessError, decrementStock, incrementStock, wajibSkuMode } from '@/shared/lib/stock';
import { AKUN, balikJurnal, posting } from '@/shared/lib/jurnal';
import { nomorUrut } from '@/shared/lib/nomor-urut';

// ============================================================
// BARANG KELUAR UMKM: barang keluar BUKAN penjualan (dipakai sendiri, bonus/sampel).
// Stok berkurang, modalnya (HPP) masuk biaya, tanpa uang. Baris disimpan di barang_keluar
// dengan channel 'PAKAI' agar tidak terhitung sebagai penjualan. Panggil di dalam transaksi.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const CHANNEL_PAKAI = 'PAKAI';
export const JENIS_PAKAI = { dipakai: 'Dipakai sendiri', bonus: 'Bonus / sampel' } as const;
export type JenisPakai = keyof typeof JENIS_PAKAI;

export async function catatPemakaian(
  tx: Tx,
  p: { sku: string; qtyPcs: number; jenis: JenisPakai; tanggal: Date; keterangan: string | null; user: string }
) {
  if (!Number.isInteger(p.qtyPcs) || p.qtyPcs <= 0) throw new BusinessError('Jumlah harus bilangan bulat lebih dari 0');
  if (Number.isNaN(p.tanggal.getTime())) throw new BusinessError('Tanggal tidak valid');
  if (!Object.hasOwn(JENIS_PAKAI, p.jenis)) throw new BusinessError('Pilih jenis: dipakai sendiri atau bonus');
  await wajibSkuMode(tx, p.sku, 'UMKM');
  const barang = await decrementStock(tx, p.sku, p.qtyPcs, 'Pusat');
  const [inv] = await tx.select({ hargaBeli: inventory.hargaBeli }).from(inventory).where(eq(inventory.sku, p.sku)).limit(1);
  const hpp = Math.round((Number(inv?.hargaBeli) || 0) * p.qtyPcs * 100) / 100;
  const nomor = await nomorUrut(tx, 'PKI', p.tanggal);
  const keterangan = [JENIS_PAKAI[p.jenis], p.keterangan?.trim().slice(0, 500)].filter(Boolean).join(': ');

  const [row] = await tx
    .insert(barangKeluar)
    .values({
      trxId: nomor, tanggal: p.tanggal, sku: p.sku, namaBarang: barang.namaBarang, qty: p.qtyPcs, satuan: 'pcs',
      hargaJual: '0', total: '0', diskon: '0', hpp: String(hpp), divisi: 'UMKM', cabang: 'Pusat',
      channel: CHANNEL_PAKAI, keterangan, createdBy: p.user,
    })
    .returning();

  await posting(tx, {
    tanggal: p.tanggal, divisi: 'UMKM', cabang: 'Pusat', sumber: 'PAKAI_SENDIRI', referensi: nomor,
    keterangan: `${nomor} ${keterangan}: ${barang.namaBarang} x${p.qtyPcs}`, user: p.user,
    baris: [
      { akun: AKUN.PEMAKAIAN_SENDIRI, debit: hpp },
      { akun: AKUN.PERSEDIAAN, kredit: hpp },
    ],
  });
  await tx.insert(logs).values({ user: p.user, aksi: 'BARANG_KELUAR_PAKAI', detail: `${nomor} ${keterangan}: ${p.sku} x${p.qtyPcs}` });
  return row;
}

export async function batalPemakaian(tx: Tx, id: string, user: string) {
  // hapus & ambil barisnya dalam satu langkah (aman dari klik ganda)
  const [row] = await tx.delete(barangKeluar).where(and(eq(barangKeluar.id, id), eq(barangKeluar.channel, CHANNEL_PAKAI), eq(barangKeluar.divisi, 'UMKM'))).returning();
  if (!row) throw new BusinessError('Catatan tidak ditemukan', 404);
  await incrementStock(tx, row.sku, row.qty, row.cabang);
  await balikJurnal(tx, { referensi: row.trxId, sumber: ['PAKAI_SENDIRI'], keterangan: `Batal ${row.trxId}`, user });
  await tx.insert(logs).values({ user, aksi: 'BATAL_BARANG_KELUAR_PAKAI', detail: `Batalkan ${row.trxId}: ${row.sku} x${row.qty}` });
  return row;
}

import { db } from '@/shared/lib/db';
import { ambilResep } from '@/shared/lib/dapur-pusat';
import { hitungPakaiBahan, type PakaiBahan } from '@/shared/lib/menu-fnb';
import { BusinessError, decrementStock, wajibSkuMode } from '@/shared/lib/stock';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Jual menu 'saat_dipesan': potong bahan resep di cabang kasir. Wajib di dalam db.transaction. */
export async function potongBahanSaatDipesan(tx: Tx, menuSku: string, qty: number, cabang: string): Promise<PakaiBahan> {
  const resep = await ambilResep(tx, menuSku);
  const nama = resep?.produk.namaBarang ?? menuSku;
  if (!resep?.punyaResep) throw new BusinessError(`${nama} dibuat saat dipesan tetapi belum punya resep`);
  const pakai = hitungPakaiBahan(
    { hasilQty: resep.hasilQty, bahan: resep.bahan, biayaLainBatch: resep.hpp.biayaLain },
    qty
  );
  if (!pakai) throw new BusinessError(`Resep ${nama}: takaran per porsi harus bilangan bulat`);
  // urut SKU agar dua kasir yang memakai bahan sama tidak saling mengunci
  for (const b of [...pakai.bahan].sort((a, z) => a.sku.localeCompare(z.sku))) {
    await wajibSkuMode(tx, b.sku, 'FNB');
    await decrementStock(tx, b.sku, b.qty, cabang);
  }
  return pakai;
}

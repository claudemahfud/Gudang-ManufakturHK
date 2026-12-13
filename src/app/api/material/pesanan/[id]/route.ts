import { db } from '@/shared/lib/db';
import { batalkanPesanan, kirimPesanan } from '@/shared/lib/material';
import { bacaJual, pelakuMaterial, ROLES_MATERIAL, wajibCabangDokumen } from '@/shared/lib/material-api';
import { angka, angkaAtauNull, badan, daftar, ruteSewa, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// POST {aksi: kirim} = satu surat jalan + satu faktur | {aksi: batal} = sisa pesanan tidak dikirim
export const POST = ruteSewa('PESANAN_AKSI', ROLES_MATERIAL, async ({ req, user, pelaku, params }) => {
  const id = wajibUuid(params.id, 'Pesanan');
  const b = await badan(req);
  await wajibCabangDokumen('pesanan', id, user);
  const p = pelakuMaterial({ user, pelaku });
  if (b.aksi === 'batal') return db.transaction((tx) => batalkanPesanan(tx, id, p));
  if (b.aksi !== 'kirim') throw new BusinessError('Aksi tidak dikenal');
  const isi = { ...(await bacaJual(b)), baris: daftar(b.baris).map((x) => ({ barisId: wajibUuid(x.barisId, 'Barang pesanan'), qty: angka(x.qty), satuan: teks(x.satuan, 20), isi: angkaAtauNull(x.isi) })) };
  return db.transaction((tx) => kirimPesanan(tx, id, isi, p));
});

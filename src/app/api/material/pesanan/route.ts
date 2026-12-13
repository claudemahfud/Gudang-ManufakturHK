import { db } from '@/shared/lib/db';
import { buatPesanan, daftarPesanan } from '@/shared/lib/material';
import { bacaBarisJual, cabangLihat, pelakuMaterial, ROLES_MATERIAL, wajibTanggal } from '@/shared/lib/material-api';
import { badan, ruteSewa, teks, teksAtauNull, wajibUuid } from '@/shared/lib/sewa-api';
import { resolveRequestCabang } from '@/shared/lib/stock';

// Pesanan pelanggan. GET daftar | POST pesanan baru (harga terkunci, stok belum berubah)
export const GET = ruteSewa('PESANAN_GET', ROLES_MATERIAL, async ({ user }) => daftarPesanan(db, { cabang: cabangLihat(user) }));

export const POST = ruteSewa('PESANAN_POST', ROLES_MATERIAL, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  const isi = {
    tanggal: wajibTanggal(b.tanggal), kontakId: wajibUuid(b.kontakId, 'Pelanggan'), proyekId: b.proyekId ? wajibUuid(b.proyekId, 'Proyek') : null, alamat: teks(b.alamat, 500),
    salesman: teksAtauNull(b.salesman, 100), catatan: teksAtauNull(b.catatan, 500), cabang: await resolveRequestCabang(user, b.cabang || undefined), baris: bacaBarisJual(b.baris),
  };
  return db.transaction((tx) => buatPesanan(tx, isi, pelakuMaterial({ user, pelaku })));
});

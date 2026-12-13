import { db } from '@/shared/lib/db';
import { canViewCostPrice } from '@/shared/lib/auth/rbac';
import { bacaBarisBeli, cabangLihat, pelakuMaterial, ROLES_MATERIAL_TERIMA, wajibTanggal } from '@/shared/lib/material-api';
import { buatPo, daftarPo } from '@/shared/lib/material-beli';
import { badan, ruteSewa, teks, teksAtauNull } from '@/shared/lib/sewa-api';
import { resolveRequestCabang } from '@/shared/lib/stock';

// PO ke pabrik. GET daftar (harga hanya untuk yang boleh melihat modal) | POST PO baru
export const GET = ruteSewa('MATERIAL_PO_GET', ROLES_MATERIAL_TERIMA, async ({ user }) => daftarPo(db, { cabang: cabangLihat(user), lihatModal: canViewCostPrice(user) }));

export const POST = ruteSewa('MATERIAL_PO_POST', ROLES_MATERIAL_TERIMA, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  const isi = { tanggal: wajibTanggal(b.tanggal), supplier: teks(b.supplier, 150), catatan: teksAtauNull(b.catatan, 500), cabang: await resolveRequestCabang(user, b.cabang || undefined), baris: await bacaBarisBeli(b.baris) };
  return db.transaction((tx) => buatPo(tx, isi, pelakuMaterial({ user, pelaku })));
});

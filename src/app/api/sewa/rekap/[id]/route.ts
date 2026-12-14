import { db } from '@/shared/lib/db';
import { ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { ruteSewa, wajibUuid } from '@/shared/lib/sewa-api';
import { rekapTagihan } from '@/shared/lib/sewa-lihat';
import { BusinessError } from '@/shared/lib/stock';

// Semua tagihan sewa dan material satu pelanggan yang belum lunas, dalam satu cetakan.
export const GET = ruteSewa('REKAP_TAGIHAN', ROLES_UANG_SEWA, async ({ params }) => {
  const r = await rekapTagihan(db, wajibUuid(params.id, 'Pelanggan'));
  if (!r) throw new BusinessError('Pelanggan tidak ditemukan', 404);
  return r;
});

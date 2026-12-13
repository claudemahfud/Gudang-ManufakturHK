import { db } from '@/shared/lib/db';
import { ROLES_WAREHOUSE } from '@/shared/lib/auth/rbac';
import { rincianRak } from '@/shared/lib/rak';
import { ruteSewa } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// GET /api/rak/[kode]: isi satu alamat, dipakai Opname dan Pindah.
export const GET = ruteSewa('RAK_KODE', [...ROLES_WAREHOUSE, 'Finance & Accounting', 'Salesman', 'Admin Salesman'], async ({ params }) => {
  const r = await rincianRak(db, decodeURIComponent(params.kode).toUpperCase());
  if (!r) throw new BusinessError('Alamat rak tidak ditemukan', 404);
  return r;
});

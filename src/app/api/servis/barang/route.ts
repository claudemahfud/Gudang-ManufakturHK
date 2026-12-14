import { db } from '@/shared/lib/db';
import { pilihanSuku } from '@/shared/lib/servis-lihat';
import { ruteSewa } from '@/shared/lib/sewa-api';
import { ROLES_SERVIS } from '@/shared/lib/sewa-isian';
import { resolveRequestCabang } from '@/shared/lib/stock';

// Barang yang ada stoknya di cabang aktif, untuk suku cadang dan BBM. Tanpa harga: Mekanik ikut membacanya.
export const GET = ruteSewa('SERVIS_BARANG', ROLES_SERVIS, async ({ user }) => pilihanSuku(db, await resolveRequestCabang(user)));

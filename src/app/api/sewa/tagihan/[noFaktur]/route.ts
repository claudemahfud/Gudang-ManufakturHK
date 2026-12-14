import { db } from '@/shared/lib/db';
import { ruteSewa, teks } from '@/shared/lib/sewa-api';
import { ROLES_TARIF } from '@/shared/lib/sewa-isian';
import { tagihanTerbit } from '@/shared/lib/sewa-lihat';
import { BusinessError } from '@/shared/lib/stock';

// Isi satu tagihan sewa yang sudah terbit, untuk dicetak.
export const GET = ruteSewa('TAGIHAN_SEWA_GET', ROLES_TARIF, async ({ params }) => {
  const t = await tagihanTerbit(db, teks(decodeURIComponent(params.noFaktur), 50));
  if (!t) throw new BusinessError('Tagihan sewa tidak ditemukan', 404);
  return t;
});

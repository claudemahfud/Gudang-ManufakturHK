import { db } from '@/shared/lib/db';
import { tanggalSah } from '@/shared/lib/alat';
import { ruteSewa } from '@/shared/lib/sewa-api';
import { hariAntara } from '@/shared/lib/sewa-hitung';
import { ROLES_SEWA } from '@/shared/lib/sewa-isian';
import { kalender } from '@/shared/lib/sewa-lihat';
import { BusinessError } from '@/shared/lib/stock';

// Pemakaian alat pada rentang tanggal. GET ?dari=YYYY-MM-DD&sampai=YYYY-MM-DD
export const GET = ruteSewa('KALENDER_SEWA', ROLES_SEWA, async ({ req }) => {
  const q = new URL(req.url).searchParams;
  const dari = q.get('dari') ?? '', sampai = q.get('sampai') ?? '';
  if (!tanggalSah(dari) || !tanggalSah(sampai) || sampai < dari || hariAntara(dari, sampai) > 400) throw new BusinessError('Rentang tanggal tidak valid');
  return kalender(db, dari, sampai);
});

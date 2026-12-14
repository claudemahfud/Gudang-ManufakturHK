import { db } from '@/shared/lib/db';
import { ruteSewa } from '@/shared/lib/sewa-api';
import { ROLES_TARIF } from '@/shared/lib/sewa-isian';
import { pilihanSewa } from '@/shared/lib/sewa-lihat';

// Isian awal formulir penawaran: alat dengan tarif bawaannya, pelanggan, operator, proyek.
export const GET = ruteSewa('PILIHAN_SEWA', ROLES_TARIF, () => pilihanSewa(db));

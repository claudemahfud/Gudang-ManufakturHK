import { db } from '@/shared/lib/db';
import { ROLES_PEMBUKUAN } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { bukaKunci, keadaanTutup, kunciBulan } from '@/shared/lib/kunci-buku';
import { badan, ruteSewa, teks } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// GET /api/sewa/tutup-bulan: pemeriksaan buku dan status kunci | POST {aksi: kunci, bulan} atau {aksi: buka, sampai, alasan} (hanya Direktur Utama)
export const GET = ruteSewa('TUTUP_BULAN', ROLES_PEMBUKUAN, async ({ user }) => ({
  ...(await keadaanTutup(db, 'SEWA')),
  bolehBuka: punyaRole(user, ['Direktur Utama']),
}));

export const POST = ruteSewa('TUTUP_BULAN_POST', ROLES_PEMBUKUAN, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  const aksi = teks(b.aksi, 10);
  if (aksi === 'kunci') {
    const bulan = teks(b.bulan, 7);
    await db.transaction((tx) => kunciBulan(tx, 'SEWA', bulan, pelaku));
  } else if (aksi === 'buka') {
    if (!punyaRole(user, ['Direktur Utama'])) throw new BusinessError('Hanya Direktur Utama yang boleh membuka kunci bulan', 403);
    const alasan = teks(b.alasan, 200);
    const sampai = teks(b.sampai, 7);
    await db.transaction((tx) => bukaKunci(tx, 'SEWA', sampai, alasan, pelaku));
  } else throw new BusinessError('Aksi tidak dikenal');
});

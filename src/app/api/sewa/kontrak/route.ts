import { db } from '@/shared/lib/db';
import { pelakuMaterial } from '@/shared/lib/material-api';
import { badan, ruteSewa } from '@/shared/lib/sewa-api';
import { bacaPenawaran, hakSewa, ROLES_SEWA, ROLES_TARIF } from '@/shared/lib/sewa-isian';
import { simpanPenawaran } from '@/shared/lib/sewa-kontrak';
import { daftarKontrak } from '@/shared/lib/sewa-lihat';
import { siapkanTagihanBilaPerlu } from '@/shared/lib/sewa-tagihan';

// Penawaran dan kontrak sewa. GET ?jenis=penawaran|kontrak | POST penawaran baru
export const GET = ruteSewa('KONTRAK_GET', ROLES_SEWA, async ({ req, user }) => {
  const hak = hakSewa(user);
  const penawaran = new URL(req.url).searchParams.get('jenis') === 'penawaran';
  await siapkanTagihanBilaPerlu();
  // Penawaran adalah pekerjaan penjualan; gudang hanya melihat kontrak yang harus dikerjakannya
  return { daftar: penawaran && !hak.tarif ? [] : await daftarKontrak(db, penawaran ? 'penawaran' : 'kontrak', hak.tarif), hak };
});

export const POST = ruteSewa('KONTRAK_POST', ROLES_TARIF, async ({ req, user, pelaku }) => {
  const p = bacaPenawaran(await badan(req));
  return db.transaction((tx) => simpanPenawaran(tx, null, p, pelakuMaterial({ user, pelaku })));
});

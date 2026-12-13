import { db } from '@/shared/lib/db';
import { jualMaterial } from '@/shared/lib/material';
import { bacaBarisJual, bacaJual, pelakuMaterial, ROLES_MATERIAL } from '@/shared/lib/material-api';
import { badan, ruteSewa, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { resolveRequestCabang } from '@/shared/lib/stock';

// POST: faktur penjualan material (dari stok, atau langsung dari pabrik bila `langsung` diisi)
export const POST = ruteSewa('MATERIAL_JUAL', ROLES_MATERIAL, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  const isi = {
    ...(await bacaJual(b)), kontakId: b.kontakId ? wajibUuid(b.kontakId, 'Pelanggan') : null, pelanggan: teks(b.pelanggan, 150), proyekId: b.proyekId ? wajibUuid(b.proyekId, 'Proyek') : null,
    cabang: await resolveRequestCabang(user, b.cabang || undefined), baris: bacaBarisJual(b.baris),
  };
  return db.transaction((tx) => jualMaterial(tx, isi, pelakuMaterial({ user, pelaku })));
});

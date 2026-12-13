import { db } from '@/shared/lib/db';
import { bacaBeli, pelakuMaterial, ROLES_MATERIAL_TERIMA } from '@/shared/lib/material-api';
import { terimaMaterial } from '@/shared/lib/material-beli';
import { badan, ruteSewa, wajibUuid } from '@/shared/lib/sewa-api';

// POST: barang masuk dari pabrik, dengan atau tanpa PO
export const POST = ruteSewa('MATERIAL_TERIMA', ROLES_MATERIAL_TERIMA, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  const isi = { ...(await bacaBeli(b, user)), poId: b.poId ? wajibUuid(b.poId, 'PO') : null };
  const p = pelakuMaterial({ user, pelaku });
  const h = await db.transaction((tx) => terimaMaterial(tx, isi, p));
  return { noFaktur: h.noFaktur, hargaNol: h.hargaNol, barang: h.baris.map((x) => x.namaBarang), total: p.lihatModal ? h.total : null };
});

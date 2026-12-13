import { db } from '@/shared/lib/db';
import { pelakuMaterial, ROLES_MATERIAL_TERIMA, wajibCabangDokumen } from '@/shared/lib/material-api';
import { batalkanPo } from '@/shared/lib/material-beli';
import { badan, ruteSewa, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// POST {aksi: batal}: sisa PO tidak akan datang
export const POST = ruteSewa('MATERIAL_PO_AKSI', ROLES_MATERIAL_TERIMA, async ({ req, user, pelaku, params }) => {
  const id = wajibUuid(params.id, 'PO');
  if ((await badan(req)).aksi !== 'batal') throw new BusinessError('Aksi tidak dikenal');
  await wajibCabangDokumen('po', id, user);
  await db.transaction((tx) => batalkanPo(tx, id, pelakuMaterial({ user, pelaku })));
});

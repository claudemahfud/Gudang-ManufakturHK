import { db } from '@/shared/lib/db';
import { ROLES_PEMBUKUAN } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { ringkasanKredit, ubahKredit } from '@/shared/lib/material';
import { pelakuMaterial, ROLES_MATERIAL } from '@/shared/lib/material-api';
import { angkaAtauNull, badan, ruteSewa, teks, teksAtauNull, wajibUuid } from '@/shared/lib/sewa-api';

// Nilai kredit pelanggan. GET ringkasan | PUT {batas, status, catatan, bebasPph23} (pimpinan)
export const GET = ruteSewa('KREDIT_GET', ROLES_MATERIAL, async ({ user, params }) => ({ ...(await ringkasanKredit(db, wajibUuid(params.id, 'Pelanggan'))), bolehUbah: punyaRole(user, ROLES_PEMBUKUAN) }));

export const PUT = ruteSewa('KREDIT_PUT', ROLES_PEMBUKUAN, async ({ req, user, pelaku, params }) => {
  const b = await badan(req);
  await db.transaction((tx) => ubahKredit(tx, wajibUuid(params.id, 'Pelanggan'), { batas: angkaAtauNull(b.batas), status: teks(b.status, 10), catatan: teksAtauNull(b.catatan, 500), bebasPph23: typeof b.bebasPph23 === 'boolean' ? b.bebasPph23 : undefined }, pelakuMaterial({ user, pelaku })));
});

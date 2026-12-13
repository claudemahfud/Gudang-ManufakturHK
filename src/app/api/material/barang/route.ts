import { db } from '@/shared/lib/db';
import { canViewCostPrice, ROLES_PEMBUKUAN } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { katalog } from '@/shared/lib/material';
import { ROLES_MATERIAL } from '@/shared/lib/material-api';
import { getPengaturan } from '@/shared/lib/pengaturan';
import { ruteSewa, wajibUuid } from '@/shared/lib/sewa-api';
import { resolveRequestCabang } from '@/shared/lib/stock';

// GET ?kontak=&cabang=: barang, satuan, dan harga untuk formulir jual, pesan, dan beli
export const GET = ruteSewa('MATERIAL_BARANG', ROLES_MATERIAL, async ({ req, user }) => {
  const q = new URL(req.url).searchParams;
  const modal = canViewCostPrice(user);
  const barang = await katalog(db, { cabang: await resolveRequestCabang(user, q.get('cabang') || undefined), kontakId: q.get('kontak') ? wajibUuid(q.get('kontak'), 'Pelanggan') : null });
  return { ppn: (await getPengaturan()).sewaPpn, lihatModal: modal, pimpinan: punyaRole(user, ROLES_PEMBUKUAN), bolehAjukan: punyaRole(user, [...ROLES_PEMBUKUAN, 'Salesman', 'Admin Salesman']), barang: barang.map((b) => ({ ...b, modal: modal ? b.modal : null })) };
});

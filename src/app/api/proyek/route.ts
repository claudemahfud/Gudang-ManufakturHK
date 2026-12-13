import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { kontak, logs, proyek } from '@/shared/lib/db/schema';
import { ROLES_PEMBUKUAN, ROLES_STOCK_OUT } from '@/shared/lib/auth/rbac';
import { daftarProyek, simpanProyek } from '@/shared/lib/pindai';
import { badan, ruteSewa, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';
import type { UserRole } from '@/shared/types';

// Proyek pelanggan Mode Persewaan. GET ?kontak=<id> | POST {kontakId, nama, alamat} | PATCH {id, aktif}
const BOLEH: UserRole[] = [...ROLES_PEMBUKUAN, 'Finance & Accounting', 'Kepala Gudang', 'Salesman', 'Admin Salesman'];

export const GET = ruteSewa('PROYEK_GET', [...ROLES_STOCK_OUT, 'Finance & Accounting'], async ({ req }) => {
  const k = new URL(req.url).searchParams.get('kontak');
  return daftarProyek(db, k ? { kontakId: wajibUuid(k, 'Pelanggan') } : {});
});

export const POST = ruteSewa('PROYEK_POST', BOLEH, async ({ req, pelaku }) => {
  const b = await badan(req);
  return db.transaction((tx) => simpanProyek(tx, { kontakId: wajibUuid(b.kontakId, 'Pelanggan'), nama: teks(b.nama), alamat: teks(b.alamat, 500) }, pelaku));
});

export const PATCH = ruteSewa('PROYEK_PATCH', BOLEH, async ({ req, pelaku }) => {
  const b = await badan(req);
  const id = wajibUuid(b.id, 'Proyek');
  await db.transaction(async (tx) => {
    const [p] = await tx.select({ nama: proyek.nama }).from(proyek).innerJoin(kontak, eq(kontak.id, proyek.kontakId)).where(eq(proyek.id, id)).limit(1);
    if (!p) throw new BusinessError('Proyek tidak ditemukan', 404);
    await tx.update(proyek).set({ aktif: b.aktif === true }).where(eq(proyek.id, id));
    await tx.insert(logs).values({ user: pelaku.nama, aksi: 'UBAH_PROYEK', detail: `${p.nama} ${b.aktif === true ? 'dibuka lagi' : 'selesai'}` });
  });
});

import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { diskonRequest } from '@/shared/lib/db/schema';
import { ROLES_PEMBUKUAN } from '@/shared/lib/auth/rbac';
import { roleUtamaDi } from '@/shared/lib/auth/roles';
import { ajukanHarga, putuskanHarga } from '@/shared/lib/material';
import { pelakuMaterial, ROLES_MATERIAL } from '@/shared/lib/material-api';
import { angka, angkaAtauNull, badan, ruteSewa, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { normalizeSku } from '@/shared/lib/stock';

// Harga di bawah tingkat. GET daftar (sales: miliknya) | POST ajukan | PATCH {id, setuju} (pimpinan)
export const GET = ruteSewa('NEGO_GET', ROLES_MATERIAL, async ({ user, pelaku }) =>
  db.select().from(diskonRequest)
    .where(and(eq(diskonRequest.divisi, 'SEWA'), roleUtamaDi(user, [...ROLES_PEMBUKUAN, 'Finance & Accounting', 'Admin Salesman']) ? undefined : eq(diskonRequest.salesman, pelaku.nama.slice(0, 100))))
    .orderBy(desc(diskonRequest.createdAt)).limit(100));

export const POST = ruteSewa('NEGO_POST', ROLES_MATERIAL, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  await db.transaction((tx) => ajukanHarga(tx, { kontakId: wajibUuid(b.kontakId, 'Pelanggan'), sku: normalizeSku(b.sku), qty: angka(b.qty), satuan: teks(b.satuan, 20), isi: angkaAtauNull(b.isi), harga: angka(b.harga), alasan: teks(b.alasan, 300) }, pelakuMaterial({ user, pelaku })));
});

export const PATCH = ruteSewa('NEGO_PATCH', ROLES_PEMBUKUAN, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  await db.transaction((tx) => putuskanHarga(tx, wajibUuid(b.id, 'Pengajuan'), b.setuju === true, pelakuMaterial({ user, pelaku })));
});

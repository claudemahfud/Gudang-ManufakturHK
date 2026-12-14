import { db } from '@/shared/lib/db';
import { ROLES_PEMBUKUAN, ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { pelakuMaterial } from '@/shared/lib/material-api';
import { badan, ruteSewa, teks, teksAtauNull } from '@/shared/lib/sewa-api';
import { uuidAtauNull } from '@/shared/lib/sewa-isian';
import { simpanOperator } from '@/shared/lib/sewa-kontrak';
import { daftarOperator } from '@/shared/lib/sewa-lihat';
import type { UserRole } from '@/shared/types';

// Operator alat: lisensi, penugasan, jam kerja. GET daftar | POST {id?, nama, telepon, lisensi, lisensiSampai, aktif}
const UBAH: UserRole[] = [...ROLES_PEMBUKUAN, 'Kepala Gudang'];
export const GET = ruteSewa('OPERATOR_GET', [...ROLES_UANG_SEWA, 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang', 'Salesman', 'Admin Salesman'], async ({ user }) => ({ operator: await daftarOperator(db), bolehUbah: punyaRole(user, UBAH) }));

export const POST = ruteSewa('OPERATOR_POST', UBAH, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  return db.transaction((tx) => simpanOperator(tx, uuidAtauNull(b.id, 'Operator'), { nama: teks(b.nama, 100), telepon: teks(b.telepon, 30), lisensi: teks(b.lisensi, 100), lisensiSampai: teksAtauNull(b.lisensiSampai, 10), aktif: b.aktif !== false }, pelakuMaterial({ user, pelaku })));
});

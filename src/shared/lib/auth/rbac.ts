import type { UserRole } from '@/shared/types';
import { auth } from './config';
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { ditolakPaket } from '@/shared/lib/langganan';
import { db } from '@/shared/lib/db';
import { dbPusat } from '@/shared/lib/db/pusat';
import { kunciTenant, slugAktif } from '@/shared/lib/tenant';
import { users } from '@/shared/lib/db/schema';
import { bolehDiUsaha, punyaRole, rolesOf } from './roles';
import { modeDiizinkan, peranUmkmBerubah, ROLE_MEKANIK, sesiModeBerubah, type ModeUsaha } from '@/shared/lib/mode';

// ============================================================
// RBAC: Role-Based Access Control Definitions & Privacy Bounds
// Menjamin privasi data keuangan, laba, dan HPP dari akun bawahan
// ============================================================

export const ROLES_ADMIN: UserRole[] = ['Administrator'];

export const ROLES_EXECUTIVE: UserRole[] = [
  'Administrator',
  'Direktur Utama',
  'Manager',
  'Manager Umum',
];

// Keuangan, Neraca & Arus Kas: Khusus pimpinan (Akun bawahan tidak boleh akses)
export const ROLES_FINANCE: UserRole[] = [
  'Administrator',
  'Direktur Utama',
  'Manager',
  'Manager Umum',
  'Finance & Accounting',
];

// Pembukuan (jurnal, buku besar, kas & bank, biaya, hutang, laporan keuangan):
// hanya dikerjakan Direktur Utama & Manager (perintah pemilik 24/11/2026)
export const ROLES_PEMBUKUAN: UserRole[] = ['Direktur Utama', 'Manager', 'Manager Umum'];

// Uang, tagihan, hutang, dan harga alat di Mode Persewaan
export const ROLES_UANG_SEWA: UserRole[] = ['Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting'];
/** Boleh melihat harga beli, nilai buku, dan hutang alat. */
export const bolehHargaAlat = (u: Parameters<typeof punyaRole>[0]) => punyaRole(u, ROLES_UANG_SEWA);
/** Hutang: di Persewaan Finance ikut bekerja; di Mode lain hanya pembukuan. Pemanggil tetap memeriksa Mode. */
export const bolehUang = (u: Parameters<typeof punyaRole>[0], mode: ModeUsaha) =>
  mode === 'SEWA' ? punyaRole(u, ROLES_UANG_SEWA) : bolehDiUsaha(u, mode, ROLES_PEMBUKUAN);

// Setoran sales ke Finance: sales menyetor kas yang dipegang; Finance mengonfirmasi
export const ROLES_SALES_SETORAN: UserRole[] = [
  'Salesman', 'Sales Canvas', 'Sales Motoris', 'Admin Salesman', 'Staff Admin Salesman',
  'Agen', 'Sales Agent', 'Admin Agen', 'Staff Admin Agen',
];
// Melihat saldo & setoran semua penyetor. Memproses (konfirmasi/tolak/verifikasi) HANYA Finance Pusat
// (dicek ke DB: cekFinancePusat di jurnal.ts).
export const ROLES_FINANCE_SETORAN: UserRole[] = ['Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting'];
// Panel penjualan Dashboard: pimpinan, finance, dan sales (laba/margin hanya untuk canViewCostPrice)
export const ROLES_PANEL_PENJUALAN: UserRole[] = [
  'Administrator', 'Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting', ...ROLES_SALES_SETORAN,
];

// Laporan Laba Bersih, Margin Profit & HPP: Khusus pimpinan
export const ROLES_PROFIT_MARGIN: UserRole[] = [
  'Administrator',
  'Direktur Utama',
  'Manager',
  'Manager Umum',
  'Finance & Accounting',
  'Pengelola UMKM', // satu-satunya pengelola usaha rumahan: melihat modal & labanya sendiri
];

// Manajemen Pengguna & Hak Akses
export const ROLES_USER_MANAGEMENT: UserRole[] = ['Administrator'];

// Log Audit Aktivitas
export const ROLES_AUDIT_LOGS: UserRole[] = [
  'Administrator',
  'Direktur Utama',
];

// Resep & Kalkulator HPP Bahan Baku
export const ROLES_RECIPE_BOM: UserRole[] = [
  'Administrator',
  'Direktur Utama',
  'Manager',
  'Manager Umum',
  'Kepala Gudang',
];

export const ROLES_WAREHOUSE: UserRole[] = [
  'Administrator',
  'Direktur Utama',
  'Manager',
  'Manager Umum',
  'Kepala Gudang',
  'Wakil Gudang',
  'Staff Gudang',
];

export const ROLES_SALES_OPS: UserRole[] = [
  'Administrator',
  'Direktur Utama',
  'Manager',
  'Manager Umum',
  'Admin Salesman',
  'Staff Admin Salesman',
  'Salesman',
  'Sales Canvas',
  'Sales Motoris',
  'Agen',
  'Sales Agent',
  'Admin Agen',
  'Staff Admin Agen',
];

export const ROLES_EXPEDISI: UserRole[] = [
  'Administrator',
  'Direktur Utama',
  'Manager',
  'Manager Umum',
  'Kepala Gudang',
  'Kepala Expedisi',
  'Staff Expedisi',
];

export const ROLES_POS: UserRole[] = [
  'Administrator',
  'Direktur Utama',
  'Manager',
  'Manager Umum',
  'Kepala Gudang',
  'Wakil Gudang',
  'Staff Gudang',
  'Salesman',
  'Sales Canvas',
  'Sales Motoris',
  'Admin Salesman',
  'Staff Admin Salesman',
  'Agen',
  'Sales Agent',
  'Admin Agen',
  'Staff Admin Agen',
];

// Penyetor: siapa pun yang bisa menjual (POS/faktur) atau menagih tunai wajib setor ke Finance Pusat
export const ROLES_PENYETOR: UserRole[] = ROLES_POS;

// Order Franchise ke Dapur Pusat: tim gudang/kasir outlet + tim pusat + finance.
// Lingkup franchise (hanya outletnya sendiri) dijaga di src/shared/lib/order-franchise.ts.
export const ROLES_FRANCHISE_ORDER: UserRole[] = [
  ...new Set<UserRole>([...ROLES_WAREHOUSE, ...ROLES_POS, 'Finance & Accounting']),
];

// Pengeluaran barang (grosir/loading): tim gudang + tim penjualan
export const ROLES_STOCK_OUT: UserRole[] = ROLES_POS;

// Koreksi stok langsung di master inventory (stock opname): pimpinan & kepala gudang
export const ROLES_STOCK_ADJUST: UserRole[] = [
  'Administrator',
  'Direktur Utama',
  'Manager',
  'Manager Umum',
  'Kepala Gudang',
];

// Pengaturan Perusahaan (PIN supervisor dll): keputusan Direktur Utama
export const ROLES_COMPANY_SETTINGS: UserRole[] = ['Direktur Utama'];

/**
 * Cek apakah sebuah role berhak melihat Harga Beli / HPP Modal rahasia perusahaan
 */
export function canViewCostPrice(u?: { role?: string | null; roles?: readonly string[] | null } | string | null): boolean {
  if (!u) return false;
  return punyaRole(typeof u === 'string' ? { role: u } : u, ROLES_PROFIT_MARGIN);
}

/**
 * Untuk rute yang juga dipakai menu UMKM: Pengelola UMKM ikut diizinkan.
 * WAJIB disertai penjaga Mode (modeDiizinkan / modeSaringan) di handler yang sama.
 */
export function denganUmkm(roles: UserRole[]): UserRole[] {
  return [...roles, 'Pengelola UMKM'];
}

/** Rute khusus menu UMKM: hanya akun yang berhak atas Mode UMKM (role utama). */
export async function requireUmkm() {
  const hasil = await requireAuthRole();
  if (!hasil.authorized) return hasil;
  if (!modeDiizinkan(hasil.user, 'UMKM')) return { ...hasil, authorized: false as const, response: tolakMode() };
  return hasil;
}

/** Rute khusus Mode Persewaan; `roles` kosong = semua role yang berhak atas Mode ini. */
export async function requireSewa(roles?: UserRole[]) {
  const hasil = await requireAuthRole(roles);
  if (!hasil.authorized) return hasil;
  if (!modeDiizinkan(hasil.user, 'SEWA')) return { ...hasil, authorized: false as const, response: tolakMode() };
  return hasil;
}

/** 403 baku bila akun meminta Mode usaha yang bukan haknya (lihat mode.ts). */
export function tolakMode() {
  return NextResponse.json({ success: false, message: 'Akses ditolak. Mode usaha ini tidak tersedia untuk akun Anda.' }, { status: 403 });
}

/**
 * Validasi otorisasi sesi dan role pada API Route Handler.
 * Mengembalikan objek Session atau NextResponse (401/403) jika tidak berhak.
 */
export async function requireAuthRole(allowedRoles?: UserRole[]) {
  const session = await auth();

  if (!session || !session.user) {
    return {
      authorized: false as const,
      user: null,
      userRole: null,
      response: NextResponse.json(
        { success: false, message: 'Autentikasi diperlukan. Silakan login kembali.' },
        { status: 401 }
      ),
    };
  }

  const user = session.user as any;
  // Role dibaca ulang dari DB: role yang dicabut / akun yang dinonaktifkan langsung berlaku di API
  if (user.username) {
    // Akun member hanya sah di databasenya sendiri; Administrator (tanpa slug) selalu dibaca dari database utama,
    // juga saat ia bekerja di dalam member lewat denganTenant (Edit member).
    const tenant = await slugAktif();
    const slugToken: string | null = user.slug || null;
    if (slugToken !== tenant && !(user.role === 'Administrator' && !slugToken)) {
      return {
        authorized: false as const,
        user: null,
        userRole: null,
        response: NextResponse.json({ success: false, message: 'Sesi tidak cocok dengan alamat usaha ini. Silakan login ulang.' }, { status: 401 }),
      };
    }
    const dbIdentitas = slugToken ? db : dbPusat;
    const [segar] = await dbIdentitas
      .select({
        role: users.role, rolesTambahan: users.rolesTambahan, aktif: users.aktif, namaLengkap: users.namaLengkap,
        divisi: users.divisiAssigned,
      })
      .from(users)
      .where(eq(users.username, user.username))
      .limit(1);
    if (!segar || !segar.aktif) {
      return {
        authorized: false as const,
        user: null,
        userRole: null,
        response: NextResponse.json(
          { success: false, message: 'Akun tidak aktif atau tidak ditemukan. Silakan login kembali.' },
          { status: 401 }
        ),
      };
    }
    // Middleware membatasi akun UMKM, Persewaan, dan Mekanik memakai isi token: token lama wajib diganti
    const divisiKini = segar.divisi || 'ALL';
    if (peranUmkmBerubah(user.role, segar.role) || sesiModeBerubah(user.divisiAssigned || 'ALL', divisiKini) || (user.role === ROLE_MEKANIK) !== (segar.role === ROLE_MEKANIK)) {
      return {
        authorized: false as const,
        user: null,
        userRole: null,
        response: NextResponse.json({ success: false, message: 'Hak akses akun Anda berubah. Silakan login ulang.' }, { status: 401 }),
      };
    }
    user.role = segar.role;
    user.divisiAssigned = divisiKini;
    // Nama segar: log aktivitas tidak memakai nama lama yang tersimpan di token
    user.name = segar.namaLengkap;
    user.roles = rolesOf({ role: segar.role, roles: segar.rolesTambahan });
    user.kunci = slugToken ? await kunciTenant(slugToken) : []; // aplikasi utama tanpa kunci paket
    if (segar.role !== 'Administrator' && user.kunci.length) {
      const kepala = await headers();
      const alasan = ditolakPaket(
        user.kunci, kepala.get('x-jalur') ?? '', segar.divisi, (await cookies()).get('app_active_division')?.value,
        kepala.get('x-metode') ?? 'GET'
      );
      if (alasan) {
        return { authorized: false as const, user, userRole: segar.role as UserRole, response: NextResponse.json({ success: false, message: alasan }, { status: 403 }) };
      }
    }
  }
  const userRole = user.role as UserRole;

  if (allowedRoles && allowedRoles.length > 0) {
    if (!punyaRole(user, allowedRoles)) {
      return {
        authorized: false as const,
        user,
        userRole,
        response: NextResponse.json(
          {
            success: false,
            message: `Akses ditolak. Role '${rolesOf(user).join(', ')}' tidak memiliki izin untuk melihat informasi ini (Privasi Dibatasi).`,
          },
          { status: 403 }
        ),
      };
    }
  }

  return {
    authorized: true as const,
    user,
    userRole,
    response: null,
  };
}

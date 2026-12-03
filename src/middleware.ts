import NextAuth from 'next-auth';
import { authConfig } from '@/shared/lib/auth/auth.config';
import { NextResponse } from 'next/server';
import { ROUTES } from '@/router/routes';
import { punyaRole } from '@/shared/lib/auth/roles';
import { ROLE_UMKM, ruteUmkmDiizinkan } from '@/shared/lib/mode';

// ============================================================
// MIDDLEWARE — Edge-compatible Auth Guard + Role Based
// ============================================================

const { auth } = NextAuth(authConfig);

const PUBLIC_ROUTES = [ROUTES.LOGIN, ROUTES.FORGOT_PASSWORD, '/api/public'];

// Pembukuan: hanya Direktur Utama & Manager (sama dengan ROLES_PEMBUKUAN di rbac.ts)
const PEMBUKUAN = ['Direktur Utama', 'Manager', 'Manager Umum'];

// Setoran ke Finance Pusat: semua penjual menyetor; hanya Finance Pusat yang memproses (dicek di API)
const SETORAN = [
  'Administrator', 'Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting',
  'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang',
  'Salesman', 'Sales Canvas', 'Sales Motoris', 'Admin Salesman', 'Staff Admin Salesman',
  'Agen', 'Sales Agent', 'Admin Agen', 'Staff Admin Agen',
];

const ROUTE_ROLES: Record<string, string[]> = {
  // Page routes
  [ROUTES.USERS]: ['Administrator', 'Direktur Utama'], // Direktur: atur multi-role (API dijaga terpisah)
  [ROUTES.PENGATURAN_PERUSAHAAN]: ['Direktur Utama', 'Administrator'], // Administrator: hanya Zona Bahaya (Reset Total)
  [ROUTES.LOGS]: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama'],
  [ROUTES.KEUANGAN]: PEMBUKUAN,
  // Biaya Operasional: semua karyawan menginput (hak per aksi dijaga di API)
  '/laporan-operasional': [...PEMBUKUAN, 'Finance & Accounting'],
  [ROUTES.NERACA]: PEMBUKUAN,
  '/laporan-keuangan': PEMBUKUAN,
  '/setoran': SETORAN,
  '/jurnal': PEMBUKUAN,
  '/hutang': PEMBUKUAN,
  [ROUTES.PIUTANG]: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Finance & Accounting'],
  [ROUTES.MONITOR_FRANCHISE]: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Finance & Accounting'],
  [ROUTES.PRODUKSI_DAPUR]: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Kepala Gudang'],
  [ROUTES.TARGET_KOMISI]: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Admin Salesman'],
  [ROUTES.MONITOR_SALESMAN]: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Admin Salesman'],
  [ROUTES.PENGAJUAN_DISKON]: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Admin Salesman', 'Salesman', 'Sales Canvas', 'Sales Motoris', 'Staff Admin Salesman'],
  [ROUTES.LAPORAN_PENJUALAN]: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Kepala Gudang', 'Admin Salesman', 'Finance & Accounting'],

  // API endpoints RBAC
  // Direktur: GET daftar & PUT roles. Tiap handler menjaga role-nya sendiri (POST/PUT/DELETE/password = Administrator)
  '/api/users': ['Administrator', 'Direktur Utama'],
  '/api/logs': ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama'],
  '/api/keuangan': PEMBUKUAN,
  '/api/laporan-operasional': [...PEMBUKUAN, 'Finance & Accounting'],
  '/api/akuntansi': PEMBUKUAN,
  '/api/setoran': SETORAN,
  '/api/verifikasi-transfer': ['Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting'],
  '/api/hutang': PEMBUKUAN,
  '/api/piutang': ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Finance & Accounting'],
  '/api/franchise/monitor': ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Finance & Accounting'],
  '/api/target-komisi': ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Admin Salesman'],
  '/api/laporan/penjualan': ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Kepala Gudang', 'Admin Salesman', 'Finance & Accounting'],
};

export default auth((req: any) => {
  const { pathname } = req.nextUrl;
  const session = req.auth;
  const isApiRoute = pathname.startsWith('/api/');

  // Izinkan route publik dan api internal NextAuth
  if (PUBLIC_ROUTES.some((r) => pathname.startsWith(r)) || pathname.startsWith('/api/auth')) {
    return NextResponse.next();
  }

  // Redirect atau response 401 bila belum authenticated
  if (!session) {
    if (isApiRoute) {
      return NextResponse.json(
        { success: false, message: 'Autentikasi diperlukan. Sesi tidak ditemukan.' },
        { status: 401 }
      );
    }
    const loginUrl = new URL(ROUTES.LOGIN, req.nextUrl.origin);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Cek otorisasi role (prefix matching untuk nested route)
  const userRole = (session.user as any)?.role;
  const sesiUser = session.user as { role?: string; roles?: string[] };

  // Pengelola UMKM: ditolak secara bawaan di luar daftar izin Mode UMKM (mode.ts)
  if (userRole === ROLE_UMKM) {
    // Rute dalam daftar izin dijaga Mode di server; ROUTE_ROLES di bawah milik Mode lain
    if (ruteUmkmDiizinkan(pathname)) return NextResponse.next();
    if (isApiRoute) {
      return NextResponse.json(
        { success: false, message: 'Akses ditolak. Akun ini hanya untuk Mode Gudang UMKM.' },
        { status: 403 }
      );
    }
    return NextResponse.redirect(new URL(ROUTES.DASHBOARD, req.nextUrl.origin));
  }

  // Superuser di Mode UMKM membuka Hutang Suplier. Cookie hanya meloloskan rute ini;
  // API-nya sendiri menolak superuser untuk data Mode lain (bolehDiUsaha).
  if (userRole === 'Administrator' && req.cookies.get('app_active_division')?.value === 'UMKM' && /^(\/api)?\/hutang(\/|$)/.test(pathname)) {
    return NextResponse.next();
  }

  const matchedRoute = Object.keys(ROUTE_ROLES).find(
    (route) => pathname === route || pathname.startsWith(route + '/')
  );
  const allowedRoles = matchedRoute ? ROUTE_ROLES[matchedRoute] : null;

  if (allowedRoles && allowedRoles.length > 0 && !punyaRole(sesiUser, allowedRoles)) {
    if (isApiRoute) {
      return NextResponse.json(
        {
          success: false,
          message: `Akses ditolak. Role '${userRole}' tidak diizinkan mengakses resource ini.`,
        },
        { status: 403 }
      );
    }
    return NextResponse.redirect(new URL(ROUTES.DASHBOARD, req.nextUrl.origin));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/public|api/auth).*)'],
};

import NextAuth from 'next-auth';
import { authConfig } from '@/shared/lib/auth/auth.config';
import { NextResponse } from 'next/server';
import { ROUTES } from '@/router/routes';
import { punyaRole } from '@/shared/lib/auth/roles';
import { modeDiizinkan, ROLE_UMKM, ruteKhususSewa, ruteSewaDiizinkan, ruteUmkmDiizinkan, type PemilikRole } from '@/shared/lib/mode';
import { ruteAdminDiizinkan, uraiJalur } from '@/shared/lib/langganan';
import { HEADER_TENANT, tandaiSlug } from '@/shared/lib/tenant-tanda';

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
  [ROUTES.ADMIN]: ['Administrator'],
  '/api/admin': ['Administrator'],
  [ROUTES.USERS]: ['Administrator', 'Direktur Utama'], // Direktur: atur multi-role (API dijaga terpisah)
  [ROUTES.PENGATURAN_PERUSAHAAN]: ['Direktur Utama'],
  [ROUTES.LOGS]: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama'],
  [ROUTES.KEUANGAN]: PEMBUKUAN,
  // Biaya Operasional: semua karyawan menginput (hak per aksi dijaga di API)
  '/laporan-operasional': [...PEMBUKUAN, 'Finance & Accounting'],
  [ROUTES.NERACA]: PEMBUKUAN,
  '/laporan-keuangan': PEMBUKUAN,
  '/setoran': SETORAN,
  '/jurnal': PEMBUKUAN,
  // Finance membuka hutang & uang hanya di Mode Persewaan (dijaga API: bolehUang)
  '/hutang': [...PEMBUKUAN, 'Finance & Accounting'],
  '/uang': [...PEMBUKUAN, 'Finance & Accounting'],
  '/templat': PEMBUKUAN,
  // Persewaan (sama dengan ROLES_SEWA, ROLES_KIRIM, dan ROLES_SERVIS di sewa-isian.ts)
  [ROUTES.SEWA]: [...PEMBUKUAN, 'Finance & Accounting', 'Salesman', 'Admin Salesman', 'Staff Admin Salesman', 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang'],
  [ROUTES.JADWAL_KIRIM]: [...PEMBUKUAN, 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang', 'Kepala Expedisi', 'Staff Expedisi'],
  [ROUTES.SERVIS]: [...PEMBUKUAN, 'Finance & Accounting', 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang', 'Mekanik'],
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
  '/api/hutang': [...PEMBUKUAN, 'Finance & Accounting'],
  '/api/uang': [...PEMBUKUAN, 'Finance & Accounting'],
  '/api/piutang': ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Finance & Accounting'],
  '/api/franchise/monitor': ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Finance & Accounting'],
  '/api/target-komisi': ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Admin Salesman'],
  '/api/laporan/penjualan': ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Kepala Gudang', 'Admin Salesman', 'Finance & Accounting'],
};

export default auth(async (req: any) => {
  const { pathname: jalurAsli, search } = req.nextUrl;
  const session = req.auth;
  const isApiRoute = jalurAsli.startsWith('/api/');
  const slugSesi: string = (session?.user as { slug?: string } | undefined)?.slug || '';

  // Alamat member: hikimori.com/<slug>/halaman. Halaman diproses sebagai /halaman (tanpa slug) lalu
  // dirutekan ulang (rewrite) ke berkas halaman aslinya; browser tetap menampilkan /<slug>/halaman.
  const { slug: slugUrl, rest } = uraiJalur(jalurAsli);
  const pathname = slugUrl ? rest : jalurAsli;
  const awalan = slugUrl ? `/${slugUrl}` : '';
  const ke = (jalur: string) => NextResponse.redirect(new URL(jalur, req.nextUrl.origin));

  // Jalur asli (tanpa slug) diteruskan ke handler (kunci paket di requireAuthRole). Nilai kiriman klien selalu
  // ditimpa; x-tenant hanya dipasang di sini, bertanda tangan, dan berasal dari token sesi.
  const kepala = new Headers(req.headers);
  kepala.set('x-jalur', pathname);
  kepala.set('x-metode', req.method);
  kepala.delete(HEADER_TENANT);
  const lanjut = async (tenant?: string) => {
    if (tenant) kepala.set(HEADER_TENANT, await tandaiSlug(tenant));
    return slugUrl
      ? NextResponse.rewrite(new URL(pathname + search, req.nextUrl.origin), { request: { headers: kepala } })
      : NextResponse.next({ request: { headers: kepala } });
  };

  // Izinkan route publik dan api internal NextAuth (halaman login member membawa slug dari alamatnya)
  if (PUBLIC_ROUTES.some((r) => pathname.startsWith(r)) || pathname.startsWith('/api/auth')) {
    return lanjut(slugUrl ?? undefined);
  }

  // Redirect atau response 401 bila belum authenticated
  if (!session) {
    if (isApiRoute) {
      return NextResponse.json(
        { success: false, message: 'Autentikasi diperlukan. Sesi tidak ditemukan.' },
        { status: 401 }
      );
    }
    const loginUrl = new URL(`${awalan}${ROUTES.LOGIN}`, req.nextUrl.origin);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Alamat harus milik sesi: akun member hanya boleh di /<slugnya>, akun database utama hanya di jalur tanpa slug
  if (slugUrl !== null && slugUrl !== slugSesi) return ke(`${slugSesi ? `/${slugSesi}` : ''}${pathname}${search}`);
  if (slugUrl === null && slugSesi && !isApiRoute) return ke(`/${slugSesi}${pathname}${search}`);

  // Cek otorisasi role (prefix matching untuk nested route)
  const userRole = (session.user as any)?.role;
  const sesiUser = session.user as { role?: string; roles?: string[] };
  const tenant = slugSesi || undefined;

  // Pengelola UMKM: ditolak secara bawaan di luar daftar izin Mode UMKM (mode.ts)
  if (userRole === ROLE_UMKM) {
    // Rute dalam daftar izin dijaga Mode di server; ROUTE_ROLES di bawah milik Mode lain
    if (ruteUmkmDiizinkan(pathname)) return lanjut(tenant);
    if (isApiRoute) {
      return NextResponse.json(
        { success: false, message: 'Akses ditolak. Akun ini hanya untuk Mode Gudang UMKM.' },
        { status: 403 }
      );
    }
    return ke(`${awalan}${ROUTES.DASHBOARD}`);
  }

  // Administrator: pusat kendali saja. Semua halaman & API data usaha ditolak secara bawaan.
  if (userRole === 'Administrator') {
    if (ruteAdminDiizinkan(pathname)) return lanjut(tenant);
    if (isApiRoute) {
      return NextResponse.json(
        { success: false, message: 'Akses ditolak. Akun Administrator tidak membuka data usaha.' },
        { status: 403 }
      );
    }
    return ke(`${awalan}${ROUTES.ADMIN}`);
  }

  // Akun Persewaan: ditolak secara bawaan di luar daftar izinnya; hak per role tetap diperiksa di bawah
  if ((session.user as { divisiAssigned?: string }).divisiAssigned === 'SEWA' && !ruteSewaDiizinkan(pathname, userRole)) {
    if (isApiRoute) {
      return NextResponse.json({ success: false, message: 'Akses ditolak. Menu ini tidak ada di Mode Persewaan.' }, { status: 403 });
    }
    return ke(`${awalan}${ROUTES.DASHBOARD}`);
  }

  // Halaman khusus Persewaan untuk akun yang tidak boleh memakai Mode itu (API-nya dijaga ruteSewa per Mode)
  if (!isApiRoute && ruteKhususSewa(pathname) && !modeDiizinkan(session.user as PemilikRole, 'SEWA')) {
    return ke(`${awalan}${ROUTES.DASHBOARD}`);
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
    return ke(`${awalan}${ROUTES.DASHBOARD}`);
  }

  return lanjut(tenant);
});
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/public|api/auth).*)'],
};

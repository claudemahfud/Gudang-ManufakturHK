// ============================================================
// MODE USAHA — satu-satunya penentu Mode (divisi / entitas).
// Tanpa impor server, agar bisa dipakai middleware (Edge), API, dan tampilan.
// MANUFAKTUR, FNB, UMKM, dan SEWA adalah usaha terpisah: data & pembukuannya tidak bercampur.
// ============================================================

export const MODE = ['MANUFAKTUR', 'FNB', 'UMKM', 'SEWA'] as const;
export type ModeUsaha = (typeof MODE)[number];


/**
 * Batas pemakaian barang & kontak bersama. MANUFAKTUR dan FNB berbagi master (UTAMA);
 * UMKM dan SEWA masing-masing punya daftar sendiri.
 */
export type KelompokUsaha = 'UTAMA' | 'UMKM' | 'SEWA';
export const kelompokUsaha = (mode: unknown): KelompokUsaha => (mode === 'UMKM' || mode === 'SEWA' ? mode : 'UTAMA');
/** Nilai kolom divisi milik satu kelompok usaha. */
export const divisiKelompok = (mode: unknown): ModeUsaha[] => {
  const k = kelompokUsaha(mode);
  return k === 'UTAMA' ? ['MANUFAKTUR', 'FNB'] : [k];
};

/** Pengelola usaha rumahan: hanya Mode UMKM, ditolak secara bawaan di luar daftar izinnya. */
export const ROLE_UMKM = 'Pengelola UMKM';

/** Selain Pengelola UMKM, hanya role UTAMA ini (superuser, Direktur) yang boleh membuka Mode UMKM. */
const ROLE_BOLEH_UMKM: readonly string[] = ['Administrator', 'Direktur Utama', ROLE_UMKM];

/** Role UTAMA ber-divisi ALL yang boleh membuka Mode Persewaan. Administrator tidak membuka data usaha. */
const ROLE_BOLEH_SEWA: readonly string[] = ['Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting'];

/** Nilai yang dulu dipakai data & klien lama dan berarti MANUFAKTUR. */
const NILAI_LAMA: readonly unknown[] = [undefined, null, '', 'ALL', 'SEMUA', 'HOLDING'];

function kenaliMode(nilai: unknown): ModeUsaha | null {
  if (NILAI_LAMA.includes(nilai)) return 'MANUFAKTUR';
  return (MODE as readonly unknown[]).includes(nilai) ? (nilai as ModeUsaha) : null;
}

/** Nilai kosong / lama dianggap MANUFAKTUR. Nilai tak dikenal adalah kesalahan program: jangan masuk buku usaha lain. */
export function modeDari(nilai: unknown): ModeUsaha {
  const mode = kenaliMode(nilai);
  if (!mode) throw new Error(`Mode usaha tidak dikenal: ${String(nilai)}`);
  return mode;
}

/**
 * Middleware membaca peran dari token. Bila peran berpindah dari atau ke Pengelola UMKM / Administrator,
 * token lama tidak boleh dipakai (tolak-secara-bawaan tidak akan berlaku): wajib login ulang.
 */
export function peranUmkmBerubah(peranToken: unknown, peranSekarang: unknown): boolean {
  const terbatas: unknown[] = [ROLE_UMKM, 'Administrator'];
  return peranToken !== peranSekarang && (terbatas.includes(peranToken) || terbatas.includes(peranSekarang));
}

/**
 * Akun Persewaan dibatasi middleware memakai divisi di token. Bila divisi berpindah dari atau ke SEWA,
 * token lama tidak boleh dipakai: wajib login ulang.
 */
export function sesiModeBerubah(divisiToken: unknown, divisiKini: unknown): boolean {
  return divisiToken !== divisiKini && (divisiToken === 'SEWA' || divisiKini === 'SEWA');
}

export type PemilikRole =
  | { role?: string | null; roles?: readonly string[] | null; divisiAssigned?: string | null }
  | null
  | undefined;

/**
 * Mode yang boleh dipakai akun untuk sebuah permintaan; null = ditolak (403).
 * Ruang lingkup data mengikuti role UTAMA saja.
 */
export function modeDiizinkan(user: PemilikRole, diminta: unknown): ModeUsaha | null {
  if (user?.role === ROLE_UMKM) {
    return diminta === undefined || diminta === null || diminta === '' || diminta === 'UMKM' ? 'UMKM' : null;
  }
  if (user?.divisiAssigned === 'SEWA') {
    return diminta === undefined || diminta === null || diminta === '' || diminta === 'SEWA' ? 'SEWA' : null;
  }
  if (diminta === 'UMKM') return user?.role && ROLE_BOLEH_UMKM.includes(user.role) ? 'UMKM' : null;
  if (diminta === 'SEWA') return user?.divisiAssigned === 'ALL' && ROLE_BOLEH_SEWA.includes(user.role ?? '') ? 'SEWA' : null;
  return kenaliMode(diminta);
}

/**
 * Saringan untuk daftar data; null = ditolak (403). Tanpa pilihan Mode ('SEMUA' / 'ALL' / kosong)
 * berarti gabungan MANUFAKTUR + FNB: pembukuan UMKM dan SEWA tidak pernah ikut tercampur, untuk siapa pun.
 */
export function modeSaringan(user: PemilikRole, diminta: unknown): ModeUsaha[] | null {
  if (!diminta || diminta === 'SEMUA' || diminta === 'ALL') {
    if (user?.role === ROLE_UMKM) return ['UMKM'];
    return user?.divisiAssigned === 'SEWA' ? ['SEWA'] : ['MANUFAKTUR', 'FNB'];
  }
  const mode = modeDiizinkan(user, diminta);
  return mode ? [mode] : null;
}

/**
 * Untuk modul yang tidak ada di menu UMKM (POS, mutasi, setoran, dst.); null = ditolak.
 * SEWA tertutup secara bawaan: modul yang juga dipakai Persewaan memakai modeModulUmum.
 */
export function modeNonUmkm(nilai: unknown): 'MANUFAKTUR' | 'FNB' | null {
  const mode = kenaliMode(nilai);
  return mode === 'MANUFAKTUR' || mode === 'FNB' ? mode : null;
}

/** Modul bersama Manufaktur, F&B, dan Persewaan (mutasi, biaya, setoran, verifikasi); null = ditolak. */
export function modeModulUmum(user: PemilikRole, nilai: unknown): 'MANUFAKTUR' | 'FNB' | 'SEWA' | null {
  const mode = modeDiizinkan(user, nilai);
  return mode === 'UMKM' ? null : mode;
}

/**
 * Rute yang boleh dipakai Pengelola UMKM. Tolak secara bawaan: sebuah rute baru masuk daftar ini
 * hanya setelah server-nya menyaring Mode.
 */
const IZIN_UMKM: readonly string[] = [
  '/profile', '/api/profile',
  '/dashboard', '/api/beranda-umkm',
  '/laporan-penjualan', '/api/laporan-umkm',
  '/profil-usaha', '/select-mode',
  '/inventory', '/api/inventory',
  '/barang-masuk', '/api/barang-masuk',
  '/suplier', '/kontak', '/api/suppliers', '/api/kontak',
  '/api/pengaturan/identitas',
  '/penjualan', '/api/barang-keluar',
  '/piutang', '/api/piutang',
  '/barang-keluar', '/api/pemakaian',
  '/barang-rusak', '/api/barang-rusak',
  '/stock-balancing', '/api/stock-balancing',
  '/pengeluaran', '/api/pengeluaran',
  '/hutang', '/api/hutang',
  '/uang', '/api/uang',
  '/saldo-awal', '/api/saldo-awal',
];

function dalamDaftar(pathname: string, daftar: readonly string[]): boolean {
  if (pathname === '/') return true; // hanya mengalihkan ke Beranda
  // berkas statis (ikon, manifest, service worker): bukan data
  if (!pathname.startsWith('/api/') && /\.(png|jpe?g|svg|webp|ico|json|webmanifest|js|css|txt|woff2?)$/i.test(pathname)) return true;
  return daftar.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

export const ruteUmkmDiizinkan = (pathname: string) => dalamDaftar(pathname, IZIN_UMKM);

/** Role khusus Mode Persewaan. */
export const ROLE_MEKANIK = 'Mekanik';

// Rute yang boleh dipakai akun Persewaan; hak per role tetap dijaga ROUTE_ROLES (middleware) dan API.
// Sama seperti IZIN_UMKM: rute baru masuk daftar hanya setelah server-nya menyaring Mode.
const IZIN_DASAR: readonly string[] = [
  '/profile', '/api/profile', '/select-mode',
  '/dashboard', '/api/sewa/beranda',
  '/alat', '/api/alat',
  '/pindai', '/api/pindai',
  '/api/notifikasi', '/api/pengaturan/identitas', '/api/cabang',
];
const IZIN_MEKANIK: readonly string[] = [...IZIN_DASAR, '/servis', '/api/servis', '/api/sewa/foto'];
/** Expedisi di Persewaan: daftar alat tanpa harga (seperti Mekanik), perjalanan, dan biayanya. */
const IZIN_EXPEDISI: readonly string[] = [...IZIN_DASAR, '/jadwal-kirim', '/api/sewa/jadwal', '/api/sewa/foto', '/biaya-operasional', '/api/biaya-operasional'];
const IZIN_SEWA: readonly string[] = [
  ...IZIN_DASAR,
  '/sewa', '/api/sewa', '/jadwal-kirim', '/servis', '/api/servis',
  '/api/material', '/pengajuan-diskon', '/api/retur-pelanggan',
  '/rak', '/api/rak', '/templat', '/api/templat', '/api/proyek',
  '/inventory', '/api/inventory',
  '/barang-masuk', '/api/barang-masuk', '/barang-keluar', '/api/barang-keluar', '/barang-rusak', '/api/barang-rusak',
  '/mutasi-barang', '/api/mutasi-barang', '/stok-kritis',
  '/suplier', '/kontak', '/api/suppliers', '/api/kontak',
  '/setoran', '/api/setoran', '/api/verifikasi-transfer',
  '/biaya-operasional', '/api/biaya-operasional', '/laporan-operasional', '/api/laporan-operasional',
  '/uang', '/api/uang', '/piutang', '/api/piutang', '/hutang', '/api/hutang',
  '/jurnal', '/neraca', '/laporan-keuangan', '/api/akuntansi',
  '/laporan-penjualan', '/api/laporan/penjualan', '/laporan-rusak-retur', '/api/laporan/rusak-retur',
  '/cabang', '/pengaturan-perusahaan', '/api/pengaturan',
];

/** Halaman yang hanya ada di Mode Persewaan. /pindai tidak termasuk: QR boleh dibuka dari Mode mana pun oleh yang berhak. */
export const ruteKhususSewa = (pathname: string) => dalamDaftar(pathname, ['/sewa', '/jadwal-kirim', '/alat', '/servis', '/rak', '/templat', '/pindai']);

export const ruteSewaDiizinkan = (pathname: string, role: string | null | undefined) =>
  dalamDaftar(pathname, role === ROLE_MEKANIK ? IZIN_MEKANIK : role === 'Kepala Expedisi' || role === 'Staff Expedisi' ? IZIN_EXPEDISI : IZIN_SEWA);

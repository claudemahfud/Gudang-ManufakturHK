// ============================================================
// MODE USAHA — satu-satunya penentu Mode (divisi / entitas).
// Tanpa impor server, agar bisa dipakai middleware (Edge), API, dan tampilan.
// MANUFAKTUR, FNB, dan UMKM adalah usaha terpisah: data & pembukuannya tidak bercampur.
// ============================================================

export const MODE = ['MANUFAKTUR', 'FNB', 'UMKM'] as const;
export type ModeUsaha = (typeof MODE)[number];

/** Pengelola usaha rumahan: hanya Mode UMKM, ditolak secara bawaan di luar daftar izinnya. */
export const ROLE_UMKM = 'Pengelola UMKM';

/** Selain Pengelola UMKM, hanya role UTAMA ini (superuser, Direktur) yang boleh membuka Mode UMKM. */
const ROLE_BOLEH_UMKM: readonly string[] = ['Administrator', 'Direktur Utama', ROLE_UMKM];

/** Nilai kosong / tak dikenal dianggap MANUFAKTUR (perilaku data & klien lama). */
export function modeDari(nilai: unknown): ModeUsaha {
  return nilai === 'FNB' || nilai === 'UMKM' ? nilai : 'MANUFAKTUR';
}

/**
 * Middleware membaca peran dari token. Bila peran berpindah dari atau ke Pengelola UMKM / Administrator,
 * token lama tidak boleh dipakai (tolak-secara-bawaan tidak akan berlaku): wajib login ulang.
 */
export function peranUmkmBerubah(peranToken: unknown, peranSekarang: unknown): boolean {
  const terbatas: unknown[] = [ROLE_UMKM, 'Administrator'];
  return peranToken !== peranSekarang && (terbatas.includes(peranToken) || terbatas.includes(peranSekarang));
}

type PemilikRole = { role?: string | null; roles?: readonly string[] | null } | null | undefined;

/**
 * Mode yang boleh dipakai akun untuk sebuah permintaan; null = ditolak (403).
 * Ruang lingkup data mengikuti role UTAMA saja.
 */
export function modeDiizinkan(user: PemilikRole, diminta: unknown): ModeUsaha | null {
  if (user?.role === ROLE_UMKM) {
    return diminta === undefined || diminta === null || diminta === '' || diminta === 'UMKM' ? 'UMKM' : null;
  }
  if (diminta === 'UMKM') return user?.role && ROLE_BOLEH_UMKM.includes(user.role) ? 'UMKM' : null;
  return modeDari(diminta);
}

/**
 * Saringan untuk daftar data; null = ditolak (403). Tanpa pilihan Mode ('SEMUA' / 'ALL' / kosong)
 * berarti gabungan MANUFAKTUR + FNB: pembukuan UMKM tidak pernah ikut tercampur, untuk siapa pun.
 */
export function modeSaringan(user: PemilikRole, diminta: unknown): ModeUsaha[] | null {
  if (!diminta || diminta === 'SEMUA' || diminta === 'ALL') {
    return user?.role === ROLE_UMKM ? ['UMKM'] : ['MANUFAKTUR', 'FNB'];
  }
  const mode = modeDiizinkan(user, diminta);
  return mode ? [mode] : null;
}

/** Untuk modul yang tidak ada di menu UMKM (POS, mutasi, setoran, dst.); null = ditolak. */
export function modeNonUmkm(nilai: unknown): 'MANUFAKTUR' | 'FNB' | null {
  if (nilai === 'UMKM') return null;
  return nilai === 'FNB' ? 'FNB' : 'MANUFAKTUR';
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

export function ruteUmkmDiizinkan(pathname: string): boolean {
  if (pathname === '/') return true; // hanya mengalihkan ke Beranda
  // berkas statis (ikon, manifest, service worker): bukan data
  if (!pathname.startsWith('/api/') && /\.(png|jpe?g|svg|webp|ico|json|webmanifest|js|css|txt|woff2?)$/i.test(pathname)) return true;
  return IZIN_UMKM.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

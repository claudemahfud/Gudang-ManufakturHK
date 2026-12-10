// ============================================================
// PAKET LANGGANAN & BATAS ADMINISTRATOR — tanpa impor server,
// dipakai middleware (Edge), API, dan tampilan.
// ============================================================
import type { ModeUsaha } from './mode';

export const MODE_LABEL: Record<ModeUsaha, string> = {
  MANUFAKTUR: 'Manufaktur',
  FNB: 'Food & Beverages',
  UMKM: 'Gudang UMKM',
};

export interface Fitur {
  id: string;
  label: string;
  mode: string;
  /** Awalan halaman dan API milik fitur ini. */
  jalur: string[];
}

export const FITUR: Fitur[] = [
  { id: 'promo', label: 'Promo, Kupon & Poin', mode: 'F&B', jalur: ['/promo', '/api/fnb/promo', '/api/pos/promo'] },
  { id: 'resep', label: 'Resep & Kalkulator HPP', mode: 'F&B', jalur: ['/kalkulator-hpp', '/api/fnb/hpp'] },
  { id: 'produksi', label: 'Produksi Dapur', mode: 'F&B', jalur: ['/produksi-dapur', '/api/fnb/produksi'] },
  { id: 'franchise', label: 'Franchise (Order & Monitor)', mode: 'F&B', jalur: ['/order-franchise', '/monitor-franchise', '/api/franchise'] },
  { id: 'po-loading', label: 'PO Loading', mode: 'Manufaktur', jalur: ['/po-loading', '/api/po-loading'] },
  { id: 'ekspedisi', label: 'Ekspedisi & Surat Jalan', mode: 'Manufaktur', jalur: ['/expedisi', '/surat-jalan', '/api/armada', '/api/surat-jalan'] },
  {
    id: 'salesman', label: 'Salesman (Diskon, Monitor, Target)', mode: 'Manufaktur',
    jalur: ['/pengajuan-diskon', '/monitor-salesman', '/target-komisi', '/api/pengajuan-diskon', '/api/target-komisi'],
  },
  { id: 'mutasi', label: 'Mutasi Antar Cabang', mode: 'Semua', jalur: ['/mutasi-barang', '/api/mutasi-barang'] },
  { id: 'akuntansi', label: 'Akuntansi (Jurnal, Neraca, Laporan)', mode: 'Semua', jalur: ['/jurnal', '/neraca', '/laporan-keuangan', '/api/akuntansi'] },
  { id: 'balancing', label: 'Stock Balancing', mode: 'UMKM', jalur: ['/stock-balancing', '/api/stock-balancing'] },
];

export const KUNCI_SAH: string[] = [
  ...Object.keys(MODE_LABEL).map((m) => `MODE:${m}`),
  ...FITUR.map((f) => `FITUR:${f.id}`),
];

const berawalan = (jalur: string, awalan: string) => jalur === awalan || jalur.startsWith(`${awalan}/`);

export function fiturDariJalur(jalur: string): Fitur | undefined {
  return FITUR.find((f) => f.jalur.some((a) => berawalan(jalur, a)));
}

/**
 * Alasan permintaan ditolak oleh paket, atau null bila boleh.
 * `divisiAkun` dari database (pasti); `modeAktif` dari cookie perangkat (hanya pengarah tampilan).
 */
export function ditolakPaket(kunci: readonly string[], jalur: string, divisiAkun?: string | null, modeAktif?: string | null): string | null {
  if (!kunci.length || berawalan(jalur, '/api/profile') || berawalan(jalur, '/profile')) return null;
  for (const mode of [divisiAkun, modeAktif]) {
    if (mode && mode in MODE_LABEL && kunci.includes(`MODE:${mode}`)) {
      return `Mode ${MODE_LABEL[mode as ModeUsaha]} belum aktif di paket Anda. Hubungi Administrator.`;
    }
  }
  const fitur = fiturDariJalur(jalur);
  return fitur && kunci.includes(`FITUR:${fitur.id}`) ? `Fitur ${fitur.label} belum aktif di paket Anda. Hubungi Administrator.` : null;
}

// ---------- Akun ----------

const PIMPINAN = ['Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting'];
const OPERASIONAL = [
  ...PIMPINAN,
  'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang', 'Kepala Expedisi', 'Staff Expedisi',
  'Salesman', 'Sales Canvas', 'Sales Motoris', 'Admin Salesman', 'Staff Admin Salesman',
  'Agen', 'Sales Agent', 'Admin Agen', 'Staff Admin Agen',
];

export const PILIHAN_MODE = ['ALL', 'MANUFAKTUR', 'FNB', 'UMKM'] as const;
export type PilihanMode = (typeof PILIHAN_MODE)[number];

export function rolePerMode(mode: PilihanMode): string[] {
  if (mode === 'UMKM') return ['Pengelola UMKM'];
  return mode === 'ALL' ? PIMPINAN : OPERASIONAL;
}

// ---------- Administrator ----------

// Administrator mengendalikan akun & paket; tidak membuka data usaha sama sekali (tolak secara bawaan).
const IZIN_ADMIN = ['/admin', '/api/admin', '/api/users', '/api/profile'];

export function ruteAdminDiizinkan(pathname: string): boolean {
  if (!pathname.startsWith('/api/') && /\.(png|jpe?g|svg|webp|ico|json|webmanifest|js|css|txt|woff2?)$/i.test(pathname)) return true;
  return IZIN_ADMIN.some((a) => berawalan(pathname, a));
}

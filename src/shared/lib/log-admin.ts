// ============================================================
// LOG ADMINISTRATOR — aksi yang boleh dilihat Administrator, dikelompokkan.
// Log transaksi usaha tidak ada di daftar ini, jadi tidak pernah tampil di /admin.
// Tanpa impor server: dipakai API dan tampilan.
// ============================================================

export const KATEGORI_LOG = {
  Akun: ['TAMBAH_USER', 'UPDATE_USER', 'HAPUS_USER', 'RESET_PASSWORD_USER', 'RESET_PASSWORD'],
  Member: ['TAMBAH_MEMBER', 'UBAH_MEMBER', 'PERPANJANG_MEMBER', 'HAPUS_MEMBER', 'TAMBAH_AKUN_OWNER', 'SIAPKAN_DB_MEMBER'],
  Paket: ['ATUR_PAKET'],
  Backup: ['BACKUP', 'BACKUP_GAGAL'],
  Keamanan: ['PIN_RESET_DIATUR', 'PIN_RESET_ATUR_GAGAL', 'RESET_TOTAL', 'RESET_TOTAL_GAGAL', 'LOGIN_GAGAL'],
} as const;

export type KategoriLog = keyof typeof KATEGORI_LOG;
export const DAFTAR_KATEGORI = Object.keys(KATEGORI_LOG) as KategoriLog[];

export const AKSI_KENDALI: string[] = DAFTAR_KATEGORI.flatMap((k) => [...KATEGORI_LOG[k]]);

export function kategoriAksi(aksi: string): KategoriLog | null {
  return DAFTAR_KATEGORI.find((k) => (KATEGORI_LOG[k] as readonly string[]).includes(aksi)) ?? null;
}

/** Aksi milik satu kategori; '' = semua. null bila kategori tidak dikenal. */
export function aksiKategori(kategori: string): string[] | null {
  if (!kategori) return AKSI_KENDALI;
  return (DAFTAR_KATEGORI as string[]).includes(kategori) ? [...KATEGORI_LOG[kategori as KategoriLog]] : null;
}

export const labelAksi = (aksi: string) => aksi.replaceAll('_', ' ');

export const LOG_BATAS_HALAMAN = 50;
/** Batas satu permintaan; ekspor CSV memakainya. */
export const LOG_BATAS_MAKS = 5000;

export interface FilterLog {
  kategori: string;
  q: string;
  dari: string | null;
  sampai: string | null;
  limit: number;
  offset: number;
}

const tanggalSah = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(v); // 30 Februari lolos Date tetapi bergeser, jadi ditolak di sini
};

/** Baca dan periksa parameter query log; isian salah ditolak, bukan diam-diam diabaikan. */
export function rapikanFilterLog(p: URLSearchParams): { data: FilterLog } | { galat: string } {
  const kategori = (p.get('kategori') ?? '').trim();
  if (!aksiKategori(kategori)) return { galat: 'Kategori log tidak dikenal' };
  const dari = p.get('dari') || null;
  const sampai = p.get('sampai') || null;
  if ((dari && !tanggalSah(dari)) || (sampai && !tanggalSah(sampai))) return { galat: 'Tanggal tidak sah' };
  if (dari && sampai && sampai < dari) return { galat: 'Tanggal akhir mendahului tanggal awal' };
  const limit = p.has('limit') ? Math.floor(Number(p.get('limit'))) : LOG_BATAS_HALAMAN;
  const offset = p.has('offset') ? Math.floor(Number(p.get('offset'))) : 0;
  if (!Number.isFinite(limit) || limit < 1) return { galat: 'Jumlah baris tidak sah' };
  if (!Number.isFinite(offset) || offset < 0 || offset > 100_000) return { galat: 'Posisi baris tidak sah' };
  return { data: { kategori, q: (p.get('q') ?? '').trim().slice(0, 100), dari, sampai, limit: Math.min(limit, LOG_BATAS_MAKS), offset } };
}

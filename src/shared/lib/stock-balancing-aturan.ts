// Aturan Stock Balancing yang dipakai server dan tampilan (tanpa impor database).
export const ALASAN_SELISIH = {
  belum_tahu: 'Belum tahu',
  salah_catat: 'Salah catat',
  hilang: 'Hilang',
  lupa_catat: 'Lupa dicatat saat jual/beli',
  lainnya: 'Lainnya',
} as const;

export type AlasanSelisih = keyof typeof ALASAN_SELISIH;

export const alasanDari = (v: unknown): AlasanSelisih =>
  typeof v === 'string' && Object.hasOwn(ALASAN_SELISIH, v) ? (v as AlasanSelisih) : 'belum_tahu';

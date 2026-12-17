// Rumus murni Laporan Alat. Tanggal berupa teks YYYY-MM-DD (WIB), batas awal dan akhir ikut dihitung.

const hari = (t: string) => Date.parse(`${t}T00:00:00Z`) / 86_400_000;

/** Jumlah hari rentang [mulai, akhir] yang jatuh di periode [dari, sampai]. */
export function hariTumpang(mulai: string, akhir: string, dari: string, sampai: string): number {
  const a = Math.max(hari(mulai), hari(dari));
  const b = Math.min(hari(akhir), hari(sampai));
  return b < a ? 0 : b - a + 1;
}

/** Persen dibulatkan satu desimal; null bila pembaginya nol. */
export const persen = (bagian: number, dari: number): number | null => (dari > 0 ? Math.round((bagian / dari) * 1000) / 10 : null);

export type BiayaAlat = { servis: number; bbm: number; surat: number; susut: number; bunga: number };
export const BIAYA_KOSONG: BiayaAlat = { servis: 0, bbm: 0, surat: 0, susut: 0, bunga: 0 };

/** Laba per unit: pendapatan sewa dikurangi semua biaya, termasuk penyusutan. */
export const labaAlat = (pendapatan: number, b: BiayaAlat) => pendapatan - b.servis - b.bbm - b.surat - b.susut - b.bunga;

/** Modal kembali: uang yang sudah dihasilkan unit (pendapatan dikurangi biaya yang dibayar), tanpa penyusutan karena itu bukan uang keluar. */
export const modalKembali = (pendapatan: number, b: BiayaAlat) => pendapatan - b.servis - b.bbm - b.surat - b.bunga;

/** Pendapatan periode disetahunkan, dibagi harga beli. */
export function utilisasiNilai(pendapatan: number, hariPeriode: number, perolehan: number): number | null {
  return hariPeriode > 0 ? persen((pendapatan * 365) / hariPeriode, perolehan) : null;
}

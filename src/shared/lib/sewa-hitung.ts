// Hitungan sewa alat. Tanpa database, aman untuk browser dan server. Tanggal selalu 'YYYY-MM-DD'.
// Hari keluar dan hari berhenti sama-sama dihitung. Uang dalam rupiah penuh.
import { jatuhTempoKe } from '@/shared/lib/alat-hitung';

export const SATUAN_TARIF = { jam: 'per jam', hari: 'per hari', minggu: 'per minggu', bulan: 'per bulan', paket: 'paket (sekali bayar)' } as const;
export type SatuanTarif = keyof typeof SATUAN_TARIF;
export const SEBAB_HENTI = { hujan: 'Hujan atau menunggu', rusak: 'Alat rusak', penyewa: 'Karena penyewa' } as const;
export type SebabHenti = keyof typeof SEBAB_HENTI;
export const GOLONGAN = { lama: 'Kerusakan lama', aus: 'Aus wajar', baru: 'Kerusakan baru', hilang: 'Hilang' } as const;
export type Golongan = keyof typeof GOLONGAN;
/** Perlengkapan unit. Bila `sku` diisi, barang itu habis pakai: ditawarkan sebagai penjualan, tidak diperiksa saat kembali. */
export interface Perlengkapan { nama: string; jumlah: number; sku?: string | null }
export const PERIKSA_BAWAAN = ['Mesin hidup normal', 'Oli dan cairan cukup', 'Tidak ada kebocoran', 'Ban atau rantai baik', 'Lampu dan kaca baik', 'Bodi tidak penyok'];
/** Pasal bawaan perjanjian sewa. Tarif, jangka waktu, titipan, BBM, hujan, dan denda dicetak dari isian kontrak, jadi tidak diulang di sini. Wajib ditinjau penasihat hukum. */
export const PASAL_BAWAAN = `Pasal 1. Objek sewa
Pemilik menyewakan alat yang tercantum dalam daftar alat kepada Penyewa. Alat tetap milik Pemilik dan tidak boleh dialihkan, disewakan lagi, atau dijaminkan.

Pasal 2. Jangka waktu
Sewa berlaku selama jangka waktu yang tercantum di atas. Perpanjangan, penggantian alat, dan pindah lokasi dibuat dalam adendum yang disetujui kedua pihak.

Pasal 3. Serah terima
Alat diserahkan dan dikembalikan dengan berita acara yang memuat kondisi, hour meter atau kilometer, isi BBM, perlengkapan, dan foto. Berita acara menjadi dasar penilaian saat alat kembali.

Pasal 4. Pembayaran
Penyewa membayar sewa, mobilisasi, dan demobilisasi sesuai tagihan sebelum jatuh tempo. Pemakaian di bawah jumlah minimum tetap dibayar sebesar minimum.

Pasal 5. Uang titipan
Uang titipan bukan pembayaran sewa. Uang titipan dikembalikan setelah alat kembali, diperiksa, dan seluruh tagihan lunas. Pemilik boleh memakainya untuk tagihan yang belum dibayar dan ganti rugi.

Pasal 6. Pemakaian alat
Penyewa memakai alat sesuai fungsi dan kapasitasnya serta mematuhi aturan keselamatan kerja. Alat hanya dioperasikan oleh orang yang cakap dan memiliki lisensi bila diwajibkan.

Pasal 7. Kerusakan
Kerusakan karena aus wajar ditanggung Pemilik. Kerusakan karena kelalaian atau kesalahan pemakaian ditanggung Penyewa. Waktu alat berhenti karena rusak yang bukan kesalahan Penyewa tidak ditagih.

Pasal 8. Kehilangan
Kehilangan alat atau perlengkapan selama masa sewa diganti Penyewa sesuai nilai yang disepakati dalam berita acara.

Pasal 9. Pindah lokasi
Alat tidak boleh dipindahkan dari lokasi kerja yang tercantum tanpa persetujuan tertulis Pemilik.

Pasal 10. Pengakhiran
Pemilik berhak menarik alat bila Penyewa terlambat membayar lebih dari tiga puluh hari atau melanggar perjanjian ini. Kewajiban yang sudah timbul tetap harus diselesaikan.

Pasal 11. Keadaan memaksa
Para pihak tidak dianggap lalai bila kewajibannya terhalang keadaan di luar kendali, dengan pemberitahuan paling lambat tiga hari sejak kejadian.

Pasal 12. Perselisihan
Perselisihan diselesaikan secara musyawarah. Bila tidak tercapai, diselesaikan melalui Pengadilan Negeri di tempat kedudukan Pemilik.`;
export const PPN_PERSEN = 11; // tarif 12% dengan dasar 11/12
export const PPH23_PERSEN = 2;

const MS = 86_400_000;
export const geserHari = (t: string, n: number) => new Date(Date.parse(t) + n * MS).toISOString().slice(0, 10);
/** Banyak hari dari a sampai b, keduanya dihitung. 0 bila b sebelum a. */
export const hariAntara = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / MS) + 1);
export const lebihAwal = (...t: (string | null | undefined)[]) => t.filter((x): x is string => Boolean(x)).sort()[0];

/** Lama sewa dalam satuan tarif. Bulan penuh dihitung dari tanggal mulai; sisanya sebanding panjang bulan sewa itu. */
export function lamaSewa(satuan: 'hari' | 'minggu' | 'bulan', dari: string, sampai: string): number {
  const hari = hariAntara(dari, sampai);
  if (satuan === 'hari') return hari;
  if (satuan === 'minggu') return hari / 7;
  if (hari === 0) return 0;
  const batas = geserHari(sampai, 1);
  let penuh = 0;
  while (jatuhTempoKe(dari, penuh + 2) <= batas) penuh++;
  const awal = jatuhTempoKe(dari, penuh + 1), akhir = jatuhTempoKe(dari, penuh + 2);
  return penuh + (Date.parse(batas) - Date.parse(awal)) / (Date.parse(akhir) - Date.parse(awal));
}

export interface UnitHitung {
  jumlah: number; tarif: number; satuan: SatuanTarif; minimum: number; tagihDari: string | null; hentiPada: string | null;
  /** Tiap pengembalian: berapa dan kapan. Sisanya masih di penyewa. */
  kembali: { jumlah: number; tanggal: string }[];
  jam: { tanggal: string; kerja: number; henti: number; sebab: SebabHenti | null }[];
  hujanDitagih: boolean;
}

/** Jam yang dibayar: jam kerja, jam berhenti karena penyewa, dan jam hujan bila kontraknya begitu. */
export const jamDibayar = (t: { kerja: number; henti: number; sebab: SebabHenti | null }, hujanDitagih: boolean) =>
  t.kerja + (t.sebab === 'penyewa' || (t.sebab === 'hujan' && hujanDitagih) ? t.henti : 0);

/** Pemakaian (satuan tarif x jumlah alat) dari awal sampai tanggal itu. Selalu kumulatif, jadi tidak ada yang tertagih dua kali. */
export function pemakaian(u: UnitHitung, sampai: string): number {
  if (!u.tagihDari || sampai < u.tagihDari) return 0;
  if (u.satuan === 'paket') return u.jumlah;
  const batas = lebihAwal(sampai, u.hentiPada);
  if (u.satuan === 'jam') return u.jam.filter((t) => t.tanggal >= u.tagihDari! && t.tanggal <= batas).reduce((s, t) => s + jamDibayar(t, u.hujanDitagih), 0);
  // Hari alat rusak seharian (tanpa jam kerja) tidak ditagih; berlaku untuk seluruh jumlah di baris ini
  const satuan = u.satuan;
  const lot = [...u.kembali, { jumlah: u.jumlah - u.kembali.reduce((s, k) => s + k.jumlah, 0), tanggal: batas }];
  return lot.reduce((s, l) => {
    const akhir = lebihAwal(l.tanggal, batas);
    const bebas = u.jam.filter((t) => t.sebab === 'rusak' && t.kerja === 0 && t.tanggal >= u.tagihDari! && t.tanggal <= akhir).length;
    const lama = lamaSewa(satuan, u.tagihDari!, akhir) - bebas / (satuan === 'hari' ? 1 : satuan === 'minggu' ? 7 : 30);
    return s + l.jumlah * Math.max(0, lama);
  }, 0);
}

export const nilaiSewa = (u: UnitHitung, sampai: string) => Math.round(pemakaian(u, sampai) * u.tarif);
/** Kekurangan terhadap pemakaian minimum; hanya untuk tagihan akhir. `sebelum` = pemakaian alat yang digantikannya. */
export function kurangMinimum(u: UnitHitung, sampai: string, sebelum = { qty: 0, nilai: 0 }): { qty: number; nilai: number } {
  if (u.satuan === 'paket' || !u.tagihDari) return { qty: 0, nilai: 0 };
  const qty = Math.max(0, u.minimum * u.jumlah - pemakaian(u, sampai) - sebelum.qty);
  return { qty, nilai: Math.max(0, Math.round(u.minimum * u.jumlah * u.tarif) - nilaiSewa(u, sampai) - sebelum.nilai) };
}

/** Jam di hour meter yang belum dicatat di timesheet. Selisih di bawah 1 jam dianggap jalan di gudang atau naik truk. */
export function jamBelumDicatat(keluar: number | null, masuk: number | null, jam: { kerja: number; henti: number }[]): number {
  if (keluar === null || masuk === null) return 0;
  const sisa = Math.round((masuk - keluar - jam.reduce((s, t) => s + t.kerja + t.henti, 0)) * 10) / 10;
  return sisa >= 1 ? sisa : 0;
}

/** Jumlah terbanyak yang terpakai pada satu hari di dalam rentang. */
export function puncakTerpakai(pesanan: { mulai: string; selesai: string; jumlah: number }[], mulai: string, selesai: string): number {
  const kena = pesanan.filter((p) => p.mulai <= selesai && p.selesai >= mulai);
  return Math.max(0, ...[mulai, ...kena.map((p) => p.mulai).filter((t) => t > mulai)].map((t) => kena.filter((p) => p.mulai <= t && p.selesai >= t).reduce((s, p) => s + p.jumlah, 0)));
}

/** Perkiraan nilai satu baris untuk seluruh masa sewa; per jam memakai minimumnya. */
export function perkiraan(u: { jumlah: number; tarif: number; satuan: SatuanTarif; minimum: number; mobilisasi: number; demobilisasi: number }, mulai: string, selesai: string): number {
  const lama = u.satuan === 'paket' ? 1 : u.satuan === 'jam' ? u.minimum : Math.max(u.minimum, lamaSewa(u.satuan, mulai, selesai));
  return Math.round(lama * u.tarif * u.jumlah) + u.mobilisasi + u.demobilisasi;
}

export const pajakSewa = (dasar: number, p: { ppn: boolean; pph23: boolean }) => ({
  ppn: p.ppn ? Math.round((dasar * PPN_PERSEN) / 100) : 0,
  pph23: p.pph23 ? Math.round((dasar * PPH23_PERSEN) / 100) : 0,
});

export type Langkah = 'setujui' | 'terima-titipan' | 'keluar' | 'timesheet' | 'masuk' | 'inspeksi' | 'tagihan' | 'pakai-titipan' | 'kembalikan-titipan' | 'tidak-ada';
/** Satu langkah berikutnya untuk halaman kontrak. */
export function langkahBerikut(k: {
  status: string; hari: string; selesai: string; laporSelesai: string | null; kurangDeposit: number; titipan: number; belumLunas: number; adaRancangan: boolean; jamKurang: boolean;
  unit: { status: string; satuan: string; timesheetHariIni: boolean; belumInspeksi: boolean }[];
}): Langkah {
  if (k.status === 'penawaran') return 'setujui';
  if (k.status === 'ditolak' || k.status === 'batal') return k.titipan > 0 ? 'kembalikan-titipan' : 'tidak-ada';
  if (k.unit.some((u) => u.status === 'dipesan')) return k.kurangDeposit > 0 ? 'terima-titipan' : 'keluar';
  if (k.unit.some((u) => u.belumInspeksi)) return 'inspeksi';
  if (k.unit.some((u) => u.status === 'keluar')) {
    const waktunya = k.hari >= k.selesai || k.laporSelesai !== null;
    return !waktunya && k.unit.some((u) => u.status === 'keluar' && u.satuan === 'jam' && !u.timesheetHariIni) ? 'timesheet' : 'masuk';
  }
  if (k.jamKurang) return 'timesheet';
  if (k.adaRancangan) return 'tagihan';
  if (k.titipan > 0) return k.belumLunas > 0 ? 'pakai-titipan' : 'kembalikan-titipan';
  return 'tidak-ada';
}

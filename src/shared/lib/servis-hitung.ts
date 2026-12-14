// Hitungan servis alat: jatuh tempo, bulan surat berbiaya, pemakaian BBM. Tanpa database, aman untuk browser dan server.
// Tanggal memakai 'YYYY-MM-DD' waktu Jakarta. Jam dan km adalah umur total alat, termasuk meter yang sudah diganti.
import { bulanTertunda, jatuhTempoKe } from '@/shared/lib/alat-hitung';
import { geserHari } from '@/shared/lib/sewa-hitung';

export const JENIS_WO = { rutin: 'Servis rutin', perbaikan: 'Perbaikan', pemeriksaan: 'Pemeriksaan' } as const;
export type JenisWo = keyof typeof JENIS_WO;
export const STATUS_WO = { buka: 'Dikerjakan', selesai: 'Selesai', batal: 'Batal' } as const;
export type StatusWo = keyof typeof STATUS_WO;
export const STATUS_KLAIM = { diajukan: 'Diajukan', disetujui: 'Disetujui', ditolak: 'Ditolak', dibayar: 'Dibayar' } as const;
export type StatusKlaim = keyof typeof STATUS_KLAIM;
export const ASAL_BBM = { penyewa: 'Diisi penyewa', stok: 'Dari stok gudang', beli: 'Dibeli' } as const;
export type AsalBbm = keyof typeof ASAL_BBM;
export const adalahAsuransi = (jenis: string) => /asuransi|polis/i.test(jenis);

// ---------- Jatuh tempo servis ----------

/** Mulai diingatkan sekian sebelum jatuh tempo. */
const INGATKAN = { jam: 50, km: 500, hari: 14 } as const;
export interface AturanServis { nama: string; tiapJam: number | null; tiapKm: number | null; tiapHari: number | null }
export interface Titik { jam: number | null; km: number | null; tanggal: string | null }
export type KeadaanServis = 'aman' | 'tanpa-meter' | 'segera' | 'lewat';
export interface HasilServis { status: KeadaanServis; teks: string; sisaJam: number | null; sisaKm: number | null; sisaHari: number | null }

const BERAT: Record<KeadaanServis, number> = { aman: 0, 'tanpa-meter': 1, segera: 2, lewat: 3 };
const angka = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
const NAMA = { jam: 'jam', km: 'km', hari: 'hari' } as const;

/** Jam, km, atau tanggal: yang lebih dulu tercapai yang berlaku. Tepat di angkanya belum lewat. */
export function hitungServis(j: AturanServis, terakhir: Titik, kini: Titik & { tanggal: string }): HasilServis {
  const hari = terakhir.tanggal === null ? null : Math.round((Date.parse(kini.tanggal) - Date.parse(terakhir.tanggal)) / 86_400_000);
  const selisih = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.round((a - b) * 10) / 10);
  type Bagian = { satuan: keyof typeof NAMA; tiap: number; sisa: number | null; status: KeadaanServis };
  const bagian = ([['jam', j.tiapJam, selisih(kini.jam, terakhir.jam)], ['km', j.tiapKm, selisih(kini.km, terakhir.km)], ['hari', j.tiapHari, hari]] as const).flatMap(([satuan, tiap, pakai]): Bagian[] => {
    if (tiap === null) return [];
    if (pakai === null) return [{ satuan, tiap, sisa: null, status: 'tanpa-meter' }];
    const sisa = Math.round((tiap - pakai) * 10) / 10;
    return [{ satuan, tiap, sisa, status: sisa < 0 ? 'lewat' : sisa <= Math.min(INGATKAN[satuan], tiap / 2) ? 'segera' : 'aman' }];
  });
  // Yang terparah; bila sama parahnya, yang porsinya paling dekat habis
  const utama = [...bagian].sort((a, b) => BERAT[b.status] - BERAT[a.status] || (a.sisa ?? 0) / a.tiap - (b.sisa ?? 0) / b.tiap)[0];
  const sisa = (n: string) => bagian.find((b) => b.satuan === n)?.sisa ?? null;
  return {
    status: utama?.status ?? 'aman',
    teks: !utama ? '' : utama.sisa === null ? `${utama.satuan === 'km' ? 'kilometer' : 'hour meter'} belum diisi` : utama.sisa < 0 ? `lewat ${angka(-utama.sisa)} ${NAMA[utama.satuan]}` : `sisa ${angka(utama.sisa)} ${NAMA[utama.satuan]}`,
    sisaJam: sisa('jam'), sisaKm: sisa('km'), sisaHari: sisa('hari'),
  };
}
export const terparah = (s: readonly KeadaanServis[]): KeadaanServis => s.reduce<KeadaanServis>((a, b) => (BERAT[b] > BERAT[a] ? b : a), 'aman');
export const tulisAturan = (j: AturanServis) =>
  `Tiap ${[j.tiapJam && `${angka(j.tiapJam)} jam`, j.tiapKm && `${angka(j.tiapKm)} km`, j.tiapHari && `${angka(j.tiapHari)} hari`].filter(Boolean).join(' atau ')}`;

// ---------- Surat berbiaya ----------

/** Lama surat dalam bulan; sisa hari dihitung satu bulan. 1 Januari sampai 31 Desember = 12. */
export function bulanSurat(mulai: string, sampai: string): number {
  let n = 1;
  while (n < 120 && jatuhTempoKe(mulai, n + 1) < sampai) n++;
  return n;
}
/** Bulan yang belum dibebankan: mulai bulan berlaku (atau bulan bayar bila lebih akhir) sampai sebelum bulan berjalan. */
export function bulanDimuka(mulai: string, dibayar: string, terakhir: string | null, sisa: number, kini: Date): string[] {
  const pertama = (dibayar > mulai ? dibayar : mulai).slice(0, 7);
  return bulanTertunda(kini, terakhir ?? geserHari(`${pertama}-01`, -1).slice(0, 7), sisa, kini);
}

// ---------- BBM ----------

/** Pemakaian di atas ini kali rata-rata unitnya sendiri diberi tanda. */
const BATAS_BOROS = 1.5;
const PEMBANDING = 3;
/** Liter per jam tiap pengisian, dihitung dari jam sejak pengisian sebelumnya. `catatan` urut dari yang paling lama. */
export function pemakaianBbm(catatan: { id: string; liter: number; jam: number | null }[]): Map<string, { perJam: number; boros: boolean }> {
  const hasil = new Map<string, { perJam: number; boros: boolean }>();
  const wajar: number[] = [];
  let lalu: number | null = null;
  let kumpul = 0;
  for (const c of catatan) {
    if (lalu === null) { lalu = c.jam; continue; } // pengisian pertama hanya menjadi titik awal
    kumpul += c.liter;
    if (c.jam === null || c.jam <= lalu) continue; // tanpa meter atau jam belum bertambah: digabung ke pengisian berikutnya
    const perJam = Math.round((kumpul / (c.jam - lalu)) * 100) / 100;
    const boros = wajar.length >= PEMBANDING && perJam > (wajar.reduce((s, n) => s + n, 0) / wajar.length) * BATAS_BOROS;
    if (!boros) wajar.push(perJam);
    hasil.set(c.id, { perJam, boros });
    lalu = c.jam;
    kumpul = 0;
  }
  return hasil;
}

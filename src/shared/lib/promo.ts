// ============================================================
// Promo dan poin kasir F&B (murni): dipakai layar kasir dan server (sumber kebenaran).
// ============================================================

export interface Promo {
  nama: string;
  kode: string | null; // null = berlaku otomatis
  tipe: 'persen' | 'rupiah';
  nilai: number;
  minBelanja: number;
  mulai: string | null; // YYYY-MM-DD
  selesai: string | null;
  aktif: boolean;
}

/** Disimpan per baris barang_keluar agar batal item dan laporan tetap tepat. */
export interface PromoKasir {
  promo: string | null;
  potonganPromo: number;
  kontakId: string | null;
  dapat: number;
  tukar: number;
  potonganPoin: number;
}

const rp = (n: number) => Math.round(n * 100) / 100;

export const hariIniWib = (waktu = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(waktu);

export const rapikanKode = (k: unknown) => String(k ?? '').trim().toUpperCase().slice(0, 30);

/** belanja = nilai barang sesudah diskon manual. */
export function hitungPromoPoin(a: {
  belanja: number;
  promo: Promo[];
  kode: string;
  hari: string;
  poinBelanja: number; // Rp belanja per 1 poin; 0 = tidak memberi poin
  poinNilai: number; // Rp potongan per 1 poin; 0 = tidak bisa ditukar
  anggota: boolean;
  saldo: number;
  tukar: number;
}) {
  const kode = rapikanKode(a.kode);
  const layak = a.promo.filter(
    (p) =>
      p.aktif &&
      (!p.mulai || p.mulai <= a.hari) &&
      (!p.selesai || p.selesai >= a.hari) &&
      a.belanja >= p.minBelanja &&
      (p.kode === null || rapikanKode(p.kode) === kode)
  );
  const potong = (p: Promo) => Math.min(a.belanja, p.tipe === 'persen' ? Math.round((a.belanja * p.nilai) / 100) : p.nilai);
  let terpilih: Promo | null = null;
  for (const p of layak) if (!terpilih || potong(p) > potong(terpilih)) terpilih = p;
  const potonganPromo = terpilih ? rp(potong(terpilih)) : 0;

  const sisa = rp(a.belanja - potonganPromo);
  const tukar =
    a.anggota && a.poinNilai > 0
      ? Math.max(0, Math.min(Math.floor(a.tukar) || 0, Math.floor(a.saldo), Math.floor(sisa / a.poinNilai)))
      : 0;
  const potonganPoin = tukar * a.poinNilai;
  const netto = rp(sisa - potonganPoin);

  return {
    promo: terpilih?.nama ?? null,
    potonganPromo,
    tukar,
    potonganPoin,
    netto,
    dapat: a.anggota && a.poinBelanja > 0 ? Math.floor(netto / a.poinBelanja) : 0,
    kuponDitolak: kode !== '' && !layak.some((p) => p.kode !== null),
  };
}

/** Bagi bilangan bulat sebanding bobot; jumlah hasil selalu tepat. */
export function bagiBulat(jumlah: number, bobot: number[]): number[] {
  const semua = bobot.reduce((s, b) => s + b, 0);
  let kumulatif = 0;
  let terpakai = 0;
  return bobot.map((b, i) => {
    kumulatif += b;
    const sampai = i === bobot.length - 1 ? jumlah : semua > 0 ? Math.round((jumlah * kumulatif) / semua) : 0;
    const bagian = sampai - terpakai;
    terpakai = sampai;
    return bagian;
  });
}

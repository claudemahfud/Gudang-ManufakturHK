// ============================================================
// Hitungan total kasir F&B (murni): dipakai layar kasir dan server (sumber kebenaran).
// ============================================================

export const TIPE_PESANAN = ['Makan di tempat', 'Bawa pulang', 'Antar'] as const;
export type TipePesanan = (typeof TIPE_PESANAN)[number];
export const KELIPATAN_PEMBULATAN = [0, 100, 500, 1000] as const;

export interface AturanKasir {
  pajakPersen: number;
  layananPersen: number;
  pembulatan: number;
}

export interface BiayaKasir {
  layanan: number;
  pajak: number;
  pembulatan: number;
}

export const TANPA_BIAYA: AturanKasir = { pajakPersen: 0, layananPersen: 0, pembulatan: 0 };

const rp = (n: number) => Math.round(n * 100) / 100;

/** netto = nilai barang sesudah diskon. */
export function hitungTotalKasir(netto: number, a: AturanKasir): BiayaKasir & { total: number } {
  const layanan = Math.round((netto * a.layananPersen) / 100);
  const pajak = Math.round(((netto + layanan) * a.pajakPersen) / 100);
  const kotor = rp(netto + layanan + pajak);
  const total = a.pembulatan > 0 ? Math.round(kotor / a.pembulatan) * a.pembulatan : kotor;
  return { layanan, pajak, pembulatan: rp(total - kotor), total };
}

/** Bagi `jumlah` sebanding bobot; sisa pembulatan masuk baris terakhir sehingga jumlahnya tepat. */
export function bagiProporsi(jumlah: number, bobot: number[]): number[] {
  const semua = bobot.reduce((s, b) => s + b, 0);
  let terpakai = 0;
  return bobot.map((b, i) => {
    const bagian = i === bobot.length - 1 ? rp(jumlah - terpakai) : semua > 0 ? rp((jumlah * b) / semua) : 0;
    terpakai = rp(terpakai + bagian);
    return bagian;
  });
}

/** Baris layanan/pajak/pembulatan untuk struk dan keranjang (yang nol tidak ditampilkan). */
export function barisBiaya(
  b: Partial<BiayaKasir> & { namaPromo?: string | null; potonganPromo?: number; potonganPoin?: number }
): [string, number][] {
  return ([
    [`Promo ${b.namaPromo ?? ''}`.trim(), -(b.potonganPromo ?? 0)],
    ['Tukar poin', -(b.potonganPoin ?? 0)],
    ['Layanan', b.layanan],
    ['Pajak (PB1)', b.pajak],
    ['Pembulatan', b.pembulatan],
  ] as [string, number | undefined][])
    .filter(([, n]) => !!n) as [string, number][];
}
/** Bayar terpisah: `pilih` = jumlah per SKU yang dibayar sekarang; sisanya jadi pesanan tersimpan. */
export function pisahKeranjang<T extends { sku: string; qty: number }>(cart: T[], pilih: Record<string, number>) {
  const bayar: T[] = [];
  const sisa: T[] = [];
  for (const c of cart) {
    const n = Math.min(c.qty, Math.max(0, pilih[c.sku] ?? 0));
    if (n > 0) bayar.push({ ...c, qty: n });
    if (c.qty > n) sisa.push({ ...c, qty: c.qty - n });
  }
  return { bayar, sisa };
}
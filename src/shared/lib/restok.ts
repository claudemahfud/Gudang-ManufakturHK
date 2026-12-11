// ============================================================
// Saran restok (murni, tanpa DB): stok dibanding kecepatan keluar 30 hari terakhir.
// shortcut: barang berumur < 30 hari terbaca lebih lambat; hitung dari tanggal pertama keluar bila perlu.
// ============================================================

export const HARI_RIWAYAT = 30;
export const HARI_WASPADA = 7;

export type StatusStok = 'habis' | 'kritis' | 'segera' | 'aman';

export function saranRestok(
  b: { stok: number; stokMinimum: number | null; keluar30: number; dalamPesanan: number; isiKarton: number },
  hariTarget: number
): { status: StatusStok; sisaHari: number | null; saran: number } {
  const min = b.stokMinimum ?? 10;
  const sisaHari = b.keluar30 > 0 ? Math.floor((Math.max(b.stok, 0) * HARI_RIWAYAT) / b.keluar30) : null;
  const status: StatusStok =
    b.stok <= 0 ? 'habis' : b.stok <= min ? 'kritis' : sisaHari !== null && sisaHari <= HARI_WASPADA ? 'segera' : 'aman';
  // stok minimum = cadangan pengaman di atas kebutuhan hariTarget
  const kurang = Math.max(0, Math.ceil((b.keluar30 * hariTarget) / HARI_RIWAYAT) + min - b.stok - b.dalamPesanan);
  const saran = b.isiKarton > 1 ? Math.ceil(kurang / b.isiKarton) * b.isiKarton : kurang;
  return { status, sisaHari, saran };
}

/** Teks pesanan untuk dikirim ke suplier (tanpa harga beli). */
export function pesanRestok(
  supplier: string,
  items: { namaBarang: string; sku: string; saran: number; isiKarton: number }[]
): string {
  const baris = items
    .filter((i) => i.saran > 0)
    .map((i, n) => `${n + 1}. ${i.namaBarang} (${i.sku}): ${i.isiKarton > 1 ? `${i.saran / i.isiKarton} karton` : `${i.saran} pcs`}`);
  return [`Pesanan barang${supplier ? ` untuk ${supplier}` : ''}:`, ...baris].join('\n');
}

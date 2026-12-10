/**
 * HPP satu baris barang_keluar untuk laporan: HPP yang tercatat saat terjual (sama dengan jurnal);
 * baris lama tanpa HPP ditaksir dari harga beli master.
 */
export function hppBaris(hpp: unknown, hargaBeli: unknown, qty: number): number {
  const tercatat = Number(hpp) || 0;
  return tercatat > 0 ? tercatat : (Number(hargaBeli) || 0) * qty;
}
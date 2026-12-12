// Diskon grosir manual di kasir: potongan Rp per baris, lalu diskon % transaksi dari sisanya.
// Dipakai kasir (layar) dan server agar batas PIN supervisor dihitung sama persis.

/** Potongan grosir sah: 0 sampai nilai baris, dibulatkan ke rupiah. */
export function grosirSah(nilai: unknown, nilaiBaris: number): number {
  const n = Math.round(Number(nilai));
  return Number.isFinite(n) && n > 0 ? Math.min(n, Math.round(nilaiBaris)) : 0;
}

/** Persen potongan gabungan (grosir + diskon %) terhadap subtotal, 2 desimal. */
export function persenEfektif(subtotal: number, grosir: number, diskonPct: number): number {
  if (!(subtotal > 0)) return diskonPct;
  return Math.round((1 - (1 - grosir / subtotal) * (1 - diskonPct / 100)) * 10000) / 100;
}

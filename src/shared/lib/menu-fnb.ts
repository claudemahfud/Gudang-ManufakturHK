// ============================================================
// Aturan menu F&B (murni, tanpa DB): dipakai kasir, form menu, dan server.
// Lihat docs/superpowers/specs/2026-12-03-menu-fnb-f1-design.md
// ============================================================

export const METODE_STOK = ['stok_jadi', 'saat_dipesan'] as const;
export type MetodeStok = (typeof METODE_STOK)[number];

export interface MenuKasir {
  sku: string;
  namaBarang: string;
  hargaJual?: string | null;
  kategori?: string | null;
  grupMenu?: string | null;
  tambahan?: boolean | null;
  tampilKasir?: boolean | null;
  metodeStok?: string | null;
  stok: number;
}

/** Pemakaian bahan yang disimpan di barang_keluar.pakai_bahan (untuk satu baris penjualan). */
export interface PakaiBahan {
  bahan: { sku: string; qty: number }[];
  biayaBahan: number;
  biayaLain: number;
}

const rp = (n: number) => Math.round(n * 100) / 100;
const kunci = (s?: string | null) => (s ?? '').trim().toLowerCase();

export const dibuatSaatDipesan = (m: { metodeStok?: string | null }) => m.metodeStok === 'saat_dipesan';

/** Kosong = otomatis: tampil bila punya harga jual (bahan baku lazimnya tanpa harga jual). */
export function tampilDiKasir(m: Pick<MenuKasir, 'tampilKasir' | 'hargaJual'>): boolean {
  return m.tampilKasir ?? Number(m.hargaJual ?? 0) > 0;
}

/** Satu kartu kasir per grup varian (atau per barang bila tanpa grup). Tambahan tidak jadi kartu. */
export function kelompokMenu<T extends MenuKasir>(items: T[]): { kunci: string; nama: string; varian: T[] }[] {
  const kartu = new Map<string, { kunci: string; nama: string; varian: T[] }>();
  for (const m of items) {
    if (m.tambahan || !tampilDiKasir(m)) continue;
    const k = kunci(m.grupMenu) ? `grup:${kunci(m.grupMenu)}` : `sku:${m.sku}`;
    const ada = kartu.get(k);
    if (ada) ada.varian.push(m);
    else kartu.set(k, { kunci: k, nama: m.grupMenu?.trim() || m.namaBarang, varian: [m] });
  }
  for (const k of kartu.values()) k.varian.sort((a, b) => Number(a.hargaJual ?? 0) - Number(b.hargaJual ?? 0));
  return [...kartu.values()].sort((a, b) => a.nama.localeCompare(b.nama));
}

/** Tambahan untuk sebuah menu: sekategori, atau tambahan tanpa kategori (berlaku di semua menu). */
export function tambahanUntuk<T extends MenuKasir>(menu: MenuKasir, items: T[]): T[] {
  return items.filter(
    (t) => t.tambahan && tampilDiKasir(t) && (!kunci(t.kategori) || kunci(t.kategori) === kunci(menu.kategori))
  );
}

/** Takaran per porsi; null bila tidak bulat (stok berupa bilangan bulat, jadi tidak bisa dipotong pas). */
export function pakaiPerPorsi(takaran: number, hasilQty: number): number | null {
  const n = takaran / hasilQty;
  const bulat = Math.round(n);
  return bulat > 0 && Math.abs(n - bulat) < 1e-6 ? bulat : null;
}

/** Bahan & biaya untuk menjual `qty` porsi. null bila ada takaran per porsi yang tidak bulat. */
export function hitungPakaiBahan(
  resep: { hasilQty: number; bahan: { sku: string; takaran: number; harga: number }[]; biayaLainBatch: number },
  qty: number
): PakaiBahan | null {
  const bahan: PakaiBahan['bahan'] = [];
  let biayaBahan = 0;
  for (const b of resep.bahan) {
    const porsi = pakaiPerPorsi(b.takaran, resep.hasilQty);
    if (porsi === null) return null;
    bahan.push({ sku: b.sku, qty: porsi * qty });
    biayaBahan += porsi * qty * b.harga;
  }
  return { bahan, biayaBahan: rp(biayaBahan), biayaLain: rp((resep.biayaLainBatch / resep.hasilQty) * qty) };
}

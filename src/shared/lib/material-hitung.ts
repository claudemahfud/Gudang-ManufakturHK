// Hitungan material (murni, tanpa DB). Dipakai formulir untuk pratinjau dan server sebagai sumber kebenaran.

export interface SatuanMaterial {
  nama: string;
  /** Isi dalam satuan dasar; null = diisi setiap kiriman (mis. rit). */
  isi: number | null;
}
export interface Tingkat { nama: string; minQty: number; harga: number }
export interface Khusus { kontakId: string; proyekId: string | null; harga: number; mulai: string; sampai: string | null }

/** Jumlah dalam satuan dasar, atau null bila bukan angka bulat lebih dari 0. */
export function keDasar(qty: number, isi: number): number | null {
  const n = qty * isi;
  const bulat = Math.round(n);
  return Number.isFinite(n) && bulat > 0 && bulat <= 2_000_000_000 && Math.abs(n - bulat) < 1e-6 ? bulat : null;
}

/** Harga per satuan dasar, atau null bila tidak habis dalam 2 desimal (harga dasar disimpan 2 desimal). */
export function hargaDasar(harga: number, isi: number): number | null {
  const n = harga / isi;
  const bulat = Math.round(n * 100) / 100;
  return Number.isFinite(n) && n >= 0 && Math.abs(bulat * isi - harga) < 0.005 ? bulat : null;
}

/** Pilihan satuan sebuah barang: satuan dasar selalu ada, satuan utama ditaruh paling depan. */
export function daftarSatuan(b: { satuanDasar: string | null; satuanUtama: string | null; satuan: SatuanMaterial[] }): SatuanMaterial[] {
  const semua = [{ nama: b.satuanDasar || 'pcs', isi: 1 }, ...b.satuan];
  return semua.sort((x, y) => Number(y.nama === b.satuanUtama) - Number(x.nama === b.satuanUtama));
}

/**
 * Harga yang berlaku per satuan dasar: khusus proyek, lalu khusus pelanggan, lalu tingkat jumlah, lalu ecer.
 * `qty` = jumlah barang yang sama dalam satu dokumen, satuan dasar. `hari` = 'YYYY-MM-DD'.
 */
export function hargaBerlaku(p: {
  ecer: number; tingkat: Tingkat[]; khusus: Khusus[]; qty: number; kontakId: string | null; proyekId: string | null; hari: string;
}): { harga: number; nama: string } {
  const aktif = p.khusus
    .filter((k) => k.kontakId === p.kontakId && (k.proyekId === null || k.proyekId === p.proyekId) && k.mulai <= p.hari && (!k.sampai || k.sampai >= p.hari))
    .sort((a, b) => Number(b.proyekId !== null) - Number(a.proyekId !== null) || b.mulai.localeCompare(a.mulai));
  if (aktif[0]) return { harga: aktif[0].harga, nama: aktif[0].proyekId ? 'Khusus proyek' : 'Khusus pelanggan' };
  const cocok = p.tingkat.filter((t) => p.qty >= t.minQty).sort((a, b) => b.minQty - a.minQty)[0];
  return cocok ? { harga: cocok.harga, nama: cocok.nama } : { harga: p.ecer, nama: 'Ecer' };
}

/** 2500 liter dengan isi m3 1000 menjadi "2,5 m3". */
export const tulisJumlah = (qty: number, satuan: string) => `${qty.toLocaleString('id-ID', { maximumFractionDigits: 4 })} ${satuan}`;

/** Satuan yang enak dibaca: 100 liter dari m3 1000 tetap "0,1 m3", tetapi sisa 15 sak dari palet 40 ditulis "15 sak", bukan "0,375 palet". */
export function satuanEnak(qtyDasar: number[], satuan: string, isi: number, dasar: string | null) {
  return qtyDasar.every((q) => Number.isInteger(Math.round((q / isi) * 1e6) / 1e4)) ? { satuan, isi } : { satuan: dasar || 'pcs', isi: 1 };
}
export function tulisSisa(qtyDasar: number, satuan: string, isi: number, dasar: string | null) {
  const s = satuanEnak([qtyDasar], satuan, isi, dasar);
  return tulisJumlah(qtyDasar / s.isi, s.satuan);
}
/** "25 dari 40 sak" */
export function tulisKemajuan(sudah: number, semua: number, satuan: string, isi: number, dasar: string | null) {
  const s = satuanEnak([sudah, semua], satuan, isi, dasar);
  return `${tulisJumlah(sudah / s.isi, '')}dari ${tulisJumlah(semua / s.isi, s.satuan)}`;
}

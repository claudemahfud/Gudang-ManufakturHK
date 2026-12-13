// Aturan alamat rak dan pembagian pengambilan. Tanpa database, aman untuk browser dan server.

export interface PolaRak { bangunan: string; lorong: string; rakDari: number; rakSampai: number; tingkat: number; posisi: number }
export interface Alamat { kode: string; rak: string; tingkat: number; posisi: string }

const dua = (n: number) => String(n).padStart(2, '0');
const bulat = (n: number, min: number, maks: number) => Number.isInteger(n) && n >= min && n <= maks;
export const MAKS_ALAMAT = 2000;

export function galatPola(p: PolaRak): string | null {
  if (!/^[A-Z0-9]{1,10}$/.test(p.bangunan)) return 'Kode bangunan hanya huruf dan angka, paling banyak 10';
  if (!/^[A-Z0-9]{1,5}$/.test(p.lorong)) return 'Kode lorong hanya huruf dan angka, paling banyak 5';
  if (!bulat(p.rakDari, 1, 99) || !bulat(p.rakSampai, p.rakDari, 99)) return 'Nomor rak harus 1 sampai 99, urut dari kecil ke besar';
  if (!bulat(p.tingkat, 1, 20)) return 'Jumlah tingkat harus 1 sampai 20';
  if (!bulat(p.posisi, 1, 99)) return 'Jumlah posisi harus 1 sampai 99';
  if ((p.rakSampai - p.rakDari + 1) * p.tingkat * p.posisi > MAKS_ALAMAT) return `Paling banyak ${MAKS_ALAMAT.toLocaleString('id-ID')} alamat sekali buat`;
  return null;
}

/** Alamat 'bangunan-lorong-rak-tingkat-posisi', mis. G2-B-04-3-07. */
export function buatAlamat(p: PolaRak): Alamat[] {
  const galat = galatPola(p);
  if (galat) throw new Error(galat);
  const hasil: Alamat[] = [];
  for (let r = p.rakDari; r <= p.rakSampai; r++) {
    for (let t = 1; t <= p.tingkat; t++) {
      for (let s = 1; s <= p.posisi; s++) hasil.push({ kode: `${p.bangunan}-${p.lorong}-${dua(r)}-${t}-${dua(s)}`, rak: dua(r), tingkat: t, posisi: dua(s) });
    }
  }
  return hasil;
}

/** Area lantai tanpa tingkat, mis. lapangan alat berat G1-LAP-01. */
export const alamatArea = (bangunan: string, area: string, nomor: number) => `${bangunan}-${area}-${dua(nomor)}`;

/** Yang belum ditempatkan dipakai dulu, lalu rak dengan barang paling lama. */
export function bagiPengambilan(qty: number, belumDitempatkan: number, rak: { kode: string; qty: number; masukPada: Date }[]): { kode: string; qty: number }[] {
  let sisa = qty - Math.max(0, belumDitempatkan);
  const hasil: { kode: string; qty: number }[] = [];
  for (const r of [...rak].sort((a, b) => a.masukPada.getTime() - b.masukPada.getTime() || a.kode.localeCompare(b.kode))) {
    if (sisa <= 0) break;
    const ambil = Math.min(sisa, r.qty);
    hasil.push({ kode: r.kode, qty: ambil });
    sisa -= ambil;
  }
  return hasil;
}

const POLA_KODE = /^[A-Z0-9]{1,10}(-[A-Z0-9]{1,5}){1,4}$/;

/** Kode rak atau unit dari hasil pindai: kode polos atau alamat http(s) berakhiran /pindai/<kode>. */
export function kodeDariPindaian(teks: string): string | null {
  const t = teks.trim();
  if (!t || t.length > 200) return null;
  const url = /^https?:\/\/[^\s]+\/pindai\/([^/?#\s]+)/i.exec(t);
  if (!url && t.includes(':')) return null;
  const kode = (url ? url[1] : t).toUpperCase();
  return POLA_KODE.test(kode) ? kode : null;
}
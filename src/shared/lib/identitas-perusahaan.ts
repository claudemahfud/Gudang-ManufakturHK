// ============================================================
// IDENTITAS & KOP PERUSAHAAN PER MODE (MANUFAKTUR, FNB, UMKM, SEWA)
// ============================================================

import type { ModeUsaha } from '@/shared/lib/mode';

export type DivisiPerusahaan = ModeUsaha;

export interface IdentitasPerusahaan {
  divisi: DivisiPerusahaan;
  namaPerusahaan: string;
  badanHukum: string;
  tagline: string;
  alamat: string;
  telepon: string;
  email: string;
  website: string;
  nib: string;
  npwp: string;
  izinKemenkumham: string;
  logo: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export const DEFAULT_IDENTITAS: Record<DivisiPerusahaan, IdentitasPerusahaan> = {
  MANUFAKTUR: {
    divisi: 'MANUFAKTUR',
    namaPerusahaan: 'GUDANG MANUFAKTUR HUB INDONESIA',
    badanHukum: 'PT. HIKIMORI KARYA MANUFAKTUR • SISTEM PERGUDANGAN & DISTRIBUSI TERPADU',
    tagline: 'Pusat Pergudangan Bahan Baku, Pabrikasi Manufaktur & Distribusi B2B Terpadu',
    alamat: 'Kawasan Industri Terpadu Blok HK No. 88, Jawa Timur',
    telepon: '(031) 8899-7700',
    email: 'operasional@gudangmanufaktur.id',
    website: 'gudang-manufaktur.vercel.app',
    nib: '9120008892183',
    npwp: '01.889.776.4-604.000',
    izinKemenkumham: 'AHU-0028911',
    logo: null,
  },
  FNB: {
    divisi: 'FNB',
    namaPerusahaan: 'HK FOOD & BEVERAGES HUB INDONESIA',
    badanHukum: 'PT. HIKIMORI KULINER NUSANTARA • SISTEM DAPUR PUSAT & OUTLET F&B',
    tagline: 'Pusat Produksi Bahan Baku Kuliner, Dapur Pusat, Kasir POS & Jaringan Outlet F&B',
    alamat: 'Kawasan Kuliner Terpadu Blok HK No. 88, Jawa Timur',
    telepon: '(031) 8899-7711',
    email: 'fnb@gudangmanufaktur.id',
    website: 'gudang-manufaktur.vercel.app',
    nib: '9120008892184',
    npwp: '01.889.776.4-605.000',
    izinKemenkumham: 'AHU-0028912',
    logo: null,
  },
  UMKM: {
    divisi: 'UMKM',
    namaPerusahaan: 'USAHA SAYA',
    badanHukum: 'Usaha Rumahan',
    tagline: '-',
    alamat: '-',
    telepon: '-',
    email: '-',
    website: '-',
    nib: '-',
    npwp: '-',
    izinKemenkumham: '-',
    logo: null,
  },
  SEWA: {
    divisi: 'SEWA',
    namaPerusahaan: 'USAHA SAYA',
    badanHukum: 'Persewaan Alat & Material',
    tagline: '-',
    alamat: '-',
    telepon: '-',
    email: '-',
    website: '-',
    nib: '-',
    npwp: '-',
    izinKemenkumham: '-',
    logo: null,
  },
};

export function normalizeDivisiPerusahaan(raw: unknown): DivisiPerusahaan {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'UMKM' || s === 'SEWA') return s;
  return s.includes('FNB') || s.includes('FOOD') ? 'FNB' : 'MANUFAKTUR';
}

const cache = new Map<DivisiPerusahaan, IdentitasPerusahaan>();

/** Dikirim ke window setelah identitas disimpan, agar sidebar memuat logo/nama terbaru. */
export const IDENTITAS_BERUBAH = 'identitas-berubah';

export function invalidateIdentitasCache(divisi?: DivisiPerusahaan) {
  if (divisi) cache.delete(divisi);
  else cache.clear();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(IDENTITAS_BERUBAH));
}

export async function getIdentitasPerusahaan(divisiRaw?: unknown): Promise<IdentitasPerusahaan> {
  const divisi = normalizeDivisiPerusahaan(
    divisiRaw ??
      (typeof window !== 'undefined' ? localStorage.getItem('app_active_division') : 'MANUFAKTUR')
  );
  const hit = cache.get(divisi);
  if (hit) return hit;

  try {
    const res = await fetch(`/api/pengaturan/identitas?divisi=${divisi}`, {
      headers: { 'x-senyap': '1' },
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && json?.data) {
        cache.set(divisi, json.data);
        return json.data;
      }
    }
  } catch {
    // fallback ke default divisi terkait
  }
  return DEFAULT_IDENTITAS[divisi];
}

// Bagian bersama tab-tab Administrator Center.

import type { DaftarPaket, PaketAktif } from '@/shared/lib/langganan';

export interface Pusat {
  paket: DaftarPaket;
  aktif: PaketAktif;
  kunci: string[];
  batasAkun: number | null;
  akunAktif: number;
  cabang: string[];
  jejak: { id: string | number; user: string; aksi: string; detail: string | null; waktu: string }[];
}

export type Pesan = (teks: string, ok: boolean) => void;

/** fetch JSON dengan pesan galat server apa adanya. */
export async function kirim(url: string, method: string, body?: unknown): Promise<{ success: boolean; message?: string; data?: unknown }> {
  try {
    const res = await fetch(url, {
      method,
      cache: 'no-store',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return await res.json();
  } catch {
    return { success: false, message: 'Gangguan jaringan' };
  }
}

export const kartu = 'rounded-2xl border border-slate-200 bg-white p-4';
export const isian = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-violet-500';
export const label = 'block text-xs font-semibold text-slate-700';
export const tombol = 'rounded-lg bg-violet-700 px-4 py-2 text-xs font-bold text-white hover:bg-violet-800 disabled:bg-slate-300 disabled:text-slate-600 outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2';
export const tombolGaris = 'rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-violet-500';

'use client';

// Potongan bersama layar Mode UMKM: daftar barang, isian karton + pcs, pesan singkat, dan pemilih tampilan per Mode.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useDivision } from '@/shared/context/DivisionContext';
import { isiKartonOf, satuanDasarOf } from '@/shared/lib/satuan';

export interface BarangUmkm {
  sku: string;
  namaBarang: string;
  stok: number;
  hargaBeli: string | null;
  gramasi: string | null;
  pakaiKarton: boolean;
  settingPcs: number;
}

export const input =
  'w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200 outline-none';
export const label = 'block text-xs font-bold text-slate-700 mb-1';
export const tombolUtama =
  'h-11 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-emerald-400 outline-none';
export const kartu = 'rounded-2xl border border-slate-200 bg-white p-4';

export const hariIni = () => new Date().toLocaleDateString('en-CA');

/** Seluruh barang Gudang UMKM; `muat` dipanggil ulang sesudah stok berubah. */
export function useBarangUmkm() {
  const [barang, setBarang] = useState<BarangUmkm[]>([]);
  const muat = useCallback(async () => {
    const res = await fetch('/api/inventory?limit=1000&divisi=UMKM');
    const json = await res.json();
    if (json.success) setBarang(json.data);
    return json.success ? (json.data as BarangUmkm[]) : [];
  }, []);
  useEffect(() => {
    // setState terjadi sesudah jawaban server, bukan serentak di dalam efek
    void Promise.resolve().then(muat).catch(() => {});
  }, [muat]);
  return { barang, muat };
}

export function usePesan() {
  const [pesan, setPesan] = useState<{ teks: string; galat: boolean } | null>(null);
  const beri = useCallback((teks: string, galat = false) => {
    setPesan({ teks, galat });
    setTimeout(() => setPesan(null), galat ? 8000 : 4000);
  }, []);
  const tampil = (
    <div aria-live="polite" className="fixed inset-x-3 bottom-3 z-50 flex justify-center pointer-events-none">
      {pesan && (
        <p className={`pointer-events-auto max-w-lg rounded-xl border px-4 py-2.5 text-sm font-semibold shadow-lg ${pesan.galat ? 'border-red-300 bg-red-50 text-red-800' : 'border-emerald-300 bg-emerald-50 text-emerald-900'}`}>
          {pesan.teks}
        </p>
      )}
    </div>
  );
  return { beri, tampil };
}

/** Kirim JSON; selalu mengembalikan {ok, pesan, status}. */
export async function kirim(url: string, body?: unknown, method = 'POST') {
  try {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const json = await res.json();
    return { ok: Boolean(json.success), pesan: String(json.message || json.error || ''), status: res.status };
  } catch {
    return { ok: false, pesan: 'Koneksi terputus. Periksa jaringan lalu coba lagi.', status: 0 };
  }
}

export interface IsianJumlah {
  karton: string;
  pcs: string;
}
export const JUMLAH_KOSONG: IsianJumlah = { karton: '', pcs: '' };

/** Total pcs dari isian karton + pcs; null bila keduanya kosong (bukan nol). */
export function totalPcs(v: IsianJumlah, produk: BarangUmkm | undefined): number | null {
  if (v.karton.trim() === '' && v.pcs.trim() === '') return null;
  const karton = Number(v.karton || 0);
  const pcs = Number(v.pcs || 0);
  if (!Number.isInteger(karton) || !Number.isInteger(pcs) || karton < 0 || pcs < 0) return null;
  return karton * isiKartonOf(produk) + pcs;
}

export function InputKartonPcs({ nama, nilai, onChange, produk }: { nama: string; nilai: IsianJumlah; onChange: (v: IsianJumlah) => void; produk: BarangUmkm | undefined }) {
  const isi = isiKartonOf(produk);
  const dasar = satuanDasarOf(produk);
  return (
    <div className="flex gap-2">
      {isi > 1 && (
        <label className="flex-1 text-[11px] font-semibold text-slate-600">
          Karton (isi {isi})
          <input type="number" inputMode="numeric" min={0} step={1} aria-label={`Jumlah karton ${nama}`} value={nilai.karton} onChange={(e) => onChange({ ...nilai, karton: e.target.value })} className={input} />
        </label>
      )}
      <label className="flex-1 text-[11px] font-semibold text-slate-600">
        {dasar}
        <input type="number" inputMode="numeric" min={0} step={1} aria-label={`Jumlah ${dasar} ${nama}`} value={nilai.pcs} onChange={(e) => onChange({ ...nilai, pcs: e.target.value })} className={input} />
      </label>
    </div>
  );
}

/** Satu alamat, tampilan menurut Mode: UMKM, Persewaan (bila ada), atau layar Manufaktur/F&B yang sudah ada. */
export function SesuaiMode({ umkm, sewa, lain }: { umkm: ReactNode; sewa?: ReactNode; lain: ReactNode }) {
  const { isUmkm, isSewa, siap } = useDivision();
  if (!siap) return null;
  return <>{isUmkm ? umkm : isSewa && sewa ? sewa : lain}</>;
}

'use client';

// Potongan bersama layar Mode Persewaan: muat data, tab di alamat, isian rupiah, lencana status.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Bingkai from '@/shared/components/ui/Bingkai';
import { ambil } from '@/views/laporan-keuangan/util';
import { input, label, tombolUtama } from '@/views/umkm/bersama';

export { hariIni, input, kartu, kirim, label, tombolUtama, usePesan } from '@/views/umkm/bersama';
export const tombolKedua =
  'h-11 px-4 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-emerald-400 outline-none';

/** Memuat satu alamat API; `muat` dipanggil ulang sesudah menyimpan. Alamat kosong = belum ada yang dimuat. */
export function useMuat<T>(url: string) {
  const [hasil, setHasil] = useState<{ url: string; data: T | null; galat: string | null }>({ url: '', data: null, galat: null });
  const kini = useRef(url);
  useEffect(() => { kini.current = url; }, [url]);
  const muat = useCallback(async () => {
    if (!url) return;
    const h = await ambil<T>(url);
    if (kini.current !== url) return; // jawaban alamat lama yang datang terlambat
    setHasil((lama) => (h.ok ? { url, data: h.data, galat: null } : { url, data: lama.url === url ? lama.data : null, galat: h.pesan }));
  }, [url]);
  useEffect(() => {
    void Promise.resolve().then(muat);
  }, [muat]);
  return { data: url ? hasil.data : null, galat: hasil.galat, memuat: hasil.url !== url, muat };
}

/** Tab tersimpan di alamat (?tab=), agar tautan dari Beranda dan lonceng langsung ke bagiannya. */
export function useTab<K extends string>(daftar: readonly (readonly [K, string])[]) {
  const param = useSearchParams();
  const router = useRouter();
  const jalur = usePathname();
  const minta = param.get('tab');
  const tab = (daftar.find(([k]) => k === minta) ?? daftar[0])[0];
  return [tab, (k: K) => router.replace(`${jalur}?tab=${k}`, { scroll: false })] as const;
}

export function BarisTab<K extends string>({ daftar, tab, pilih, nama }: { daftar: readonly (readonly [K, string])[]; tab: K; pilih: (k: K) => void; nama: string }) {
  return (
    <div role="group" aria-label={nama} className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 print:hidden">
      {daftar.map(([k, teks]) => (
        <button key={k} type="button" aria-pressed={tab === k} onClick={() => pilih(k)} className={`h-11 flex-1 whitespace-nowrap rounded-lg px-4 text-sm font-bold ${tab === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
          {teks}
        </button>
      ))}
    </div>
  );
}

const titik = (angka: string) => angka.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Isian rupiah dengan titik ribuan; nilainya tetap angka polos sebagai teks. */
export function IsianRupiah({ nama, nilai, ubah, wajib, bantuan }: { nama: string; nilai: string; ubah: (v: string) => void; wajib?: boolean; bantuan?: string }) {
  return (
    <label className={label}>
      {nama} (Rp)
      <input type="text" inputMode="numeric" required={wajib} value={titik(nilai)} onChange={(e) => ubah(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13))} className={`${input} tabular-nums`} />
      {bantuan && <span className="mt-1 block font-normal text-slate-500">{bantuan}</span>}
    </label>
  );
}

export function Isian({ nama, nilai, ubah, jenis = 'text', wajib, min, maks, langkah, bantuan, daftar, petunjuk }: {
  nama: string; nilai: string; ubah: (v: string) => void; jenis?: 'text' | 'number' | 'date'; wajib?: boolean; min?: number | string; maks?: number | string; langkah?: string; bantuan?: string; daftar?: string; petunjuk?: string;
}) {
  return (
    <label className={label}>
      {nama}
      <input type={jenis} inputMode={jenis === 'number' ? 'decimal' : undefined} required={wajib} min={min} max={maks} step={langkah} maxLength={jenis === 'text' ? 250 : undefined} list={daftar} placeholder={petunjuk} value={nilai} onChange={(e) => ubah(e.target.value)} className={input} />
      {bantuan && <span className="mt-1 block font-normal text-slate-500">{bantuan}</span>}
    </label>
  );
}

export function Pilihan({ nama, nilai, ubah, opsi, wajib }: { nama: string; nilai: string; ubah: (v: string) => void; opsi: readonly (readonly [string, string])[]; wajib?: boolean }) {
  return (
    <label className={label}>
      {nama}
      <select required={wajib} value={nilai} onChange={(e) => ubah(e.target.value)} className={input}>
        {opsi.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
      </select>
    </label>
  );
}

const WARNA = {
  hijau: 'bg-emerald-100 text-emerald-900', kuning: 'bg-amber-100 text-amber-900', merah: 'bg-red-100 text-red-900', biru: 'bg-sky-100 text-sky-900', abu: 'bg-slate-200 text-slate-800',
} as const;
export const Lencana = ({ warna, children }: { warna: keyof typeof WARNA; children: ReactNode }) => (
  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${WARNA[warna]}`}>{children}</span>
);

export const STATUS_UNIT: Record<string, readonly [string, keyof typeof WARNA]> = {
  disiapkan: ['Disiapkan', 'kuning'], tersedia: ['Tersedia', 'hijau'], disewa: ['Disewa', 'biru'], inspeksi: ['Belum diperiksa', 'kuning'], servis: ['Servis', 'kuning'], dijual: ['Dijual', 'abu'], rusak: ['Rusak total', 'merah'], hilang: ['Hilang', 'merah'],
};
export const StatusUnit = ({ status }: { status: string }) => {
  const [teks, warna] = STATUS_UNIT[status] ?? [status, 'abu'];
  return <Lencana warna={warna}>{teks}</Lencana>;
};

/** Formulir dalam dialog: satu tombol simpan, terkunci selama mengirim. */
export function Formulir({ judul, sub, tombol, sibuk, tutup, simpan, children, lebar }: {
  judul: string; sub?: string; tombol: string; sibuk: boolean; tutup: () => void; simpan: () => void; children: ReactNode; lebar?: string;
}) {
  return (
    <Bingkai judul={judul} sub={sub ?? ''} onClose={tutup} lebar={lebar}>
      <form onSubmit={(e) => { e.preventDefault(); if (!sibuk) simpan(); }} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-3 overflow-y-auto p-5 sm:px-6">{children}</div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 sm:px-6">
          <button type="button" onClick={tutup} className={tombolKedua}>Batal</button>
          <button type="submit" disabled={sibuk} className={tombolUtama}>{sibuk ? 'Menyimpan...' : tombol}</button>
        </div>
      </form>
    </Bingkai>
  );
}

export const Galat = ({ teks, ulang }: { teks: string; ulang: () => void }) => (
  <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center text-sm font-semibold text-red-800">
    {teks}
    <div><button type="button" onClick={ulang} className={`${tombolKedua} mt-3`}>Coba lagi</button></div>
  </div>
);
export const Kosong = ({ children }: { children: ReactNode }) => <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">{children}</p>;

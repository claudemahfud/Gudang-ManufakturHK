'use client';

// Barang yang melewati atau mendekati batas umur (mis. semen), bagian dari Stok Kritis Mode Persewaan.
import { tulisJumlah } from '@/shared/lib/material-hitung';
import { Galat, Lencana, useMuat } from '@/views/sewa/bersama';

interface Tua { sku: string; namaBarang: string; satuan: string; batas: number; stok: number; lewat: number; waspada: number; rak: string | null }

export default function StokTua() {
  const { data, galat, muat } = useMuat<Tua[]>('/api/material/umur');
  if (galat && !data) return <Galat teks={galat} ulang={muat} />;
  if (!data?.length) return null;
  return (
    <section aria-labelledby="stok-tua" className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
      <h2 id="stok-tua" className="font-bold text-amber-950">Stok lama, jual lebih dulu</h2>
      <ul className="mt-3 space-y-2">
        {data.map((t) => (
          <li key={t.sku} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 text-sm text-slate-700">
            <span className="min-w-0"><span className="block font-bold text-slate-900">{t.namaBarang}</span>{tulisJumlah(t.lewat || t.waspada, t.satuan)} {t.lewat ? 'lebih dari' : 'mendekati'} {t.batas} hari{t.rak && `, di ${t.rak}`}</span>
            <Lencana warna={t.lewat ? 'merah' : 'kuning'}>{t.lewat ? 'Lewat umur' : 'Hampir lewat'}</Lencana>
          </li>
        ))}
      </ul>
    </section>
  );
}

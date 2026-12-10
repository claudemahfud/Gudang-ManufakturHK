'use client';

import { useMemo } from 'react';
import { formatRupiah } from '@/shared/lib/utils';
import { ringkasKasir, type BarisKasir, type Kelompok } from '@/shared/lib/ringkas-kasir';

export type { BarisKasir };

function Tabel({ judul, isi }: { judul: string; isi: Kelompok[] }) {
  const maks = Math.max(1, ...isi.map((k) => k.nilai));
  return (
    <article className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <h2 className="text-xs font-bold text-gray-900 mb-2">{judul}</h2>
      {!isi.length && <p className="text-xs text-gray-500">Belum ada data</p>}
      <ul className="space-y-1.5 max-h-56 overflow-y-auto">
        {isi.map((k) => (
          <li key={k.label} className="text-xs">
            <div className="flex justify-between gap-2">
              <span className="truncate text-gray-700">{k.label}</span>
              <span className="shrink-0 font-mono font-bold text-gray-900">
                {formatRupiah(k.nilai)} <span className="font-normal text-gray-500">({k.transaksi})</span>
              </span>
            </div>
            <div className="h-1 rounded bg-gray-100" aria-hidden="true">
              <div className="h-1 rounded bg-emerald-600" style={{ width: `${Math.max(0, (k.nilai / maks) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** Mode F&B: ringkasan dari baris laporan yang sedang disaring. Angka dalam kurung = jumlah transaksi. */
export default function RingkasanKasir({ baris }: { baris: BarisKasir[] }) {
  const r = useMemo(() => ringkasKasir(baris), [baris]);
  return (
    <section aria-label="Ringkasan kasir" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <Tabel judul="Per kategori menu" isi={r.kategori} />
      <Tabel judul="Per cara bayar" isi={r.caraBayar} />
      <Tabel judul="Per jam" isi={r.jam} />
      <Tabel judul="Per shift" isi={r.shift} />
      {r.promo.length > 0 && <Tabel judul="Potongan per promo" isi={r.promo} />}
    </section>
  );
}

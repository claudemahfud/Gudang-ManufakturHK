'use client';

import { useState } from 'react';
import Bingkai from '@/shared/components/ui/Bingkai';
import { formatRupiah } from '@/shared/lib/utils';
import { dibuatSaatDipesan } from '@/shared/lib/menu-fnb';
import type { InventoryItem } from '@/shared/types';

const habis = (i: InventoryItem) => !dibuatSaatDipesan(i) && i.stok <= 0;

/** Pilih varian dan tambahan sebelum masuk keranjang. */
export default function PilihMenu({
  nama,
  varian,
  tambahan,
  onClose,
  onPilih,
}: {
  nama: string;
  varian: InventoryItem[];
  tambahan: InventoryItem[];
  onClose: () => void;
  onPilih: (items: InventoryItem[]) => void;
}) {
  const [sku, setSku] = useState(() => varian.find((v) => !habis(v))?.sku ?? '');
  const [ekstra, setEkstra] = useState<string[]>([]);
  const dipilih = varian.find((v) => v.sku === sku);
  const ikut = tambahan.filter((t) => ekstra.includes(t.sku));
  const total = [dipilih, ...ikut].reduce((s, i) => s + Number(i?.hargaJual ?? 0), 0);

  const baris = (i: InventoryItem, tipe: 'radio' | 'checkbox', aktif: boolean, ubah: () => void) => (
    <label
      key={i.sku}
      className={`flex items-center gap-3 rounded-xl border px-3 min-h-11 py-2 text-sm ${
        habis(i) ? 'opacity-50' : 'cursor-pointer'
      } ${aktif ? 'border-emerald-600 bg-emerald-50' : 'border-gray-200 bg-white'}`}
    >
      <input type={tipe} name={tipe === 'radio' ? 'varian' : undefined} checked={aktif} disabled={habis(i)} onChange={ubah} className="w-4 h-4 accent-emerald-600" />
      <span className="flex-1 text-gray-900">
        {i.namaBarang}
        {habis(i) && <span className="text-red-700"> (habis)</span>}
      </span>
      <span className="font-semibold tabular-nums text-gray-900">{formatRupiah(Number(i.hargaJual ?? 0))}</span>
    </label>
  );

  return (
    <Bingkai judul={nama} sub="Pilih varian dan tambahan" onClose={onClose}>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">{varian.length > 1 ? 'Varian' : 'Menu'}</legend>
          {varian.map((v) => baris(v, 'radio', v.sku === sku, () => setSku(v.sku)))}
        </fieldset>
        {tambahan.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">Tambahan</legend>
            {tambahan.map((t) =>
              baris(t, 'checkbox', ekstra.includes(t.sku), () =>
                setEkstra((l) => (l.includes(t.sku) ? l.filter((x) => x !== t.sku) : [...l, t.sku]))
              )
            )}
          </fieldset>
        )}
      </div>
      <div className="p-4 border-t border-gray-100">
        <button
          type="button"
          disabled={!dipilih}
          onClick={() => dipilih && onPilih([dipilih, ...ikut])}
          className="w-full h-11 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-600 disabled:opacity-50"
        >
          Tambah ke keranjang · {formatRupiah(total)}
        </button>
      </div>
    </Bingkai>
  );
}
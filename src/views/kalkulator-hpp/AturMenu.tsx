'use client';

import { useState } from 'react';
import Bingkai from '@/shared/components/ui/Bingkai';
import { siapkanFoto } from '@/shared/lib/foto-profil';

interface Produk {
  sku: string;
  namaBarang: string;
  kategori: string | null;
  grupMenu: string | null;
  metodeStok: string;
  tambahan: boolean;
  tampilKasir: boolean | null;
  fotoVersi: number;
}

const inputCls = 'w-full h-10 px-3 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30';

/** Pengaturan tampilan menu di kasir dan cara stoknya dipotong. */
export default function AturMenu<T extends { produk: Produk }>({
  produk,
  kategoriAda,
  grupAda,
  onClose,
  onSaved,
  notify,
}: {
  produk: Produk;
  kategoriAda: string[];
  grupAda: string[];
  onClose: () => void;
  onSaved: (r: T) => void;
  notify: (message: string, type: 'success' | 'error') => void;
}) {
  const [kategori, setKategori] = useState(produk.kategori ?? '');
  const [grupMenu, setGrupMenu] = useState(produk.grupMenu ?? '');
  const [metodeStok, setMetodeStok] = useState(produk.metodeStok);
  const [tambahan, setTambahan] = useState(produk.tambahan);
  const [tampil, setTampil] = useState(produk.tampilKasir === null ? 'otomatis' : produk.tampilKasir ? 'ya' : 'tidak');
  // undefined = foto tetap, null = hapus, string = ganti
  const [foto, setFoto] = useState<string | null | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);

  const pratinjau = foto === undefined
    ? produk.fotoVersi > 0 ? `/api/fnb/menu/foto/${encodeURIComponent(produk.sku)}?v=${produk.fotoVersi}` : null
    : foto;

  const simpan = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/fnb/menu', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sku: produk.sku,
          kategori,
          grupMenu,
          metodeStok,
          tambahan,
          tampilKasir: tampil === 'otomatis' ? null : tampil === 'ya',
          foto,
        }),
      });
      const j = await res.json();
      if (!j.success) throw new Error(j.message);
      onSaved(j.data);
    } catch (e) {
      notify(e instanceof Error && e.message ? e.message : 'Gagal menyimpan menu', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Bingkai judul={`Menu: ${produk.namaBarang}`} sub={`${produk.sku} · tampilan di kasir dan cara stok dipotong`} onClose={onClose}>
      <div className="flex-1 overflow-y-auto p-5 sm:px-6 space-y-4">
        <div className="flex items-center gap-3">
          {pratinjau ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={pratinjau} alt={`Foto ${produk.namaBarang}`} className="w-20 h-20 rounded-xl object-cover border border-gray-200" />
          ) : (
            <div className="w-20 h-20 rounded-xl border border-dashed border-gray-300 flex items-center justify-center text-[11px] text-gray-500">Tanpa foto</div>
          )}
          <div className="space-y-1.5">
            <input
              type="file"
              accept="image/*"
              aria-label="Foto menu"
              className="block text-xs text-gray-600"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  setFoto(await siapkanFoto(f));
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Gambar tidak bisa dibaca', 'error');
                }
              }}
            />
            {pratinjau && (
              <button type="button" onClick={() => setFoto(null)} className="text-xs font-semibold text-red-700 hover:underline">
                Hapus foto
              </button>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-gray-700 space-y-1">
            <span>Kategori</span>
            <input value={kategori} onChange={(e) => setKategori(e.target.value)} maxLength={50} list="kategori-menu" placeholder="Kopi, Makanan, ..." className={inputCls} />
            <datalist id="kategori-menu">{kategoriAda.map((k) => <option key={k} value={k} />)}</datalist>
          </label>
          <label className="text-xs font-semibold text-gray-700 space-y-1">
            <span>Grup varian</span>
            <input value={grupMenu} onChange={(e) => setGrupMenu(e.target.value)} maxLength={100} list="grup-menu" placeholder="Mis. Kopi Susu" className={inputCls} />
            <datalist id="grup-menu">{grupAda.map((g) => <option key={g} value={g} />)}</datalist>
          </label>
          <label className="text-xs font-semibold text-gray-700 space-y-1">
            <span>Stok dipotong</span>
            <select value={metodeStok} onChange={(e) => setMetodeStok(e.target.value)} className={inputCls}>
              <option value="stok_jadi">Dari stok jadi (produksi dapur)</option>
              <option value="saat_dipesan">Bahan resep, saat dipesan</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-gray-700 space-y-1">
            <span>Tampil di kasir</span>
            <select value={tampil} onChange={(e) => setTampil(e.target.value)} className={inputCls}>
              <option value="otomatis">Otomatis (bila ada harga jual)</option>
              <option value="ya">Selalu tampil</option>
              <option value="tidak">Sembunyikan</option>
            </select>
          </label>
        </div>

        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={tambahan} onChange={(e) => setTambahan(e.target.checked)} className="mt-1 w-4 h-4 accent-emerald-600" />
          <span>
            Ini tambahan (topping, extra shot)
            <span className="block text-xs text-gray-500">Ditawarkan pada menu sekategori; tanpa kategori ditawarkan pada semua menu.</span>
          </span>
        </label>
        <p className="text-xs text-gray-500">Menu dengan nama grup varian yang sama jadi satu kartu di kasir.</p>
      </div>
      <div className="px-5 sm:px-6 py-4 border-t border-gray-100 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-10 px-4 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          Batal
        </button>
        <button type="button" onClick={simpan} disabled={submitting} className="h-10 px-5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-500 disabled:opacity-50">
          {submitting ? 'Menyimpan...' : 'Simpan Menu'}
        </button>
      </div>
    </Bingkai>
  );
}
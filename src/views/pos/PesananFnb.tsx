'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Bingkai from '@/shared/components/ui/Bingkai';
import { formatRupiah } from '@/shared/lib/utils';
import { pisahKeranjang, TIPE_PESANAN, type TipePesanan } from '@/shared/lib/kasir-hitung';

export interface ItemPesanan {
  sku: string;
  namaBarang: string;
  qty: number;
  hargaJual: number;
  stokTersedia: number;
  satuan?: string;
}

interface Tersimpan {
  id: string;
  tipe: string;
  meja: string | null;
  pelanggan: string | null;
  catatan: string | null;
  isi: ItemPesanan[];
  dibuatPada: string;
}

const jumlah = (l: ItemPesanan[]) => l.reduce((s, i) => s + i.hargaJual * i.qty, 0);
const tombol =
  'min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-2 text-[11px] font-bold text-slate-200 hover:border-emerald-500 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed';
const isian = 'w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 min-h-10 text-xs text-slate-200 focus:outline-none focus:border-emerald-500';

/** Kasir F&B: tipe pesanan, meja, simpan/lanjutkan pesanan, dan bayar terpisah. */
export default function PesananFnb({
  cabang,
  cart,
  onCart,
  tipe,
  onTipe,
  meja,
  onMeja,
  pelanggan,
  onPelanggan,
  catatan,
  onCatatan,
  onDisimpan,
}: {
  cabang: string;
  cart: ItemPesanan[];
  onCart: (items: ItemPesanan[]) => void;
  tipe: TipePesanan;
  onTipe: (t: TipePesanan) => void;
  meja: string;
  onMeja: (m: string) => void;
  pelanggan: string;
  onPelanggan: (p: string) => void;
  catatan: string;
  onCatatan: (c: string) => void;
  /** keranjang dikosongkan karena pesanan disimpan */
  onDisimpan: () => void;
}) {
  const [daftar, setDaftar] = useState<Tersimpan[]>([]);
  const [buka, setBuka] = useState<'daftar' | 'pisah' | null>(null);
  const [pilih, setPilih] = useState<Record<string, number>>({});
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);

  const alamat = `/api/pos/pesanan?cabang=${encodeURIComponent(cabang)}`;
  const muat = useCallback(
    () =>
      fetch(alamat)
        .then((r) => r.json())
        .then((j) => j?.success && setDaftar(j.data))
        .catch(() => {}),
    [alamat]
  );
  useEffect(() => {
    muat();
  }, [muat]);

  const tutup = useCallback(() => setBuka(null), []);

  const jalankan = async (kerja: () => Promise<string>) => {
    setSibuk(true);
    setPesan(null);
    try {
      setPesan({ ok: true, teks: await kerja() });
      setBuka(null);
    } catch (err) {
      setPesan({ ok: false, teks: err instanceof Error ? err.message : 'Gangguan jaringan' });
    } finally {
      setSibuk(false);
      muat();
    }
  };

  const kirim = async (url: string, init?: RequestInit) => {
    const res = await fetch(url, init);
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.success) throw new Error(j.message || 'Gagal memproses pesanan');
    return j.data;
  };

  const tahan = (items: ItemPesanan[]) =>
    kirim('/api/pos/pesanan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, tipe, meja, pelanggan, catatan, cabang }),
    });

  const simpan = () =>
    jalankan(async () => {
      await tahan(cart);
      onDisimpan();
      return 'Pesanan disimpan, belum dibayar';
    });

  const lanjutkan = (p: Tersimpan) =>
    jalankan(async () => {
      const row: Tersimpan = await kirim(`${alamat}&id=${p.id}`, { method: 'DELETE' });
      onCart(row.isi);
      onTipe(TIPE_PESANAN.find((t) => t === row.tipe) ?? TIPE_PESANAN[0]);
      onMeja(row.meja ?? '');
      if (row.pelanggan) onPelanggan(row.pelanggan);
      onCatatan(row.catatan ?? '');
      return 'Pesanan dimuat ke keranjang';
    });

  const { bayar, sisa } = pisahKeranjang(cart, pilih);
  const pisahkan = () =>
    jalankan(async () => {
      await tahan(sisa); // gagal = keranjang tetap utuh
      onCart(bayar);
      return 'Sisa pesanan disimpan; keranjang berisi yang dibayar sekarang';
    });

  return (
    <div className="p-3 border-b border-slate-800 bg-slate-900/40 space-y-2">
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <select aria-label="Tipe pesanan" value={tipe} onChange={(e) => onTipe(e.target.value as TipePesanan)} className={isian}>
          {TIPE_PESANAN.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <input aria-label="Nomor meja" value={meja} onChange={(e) => onMeja(e.target.value)} maxLength={30} placeholder="Meja" className={isian} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={tombol} disabled={sibuk || !cart.length} onClick={simpan}>
          Simpan pesanan
        </button>
        <button type="button" className={tombol} disabled={sibuk} onClick={() => { setPesan(null); muat(); setBuka('daftar'); }}>
          Tersimpan ({daftar.length})
        </button>
        <button
          type="button"
          className={tombol}
          disabled={sibuk || cart.reduce((s, c) => s + c.qty, 0) < 2}
          onClick={() => { setPilih({}); setPesan(null); setBuka('pisah'); }}
        >
          Bayar terpisah
        </button>
      </div>
      {pesan && (
        <p role="status" className={`text-[11px] font-semibold ${pesan.ok ? 'text-emerald-400' : 'text-red-400'}`}>
          {pesan.teks}
        </p>
      )}

      {buka === 'daftar' &&
        createPortal(
          <Bingkai judul="Pesanan tersimpan" sub={cart.length ? 'Kosongkan atau simpan keranjang dulu untuk melanjutkan' : `Cabang ${cabang}`} onClose={tutup}>
            <ul className="flex-1 overflow-y-auto p-4 space-y-2">
              {!daftar.length && <li className="text-sm text-gray-500 text-center py-6">Belum ada pesanan tersimpan</li>}
              {daftar.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-gray-900">
                      {p.meja ? `Meja ${p.meja}` : p.pelanggan ?? p.tipe}
                      <span className="font-normal text-gray-500"> · {p.tipe} · {new Date(p.dibuatPada).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                    </p>
                    <p className="text-xs text-gray-600 truncate">{p.isi.map((i) => `${i.qty}× ${i.namaBarang}`).join(', ')}</p>
                    <p className="text-xs font-semibold tabular-nums text-gray-900">{formatRupiah(jumlah(p.isi))} sebelum biaya</p>
                  </div>
                  <button
                    type="button"
                    disabled={sibuk || cart.length > 0}
                    onClick={() => lanjutkan(p)}
                    className="h-11 px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-50"
                  >
                    Lanjutkan
                  </button>
                </li>
              ))}
              {pesan && !pesan.ok && <li role="alert" className="text-xs font-semibold text-red-700">{pesan.teks}</li>}
            </ul>
          </Bingkai>,
          document.body
        )}

      {buka === 'pisah' &&
        createPortal(
          <Bingkai judul="Bayar terpisah" sub="Isi jumlah yang dibayar sekarang; sisanya disimpan" onClose={tutup}>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {cart.map((c) => (
                <label key={c.sku} className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900">
                  <span className="flex-1">
                    {c.namaBarang} <span className="text-gray-500">(dari {c.qty})</span>
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={c.qty}
                    value={pilih[c.sku] ?? 0}
                    onChange={(e) => setPilih((p) => ({ ...p, [c.sku]: Math.min(c.qty, Math.max(0, Math.floor(Number(e.target.value) || 0))) }))}
                    className="w-20 h-11 rounded-lg border border-gray-300 px-2 text-right font-mono"
                  />
                </label>
              ))}
              {pesan && !pesan.ok && <p role="alert" className="text-xs font-semibold text-red-700">{pesan.teks}</p>}
            </div>
            <div className="p-4 border-t border-gray-100">
              <button
                type="button"
                disabled={sibuk || !bayar.length || !sisa.length}
                onClick={pisahkan}
                className="w-full h-11 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-600 disabled:opacity-50"
              >
                Pisahkan · bayar sekarang {formatRupiah(jumlah(bayar))}
              </button>
            </div>
          </Bingkai>,
          document.body
        )}
    </div>
  );
}

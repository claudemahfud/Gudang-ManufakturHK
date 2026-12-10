'use client';

import { useState } from 'react';

export interface Anggota {
  id: string;
  nama: string;
  saldo: number;
}

const isian = 'w-full min-h-9 bg-slate-950 border border-slate-800 rounded-lg px-2.5 text-xs text-slate-200 focus:outline-none focus:border-emerald-500';
const tombol = 'min-h-9 rounded-lg border border-slate-700 px-2.5 text-xs font-bold text-slate-200 hover:border-emerald-500 disabled:opacity-50';

/** Kasir F&B: kupon dan pelanggan poin. Tidak tampil bila keduanya tidak dipakai usaha ini. */
export default function PromoAnggota({
  adaKupon,
  adaPoin,
  kode,
  onKode,
  kuponDitolak,
  anggota,
  onAnggota,
  tukar,
  onTukar,
  dipakai,
  dapat,
}: {
  adaKupon: boolean;
  adaPoin: boolean;
  kode: string;
  onKode: (k: string) => void;
  kuponDitolak: boolean;
  anggota: Anggota | null;
  onAnggota: (a: Anggota | null) => void;
  tukar: number;
  onTukar: (n: number) => void;
  /** poin yang benar-benar terpakai sesudah dibatasi saldo dan belanja */
  dipakai: number;
  dapat: number;
}) {
  const [telepon, setTelepon] = useState('');
  const [nama, setNama] = useState('');
  const [belumTerdaftar, setBelumTerdaftar] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');

  if (!adaKupon && !adaPoin) return null;

  const minta = async (url: string, init?: RequestInit) => {
    setSibuk(true);
    setGalat('');
    try {
      const res = await fetch(url, init);
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) throw new Error(j.message || 'Gagal memproses');
      if (j.data) {
        onAnggota(j.data);
        setBelumTerdaftar(false);
        setTelepon('');
        setNama('');
      } else {
        setBelumTerdaftar(true);
      }
    } catch (err) {
      setGalat(err instanceof Error ? err.message : 'Gangguan jaringan');
    } finally {
      setSibuk(false);
    }
  };

  const cari = () => minta(`/api/pos/promo?telepon=${encodeURIComponent(telepon)}`);
  const daftar = () =>
    minta('/api/pos/promo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nama, telepon }) });

  return (
    <div className="p-3 border-b border-slate-800 bg-slate-900/40 space-y-2">
      {adaKupon && (
        <input aria-label="Kode kupon" value={kode} onChange={(e) => onKode(e.target.value.toUpperCase())} maxLength={30} placeholder="Kode kupon" className={isian} />
      )}
      {kuponDitolak && <p role="status" className="text-[11px] font-semibold text-amber-300">Kupon tidak berlaku untuk belanja ini</p>}

      {adaPoin && !anggota && (
        <>
          <div className="flex gap-2">
            <input
              aria-label="Nomor telepon pelanggan poin"
              inputMode="tel"
              value={telepon}
              onChange={(e) => {
                setTelepon(e.target.value);
                setBelumTerdaftar(false);
              }}
              onKeyDown={(e) => e.key === 'Enter' && cari()}
              placeholder="No. HP pelanggan poin"
              className={isian}
            />
            <button type="button" className={tombol} disabled={sibuk || !telepon.trim()} onClick={cari}>
              Cari
            </button>
          </div>
          {belumTerdaftar && (
            <div className="flex gap-2">
              <input aria-label="Nama pelanggan baru" value={nama} onChange={(e) => setNama(e.target.value)} maxLength={150} placeholder="Belum terdaftar, isi nama" className={isian} />
              <button type="button" className={tombol} disabled={sibuk || !nama.trim()} onClick={daftar}>
                Daftar
              </button>
            </div>
          )}
        </>
      )}

      {adaPoin && anggota && (
        <div className="space-y-1.5">
          <p className="flex items-center justify-between gap-2 text-xs text-slate-200">
            <span className="truncate">
              <b>{anggota.nama}</b> · {anggota.saldo} poin
              {dapat > 0 && <span className="text-emerald-400"> · dapat +{dapat}</span>}
            </span>
            <button
              type="button"
              className={tombol}
              onClick={() => {
                onAnggota(null);
                onTukar(0);
              }}
            >
              Lepas
            </button>
          </p>
          {anggota.saldo > 0 && (
            <label className="flex items-center gap-2 text-[11px] text-slate-400">
              Tukar poin
              <input type="number" min={0} max={anggota.saldo} value={tukar || ''} onChange={(e) => onTukar(Number(e.target.value))} className={`${isian} w-24 text-right`} />
              {tukar > dipakai && <span className="text-amber-300">dipakai {dipakai}</span>}
            </label>
          )}
        </div>
      )}
      {galat && <p role="alert" className="text-[11px] font-semibold text-red-400">{galat}</p>}
    </div>
  );
}

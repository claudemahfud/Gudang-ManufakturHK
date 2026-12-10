'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatRupiah } from '@/shared/lib/utils';
import type { Promo } from '@/shared/lib/promo';

type Baris = Promo & { id: string };

const isian = 'mt-1 w-full min-h-10 rounded-lg border border-gray-300 bg-white px-2.5 text-xs text-gray-900 focus:outline-none focus:border-emerald-600';
const label = 'block text-xs font-semibold text-gray-700';
const KOSONG = { nama: '', kode: '', tipe: 'persen', nilai: '', minBelanja: '', mulai: '', selesai: '' };

export default function PromoView() {
  const [daftar, setDaftar] = useState<Baris[]>([]);
  const [poin, setPoin] = useState({ belanja: '0', nilai: '0' });
  const [baru, setBaru] = useState(KOSONG);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(
    () =>
      fetch('/api/fnb/promo')
        .then((r) => r.json())
        .then((j) => {
          if (!j.success) return setPesan({ ok: false, teks: j.message || 'Gagal memuat promo' });
          setDaftar(j.data);
          setPoin({ belanja: String(j.poin.belanja), nilai: String(j.poin.nilai) });
        })
        .catch(() => setPesan({ ok: false, teks: 'Gangguan jaringan' })),
    []
  );
  useEffect(() => {
    muat();
  }, [muat]);

  const kirim = async (method: string, badan: unknown, sukses: string, url = '/api/fnb/promo') => {
    setSibuk(true);
    setPesan(null);
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: badan ? JSON.stringify(badan) : undefined });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) throw new Error(j.message || 'Gagal menyimpan');
      setPesan({ ok: true, teks: sukses });
      if (method === 'POST') setBaru(KOSONG);
      muat();
    } catch (err) {
      setPesan({ ok: false, teks: err instanceof Error ? err.message : 'Gangguan jaringan' });
    } finally {
      setSibuk(false);
    }
  };

  const isi = (k: keyof typeof KOSONG) => ({ value: baru[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setBaru((b) => ({ ...b, [k]: e.target.value })) });
  const kartu = 'bg-white rounded-2xl border border-gray-100 shadow-sm p-4';

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Promo & Poin</h1>
        <p className="text-xs text-gray-500">Berlaku di Kasir F&B. Satu nota memakai satu promo, yaitu yang potongannya paling besar.</p>
      </div>
      {pesan && (
        <p role="status" className={`text-xs font-semibold ${pesan.ok ? 'text-emerald-700' : 'text-red-700'}`}>
          {pesan.teks}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          kirim('PUT', { poinBelanja: Number(poin.belanja), poinNilai: Number(poin.nilai) }, 'Aturan poin disimpan');
        }}
        className={`${kartu} grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end`}
      >
        <label className={label}>
          Belanja per 1 poin (Rp, 0 = tidak memberi poin)
          <input type="number" min={0} step={1} required value={poin.belanja} onChange={(e) => setPoin((p) => ({ ...p, belanja: e.target.value }))} className={isian} />
        </label>
        <label className={label}>
          Nilai tukar 1 poin (Rp, 0 = tidak bisa ditukar)
          <input type="number" min={0} step={1} required value={poin.nilai} onChange={(e) => setPoin((p) => ({ ...p, nilai: e.target.value }))} className={isian} />
        </label>
        <button type="submit" disabled={sibuk} className="min-h-10 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-50">
          Simpan aturan poin
        </button>
      </form>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          kirim('POST', baru, 'Promo ditambahkan');
        }}
        className={`${kartu} grid grid-cols-2 lg:grid-cols-4 gap-3 items-end`}
      >
        <label className={label}>Nama promo *<input required maxLength={80} {...isi('nama')} className={isian} /></label>
        <label className={label}>Kode kupon (kosong = otomatis)<input maxLength={30} {...isi('kode')} className={`${isian} uppercase`} /></label>
        <label className={label}>
          Jenis potongan
          <select {...isi('tipe')} className={isian}>
            <option value="persen">Persen (%)</option>
            <option value="rupiah">Rupiah (Rp)</option>
          </select>
        </label>
        <label className={label}>Nilai *<input type="number" required min={1} max={baru.tipe === 'persen' ? 100 : undefined} {...isi('nilai')} className={isian} /></label>
        <label className={label}>Minimal belanja (Rp)<input type="number" min={0} {...isi('minBelanja')} className={isian} /></label>
        <label className={label}>Mulai<input type="date" {...isi('mulai')} className={isian} /></label>
        <label className={label}>Selesai<input type="date" {...isi('selesai')} className={isian} /></label>
        <button type="submit" disabled={sibuk} className="min-h-10 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-50">
          Tambah promo
        </button>
      </form>

      <ul className="space-y-2">
        {!daftar.length && <li className={`${kartu} text-xs text-gray-500`}>Belum ada promo</li>}
        {daftar.map((p) => (
          <li key={p.id} className={`${kartu} flex flex-wrap items-center gap-3`}>
            <div className="flex-1 min-w-52">
              <p className="text-sm font-bold text-gray-900">
                {p.nama}
                {p.kode && <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 font-mono text-xs">{p.kode}</span>}
                {!p.aktif && <span className="ml-2 text-xs font-semibold text-gray-500">(nonaktif)</span>}
              </p>
              <p className="text-xs text-gray-600">
                Potongan {p.tipe === 'persen' ? `${p.nilai}%` : formatRupiah(p.nilai)}
                {p.minBelanja > 0 && ` · min. belanja ${formatRupiah(p.minBelanja)}`}
                {p.mulai && ` · mulai ${p.mulai}`}
                {p.selesai && ` · sampai ${p.selesai}`}
              </p>
            </div>
            <button type="button" disabled={sibuk} onClick={() => kirim('PUT', { id: p.id, aktif: !p.aktif }, 'Status promo diubah')} className="min-h-10 rounded-xl border border-gray-300 px-3 text-xs font-bold text-gray-800 hover:bg-gray-50">
              {p.aktif ? 'Nonaktifkan' : 'Aktifkan'}
            </button>
            <button
              type="button"
              disabled={sibuk}
              onClick={() => window.confirm(`Hapus promo ${p.nama}?`) && kirim('DELETE', null, 'Promo dihapus', `/api/fnb/promo?id=${p.id}`)}
              className="min-h-10 rounded-xl border border-red-200 px-3 text-xs font-bold text-red-700 hover:bg-red-50"
            >
              Hapus
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

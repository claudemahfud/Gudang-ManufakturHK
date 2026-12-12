'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { exportToCsv } from '@/shared/lib/export';
import { amanCsv } from '@/shared/lib/langganan';
import { DAFTAR_KATEGORI, kategoriAksi, labelAksi, LOG_BATAS_HALAMAN, LOG_BATAS_MAKS } from '@/shared/lib/log-admin';
import { isian, kartu, kirim, label, tombol, tombolGaris, type Pesan } from './umum';

interface Baris {
  id: string;
  user: string | null;
  aksi: string;
  detail: string | null;
  waktu: string;
}
interface Saringan {
  kategori: string;
  q: string;
  dari: string;
  sampai: string;
}

const KOSONG: Saringan = { kategori: '', q: '', dari: '', sampai: '' };
const WARNA: Record<string, string> = {
  Akun: 'bg-sky-100 text-sky-900',
  Member: 'bg-violet-100 text-violet-900',
  Paket: 'bg-indigo-100 text-indigo-900',
  Backup: 'bg-emerald-100 text-emerald-900',
  Keamanan: 'bg-amber-100 text-amber-900',
};
const gagal = (aksi: string) => aksi.endsWith('_GAGAL');

const alamat = (s: Saringan, limit: number, offset: number) => {
  const p = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  for (const [k, v] of Object.entries(s)) if (v) p.set(k, v);
  return `/api/admin/log?${p}`;
};

export default function TabLog({ beri }: { beri: Pesan }) {
  const [isi, setIsi] = useState<Saringan>(KOSONG); // yang sedang diketik
  const [aktif, setAktif] = useState<Saringan>(KOSONG); // yang sudah diterapkan
  const [baris, setBaris] = useState<Baris[] | null>(null);
  const [lagi, setLagi] = useState(false);
  const [sibuk, setSibuk] = useState(false);

  const ambil = async (s: Saringan, offset: number) => {
    setSibuk(true);
    const j = await kirim(alamat(s, LOG_BATAS_HALAMAN, offset), 'GET');
    setSibuk(false);
    if (!j.success) {
      beri(j.message || 'Gagal memuat log', false);
      return;
    }
    const d = j.data as { baris: Baris[]; lagi: boolean };
    setBaris((lama) => (offset ? [...(lama ?? []), ...d.baris] : d.baris));
    setLagi(d.lagi);
  };

  useEffect(() => {
    // pengambilan data awal; setState terjadi sesudah await
    // eslint-disable-next-line react-hooks/set-state-in-effect
    ambil(KOSONG, 0);
    // sekali saat tab dibuka
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const terapkan = (s: Saringan) => {
    setAktif(s);
    ambil(s, 0);
  };

  const ekspor = async () => {
    setSibuk(true);
    const j = await kirim(alamat(aktif, LOG_BATAS_MAKS, 0), 'GET');
    setSibuk(false);
    if (!j.success) {
      beri(j.message || 'Gagal mengekspor log', false);
      return;
    }
    const d = j.data as { baris: Baris[]; lagi: boolean };
    exportToCsv({
      filename: 'log-administrator',
      data: d.baris,
      columns: [
        { header: 'Waktu', accessor: (b) => new Date(b.waktu).toLocaleString('id-ID') },
        { header: 'Kategori', accessor: (b) => kategoriAksi(b.aksi) ?? '' },
        { header: 'Aksi', accessor: (b) => labelAksi(b.aksi) },
        { header: 'Pengguna', accessor: (b) => amanCsv(b.user ?? '') },
        { header: 'Detail', accessor: (b) => amanCsv(b.detail ?? '') },
      ],
    });
    if (d.lagi) beri(`Yang diekspor ${LOG_BATAS_MAKS} baris terbaru. Persempit tanggal untuk mengekspor sisanya.`, true);
  };

  const berubah = JSON.stringify(isi) !== JSON.stringify(aktif);

  return (
    <>
      <form
        className={`${kartu} space-y-3`}
        onSubmit={(e) => {
          e.preventDefault();
          terapkan(isi);
        }}
      >
        <h2 className="text-sm font-extrabold">Log Administrator</h2>
        <p className="text-xs text-slate-600">
          Catatan tindakan akun, member, paket, backup, dan keamanan. Transaksi usaha tidak pernah ada di sini. Waktu menurut jam perangkat ini.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={label}>
            Kategori
            <select value={isi.kategori} onChange={(e) => setIsi({ ...isi, kategori: e.target.value })} className={isian}>
              <option value="">Semua</option>
              {DAFTAR_KATEGORI.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
          </label>
          <label className={`${label} lg:col-span-1`}>
            Cari pengguna atau detail
            <input type="search" value={isi.q} onChange={(e) => setIsi({ ...isi, q: e.target.value })} maxLength={100} autoComplete="off" className={isian} />
          </label>
          <label className={label}>
            Dari tanggal
            <input type="date" value={isi.dari} max={isi.sampai || undefined} onChange={(e) => setIsi({ ...isi, dari: e.target.value })} className={isian} />
          </label>
          <label className={label}>
            Sampai tanggal
            <input type="date" value={isi.sampai} min={isi.dari || undefined} onChange={(e) => setIsi({ ...isi, sampai: e.target.value })} className={isian} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={sibuk} className={tombol}>{berubah ? 'Terapkan' : 'Muat ulang'}</button>
          <button type="button" disabled={sibuk} className={tombolGaris} onClick={() => { setIsi(KOSONG); terapkan(KOSONG); }}>Atur ulang</button>
          <button type="button" disabled={sibuk || !baris?.length} className={`${tombolGaris} flex items-center gap-1.5`} onClick={ekspor}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Ekspor CSV
          </button>
        </div>
      </form>

      <section aria-label="Daftar log" className={kartu}>
        {!baris ? (
          <p className="text-sm text-slate-600">Memuat...</p>
        ) : !baris.length ? (
          <p className="text-sm text-slate-600">Tidak ada catatan yang cocok.</p>
        ) : (
          <>
            <ul className="divide-y divide-slate-200">
              {baris.map((b) => {
                const kat = kategoriAksi(b.aksi);
                return (
                  <li key={b.id} className="py-2 text-xs">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {kat && <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${WARNA[kat]}`}>{kat}</span>}
                      <span className={`font-bold ${gagal(b.aksi) ? 'text-red-800' : ''}`}>{labelAksi(b.aksi)}</span>
                      <span className="text-slate-600">· {b.user ?? '-'} · {new Date(b.waktu).toLocaleString('id-ID')}</span>
                    </p>
                    {b.detail && <p className="mt-0.5 break-words text-slate-700">{b.detail}</p>}
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 flex items-center gap-3">
              <p className="text-xs text-slate-600">{baris.length} catatan ditampilkan{lagi ? ', masih ada yang lebih lama' : ''}.</p>
              {lagi && (
                <button type="button" disabled={sibuk} className={tombolGaris} onClick={() => ambil(aktif, baris.length)}>
                  {sibuk ? 'Memuat...' : 'Muat lebih lama'}
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </>
  );
}

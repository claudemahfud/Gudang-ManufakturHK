'use client';

import { useState } from 'react';
import { FITUR, MODE_LABEL } from '@/shared/lib/langganan';
import { isian, kartu, kirim, label, tombol, type Pesan, type Pusat } from './umum';

export default function TabPaket({ pusat, beri, muatUlang }: { pusat: Pusat; beri: Pesan; muatUlang: () => void }) {
  const [kunci, setKunci] = useState<string[]>(pusat.kunci);
  const [batas, setBatas] = useState(pusat.batasAkun ? String(pusat.batasAkun) : '');
  const [sibuk, setSibuk] = useState(false);

  const saklar = (id: string, judul: string, keterangan?: string) => {
    const terbuka = !kunci.includes(id);
    return (
      <li key={id}>
        <label className="flex cursor-pointer items-center justify-between gap-3 py-2">
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{judul}</span>
            {keterangan && <span className="block text-xs text-slate-600">{keterangan}</span>}
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className={`text-xs font-bold ${terbuka ? 'text-emerald-800' : 'text-red-800'}`}>{terbuka ? 'Terbuka' : 'Terkunci'}</span>
            <input
              type="checkbox"
              role="switch"
              checked={terbuka}
              onChange={() => setKunci(terbuka ? [...kunci, id] : kunci.filter((k) => k !== id))}
              className="h-5 w-5 accent-violet-700"
            />
          </span>
        </label>
      </li>
    );
  };

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSibuk(true);
    const j = await kirim('/api/admin/pusat', 'PUT', { kunci, batasAkun: batas ? Number(batas) : null });
    setSibuk(false);
    beri(j.message || (j.success ? 'Disimpan' : 'Gagal'), j.success);
    if (j.success) muatUlang();
  };

  return (
    <form onSubmit={simpan} className="space-y-3">
      <section className={kartu}>
        <label className={`${label} max-w-xs`}>
          Batas akun aktif (kosong = tanpa batas)
          <input type="number" min={1} max={10000} value={batas} onChange={(e) => setBatas(e.target.value)} className={isian} />
        </label>
        <p className="mt-1 text-xs text-slate-600">Terpakai {pusat.akunAktif}. Batas hanya menahan akun baru atau yang dibuka lagi.</p>
      </section>
      <div className="grid gap-3 md:grid-cols-2">
        <section className={kartu}>
          <h2 className="text-sm font-extrabold">Mode</h2>
          <ul className="divide-y divide-slate-200">{Object.entries(MODE_LABEL).map(([m, judul]) => saklar(`MODE:${m}`, judul))}</ul>
        </section>
        <section className={kartu}>
          <h2 className="text-sm font-extrabold">Fitur di dalam mode</h2>
          <ul className="divide-y divide-slate-200">{FITUR.map((f) => saklar(`FITUR:${f.id}`, f.label, `Mode: ${f.mode}`))}</ul>
        </section>
      </div>
      <button type="submit" disabled={sibuk} className={tombol}>
        {sibuk ? 'Menyimpan...' : 'Simpan paket'}
      </button>
    </form>
  );
}

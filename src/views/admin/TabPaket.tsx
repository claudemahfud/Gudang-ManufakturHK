'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { fiturMode, MODE_LABEL, MODES, type DaftarPaket, type Paket } from '@/shared/lib/langganan';
import type { ModeUsaha } from '@/shared/lib/mode';
import { isian, kartu, kirim, tombol, tombolGaris, type Pesan, type Pusat } from './umum';

/** Pengaturan paket: tiap mode punya paketnya sendiri; centang = fitur aktif, kosong = terkunci. */
export default function TabPaket({ pusat, beri, muatUlang }: { pusat: Pusat; beri: Pesan; muatUlang: () => void }) {
  const [paket, setPaket] = useState<DaftarPaket>(pusat.paket);
  const [mode, setMode] = useState<ModeUsaha>('MANUFAKTUR');
  const [sibuk, setSibuk] = useState(false);
  const daftar = paket[mode] ?? [];
  const ganti = (baru: Paket[]) => setPaket({ ...paket, [mode]: baru });
  const ubah = (id: string, isi: Partial<Paket>) => ganti(daftar.map((p) => (p.id === id ? { ...p, ...isi } : p)));

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSibuk(true);
    const j = await kirim('/api/admin/pusat', 'PUT', { paket });
    setSibuk(false);
    beri(j.message || (j.success ? 'Disimpan' : 'Gagal'), j.success);
    if (j.success) muatUlang();
  };

  return (
    <form onSubmit={simpan} className="space-y-3">
      <div role="group" aria-label="Mode" className="flex flex-wrap gap-2">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            className={mode === m ? tombol : tombolGaris}
          >
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>

      <section className={`${kartu} overflow-x-auto`}>
        {!daftar.length ? (
          <p className="text-sm text-slate-600">Belum ada paket untuk mode ini.</p>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 min-w-40 bg-white py-1 text-left text-xs font-bold text-slate-700">Fitur {MODE_LABEL[mode]}</th>
                {daftar.map((p) => (
                  <th key={p.id} scope="col" className="min-w-28 px-1 py-1">
                    <input value={p.nama} required maxLength={40} aria-label="Nama paket" onChange={(e) => ubah(p.id, { nama: e.target.value })} className={`${isian} mt-0 text-center font-bold`} />
                    <button
                      type="button"
                      aria-label={`Hapus paket ${p.nama}`}
                      className="mt-1 inline-flex items-center gap-1 rounded text-[11px] font-semibold text-red-800 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-violet-500"
                      onClick={() => window.confirm(`Hapus paket "${p.nama}"? Berlaku setelah disimpan.`) && ganti(daftar.filter((x) => x.id !== p.id))}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" /> Hapus
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {fiturMode(mode).map((f) => (
                <tr key={f.id}>
                  <th scope="row" className="sticky left-0 bg-white py-1.5 pr-2 text-left text-xs font-semibold">{f.label}</th>
                  {daftar.map((p) => (
                    <td key={p.id} className="text-center">
                      <input
                        type="checkbox"
                        aria-label={`${f.label} di paket ${p.nama}`}
                        checked={p.fitur.includes(f.id)}
                        onChange={(e) => ubah(p.id, { fitur: e.target.checked ? [...p.fitur, f.id] : p.fitur.filter((x) => x !== f.id) })}
                        className="h-5 w-5 accent-violet-700"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-xs text-slate-600">Dicentang = aktif, kosong = terkunci. Menu dasar (kasir, barang, stok) selalu aktif. Paket ini berlaku untuk member; aplikasi utama Anda tidak dibatasi.</p>
      </section>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={daftar.length >= 10}
          className={`${tombolGaris} flex items-center gap-1`}
          onClick={() => ganti([...daftar, { id: `p${Date.now().toString(36)}`, nama: `Paket ${daftar.length + 1}`, fitur: [] }])}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Tambah paket
        </button>
        <button type="submit" disabled={sibuk} className={tombol}>
          {sibuk ? 'Menyimpan...' : 'Simpan paket'}
        </button>
      </div>
    </form>
  );
}

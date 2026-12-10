'use client';

import { useState } from 'react';
import { MODE_LABEL, MODES, sisaHari, type PaketAktif } from '@/shared/lib/langganan';
import { isian, kartu, kirim, label, tombol, type Pesan, type Pusat } from './umum';

/** Langganan instalasi ini: per mode, paket mana yang aktif dan sampai kapan. */
export default function TabLangganan({ pusat, beri, muatUlang }: { pusat: Pusat; beri: Pesan; muatUlang: () => void }) {
  const [aktif, setAktif] = useState<PaketAktif>(pusat.aktif);
  const [sibuk, setSibuk] = useState(false);

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSibuk(true);
    const j = await kirim('/api/admin/pusat', 'PUT', { aktif });
    setSibuk(false);
    beri(j.message || (j.success ? 'Disimpan' : 'Gagal'), j.success);
    if (j.success) muatUlang();
  };

  return (
    <form onSubmit={simpan} className="space-y-3">
      <div className="grid gap-3 md:grid-cols-3">
        {MODES.map((m) => {
          const a = aktif[m] ?? { paket: '', sampai: null };
          const ubah = (isi: Partial<typeof a>) => setAktif({ ...aktif, [m]: { ...a, ...isi } });
          const tutup = a.paket === 'TUTUP';
          const sisa = a.sampai ? sisaHari(a.sampai) : null;
          return (
            <fieldset key={m} className={`${kartu} space-y-3`}>
              <legend className="sr-only">{MODE_LABEL[m]}</legend>
              <h2 aria-hidden="true" className="text-sm font-extrabold">{MODE_LABEL[m]}</h2>
              <label className={label}>
                Paket aktif
                <select value={a.paket} onChange={(e) => ubah({ paket: e.target.value })} className={isian}>
                  <option value="">Tanpa paket (semua terbuka)</option>
                  {(pusat.paket[m] ?? []).map((p) => (
                    <option key={p.id} value={p.id}>{p.nama}</option>
                  ))}
                  <option value="TUTUP">Tidak berlangganan (mode ditutup)</option>
                </select>
              </label>
              <label className={label}>
                Masa aktif sampai
                <input type="date" disabled={tutup} value={tutup ? '' : a.sampai ?? ''} onChange={(e) => ubah({ sampai: e.target.value || null })} className={`${isian} disabled:bg-slate-100`} />
              </label>
              <p className={`text-xs font-semibold ${tutup || (sisa !== null && sisa < 0) ? 'text-red-800' : 'text-slate-600'}`}>
                {tutup ? 'Mode tidak bisa dibuka' : sisa === null ? 'Tanpa batas waktu' : sisa < 0 ? 'Habis: data hanya bisa dilihat' : `Sisa ${sisa} hari`}
              </p>
            </fieldset>
          );
        })}
      </div>
      <button type="submit" disabled={sibuk} className={tombol}>
        {sibuk ? 'Menyimpan...' : 'Simpan langganan'}
      </button>
    </form>
  );
}

'use client';

import { useState } from 'react';
import { isian, kartu, label, tombol, type Pesan } from './umum';

/** Backup seluruh data: aplikasi ini (tanpa memberId) atau database milik satu member. Bukan <form>, agar bisa dipakai di dalam form lain. */
export function PanelBackup({ beri, muatUlang, memberId, judul, nama }: { beri: Pesan; muatUlang: () => void; memberId?: number; judul: string; nama: string }) {
  const [pin, setPin] = useState('');
  const [sibuk, setSibuk] = useState(false);
  // tautan "Backup" di Daftar Membership membawa pilihan format lewat #backup-csv
  const [format, setFormat] = useState<'json' | 'csv'>(() => (window.location.hash === '#backup-csv' ? 'csv' : 'json'));

  const unduh = async () => {
    setSibuk(true);
    try {
      const res = await fetch('/api/admin/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, format, memberId }) });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        beri(j.message || 'Backup gagal', false);
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'backup.json.gz';
      a.click();
      URL.revokeObjectURL(url);
      setPin('');
      beri('Backup diunduh', true);
      muatUlang();
    } catch {
      beri('Gangguan jaringan', false);
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-extrabold">{judul}</h2>
      <p className="text-xs leading-relaxed text-slate-700">
        Mengunduh salinan seluruh data {nama}. Tidak mengubah apa pun. Sandi dan PIN tidak ikut. Berkas berisi data
        pelanggan: simpan di tempat terkunci dan jangan dikirim ke pihak lain.
      </p>
      <fieldset>
        <legend className={label}>Format</legend>
        <div className="mt-1 flex flex-wrap gap-4 text-sm">
          {([['json', 'JSON (.json.gz)'], ['csv', 'CSV untuk Excel (.zip)']] as const).map(([nilai, judul]) => (
            <label key={nilai} className="flex items-center gap-2">
              <input type="radio" name="format" checked={format === nilai} onChange={() => setFormat(nilai)} className="h-4 w-4 accent-violet-700" />
              {judul}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={`${label} max-w-40`}>
        PIN Superuser (6 angka)
        <input type="password" inputMode="numeric" maxLength={6} autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className={`${isian} font-mono tracking-[0.3em]`} />
      </label>
      <button type="button" onClick={unduh} disabled={sibuk || pin.length !== 6} className={tombol}>
        {sibuk ? 'Menyiapkan...' : 'Unduh backup'}
      </button>
    </div>
  );
}

export default function TabBackup(p: { beri: Pesan; muatUlang: () => void }) {
  return (
    <div className={kartu}>
      <PanelBackup {...p} judul="Full Backup" nama="aplikasi ini" />
      <p className="mt-3 text-xs text-slate-600">Backup milik member ada di Daftar Membership, tombol Edit.</p>
    </div>
  );
}

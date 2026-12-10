'use client';

import { useState } from 'react';
import { isian, kartu, label, tombol, type Pesan } from './umum';

export default function TabBackup({ beri, muatUlang }: { beri: Pesan; muatUlang: () => void }) {
  const [pin, setPin] = useState('');
  const [sibuk, setSibuk] = useState(false);

  const unduh = async (e: React.FormEvent) => {
    e.preventDefault();
    setSibuk(true);
    try {
      const res = await fetch('/api/admin/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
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
    <form onSubmit={unduh} className={`${kartu} space-y-3`}>
      <h2 className="text-sm font-extrabold">Backup data</h2>
      <p className="text-xs leading-relaxed text-slate-700">
        Mengunduh salinan seluruh data (berkas .json.gz). Tidak mengubah apa pun. Sandi dan PIN tidak ikut. Berkas berisi data
        pelanggan: simpan di tempat terkunci dan jangan dikirim ke pihak lain.
      </p>
      <label className={`${label} max-w-40`}>
        PIN Superuser (6 angka)
        <input type="password" inputMode="numeric" maxLength={6} autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className={`${isian} font-mono tracking-[0.3em]`} />
      </label>
      <button type="submit" disabled={sibuk || pin.length !== 6} className={tombol}>
        {sibuk ? 'Menyiapkan...' : 'Unduh backup'}
      </button>
    </form>
  );
}

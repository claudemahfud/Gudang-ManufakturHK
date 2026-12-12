'use client';

import { useState } from 'react';
import PinResetTotal from './PinResetTotal';
import { isian, kartu, kirim, label, tombol, type Pesan } from './umum';

export default function TabKeamanan({ beri }: { beri: Pesan }) {
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [sibuk, setSibuk] = useState(false);

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSibuk(true);
    const j = await kirim('/api/profile', 'PUT', { currentPassword: lama, newPassword: baru });
    setSibuk(false);
    beri(j.success ? 'Sandi Administrator diganti' : j.message || 'Gagal', j.success);
    if (j.success) {
      setLama('');
      setBaru('');
    }
  };

  return (
    <>
      <form onSubmit={simpan} className={`${kartu} space-y-3`}>
        <h2 className="text-sm font-extrabold">Sandi Administrator</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            Sandi sekarang
            <input type="password" autoComplete="current-password" value={lama} onChange={(e) => setLama(e.target.value)} required className={isian} />
          </label>
          <label className={label}>
            Sandi baru (min. 6)
            <input type="password" autoComplete="new-password" value={baru} onChange={(e) => setBaru(e.target.value)} required minLength={6} className={isian} />
          </label>
        </div>
        <button type="submit" disabled={sibuk} className={tombol}>Ganti sandi</button>
      </form>

      <PinResetTotal onPesan={(teks, jenis) => beri(teks, jenis === 'success')} />
    </>
  );
}

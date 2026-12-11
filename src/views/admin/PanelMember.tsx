'use client';

import { useState } from 'react';
import type { ModeUsaha } from '@/shared/lib/mode';
import TabAkun from './TabAkun';
import { kartu, kirim, tombol, type Pesan, type Pusat } from './umum';

/** Bagian Edit member di luar formulir: siapkan database dan kelola akun member itu. */
export default function PanelMember({ member, pusat, beri, muatUlang }: { member: { id: number; nama: string; mode: ModeUsaha }; pusat: Pusat; beri: Pesan; muatUlang: () => void }) {
  const [sibuk, setSibuk] = useState(false);

  const siapkan = async () => {
    setSibuk(true);
    const j = await kirim(`/api/admin/membership/${member.id}/skema`, 'POST');
    setSibuk(false);
    beri(j.message || (j.success ? 'Database disiapkan' : 'Gagal menyiapkan database'), j.success);
  };

  return (
    <section aria-label={`Database dan akun ${member.nama}`} className={`${kartu} space-y-3`}>
      <div>
        <h2 className="text-sm font-extrabold">Database dan akun {member.nama}</h2>
        <p className="mt-1 text-xs text-slate-600">
          Database Supabase kosong perlu disiapkan sekali (tabel aplikasi). Setelah itu buat akun pertama member, misalnya Direktur Utama, di bawah.
          Tombol ini aman diulang: hanya pembaruan skema yang belum ada yang dijalankan.
        </p>
        <button type="button" disabled={sibuk} onClick={siapkan} className={`${tombol} mt-2`}>
          {sibuk ? 'Menyiapkan...' : 'Siapkan database'}
        </button>
      </div>
      <TabAkun pusat={pusat} beri={beri} muatUlang={muatUlang} member={{ id: member.id, mode: member.mode }} />
    </section>
  );
}
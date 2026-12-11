'use client';

// ============================================================
// ADMINISTRATOR CENTER — pusat kendali, terpisah dari aplikasi usaha.
// Tidak menampilkan data usaha. Akses dijaga middleware dan tiap API.
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import { signOut } from 'next-auth/react';
import { AlertTriangle, BadgeCheck, CalendarClock, DatabaseBackup, KeyRound, LogOut, Package, ShieldCheck, Users } from 'lucide-react';
import TombolTema from '@/shared/components/ui/TombolTema';
import { ROUTES } from '@/router/routes';
import TabMember from './TabMember';
import TabLangganan from './TabLangganan';
import TabAkun from './TabAkun';
import TabPaket from './TabPaket';
import TabBackup from './TabBackup';
import TabKeamanan from './TabKeamanan';
import ZonaBahaya from './ZonaBahaya';
import { kartu, kirim, type Pusat } from './umum';

const TAB = [
  { id: 'member', judul: 'Daftar Membership', ikon: BadgeCheck },
  { id: 'langganan', judul: 'Langganan', ikon: CalendarClock },
  { id: 'paket', judul: 'Pengaturan Paket', ikon: Package },
  { id: 'akun', judul: 'Akun', ikon: Users },
  { id: 'backup', judul: 'Backup', ikon: DatabaseBackup },
  { id: 'keamanan', judul: 'Keamanan', ikon: KeyRound },
  { id: 'bahaya', judul: 'Zona Bahaya', ikon: AlertTriangle },
] as const;

export default function AdminCenter() {
  const [tab, setTab] = useState<(typeof TAB)[number]['id']>('member');
  const [data, setData] = useState<Pusat | null>(null);
  const [pesan, setPesan] = useState<{ teks: string; ok: boolean } | null>(null);

  const muat = useCallback(async () => {
    const j = await kirim('/api/admin/pusat', 'GET');
    if (j.success) setData(j.data as Pusat);
    else setPesan({ teks: j.message || 'Gagal memuat', ok: false });
  }, []);

  useEffect(() => {
    // pengambilan data awal; setState terjadi sesudah await
    // eslint-disable-next-line react-hooks/set-state-in-effect
    muat();
    if (window.location.hash.startsWith('#backup')) setTab('backup');
  }, [muat]);

  const beri = (teks: string, ok: boolean) => setPesan({ teks, ok });

  return (
    <div className="min-h-[100dvh] bg-slate-100 text-slate-900">
      <header className="palet-asli bg-slate-950 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 shrink-0 text-violet-300" aria-hidden="true" />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold leading-tight">Administrator Center</h1>
              <p className="truncate text-xs text-slate-300">
                {data ? `${data.akunAktif} akun aktif${data.batasAkun ? ` dari ${data.batasAkun}` : ''}` : 'Memuat...'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
          <TombolTema className="border border-slate-700 hover:bg-slate-800" />
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: ROUTES.LOGIN })}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-semibold outline-none hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-violet-300"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> Keluar
          </button>
          </div>
        </div>
        <nav aria-label="Bagian Administrator" className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3">
          {TAB.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => {
                setTab(t.id);
                setPesan(null);
              }}
              className={`flex shrink-0 items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400 ${
                tab === t.id ? 'bg-slate-100 text-slate-900' : 'text-slate-300 hover:text-white'
              }`}
            >
              <t.ikon className="h-3.5 w-3.5" aria-hidden="true" /> {t.judul}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl space-y-3 p-3 sm:p-4">
        {pesan && (
          <p role="alert" className={`rounded-lg px-3 py-2 text-xs font-semibold ${pesan.ok ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'}`}>
            {pesan.teks}
          </p>
        )}
        {!data ? (
          <p className={`${kartu} text-sm text-slate-600`}>Memuat...</p>
        ) : tab === 'member' ? (
          <TabMember pusat={data} beri={beri} muatUlang={muat} />
        ) : tab === 'langganan' ? (
          <TabLangganan pusat={data} beri={beri} muatUlang={muat} />
        ) : tab === 'akun' ? (
          <TabAkun pusat={data} beri={beri} muatUlang={muat} />
        ) : tab === 'paket' ? (
          <TabPaket pusat={data} beri={beri} muatUlang={muat} />
        ) : tab === 'backup' ? (
          <TabBackup beri={beri} muatUlang={muat} />
        ) : tab === 'keamanan' ? (
          <TabKeamanan pusat={data} beri={beri} />
        ) : (
          <ZonaBahaya />
        )}
      </main>
    </div>
  );
}

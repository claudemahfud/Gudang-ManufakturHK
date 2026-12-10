'use client';

// Menu khusus Superuser (role utama Administrator) di halaman Pilih Mode.
// Hanya pintasan: setiap halaman tujuan tetap dijaga sendiri di server.
import Link from 'next/link';
import { AlertTriangle, History, KeyRound, ShieldCheck, Users } from 'lucide-react';
import { ROUTES } from '@/router/routes';
import { useDivision } from '@/shared/context/DivisionContext';

const MENU = [
  { href: ROUTES.USERS, judul: 'Kelola Akun', sub: 'Tambah, ubah, sandi', ikon: Users },
  { href: ROUTES.LOGS, judul: 'Log Aktivitas', sub: 'Jejak semua akun', ikon: History },
  { href: ROUTES.PROFILE, judul: 'PIN & Akun', sub: 'PIN Reset Total, sandi', ikon: KeyRound },
  { href: ROUTES.PENGATURAN_PERUSAHAAN, judul: 'Zona Bahaya', sub: 'Reset Total data', ikon: AlertTriangle, bahaya: true },
] as const;

export default function MenuSuperuser() {
  const { division, setDivision } = useDivision();
  // Halaman-halaman ini tidak ada di menu UMKM: bila perangkat masih menyimpan Mode UMKM,
  // pindah dulu agar tidak dilempar ke Beranda UMKM.
  const keluarDariUmkm = () => {
    if (division === 'UMKM') setDivision('MANUFAKTUR');
  };
  return (
    <section aria-labelledby="menu-superuser" className="shrink-0 rounded-2xl border border-violet-500/40 bg-slate-900/80 p-3 sm:p-4">
      <h3 id="menu-superuser" className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-white">
        <ShieldCheck className="w-4 h-4 text-violet-300" aria-hidden="true" />
        Administrator Center
      </h3>
      <ul className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
        {MENU.map((m) => {
          const bahaya = 'bahaya' in m;
          return (
            <li key={m.href}>
              <Link
                href={m.href}
                onClick={keluarDariUmkm}
                className={`flex h-full min-h-12 items-center gap-2.5 rounded-xl border px-3 py-2 touch-manipulation transition active:scale-[0.98] outline-none focus-visible:ring-2 focus-visible:ring-violet-300 ${
                  bahaya ? 'border-red-500/50 bg-red-950/40 hover:bg-red-950/70' : 'border-slate-700 bg-slate-950/60 hover:border-violet-400'
                }`}
              >
                <m.ikon className={`w-4 h-4 shrink-0 ${bahaya ? 'text-red-300' : 'text-violet-300'}`} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-white leading-tight">{m.judul}</span>
                  <span className={`block text-[11px] leading-tight ${bahaya ? 'text-red-200' : 'text-slate-300'}`}>{m.sub}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

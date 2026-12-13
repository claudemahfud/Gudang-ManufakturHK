'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import { jalurLogin } from '@/shared/lib/tenant-klien';
import { useDivision, DivisionMode } from '@/shared/context/DivisionContext';
import { ROUTES } from '@/router/routes';
import {
  Construction,
  Factory,
  Coffee,
  Boxes,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Package,
  Receipt,
  LogOut,
  Sparkles,
} from 'lucide-react';
import { modeDiizinkan } from '@/shared/lib/mode';
import { useKunci } from '@/shared/lib/pakai-kunci';

export default function SelectMode() {
  const router = useRouter();
  const { data: session } = useSession();
  const { setDivision } = useDivision();
  const [selected, setSelected] = useState<DivisionMode | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Jika akun Bawahan yang divisinya sudah ditentukan di awal, auto-redirect ke Dashboard
  useEffect(() => {
    const divisiAssigned = (session?.user as any)?.divisiAssigned;
    if (divisiAssigned && divisiAssigned !== 'ALL') {
      setDivision(divisiAssigned);
      router.replace(ROUTES.DASHBOARD);
    }
  }, [session, router, setDivision]);

  const userName = session?.user?.name || 'Administrator';
  const userRole = (session?.user as any)?.role || 'Petugas';
  const bolehUmkm = modeDiizinkan(session?.user as { role?: string } | undefined, 'UMKM') === 'UMKM';
  const bolehSewa = modeDiizinkan(session?.user as { role?: string; divisiAssigned?: string } | undefined, 'SEWA') === 'SEWA';
  const kunci = useKunci();

  const handleSelect = (mode: DivisionMode) => {
    setSelected(mode);
    setSubmitting(true);
    setDivision(mode);

    // Animasi transisi halus menuju dashboard
    setTimeout(() => {
      router.push(ROUTES.DASHBOARD);
      router.refresh();
    }, 400);
  };

  return (
    <div className="palet-asli h-[100dvh] bg-slate-950 text-slate-100 flex flex-col justify-between px-4 py-3 sm:p-6 select-none relative overflow-hidden">
      {/* Background Subtle Gradient Blobs */}
      <div className="absolute -top-24 left-1/4 w-80 h-80 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 right-1/4 w-80 h-80 bg-emerald-600/10 rounded-full blur-3xl pointer-events-none" />

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between max-w-4xl mx-auto w-full shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white text-slate-950 flex items-center justify-center font-bold shadow-md shrink-0">
            <Boxes className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-bold tracking-tight text-white leading-tight truncate">
              Gudang Manufaktur & F&B Hub
            </h1>
            <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium truncate">
              {userName} · {userRole}
            </p>
          </div>
        </div>

        <button
          onClick={() => signOut({ callbackUrl: jalurLogin() })}
          className="h-9 flex items-center gap-1.5 px-3 rounded-xl border border-slate-800 bg-slate-900/80 text-slate-300 hover:text-white hover:border-slate-700 transition-all text-xs font-semibold shrink-0 touch-manipulation active:scale-95"
          title="Keluar dari Akun"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar</span>
        </button>
      </header>

      {/* Main Choice Section — Fits 1 Smartphone Viewport Without Scroll */}
      {/* "safe center": bila layar pendek, isi bisa digulir tanpa bagian atas terpotong */}
      <main className="relative z-10 max-w-4xl mx-auto w-full flex-1 min-h-0 overflow-y-auto flex flex-col [justify-content:safe_center] gap-3 sm:gap-5 py-2">
        <div className="text-center max-w-xl mx-auto shrink-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-[10px] sm:text-xs text-slate-300 mb-1.5">
            <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400" />
            <span>Satu Akun · Data Terisolasi Penuh</span>
          </div>
          <h2 className="text-xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
            Pilih Mode Operasional
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-400 mt-1 leading-snug">
            Stok, penjualan, dan keuangan tiap divisi berjalan mandiri.
          </p>
        </div>

        {/* 2 Action Cards */}
        <section aria-label="Pilihan Divisi" className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5">
          {/* CARD 1: MANUFAKTUR */}
          <article
            hidden={kunci.includes('MODE:MANUFAKTUR')}
            onClick={() => !submitting && handleSelect('MANUFAKTUR')}
            className={`group cursor-pointer relative rounded-2xl sm:rounded-3xl p-4 sm:p-6 border transition-all duration-200 flex flex-col justify-between touch-manipulation active:scale-[0.99] ${
              selected === 'MANUFAKTUR'
                ? 'bg-slate-900 border-blue-400 ring-2 ring-blue-400/60 shadow-xl'
                : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 hover:bg-slate-900'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-2.5 sm:mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-blue-600/20 text-blue-400 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-colors shrink-0">
                    <Factory className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="min-w-0">
                    <span className="inline-block text-[10px] font-bold tracking-wider uppercase text-blue-400">
                      Jalur 1 · Pabrik & Distribusi
                    </span>
                    <h3 className="text-base sm:text-xl font-extrabold text-white group-hover:text-blue-400 transition-colors leading-tight truncate">
                      Divisi Manufaktur
                    </h3>
                  </div>
                </div>
              </div>

              <p className="text-[11px] sm:text-xs text-slate-400 leading-relaxed line-clamp-2">
                Gudang industri, stok karton/bal/pcs, surat jalan logistik, PO loading, dan kasir grosir.
              </p>

              <div className="hidden sm:grid grid-cols-2 gap-2 mt-4 pt-3.5 border-t border-slate-800/80 text-[11px] text-slate-300">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="truncate">Stok Karton & Bal</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="truncate">Surat Jalan & PO</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="truncate">Kasir POS 58mm</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="truncate">Laba & Margin</span>
                </div>
              </div>
            </div>

            <div className="mt-3 sm:mt-5">
              <button
                type="button"
                disabled={submitting}
                className={`w-full h-10 sm:h-11 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                  selected === 'MANUFAKTUR'
                    ? 'bg-blue-500 text-white'
                    : 'bg-slate-800 text-white group-hover:bg-blue-600'
                }`}
              >
                <span>Masuk Manufaktur</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>
          </article>

          {/* CARD 2: FOOD AND BEVERAGES */}
          <article
            hidden={kunci.includes('MODE:FNB')}
            onClick={() => !submitting && handleSelect('FNB')}
            className={`group cursor-pointer relative rounded-2xl sm:rounded-3xl p-4 sm:p-6 border transition-all duration-200 flex flex-col justify-between touch-manipulation active:scale-[0.99] ${
              selected === 'FNB'
                ? 'bg-slate-900 border-emerald-400 ring-2 ring-emerald-400/60 shadow-xl'
                : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 hover:bg-slate-900'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-2.5 sm:mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors shrink-0">
                    <Coffee className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="min-w-0">
                    <span className="inline-block text-[10px] font-bold tracking-wider uppercase text-emerald-400">
                      Jalur 2 · Cafe, Resto & Bakery
                    </span>
                    <h3 className="text-base sm:text-xl font-extrabold text-white group-hover:text-emerald-400 transition-colors leading-tight truncate">
                      Divisi Food & Beverages
                    </h3>
                  </div>
                </div>
              </div>

              <p className="text-[11px] sm:text-xs text-slate-400 leading-relaxed line-clamp-2">
                Bahan baku (gram/ml/porsi), kalkulator HPP & resep BOM, POS cafe, dan cash opname.
              </p>

              <div className="hidden sm:grid grid-cols-2 gap-2 mt-4 pt-3.5 border-t border-slate-800/80 text-[11px] text-slate-300">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Bahan Baku Cafe</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Resep HPP (BOM)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">POS Potong Stok</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Cash Opname Laci</span>
                </div>
              </div>
            </div>

            <div className="mt-3 sm:mt-5">
              <button
                type="button"
                disabled={submitting}
                className={`w-full h-10 sm:h-11 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                  selected === 'FNB'
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-800 text-white group-hover:bg-emerald-600'
                }`}
              >
                <span>Masuk Food & Beverages</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>
          </article>

          {bolehUmkm && !kunci.includes('MODE:UMKM') && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSelect('UMKM')}
              className={`md:col-span-2 flex items-center gap-3 rounded-2xl border p-4 text-left transition touch-manipulation active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-amber-400 outline-none ${
                selected === 'UMKM' ? 'bg-slate-900 border-amber-400 ring-2 ring-amber-400/60' : 'bg-slate-900/80 border-slate-800 hover:border-slate-600'
              }`}
            >
              <span className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                <Package className="w-5 h-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-extrabold text-white leading-tight">Gudang UMKM</span>
                <span className="block text-[11px] sm:text-xs text-slate-300">Usaha rumahan: barang, penjualan, hutang, uang, dan laba.</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-300 shrink-0" />
            </button>
          )}

          {bolehSewa && !kunci.includes('MODE:SEWA') && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSelect('SEWA')}
              className={`md:col-span-2 flex items-center gap-3 rounded-2xl border p-4 text-left transition touch-manipulation active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-violet-400 outline-none ${
                selected === 'SEWA' ? 'bg-slate-900 border-violet-400 ring-2 ring-violet-400/60' : 'bg-slate-900/80 border-slate-800 hover:border-slate-600'
              }`}
            >
              <span className="w-10 h-10 rounded-xl bg-violet-500/20 text-violet-300 flex items-center justify-center shrink-0">
                <Construction className="w-5 h-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-extrabold text-white leading-tight">Persewaan Alat &amp; Material</span>
                <span className="block text-[11px] sm:text-xs text-slate-300">Alat berat dan alat kecil, rak gudang, angsuran, dan uang.</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-300 shrink-0" />
            </button>
          )}
        </section>
      </main>

      {/* Bottom Note */}
      <footer className="relative z-10 text-center max-w-4xl mx-auto w-full pt-2 border-t border-slate-900/80 text-[10px] sm:text-[11px] text-slate-500 shrink-0">
        <p>Mode terkunci selama sesi aktif · Logout untuk berpindah mode.</p>
      </footer>
    </div>
  );
}

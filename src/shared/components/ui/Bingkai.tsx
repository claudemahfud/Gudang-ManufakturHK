'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/** Bingkai modal standar: judul, sub-judul, tombol tutup, Esc untuk menutup. */
export default function Bingkai({
  judul,
  sub,
  onClose,
  children,
  lebar = 'max-w-xl',
}: {
  judul: string;
  sub: string;
  onClose: () => void;
  children: React.ReactNode;
  lebar?: string;
}) {
  const kotak = useRef<HTMLDivElement>(null);

  // fokus masuk ke dialog saat dibuka dan kembali ke tombol pemicu saat ditutup
  useEffect(() => {
    const semula = document.activeElement as HTMLElement | null;
    const el = kotak.current;
    if (el && !el.contains(document.activeElement)) el.focus();
    // Tab berputar di dalam dialog
    const tab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !el) return;
      const fokus = [...el.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => !x.matches(':disabled'));
      if (!fokus.length) return;
      const awal = fokus[0];
      const akhir = fokus[fokus.length - 1];
      const kini = document.activeElement;
      if (e.shiftKey && (kini === awal || kini === el)) {
        e.preventDefault();
        akhir.focus();
      } else if (!e.shiftKey && kini === akhir) {
        e.preventDefault();
        awal.focus();
      }
    };
    el?.addEventListener('keydown', tab);
    return () => {
      el?.removeEventListener('keydown', tab);
      semula?.focus();
    };
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-x-hidden bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        ref={kotak}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={judul}
        className={`bg-slate-50 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full ${lebar} max-h-[94dvh] sm:max-h-[92vh] flex flex-col overflow-hidden border border-slate-200/80 animate-in fade-in slide-in-from-bottom-4 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200`}
      >
        <div className="px-5 sm:px-6 py-4 bg-slate-900 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">{judul}</h2>
            {sub && <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{sub}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition shrink-0 touch-manipulation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

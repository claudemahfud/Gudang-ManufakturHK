'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useJalur } from '@/shared/lib/tenant-klien';
import { Hand, RefreshCw, Sparkles, X, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import {
  SKALA_STEPS,
  bacaSkalaSentuh,
  getarRingan,
  jarak2Jari,
  sebaranJari,
  terapkanSkalaSentuh,
  titikTengah,
  type GestureEventInfo,
} from '@/shared/lib/multi-touch';
import { ROUTES } from '@/router/routes';

const QUICK_ROUTES = [
  ROUTES.DASHBOARD,
  ROUTES.INVENTORY,
  ROUTES.BARANG_MASUK,
  ROUTES.BARANG_KELUAR,
];

interface TouchGestureLayerProps {
  mainRef: React.RefObject<HTMLElement | null>;
  onToggleSidebar: () => void;
}

export default function TouchGestureLayer({ mainRef, onToggleSidebar }: TouchGestureLayerProps) {
  const router = useRouter();
  const pathname = useJalur();

  const [hud, setHud] = useState<GestureEventInfo | null>(null);
  const [pullY, setPullY] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const [skala, setSkala] = useState<number>(1);
  const hudTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showHud = (ikon: string, label: string) => {
    setHud({ ikon, label });
    getarRingan(14);
    if (hudTimer.current) clearTimeout(hudTimer.current);
    hudTimer.current = setTimeout(() => setHud(null), 1600);
  };

  useEffect(() => {
    const s = bacaSkalaSentuh();
    setSkala(s);
    terapkanSkalaSentuh(s);
  }, []);

  useEffect(() => {
    const openGuide = () => setGuideOpen(true);
    window.addEventListener('app:buka-panduan-gestur', openGuide);
    return () => window.removeEventListener('app:buka-panduan-gestur', openGuide);
  }, []);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;

    let maxFingers = 0;
    let startCenter = { x: 0, y: 0 };
    let startTime = 0;
    let startDist2 = 0;
    let startSpread = 0;
    let pulling = false;
    let pullDist = 0;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let gestureHandled = false;

    const clearHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      const count = e.touches.length;
      if (count > maxFingers) maxFingers = count;
      startCenter = titikTengah(e.touches);
      startTime = Date.now();
      gestureHandled = false;

      if (count === 1) {
        pulling = el.scrollTop <= 2;
        pullDist = 0;
        // 1-Jari Hold (580ms diam): tampilkan info cepat / buka panduan jika tahan di area kosong
        clearHold();
        const target = e.target as HTMLElement | null;
        if (target && !target.closest('input, select, textarea, button, a')) {
          holdTimer = setTimeout(() => {
            if (!gestureHandled && maxFingers === 1) {
              getarRingan(20);
              const holdLabel = target.closest('[data-hold-info]')?.getAttribute('data-hold-info');
              if (holdLabel) showHud('👆', holdLabel);
            }
          }, 580);
        }
      } else {
        clearHold();
        pulling = false;
        setPullY(0);
        if (count === 2) {
          startDist2 = jarak2Jari(e.touches[0], e.touches[1]);
        } else if (count >= 3) {
          startSpread = sebaranJari(e.touches);
        }
      }

      // 5-Jari langsung buka Panel Gestur
      if (count >= 5 && !gestureHandled) {
        gestureHandled = true;
        showHud('🖐', '5 Jari: Panel Gestur Sentuh');
        setGuideOpen(true);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const count = e.touches.length;
      const cur = titikTengah(e.touches);
      const dx = cur.x - startCenter.x;
      const dy = cur.y - startCenter.y;

      if (Math.hypot(dx, dy) > 12) clearHold();

      // 1-Jari Pull-to-Refresh di posisi paling atas
      if (count === 1 && maxFingers === 1 && pulling && el.scrollTop <= 0 && dy > 10) {
        pullDist = Math.min(96, dy * 0.55);
        setPullY(pullDist);
        return;
      }

      if (gestureHandled) return;

      // 2-Jari Cubit (Pinch In / Pinch Out -> ubah Skala UI Sentuh)
      if (count === 2 && startDist2 > 0) {
        const dist = jarak2Jari(e.touches[0], e.touches[1]);
        const delta = dist - startDist2;
        if (Math.abs(delta) > 55) {
          gestureHandled = true;
          setSkala((prev) => {
            const idx = SKALA_STEPS.indexOf(prev as (typeof SKALA_STEPS)[number]);
            const curIdx = idx === -1 ? 1 : idx;
            const nextIdx = delta > 0 ? Math.min(SKALA_STEPS.length - 1, curIdx + 1) : Math.max(0, curIdx - 1);
            const next = SKALA_STEPS[nextIdx];
            terapkanSkalaSentuh(next);
            showHud(delta > 0 ? '🤏' : '🤏', `Cubit 2 Jari: Skala ${Math.round(next * 100)}%`);
            return next;
          });
        }
      }

      // 4-Jari Cubit -> Kembali ke Dashboard
      if (count === 4 && startSpread > 0) {
        const spread = sebaranJari(e.touches);
        if (startSpread - spread > 45) {
          gestureHandled = true;
          showHud('🖖', 'Cubit 4 Jari: Ke Dashboard');
          router.push(ROUTES.DASHBOARD);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      clearHold();

      // Eksekusi Pull-to-Refresh
      if (pulling && pullDist >= 64) {
        setPullY(0);
        pulling = false;
        pullDist = 0;
        showHud('👇', 'Tarik 1 Jari: Memuat Ulang Data');
        window.dispatchEvent(new Event('app:pintasan-sinkron'));
        router.refresh();
      } else if (pullY > 0) {
        setPullY(0);
      }

      if (e.touches.length > 0) return; // tunggu semua jari terangkat

      const elapsed = Date.now() - startTime;
      const endCenter = titikTengah(e.changedTouches);
      const dx = endCenter.x - startCenter.x;
      const dy = endCenter.y - startCenter.y;

      if (!gestureHandled && elapsed < 700) {
        if (maxFingers === 2 && Math.abs(dx) > 85 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx > 0) {
            showHud('✌', 'Geser 2 Jari: Halaman Sebelumnya');
            window.history.back();
          } else {
            showHud('✌', 'Geser 2 Jari: Halaman Berikutnya');
            window.history.forward();
          }
        } else if (maxFingers === 3) {
          if (dy < -75 && Math.abs(dy) > Math.abs(dx) * 1.3) {
            showHud('🤟', 'Geser 3 Jari Atas: Kembali ke Puncak');
            el.scrollTo({ top: 0, behavior: 'smooth' });
          } else if (dy > 75 && Math.abs(dy) > Math.abs(dx) * 1.3) {
            showHud('🤟', 'Geser 3 Jari Bawah: Jelajah Modul');
            window.dispatchEvent(new Event('app:buka-mega-menu'));
          } else if (Math.hypot(dx, dy) < 20 && elapsed < 320) {
            showHud('🤟', 'Ketuk 3 Jari: Buka/Tutup Sidebar');
            onToggleSidebar();
          }
        } else if (maxFingers === 4 && Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          const curIdx = QUICK_ROUTES.indexOf(pathname as (typeof QUICK_ROUTES)[number]);
          const base = curIdx === -1 ? 0 : curIdx;
          const nextIdx = dx < 0 ? (base + 1) % QUICK_ROUTES.length : (base - 1 + QUICK_ROUTES.length) % QUICK_ROUTES.length;
          showHud('🖖', 'Geser 4 Jari: Pindah Modul Cepat');
          router.push(QUICK_ROUTES[nextIdx]);
        }
      }

      maxFingers = 0;
      startDist2 = 0;
      startSpread = 0;
      pulling = false;
      pullDist = 0;
      gestureHandled = false;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      clearHold();
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [mainRef, onToggleSidebar, pathname, pullY, router]);

  return (
    <>
      {/* Indikator Pull-to-Refresh 1 Jari */}
      {pullY > 12 && (
        <div
          style={{ transform: `translate3d(-50%, ${Math.min(72, pullY)}px, 0)` }}
          className="fixed left-1/2 top-16 z-40 flex items-center gap-2 rounded-full bg-slate-900/90 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-md pointer-events-none"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${pullY >= 64 ? 'animate-spin text-emerald-400' : ''}`} />
          <span>{pullY >= 64 ? 'Lepas untuk segarkan' : 'Tarik untuk segarkan'}</span>
        </div>
      )}

      {/* HUD Umpan Balik Gestur Multi-Touch */}
      {hud && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-20 z-[85] -translate-x-1/2 flex items-center gap-2 rounded-full bg-slate-900/95 px-4 py-2 text-xs font-bold text-white shadow-xl ring-1 ring-white/15 backdrop-blur-md animate-in fade-in zoom-in-95 duration-150 pointer-events-none"
        >
          <span className="text-base leading-none">{hud.ikon}</span>
          <span>{hud.label}</span>
        </div>
      )}

      {/* Modal Panduan & Kontrol Gestur Sentuh (5 Jari) */}
      {guideOpen && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Panduan Gestur Sentuh 1 hingga 5 Jari"
            className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden max-h-[90dvh] flex flex-col"
          >
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center">
                  <Hand className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold">Kontrol &amp; Gestur Sentuh (1–5 Jari)</h2>
                  <p className="text-[11px] text-slate-400">Khusus Smartphone &amp; Tablet Touchscreen</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/10 text-slate-300 hover:text-white flex items-center justify-center"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              {/* Kontrol Skala UI Sentuh */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-900">Skala Tampilan Sentuh</div>
                  <div className="text-[11px] text-slate-500">Atau cubit 2 jari di layar</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const i = Math.max(0, SKALA_STEPS.indexOf(skala as (typeof SKALA_STEPS)[number]) - 1);
                      const next = SKALA_STEPS[i];
                      setSkala(next);
                      terapkanSkalaSentuh(next);
                    }}
                    className="h-9 w-9 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-700"
                    aria-label="Perkecil tampilan"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="min-w-[3.5rem] text-center text-xs font-extrabold tabular-nums text-slate-900">
                    {Math.round(skala * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = SKALA_STEPS.indexOf(skala as (typeof SKALA_STEPS)[number]);
                      const i = Math.min(SKALA_STEPS.length - 1, (cur === -1 ? 1 : cur) + 1);
                      const next = SKALA_STEPS[i];
                      setSkala(next);
                      terapkanSkalaSentuh(next);
                    }}
                    className="h-9 w-9 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-700"
                    aria-label="Perbesar tampilan"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSkala(1);
                      terapkanSkalaSentuh(1);
                    }}
                    className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold text-slate-600 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                </div>
              </div>

              {/* Daftar Gestur 1 - 5 Jari */}
              <div className="space-y-2 text-xs">
                {[
                  { jari: '1 Jari', gestur: 'Tarik Bawah (di puncak)', aksi: 'Segarkan data halaman aktif' },
                  { jari: '1 Jari', gestur: 'Geser Tepi Kiri ↔ Kanan', aksi: 'Buka / Tutup Sidebar Navigasi' },
                  { jari: '1 Jari', gestur: 'Slide Toast Kiri / Kanan / Atas', aksi: 'Buang notifikasi mengambang seketika' },
                  { jari: '2 Jari', gestur: 'Cubit (Pinch In / Out)', aksi: 'Ubah skala tampilan (90% – 120%)' },
                  { jari: '2 Jari', gestur: 'Geser Kiri / Kanan', aksi: 'Navigasi Halaman Sebelumnya / Berikutnya' },
                  { jari: '3 Jari', gestur: 'Geser Atas / Bawah', aksi: 'Ke Puncak Halaman / Buka Jelajah Modul' },
                  { jari: '3 Jari', gestur: 'Ketuk 3 Jari', aksi: 'Buka / Tutup Sidebar' },
                  { jari: '4 Jari', gestur: 'Geser Kiri / Kanan', aksi: 'Pindah cepat antar modul utama' },
                  { jari: '4 Jari', gestur: 'Cubit 4 Jari', aksi: 'Langsung kembali ke Dashboard' },
                  { jari: '5 Jari', gestur: 'Sentuh / Cubit 5 Jari', aksi: 'Buka Panel Gestur Sentuh ini' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 font-extrabold text-[10px] shrink-0">
                        {item.jari}
                      </span>
                      <span className="font-bold text-slate-800 truncate">{item.gestur}</span>
                    </div>
                    <span className="text-[11px] text-slate-500 text-right">{item.aksi}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="h-11 w-full sm:w-auto px-5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span>Mengerti</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

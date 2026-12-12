'use client';

import { useCallback, useEffect, useState } from 'react';
import { FormBukaShift, FormTutupShift, type ShiftBerjalan } from '@/shared/components/pos/ShiftKasir';

/** Kasir F&B: status shift di atas keranjang, buka dan tutup shift di sini. Berjualan tanpa shift tetap boleh. */
export default function BarShift({ cabang }: { cabang: string }) {
  const [shift, setShift] = useState<ShiftBerjalan | null | undefined>(undefined);
  const [petty, setPetty] = useState<number | null>(null);
  const [pimpinan, setPimpinan] = useState(false);
  const [tutup, setTutup] = useState(false);

  const muat = useCallback(
    () =>
      fetch(`/api/fnb/cash-opname?cabang=${encodeURIComponent(cabang)}`)
        .then((r) => r.json())
        .then((j) => {
          if (!j?.success) return;
          setShift((j.terbuka as ShiftBerjalan[]).find((s) => s.milikSaya) ?? null);
          setPetty(j.petty ?? null);
          setPimpinan(Boolean(j.pimpinan));
        })
        .catch(() => {}),
    [cabang]
  );
  useEffect(() => {
    muat();
  }, [muat]);

  if (shift === undefined) return null;
  return (
    <div className="px-3 py-2 border-b border-slate-800 bg-slate-900/40">
      {shift ? (
        <p className="text-[11px] text-slate-300">
          {shift.shift} · {shift.cabang} · buka {new Date(shift.tanggal).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
          {shift.cabang !== cabang && <span className="text-amber-300"> · penjualan cabang {cabang} tidak masuk shift ini</span>}
          <button type="button" onClick={() => { muat(); setTutup(true); }} className="ml-2 font-bold text-emerald-400 underline">
            Tutup shift
          </button>
        </p>
      ) : (
        <FormBukaShift cabang={cabang} gelap petty={petty} pimpinan={pimpinan} onSelesai={muat} />
      )}
      {shift && tutup && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3" role="dialog" aria-modal="true" aria-label="Tutup shift">
          <div className="max-h-full w-full max-w-2xl overflow-y-auto">
            <FormTutupShift shift={shift} onSelesai={() => { setTutup(false); muat(); }} />
            <button type="button" onClick={() => setTutup(false)} className="mt-2 w-full rounded-xl bg-slate-800 py-2 text-xs font-bold text-slate-200">
              Batal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

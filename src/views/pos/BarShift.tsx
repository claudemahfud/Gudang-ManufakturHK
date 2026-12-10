'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FormBukaShift, type ShiftBerjalan } from '@/shared/components/pos/ShiftKasir';
import { ROUTES } from '@/router/routes';

/** Kasir F&B: status shift di atas keranjang. Berjualan tanpa shift tetap boleh. */
export default function BarShift({ cabang }: { cabang: string }) {
  const [shift, setShift] = useState<ShiftBerjalan | null | undefined>(undefined);

  const muat = useCallback(
    () =>
      fetch('/api/fnb/cash-opname')
        .then((r) => r.json())
        .then((j) => j?.success && setShift((j.terbuka as ShiftBerjalan[]).find((s) => s.milikSaya) ?? null))
        .catch(() => {}),
    []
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
          <Link href={ROUTES.CASH_OPNAME} className="ml-2 font-bold text-emerald-400 underline">
            Tutup shift
          </Link>
        </p>
      ) : (
        <FormBukaShift cabang={cabang} gelap onSelesai={muat} />
      )}
    </div>
  );
}

import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

const WARNA = {
  emerald: 'bg-emerald-50 text-emerald-600',
  teal: 'bg-teal-50 text-teal-600',
  blue: 'bg-blue-50 text-blue-600',
  indigo: 'bg-indigo-50 text-indigo-600',
  violet: 'bg-violet-50 text-violet-600',
  amber: 'bg-amber-50 text-amber-600',
  red: 'bg-red-50 text-red-600',
  slate: 'bg-slate-100 text-slate-600',
} as const;

const NADA = {
  baik: 'text-emerald-600',
  waspada: 'text-amber-700',
  buruk: 'text-red-600',
  netral: 'text-gray-500',
} as const;

export type WarnaStat = keyof typeof WARNA;

/**
 * Kartu angka kunci: ikon bulat di kiri, label kecil, nilai besar, keterangan berwarna.
 * Dipakai di semua mode agar baris ringkasan tiap halaman seragam. `href` menjadikannya tautan.
 */
export default function KartuStat({
  ikon: Ikon,
  warna = 'emerald',
  label,
  nilai,
  sub,
  nada = 'netral',
  memuat,
  href,
}: {
  ikon: LucideIcon;
  warna?: WarnaStat;
  label: string;
  nilai: React.ReactNode;
  sub?: React.ReactNode;
  nada?: keyof typeof NADA;
  memuat?: boolean;
  href?: string;
}) {
  const isi = (
    <>
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${WARNA[warna]}`}>
        <Ikon className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-gray-500">{label}</span>
        {memuat ? (
          <span className="mt-1 block h-6 w-24 animate-pulse rounded bg-gray-200" />
        ) : (
          <span className="block break-words text-xl font-extrabold tabular-nums tracking-tight text-gray-900">{nilai}</span>
        )}
        {sub && <span className={`mt-0.5 block text-[11px] font-semibold ${NADA[nada]}`}>{sub}</span>}
      </span>
    </>
  );
  const kelas = 'flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:shadow-md';
  return href ? (
    <Link href={href} className={`${kelas} outline-none focus-visible:ring-2 focus-visible:ring-emerald-400`}>
      {isi}
    </Link>
  ) : (
    <div className={kelas}>{isi}</div>
  );
}

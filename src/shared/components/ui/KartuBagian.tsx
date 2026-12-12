import Link from 'next/link';

/** Kartu bagian halaman: judul + keterangan di kiri, tautan "Lihat semua" di kanan, isi di bawahnya. */
export default function KartuBagian({
  judul,
  sub,
  aksi,
  children,
  className = '',
}: {
  judul: React.ReactNode;
  sub?: React.ReactNode;
  aksi?: { teks: string; href: string };
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-gray-100 bg-white p-5 shadow-sm ${className}`}>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-gray-900">{judul}</h2>
          {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
        </div>
        {aksi && (
          <Link href={aksi.href} className="shrink-0 rounded text-xs font-bold text-emerald-700 outline-none hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-400">
            {aksi.teks} &rarr;
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

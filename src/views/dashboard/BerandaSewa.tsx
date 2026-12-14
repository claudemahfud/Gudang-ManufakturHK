'use client';

// Beranda Mode Persewaan: daftar kerja hari ini, lalu ringkasan. Isinya sudah disaring per role di server.
import Link from 'next/link';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah } from '@/shared/lib/utils';
import { Galat, kartu, Kosong, Lencana, useMuat } from '@/views/sewa/bersama';

interface Data {
  kerja: { judul: string; isi: string; href: string; genting: boolean }[];
  unit: { tersedia: number; disewa: number; servis: number; belumSiap: number; diLuar: number } | null;
  uang: { uangKita: number; akanDiterima: number; harusDibayarBulanIni: number } | null;
}

export default function BerandaSewa() {
  const { data, galat, muat } = useMuat<Data>('/api/sewa/beranda');
  if (!data) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat Beranda..." />;
  const angka = [
    ...(data.unit ? [['Tersedia', String(data.unit.tersedia), '/alat'], ['Disewa', String(data.unit.disewa), '/alat'], ['Servis', String(data.unit.servis), '/servis'], ['Belum siap', String(data.unit.belumSiap), '/alat'], ['Di luar gudang', String(data.unit.diLuar), '/alat?tab=lokasi']] : []),
    ...(data.uang ? [['Uang kita', formatRupiah(data.uang.uangKita), '/uang'], ['Akan diterima', formatRupiah(data.uang.akanDiterima), '/piutang'], ['Harus dibayar bulan ini', formatRupiah(data.uang.harusDibayarBulanIni), '/hutang']] : []),
  ];
  return (
    <div className="space-y-4">
      <HeaderHalaman judul="Beranda" sub="Yang perlu dikerjakan hari ini." />
      <section aria-label="Kerja hari ini" className="space-y-2">
        <h2 className="text-sm font-black text-slate-900">Kerja hari ini</h2>
        {data.kerja.length === 0 && <Kosong>Tidak ada pekerjaan yang menunggu.</Kosong>}
        {data.kerja.map((k, i) => (
          <Link key={`${k.href}-${i}`} href={k.href} className={`${kartu} flex min-h-14 items-center justify-between gap-3 hover:border-emerald-500 ${k.genting ? 'border-red-300' : ''}`}>
            <span className="min-w-0 text-sm"><span className="block font-bold text-slate-900">{k.judul}</span><span className="text-slate-600">{k.isi}</span></span>
            {k.genting ? <Lencana warna="merah">Segera</Lencana> : <span className="text-sm font-bold text-emerald-800">Buka</span>}
          </Link>
        ))}
      </section>
      {angka.length > 0 && (
        <section aria-label="Ringkasan" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {angka.map(([nama, nilai, href]) => (
            <Link key={nama} href={href} className={`${kartu} block hover:border-emerald-500`}>
              <span className="block text-xs font-bold text-slate-600">{nama}</span>
              <span className="mt-1 block break-words text-lg font-black tabular-nums text-slate-900">{nilai}</span>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}

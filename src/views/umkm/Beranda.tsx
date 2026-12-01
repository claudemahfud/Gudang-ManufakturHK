'use client';

// Beranda Mode UMKM.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah } from '@/shared/lib/utils';
import { kartu } from './bersama';

interface Data {
  omsetHariIni: number;
  labaKotorHariIni: number;
  uangMasuk: number;
  uangKeluar: number;
  saldo: { tunai: number; transfer: number; qris: number };
  hutang: number;
  piutang: number;
  menipis: { sku: string; nama: string; stok: number }[];
  saldoAwalSelesai: boolean;
}

const AKSI = [
  ['/penjualan', 'Jual Barang'],
  ['/barang-masuk', 'Barang Masuk'],
  ['/pengeluaran', 'Pengeluaran'],
  ['/stock-balancing', 'Stock Balancing'],
] as const;

const LANGKAH = [
  ['/inventory', 'Daftarkan barang di Master Barang (nama, satuan, harga jual)'],
  ['/saldo-awal', 'Isi Saldo Awal: stok, uang, hutang lama, dan bon pelanggan'],
  ['/saldo-awal', 'Tekan "Tandai selesai" bila semua yang diingat sudah dicatat'],
] as const;

export default function BerandaUmkm() {
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState('');
  useEffect(() => {
    fetch('/api/beranda-umkm')
      .then((r) => r.json())
      .then((j) => (j.success ? setData(j.data) : setGalat(j.message || 'Gagal memuat Beranda')))
      .catch(() => setGalat('Gagal memuat Beranda'));
  }, []);

  const angka = (judul: string, nilai: number, href: string) => (
    <Link href={href} className={`${kartu} block hover:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-400 outline-none`}>
      <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">{judul}</span>
      <span className={`mt-1 block text-lg font-black tabular-nums ${nilai < 0 ? 'text-red-700' : 'text-slate-900'}`}>{formatRupiah(nilai)}</span>
    </Link>
  );

  return (
    <div className="space-y-4">
      <HeaderHalaman judul="Beranda" sub="Ringkasan usaha hari ini." />
      <nav aria-label="Aksi cepat" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {AKSI.map(([href, teks]) => (
          <Link key={href} href={href} className="flex h-12 items-center justify-center rounded-xl bg-emerald-700 text-sm font-bold text-white hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-400 outline-none">
            {teks}
          </Link>
        ))}
      </nav>

      {galat && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">{galat}</p>}
      {!data && !galat && <MemuatProgres teks="Memuat ringkasan..." />}

      {data && (
        <>
          {!data.saldoAwalSelesai && (
            <section aria-label="Mulai dari sini" className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
              <h2 className="text-sm font-extrabold text-amber-950">Mulai dari sini</h2>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-amber-950">
                {LANGKAH.map(([href, teks]) => (
                  <li key={teks}><Link href={href} className="underline underline-offset-2">{teks}</Link></li>
                ))}
              </ol>
            </section>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {angka('Penjualan hari ini', data.omsetHariIni, '/laporan-penjualan')}
            {angka('Laba kotor hari ini', data.labaKotorHariIni, '/laporan-penjualan')}
            {angka('Uang masuk hari ini', data.uangMasuk, '/uang')}
            {angka('Uang keluar hari ini', data.uangKeluar, '/uang')}
            {angka('Tunai', data.saldo.tunai, '/uang')}
            {angka('Bank', data.saldo.transfer, '/uang')}
            {angka('QRIS', data.saldo.qris, '/uang')}
            {angka('Hutang ke suplier', data.hutang, '/hutang')}
            {angka('Bon pelanggan', data.piutang, '/piutang')}
          </div>
          <section aria-label="Stok menipis" className={kartu}>
            <h2 className="text-sm font-extrabold text-slate-900">Stok menipis</h2>
            {data.menipis.length === 0 ? (
              <p className="mt-1 text-sm text-slate-600">Tidak ada stok yang menipis.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {data.menipis.map((m) => (
                  <li key={m.sku} className="flex justify-between gap-3 py-2 text-sm">
                    <span className="font-semibold text-slate-900">{m.nama}</span>
                    <span className="font-bold tabular-nums text-red-700">{m.stok} pcs</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

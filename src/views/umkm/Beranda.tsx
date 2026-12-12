'use client';

// Beranda Mode UMKM.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, Banknote, HandCoins, Landmark, QrCode, Receipt, ShoppingCart, TrendingUp } from 'lucide-react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import KartuBagian from '@/shared/components/ui/KartuBagian';
import KartuStat from '@/shared/components/ui/KartuStat';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah } from '@/shared/lib/utils';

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

          <section aria-label="Ringkasan hari ini" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KartuStat ikon={ShoppingCart} warna="emerald" label="Penjualan hari ini" nilai={formatRupiah(data.omsetHariIni)} href="/laporan-penjualan" />
            <KartuStat ikon={TrendingUp} warna="blue" label="Laba kotor hari ini" nilai={formatRupiah(data.labaKotorHariIni)} nada={data.labaKotorHariIni < 0 ? 'buruk' : 'baik'} sub={data.labaKotorHariIni < 0 ? 'Rugi' : undefined} href="/laporan-penjualan" />
            <KartuStat ikon={ArrowDownLeft} warna="teal" label="Uang masuk hari ini" nilai={formatRupiah(data.uangMasuk)} href="/uang" />
            <KartuStat ikon={ArrowUpRight} warna="amber" label="Uang keluar hari ini" nilai={formatRupiah(data.uangKeluar)} href="/uang" />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <KartuBagian judul="Saldo uang" sub="Posisi kas saat ini" aksi={{ teks: 'Lihat semua', href: '/uang' }}>
              <div className="grid gap-3">
                <KartuStat ikon={Banknote} warna="emerald" label="Tunai" nilai={formatRupiah(data.saldo.tunai)} nada={data.saldo.tunai < 0 ? 'buruk' : 'netral'} href="/uang" />
                <KartuStat ikon={Landmark} warna="indigo" label="Bank" nilai={formatRupiah(data.saldo.transfer)} nada={data.saldo.transfer < 0 ? 'buruk' : 'netral'} href="/uang" />
                <KartuStat ikon={QrCode} warna="violet" label="QRIS" nilai={formatRupiah(data.saldo.qris)} nada={data.saldo.qris < 0 ? 'buruk' : 'netral'} href="/uang" />
              </div>
            </KartuBagian>

            <div className="grid gap-4">
              <KartuBagian judul="Hutang dan bon" sub="Yang masih harus dibayar dan ditagih">
                <div className="grid gap-3 sm:grid-cols-2">
                  <KartuStat ikon={HandCoins} warna="red" label="Hutang ke suplier" nilai={formatRupiah(data.hutang)} href="/hutang" />
                  <KartuStat ikon={Receipt} warna="amber" label="Bon pelanggan" nilai={formatRupiah(data.piutang)} href="/piutang" />
                </div>
              </KartuBagian>

              <KartuBagian judul="Stok menipis" sub="Barang yang perlu dibeli lagi" aksi={{ teks: 'Lihat barang', href: '/inventory' }}>
                {data.menipis.length === 0 ? (
                  <p className="text-sm text-gray-600">Tidak ada stok yang menipis.</p>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {data.menipis.map((m) => (
                      <li key={m.sku} className="flex justify-between gap-3 py-2 text-sm">
                        <span className="font-semibold text-gray-900">{m.nama}</span>
                        <span className="font-bold tabular-nums text-red-700">{m.stok} pcs</span>
                      </li>
                    ))}
                  </ul>
                )}
              </KartuBagian>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

import type { Metadata } from 'next';
import LaporanPenjualanView from '@/views/laporan-penjualan';
import LaporanUmkm from '@/views/umkm/Laporan';
import LaporanSewa from '@/views/sewa/LaporanAlat';
import { SesuaiMode } from '@/views/umkm/bersama';

export const metadata: Metadata = {
  title: 'Laporan Penjualan & Laba Bersih | Gudang Manufaktur HK',
  description: 'Laporan Penjualan detail profit, omset, HPP, diskon, dan margin',
};

export default function LaporanPenjualanPage() {
  return <SesuaiMode umkm={<LaporanUmkm />} sewa={<LaporanSewa />} lain={<LaporanPenjualanView />} />;
}

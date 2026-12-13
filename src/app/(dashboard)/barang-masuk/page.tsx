import { Suspense } from 'react';
import BarangMasuk from '@/views/barang-masuk';
import MasukMaterial from '@/views/material/MasukMaterial';
import { SesuaiMode } from '@/views/umkm/bersama';

export default function BarangMasukPage() {
  return (
    <Suspense>
      <SesuaiMode umkm={<BarangMasuk />} sewa={<MasukMaterial />} lain={<BarangMasuk />} />
    </Suspense>
  );
}

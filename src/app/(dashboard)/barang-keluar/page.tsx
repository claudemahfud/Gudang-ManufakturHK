import { Suspense } from 'react';
import BarangKeluar from '@/views/barang-keluar';
import PenjualanMaterial from '@/views/material/PenjualanMaterial';
import KeluarStok from '@/views/umkm/KeluarStok';
import { SesuaiMode } from '@/views/umkm/bersama';

export default function Page() {
  return (
    <Suspense>
      <SesuaiMode umkm={<KeluarStok ragam="pakai" />} sewa={<PenjualanMaterial />} lain={<BarangKeluar />} />
    </Suspense>
  );
}

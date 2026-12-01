import BarangRusak from '@/views/barang-rusak';
import KeluarStok from '@/views/umkm/KeluarStok';
import { SesuaiMode } from '@/views/umkm/bersama';

export default function Page() {
  return <SesuaiMode umkm={<KeluarStok ragam="rusak" />} lain={<BarangRusak />} />;
}

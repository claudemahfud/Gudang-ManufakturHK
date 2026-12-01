import BarangKeluar from '@/views/barang-keluar';
import KeluarStok from '@/views/umkm/KeluarStok';
import { SesuaiMode } from '@/views/umkm/bersama';

export default function Page() {
  return <SesuaiMode umkm={<KeluarStok ragam="pakai" />} lain={<BarangKeluar />} />;
}

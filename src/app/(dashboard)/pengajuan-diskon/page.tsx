import PengajuanHarga from '@/views/material/PengajuanHarga';
import PengajuanDiskon from '@/views/pengajuan-diskon';
import { SesuaiMode } from '@/views/umkm/bersama';

export default function PengajuanDiskonPage() {
  return <SesuaiMode umkm={<PengajuanDiskon />} sewa={<PengajuanHarga />} lain={<PengajuanDiskon />} />;
}

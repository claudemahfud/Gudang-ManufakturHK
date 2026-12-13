import Pindai from '@/views/pindai/Pindai';

export const metadata = { title: 'Pindai QR | Gudang' };

export default async function PindaiKodePage({ params }: { params: Promise<{ kode: string }> }) {
  return <Pindai kode={decodeURIComponent((await params).kode)} />;
}

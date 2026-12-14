import HalamanKontrak from '@/views/sewa/HalamanKontrak';

export const metadata = { title: 'Kontrak Sewa | Gudang' };

export default async function KontrakPage({ params }: { params: Promise<{ id: string }> }) {
  return <HalamanKontrak id={(await params).id} />;
}

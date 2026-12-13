import KartuAlat from '@/views/alat/KartuAlat';

export const metadata = { title: 'Kartu Alat | Gudang' };

export default async function KartuAlatPage({ params }: { params: Promise<{ kode: string }> }) {
  return <KartuAlat kode={decodeURIComponent((await params).kode)} />;
}

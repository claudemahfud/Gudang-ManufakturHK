import HalamanWo from '@/views/servis/HalamanWo';

export const metadata = { title: 'Perintah Kerja | Gudang' };

export default async function PerintahKerjaPage({ params }: { params: Promise<{ id: string }> }) {
  return <HalamanWo id={(await params).id} />;
}

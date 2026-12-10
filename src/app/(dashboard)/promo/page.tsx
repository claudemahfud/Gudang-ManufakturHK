import type { Metadata } from 'next';
import PromoView from '@/views/promo/Promo';

export const metadata: Metadata = {
  title: 'Promo & Poin | Gudang Manufaktur',
  description: 'Promo kasir dan aturan poin pelanggan',
};

export default function PromoPage() {
  return <PromoView />;
}

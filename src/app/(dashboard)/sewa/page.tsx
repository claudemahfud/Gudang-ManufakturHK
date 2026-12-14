import { Suspense } from 'react';
import Sewa from '@/views/sewa/Sewa';

export const metadata = { title: 'Sewa | Gudang' };

export default function SewaPage() {
  return (
    <Suspense>
      <Sewa />
    </Suspense>
  );
}

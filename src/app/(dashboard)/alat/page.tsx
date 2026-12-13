import { Suspense } from 'react';
import Alat from '@/views/alat/Alat';

export const metadata = { title: 'Alat | Gudang' };

export default function AlatPage() {
  return (
    <Suspense>
      <Alat />
    </Suspense>
  );
}

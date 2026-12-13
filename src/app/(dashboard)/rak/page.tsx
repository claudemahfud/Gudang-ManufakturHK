import { Suspense } from 'react';
import Rak from '@/views/rak/Rak';

export const metadata = { title: 'Rak | Gudang' };

export default function RakPage() {
  return (
    <Suspense>
      <Rak />
    </Suspense>
  );
}

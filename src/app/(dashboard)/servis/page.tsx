import { Suspense } from 'react';
import Servis from '@/views/servis/Servis';

export const metadata = { title: 'Servis | Gudang' };

export default function ServisPage() {
  return (
    <Suspense>
      <Servis />
    </Suspense>
  );
}

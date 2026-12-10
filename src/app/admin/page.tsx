import type { Metadata } from 'next';
import AdminCenter from '@/views/admin/AdminCenter';

export const metadata: Metadata = {
  title: 'Administrator Center',
  robots: { index: false },
};

export default function AdminPage() {
  return <AdminCenter />;
}

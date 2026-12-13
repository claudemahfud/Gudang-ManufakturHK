import Dashboard from '@/views/dashboard';
import BerandaSewa from '@/views/dashboard/BerandaSewa';
import BerandaUmkm from '@/views/umkm/Beranda';
import { SesuaiMode } from '@/views/umkm/bersama';

// ============================================================
// APP PAGE: Dashboard
// Route: /dashboard
// ============================================================

export const metadata = {
  title: 'Dashboard | Gudang Manufaktur HK',
  description: 'Ringkasan operasional dan statistik inventaris pergudangan',
};

export default function DashboardPage() {
  return <SesuaiMode umkm={<BerandaUmkm />} sewa={<BerandaSewa />} lain={<Dashboard />} />;
}


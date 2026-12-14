'use client';

import Link from 'next/link';
import { useJalur } from '@/shared/lib/tenant-klien';
import { ArrowDownToLine, ArrowUpFromLine, Boxes, ClipboardList, Construction, LayoutDashboard, Menu, QrCode, Truck, Wrench } from 'lucide-react';
import { ROUTES } from '@/router/routes';
import { useDivision } from '@/shared/context/DivisionContext';
import { ruteSewaDiizinkan } from '@/shared/lib/mode';

interface BottomNavMobileProps {
  onOpenMenu: () => void;
  role?: string;
}

const ITEMS = [
  { label: 'Beranda', href: ROUTES.DASHBOARD, ikon: LayoutDashboard },
  { label: 'Stok', href: ROUTES.INVENTORY, ikon: Boxes },
  { label: 'Masuk', href: ROUTES.BARANG_MASUK, ikon: ArrowDownToLine },
  { label: 'Keluar', href: ROUTES.BARANG_KELUAR, ikon: ArrowUpFromLine },
] as const;

const ITEMS_UMKM = [
  { label: 'Beranda', href: ROUTES.DASHBOARD, ikon: LayoutDashboard },
  { label: 'Jual', href: '/penjualan', ikon: ArrowUpFromLine },
  { label: 'Masuk', href: ROUTES.BARANG_MASUK, ikon: ArrowDownToLine },
  { label: 'Stok', href: ROUTES.INVENTORY, ikon: Boxes },
] as const;

const ITEMS_SEWA = [
  { label: 'Beranda', href: ROUTES.DASHBOARD, ikon: LayoutDashboard },
  { label: 'Alat', href: ROUTES.ALAT, ikon: Construction },
  { label: 'Sewa', href: ROUTES.SEWA, ikon: ClipboardList },
  { label: 'Pindai QR', href: ROUTES.PINDAI, ikon: QrCode },
] as const;
const ITEMS_MEKANIK = [ITEMS_SEWA[0], { label: 'Servis', href: ROUTES.SERVIS, ikon: Wrench }, ITEMS_SEWA[1], ITEMS_SEWA[3]] as const;
const ITEMS_EXPEDISI = [ITEMS_SEWA[0], { label: 'Kirim', href: ROUTES.JADWAL_KIRIM, ikon: Truck }, ITEMS_SEWA[3]] as const;

/**
 * Bilah navigasi bawah khusus smartphone (< md) agar semua modul inti
 * mudah dijangkau ibu jari pada perangkat touchscreen.
 */
export default function BottomNavMobile({ onOpenMenu, role }: BottomNavMobileProps) {
  const pathname = useJalur();
  const { isUmkm, isSewa } = useDivision();
  const items = isSewa ? (ruteSewaDiizinkan(ROUTES.SEWA, role) ? ITEMS_SEWA : ruteSewaDiizinkan(ROUTES.JADWAL_KIRIM, role) ? ITEMS_EXPEDISI : ITEMS_MEKANIK).filter((i) => ruteSewaDiizinkan(i.href, role)) : isUmkm ? ITEMS_UMKM : ITEMS;

  return (
    <nav
      aria-label="Navigasi Cepat Smartphone"
      className="fixed inset-x-0 bottom-0 z-30 md:hidden border-t border-slate-200/80 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] print:hidden"
    >
      <div className={`grid h-15 ${items.length === 3 ? 'grid-cols-4' : 'grid-cols-5'}`}>
        {items.map((item) => {
          const aktif = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Ikon = item.ikon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition touch-manipulation active:scale-95 ${
                aktif ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                  aktif ? 'bg-emerald-100 text-emerald-700' : ''
                }`}
              >
                <Ikon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-slate-600 hover:text-slate-900 transition touch-manipulation active:scale-95"
        >
          <span className="flex h-7 w-11 items-center justify-center rounded-full">
            <Menu className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Menu</span>
        </button>
      </div>
    </nav>
  );
}

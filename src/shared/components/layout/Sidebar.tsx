'use client';

// ============================================================
// SHARED COMPONENT: Sidebar Bertingkat Dropdown (Multi-Domain)
// Mode: Manufaktur vs Food & Beverages (Terisolasi)
// Menu > klik > Dropdown Sub-menu
// ============================================================

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useJalur } from '@/shared/lib/tenant-klien';
import { ROUTES } from '@/router/routes';
import type { UserRole } from '@/shared/types';
import { useDivision, DivisionMode } from '@/shared/context/DivisionContext';
import {
  LayoutDashboard,
  Construction,
  QrCode,
  Warehouse,
  HandCoins,
  Package,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  AlertTriangle,
  Truck,
  ClipboardList,
  RotateCcw,
  Wallet,
  Wrench,
  Receipt,
  Tag,
  LineChart,
  Target,
  Car,
  BookUser,
  Users,
  History,
  Boxes,
  ShoppingBag,
  TrendingUp,
  BarChart3,
  ShieldAlert,
  Scale,
  BookOpen,
  ChevronDown,
  X,
  ExternalLink,
  Factory,
  Building2,
  ChefHat,
  CookingPot,
  Store,
  MonitorDot,
  LogOut,
  BadgePercent,
} from 'lucide-react';
import { ditolakPaket } from '@/shared/lib/langganan';
import { getIdentitasPerusahaan, IDENTITAS_BERUBAH, type IdentitasPerusahaan } from '@/shared/lib/identitas-perusahaan';
import { useKunci } from '@/shared/lib/pakai-kunci';

interface SubMenuItem {
  label: string;
  href: string;
  icon?: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
  newTab?: boolean;
  division?: DivisionMode; // Filter khusus mode tertentu jika diisi
}

interface ParentMenuItem {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
  href?: string;
  items?: SubMenuItem[];
  division?: DivisionMode;
}

export const MENU_HIERARCHY: ParentMenuItem[] = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    icon: LayoutDashboard,
    href: ROUTES.DASHBOARD,
  },
  {
    id: 'penjualan',
    title: 'Laporan',
    icon: ShoppingBag,
    items: [
      {
        label: 'Setoran ke Finance Pusat',
        icon: HandCoins,
        href: ROUTES.SETORAN,
        roles: ['Administrator', 'Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting', 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang', 'Salesman', 'Sales Canvas', 'Sales Motoris', 'Admin Salesman', 'Staff Admin Salesman', 'Agen', 'Sales Agent', 'Admin Agen', 'Staff Admin Agen'],
      },
      {
        label: 'Promo & Poin',
        icon: HandCoins,
        href: ROUTES.PROMO,
        division: 'FNB',
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama'],
      },
      {
        label: 'Laporan Penjualan & Laba',
        icon: TrendingUp,
        href: ROUTES.LAPORAN_PENJUALAN,
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Finance & Accounting'],
      },
      {
        label: 'Biaya Operasional',
        icon: Receipt,
        href: ROUTES.BIAYA_OPERASIONAL,
      },
      {
        label: 'Produk Detile Terjual',
        icon: BarChart3,
        href: ROUTES.PRODUK_TERJUAL,
      },
      {
        label: 'Laporan Rusak & Retur',
        icon: ShieldAlert,
        href: ROUTES.LAPORAN_RUSAK_RETUR,
      },
    ],
  },
  {
    id: 'gudang',
    title: 'Gudang & Inventory',
    icon: Package,
    items: [
      {
        label: 'Master Barang',
        icon: Package,
        href: ROUTES.INVENTORY,
      },
      {
        label: 'Daftar Suplier',
        icon: Factory,
        href: ROUTES.SUPLIER,
      },
      {
        label: 'Barang Masuk',
        icon: ArrowDownToLine,
        href: ROUTES.BARANG_MASUK,
      },
      {
        label: 'Barang Keluar',
        icon: ArrowUpFromLine,
        href: ROUTES.BARANG_KELUAR,
      },
      {
        label: 'Mutasi Barang',
        icon: ArrowLeftRight,
        href: ROUTES.MUTASI_BARANG,
      },
      {
        label: 'Stok Kritis',
        icon: AlertTriangle,
        href: ROUTES.STOK_KRITIS,
      },
    ],
  },
  {
    id: 'dapur',
    title: 'Dapur Pusat & Franchise',
    icon: ChefHat,
    division: 'FNB', // Khusus F&B
    items: [
      {
        label: 'Master Resep & HPP',
        icon: ChefHat,
        href: ROUTES.KALKULATOR_HPP,
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Kepala Gudang'],
      },
      {
        label: 'Produksi Dapur',
        icon: CookingPot,
        href: ROUTES.PRODUKSI_DAPUR,
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Kepala Gudang'],
      },
      {
        label: 'Order Franchise',
        icon: Store,
        href: ROUTES.ORDER_FRANCHISE,
      },
      {
        label: 'Monitor Franchise',
        icon: MonitorDot,
        href: ROUTES.MONITOR_FRANCHISE,
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Finance & Accounting'],
      },
    ],
  },
  {
    id: 'dokumen',
    title: 'Dokumen Logistik',
    icon: Truck,
    division: 'MANUFAKTUR', // Khusus Manufaktur
    items: [
      {
        label: 'Surat Jalan',
        icon: Truck,
        href: ROUTES.SURAT_JALAN,
      },
      {
        label: 'PO Loading',
        icon: ClipboardList,
        href: ROUTES.PO_LOADING,
      },
      {
        label: 'Retur Barang',
        icon: RotateCcw,
        href: ROUTES.RETUR_BARANG,
      },
    ],
  },
  {
    id: 'keuangan',
    title: 'Keuangan & Neraca',
    icon: Wallet,
    // Pembukuan: Direktur Utama & Manager; Piutang tetap untuk role lamanya
    roles: ['Direktur Utama', 'Manager', 'Manager Umum', 'Administrator', 'Finance & Accounting'],
    items: [
      {
        label: 'Laporan Keuangan',
        icon: Scale,
        href: ROUTES.LAPORAN_KEUANGAN,
        roles: ['Direktur Utama', 'Manager', 'Manager Umum'],
      },
      {
        label: 'Jurnal & Buku Besar',
        icon: BookOpen,
        href: ROUTES.JURNAL,
        roles: ['Direktur Utama', 'Manager', 'Manager Umum'],
      },
      {
        label: 'Kas & Bank',
        icon: Wallet,
        href: ROUTES.KEUANGAN,
        roles: ['Direktur Utama', 'Manager', 'Manager Umum'],
      },
      {
        label: 'Hutang Suplier',
        icon: Truck,
        href: ROUTES.HUTANG,
        roles: ['Direktur Utama', 'Manager', 'Manager Umum'],
      },
      {
        label: 'Laporan Operasional',
        icon: Receipt,
        href: ROUTES.LAPORAN_OPERASIONAL,
        roles: ['Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting'],
      },
      {
        label: 'Piutang Pelanggan',
        icon: HandCoins,
        href: ROUTES.PIUTANG,
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Finance & Accounting'],
      },
    ],
  },
  {
    id: 'salesman',
    title: 'Salesman & Agen',
    icon: LineChart,
    division: 'MANUFAKTUR', // Khusus Manufaktur
    items: [
      {
        label: 'Pengajuan Diskon',
        icon: Tag,
        href: ROUTES.PENGAJUAN_DISKON,
      },
      {
        label: 'Monitor Salesman',
        icon: LineChart,
        href: ROUTES.MONITOR_SALESMAN,
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Admin Salesman'],
      },
      {
        label: 'Target Komisi',
        icon: Target,
        href: ROUTES.TARGET_KOMISI,
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama', 'Admin Salesman', 'Salesman', 'Sales Canvas', 'Sales Motoris'],
      },
    ],
  },
  {
    id: 'operasional',
    title: 'Operasional & Mitra',
    icon: Car,
    items: [
      {
        label: 'Armada Ekspedisi',
        icon: Car,
        href: ROUTES.EXPEDISI,
        division: 'MANUFAKTUR',
      },
      {
        label: 'Buku Kontak Mitra',
        icon: BookUser,
        href: ROUTES.KONTAK,
      },
    ],
  },
  {
    id: 'admin',
    title: 'Pengaturan & Admin',
    icon: Users,
    roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama'],
    items: [
      {
        label: 'Manajemen Pengguna',
        icon: Users,
        href: ROUTES.USERS,
        roles: ['Administrator', 'Direktur Utama'],
      },
      {
        label: 'Pengaturan Perusahaan',
        icon: ShieldAlert,
        href: ROUTES.PENGATURAN_PERUSAHAAN,
        roles: ['Direktur Utama', 'Administrator'],
      },
      {
        label: 'Manajemen Cabang',
        icon: Building2,
        href: ROUTES.CABANG,
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama'],
      },
      {
        label: 'Log Audit Aktivitas',
        icon: History,
        href: ROUTES.LOGS,
        roles: ['Administrator', 'Manager', 'Manager Umum', 'Direktur Utama'],
      },
    ],
  },
];

/** Menu Gudang UMKM: satu pengelola, datar tanpa dropdown. */
const MENU_UMKM: ParentMenuItem[] = [
  { id: 'u-beranda', title: 'Beranda', icon: LayoutDashboard, href: ROUTES.DASHBOARD },
  { id: 'u-jual', title: 'Penjualan', icon: ShoppingBag, href: '/penjualan' },
  { id: 'u-masuk', title: 'Barang Masuk', icon: ArrowDownToLine, href: ROUTES.BARANG_MASUK },
  { id: 'u-keluar', title: 'Barang Keluar', icon: ArrowUpFromLine, href: ROUTES.BARANG_KELUAR },
  { id: 'u-rusak', title: 'Barang Rusak', icon: AlertTriangle, href: ROUTES.BARANG_RUSAK },
  { id: 'u-barang', title: 'Master Barang', icon: Package, href: ROUTES.INVENTORY },
  { id: 'u-balancing', title: 'Stock Balancing', icon: Scale, href: '/stock-balancing' },
  { id: 'u-biaya', title: 'Pengeluaran', icon: Receipt, href: '/pengeluaran' },
  { id: 'u-laporan', title: 'Laporan Penjualan', icon: BarChart3, href: ROUTES.LAPORAN_PENJUALAN },
  { id: 'u-hutang', title: 'Hutang Suplier', icon: Truck, href: ROUTES.HUTANG },
  { id: 'u-bon', title: 'Hutang Pelanggan', icon: HandCoins, href: ROUTES.PIUTANG },
  { id: 'u-uang', title: 'Uang', icon: Wallet, href: '/uang' },
  { id: 'u-saldo', title: 'Saldo Awal', icon: ClipboardList, href: '/saldo-awal' },
  { id: 'u-suplier', title: 'Suplier', icon: Building2, href: ROUTES.SUPLIER },
  { id: 'u-pelanggan', title: 'Pelanggan', icon: BookUser, href: ROUTES.KONTAK },
  { id: 'u-profil', title: 'Profil Usaha', icon: Store, href: '/profil-usaha' },
];

const R_PIMPINAN: UserRole[] = ['Direktur Utama', 'Manager', 'Manager Umum'];
const R_UANG: UserRole[] = [...R_PIMPINAN, 'Finance & Accounting'];
const R_GUDANG: UserRole[] = [...R_PIMPINAN, 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang'];
const R_JUAL: UserRole[] = [...R_GUDANG, 'Salesman', 'Admin Salesman'];

/** Menu Persewaan Alat & Material: dikelompokkan seperti PRD 13B, tiap role hanya melihat pekerjaannya. */
const MENU_SEWA: ParentMenuItem[] = [
  { id: 's-beranda', title: 'Beranda', icon: LayoutDashboard, href: ROUTES.DASHBOARD },
  { id: 's-pindai', title: 'Pindai QR', icon: QrCode, href: ROUTES.PINDAI },
  { id: 's-alat', title: 'Alat', icon: Construction, href: ROUTES.ALAT, roles: [...R_UANG, 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang', 'Mekanik'] },
  { id: 's-servis', title: 'Servis', icon: Wrench, href: ROUTES.SERVIS, roles: [...R_UANG, 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang', 'Mekanik'] },
  { id: 's-sewa', title: 'Sewa', icon: ClipboardList, href: ROUTES.SEWA, roles: [...R_JUAL, 'Finance & Accounting'] },
  { id: 's-kirim', title: 'Pengiriman', icon: Truck, href: ROUTES.JADWAL_KIRIM, roles: [...R_GUDANG, 'Kepala Expedisi', 'Staff Expedisi'] },
  {
    id: 's-material', title: 'Material', icon: Package, roles: [...R_JUAL, 'Finance & Accounting'],
    items: [
      { label: 'Penjualan', icon: ShoppingBag, href: ROUTES.BARANG_KELUAR, roles: [...R_JUAL, 'Finance & Accounting'] },
      { label: 'Barang Masuk', icon: ArrowDownToLine, href: ROUTES.BARANG_MASUK, roles: [...R_GUDANG, 'Finance & Accounting'] },
      { label: 'Master Barang', icon: Boxes, href: ROUTES.INVENTORY, roles: [...R_JUAL, 'Finance & Accounting'] },
      { label: 'Pengajuan Harga', icon: BadgePercent, href: ROUTES.PENGAJUAN_DISKON, roles: [...R_PIMPINAN, 'Salesman', 'Admin Salesman'] },
      { label: 'Barang Rusak', icon: AlertTriangle, href: ROUTES.BARANG_RUSAK, roles: R_GUDANG },
    ],
  },
  {
    id: 's-gudang', title: 'Gudang', icon: Warehouse, roles: R_GUDANG,
    items: [
      { label: 'Rak', icon: Warehouse, href: ROUTES.RAK, roles: R_GUDANG },
      { label: 'Mutasi Barang', icon: ArrowLeftRight, href: ROUTES.MUTASI_BARANG, roles: R_GUDANG },
      { label: 'Stok Kritis', icon: AlertTriangle, href: ROUTES.STOK_KRITIS, roles: R_GUDANG },
    ],
  },
  {
    id: 's-kontak', title: 'Kontak', icon: BookUser, roles: [...R_UANG, 'Kepala Gudang', 'Salesman', 'Admin Salesman'],
    items: [
      { label: 'Pelanggan & Proyek', icon: BookUser, href: ROUTES.KONTAK },
      { label: 'Suplier', icon: Building2, href: ROUTES.SUPLIER, roles: [...R_UANG, 'Kepala Gudang'] },
    ],
  },
  {
    id: 's-keuangan', title: 'Keuangan', icon: Wallet,
    items: [
      { label: 'Uang', icon: Wallet, href: ROUTES.UANG, roles: R_UANG },
      { label: 'Tagihan', icon: HandCoins, href: ROUTES.PIUTANG, roles: R_UANG },
      { label: 'Hutang', icon: Receipt, href: ROUTES.HUTANG, roles: R_UANG },
      { label: 'Setoran', icon: HandCoins, href: ROUTES.SETORAN, roles: [...R_JUAL, 'Finance & Accounting'] },
      { label: 'Biaya', icon: Receipt, href: ROUTES.BIAYA_OPERASIONAL, roles: [...R_JUAL, 'Finance & Accounting'] },
      { label: 'Biaya Karyawan', icon: ClipboardList, href: ROUTES.LAPORAN_OPERASIONAL, roles: R_UANG },
      { label: 'Akuntansi', icon: BookOpen, href: ROUTES.JURNAL, roles: R_PIMPINAN },
      { label: 'Laporan Keuangan', icon: Scale, href: ROUTES.LAPORAN_KEUANGAN, roles: R_PIMPINAN },
    ],
  },
  {
    id: 's-laporan', title: 'Laporan', icon: BarChart3, roles: R_UANG,
    items: [
      { label: 'Penjualan & Laba', icon: TrendingUp, href: ROUTES.LAPORAN_PENJUALAN, roles: R_UANG },
      { label: 'Rusak & Retur', icon: ShieldAlert, href: ROUTES.LAPORAN_RUSAK_RETUR, roles: R_UANG },
    ],
  },
  {
    id: 's-atur', title: 'Pengaturan', icon: Users, roles: R_PIMPINAN,
    items: [
      { label: 'Templat Jenis Alat', icon: ClipboardList, href: ROUTES.TEMPLAT, roles: R_PIMPINAN },
      { label: 'Pengaturan Perusahaan', icon: Building2, href: ROUTES.PENGATURAN_PERUSAHAAN, roles: ['Direktur Utama'] },
      { label: 'Cabang', icon: Store, href: ROUTES.CABANG, roles: R_PIMPINAN },
      { label: 'Log Audit', icon: History, href: ROUTES.LOGS, roles: R_PIMPINAN },
    ],
  },
];

interface SidebarProps {
  /** Semua role pengguna (utama + tambahan); kosong = belum dimuat. */
  userRoles?: string[];
  onClose?: () => void;
}

export default function Sidebar({ userRoles = [], onClose }: SidebarProps) {
  const bolehLihat = (roles?: string[]) => !roles || userRoles.length === 0 || roles.some((r) => userRoles.includes(r));
  const pathname = useJalur();
  const router = useRouter();
  const kunci = useKunci();
  const {
    division,
    isManufaktur,
    isFnb,
    isUmkm,
    isSewa,
    canSwitchDivision,
    cabang,
    isCabangLocked,
  } = useDivision();
  const menu = isSewa ? MENU_SEWA : isUmkm ? MENU_UMKM : MENU_HIERARCHY;

  // Logo dan nama usaha dari pengaturan perusahaan (diubah Owner / Direktur Utama)
  const [identitas, setIdentitas] = useState<IdentitasPerusahaan | null>(null);
  useEffect(() => {
    let batal = false;
    const muat = () => {
      getIdentitasPerusahaan(division).then((d) => {
        if (!batal) setIdentitas(d);
      });
    };
    muat();
    window.addEventListener(IDENTITAS_BERUBAH, muat);
    return () => {
      batal = true;
      window.removeEventListener(IDENTITAS_BERUBAH, muat);
    };
  }, [division]);

  // State dropdown terbuka (id menu -> boolean)
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
    penjualan: true,
    gudang: false,
    dokumen: false,
    keuangan: false,
    salesman: false,
    operasional: false,
    admin: false,
  });

  // Otomatis buka dropdown jika URL saat ini ada di dalam sub-menunya
  useEffect(() => {
    menu.forEach((parent) => {
      if (parent.items) {
        const isChildActive = parent.items.some(
          (sub) => pathname === sub.href || pathname.startsWith(sub.href + '/')
        );
        if (isChildActive) {
          setOpenMenus((prev) => ({ ...prev, [parent.id]: true }));
        }
      }
    });
  }, [pathname, menu]);

  const toggleMenu = (id: string) => {
    setOpenMenus((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  return (
    <aside className="flex flex-col h-full bg-white border-r border-gray-200 w-[280px] select-none">
      {/* Brand Header (Dual Line: Title + Subtitle) */}
      <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100">
        {identitas?.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={identitas.logo} alt="" className="w-10 h-10 rounded-xl object-contain bg-white border border-gray-100 flex-shrink-0" />
        ) : (
          <div className="w-10 h-10 rounded-xl bg-gray-900 flex items-center justify-center text-white shadow-sm flex-shrink-0">
            <Boxes className="w-5 h-5 text-emerald-400" />
          </div>
        )}
        <div className="min-w-0 font-extrabold text-slate-900 text-sm tracking-tight leading-tight line-clamp-2 break-words">
          {identitas?.namaPerusahaan || ' '}
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="ml-auto text-slate-400 hover:text-slate-700 lg:hidden p-1 rounded-lg"
            aria-label="Tutup Sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Mode Status & Cabang Info Card (Read-Only di Sidebar) */}
      <div className={isUmkm ? 'hidden' : 'p-3 border-b border-gray-100 bg-gray-50/70 space-y-2'}>
        {/* Cabang Aktif Info */}
        <div className="flex items-center justify-between px-2.5 py-1.5 bg-white rounded-lg border border-gray-200/70 text-[11px] text-gray-700 shadow-2xs">
          <div className="flex items-center gap-1.5 truncate">
            <Building2 className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
            <span className="truncate font-semibold">{cabang}</span>
          </div>
          {isCabangLocked && (
            <span className="text-[9px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded flex-shrink-0 ml-1">
              Terkunci
            </span>
          )}
        </div>
      </div>

      {/* Navigation Tree (Accordion Dropdown) */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {menu.map((parent) => {
          // Otorisasi role parent
          if (!bolehLihat(parent.roles)) {
            return null;
          }
          if (parent.href && ditolakPaket(kunci, parent.href, null, division)) {
            return null;
          }

          // Filter divisi parent
          if (parent.division && parent.division !== division) {
            return null;
          }

          const ParentIcon = parent.icon;

          // 1. Menu Tunggal (Tanpa Sub-menu, misal: Dashboard)
          if (!parent.items || parent.items.length === 0) {
            const isActive = pathname === parent.href;
            return (
              <Link
                key={parent.id}
                href={parent.href || '#'}
                onClick={onClose}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all mb-1 ${
                  isActive
                    ? 'bg-gray-900 text-white shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100/80 hover:text-gray-900'
                }`}
              >
                <ParentIcon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-gray-500'}`} />
                <span>{parent.title}</span>
                {isActive && (
                  <span className="ml-auto w-1.5 h-1.5 bg-emerald-400 rounded-full" />
                )}
              </Link>
            );
          }

          // Filter sub-items berdasarkan role & divisi
          const visibleSubItems = parent.items.filter((sub) => {
            if (ditolakPaket(kunci, sub.href!, null, division)) return false;
            if (!bolehLihat(sub.roles)) return false;
            if (isSewa && !canSwitchDivision && sub.href === ROUTES.LOGS) return false; // log memuat semua Mode
            if (sub.division && sub.division !== division) return false;
            return true;
          });

          if (visibleSubItems.length === 0) return null;

          const isParentOpen = !!openMenus[parent.id];
          const hasActiveChild = visibleSubItems.some(
            (sub) => pathname === sub.href || pathname.startsWith(sub.href + '/')
          );

          return (
            <div key={parent.id} className="mb-1">
              {/* Parent Toggle Button */}
              <button
                type="button"
                onClick={() => toggleMenu(parent.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  hasActiveChild
                    ? 'text-gray-900 bg-gray-50 font-bold'
                    : 'text-gray-600 hover:bg-gray-100/70 hover:text-gray-900'
                }`}
              >
                <div className="flex items-center gap-3">
                  <ParentIcon
                    className={`w-4 h-4 transition-colors ${
                      hasActiveChild ? 'text-gray-900' : 'text-gray-400'
                    }`}
                  />
                  <span>{parent.title}</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-gray-400 font-mono font-medium px-1.5 py-0.2 rounded-md bg-gray-100">
                    {visibleSubItems.length}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-gray-400 transition-transform duration-200 ${
                      isParentOpen ? 'rotate-180 text-gray-700' : ''
                    }`}
                  />
                </div>
              </button>

              {/* Dropdown Sub-menu Container */}
              {isParentOpen && (
                <div className="mt-1 ml-4 pl-3 border-l-2 border-gray-100 space-y-0.5 animate-in fade-in duration-200">
                  {visibleSubItems.map((sub) => {
                    const SubIcon = sub.icon;
                    const isSubActive =
                      pathname === sub.href || pathname.startsWith(sub.href + '/');

                    return (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        target={sub.newTab ? '_blank' : undefined}
                        rel={sub.newTab ? 'noopener noreferrer' : undefined}
                        onClick={onClose}
                        className={`group flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                          isSubActive
                            ? 'bg-gray-900 text-white font-semibold shadow-sm'
                            : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          {SubIcon ? (
                            <SubIcon
                              className={`w-3.5 h-3.5 flex-shrink-0 ${
                                isSubActive ? 'text-white' : 'text-gray-400 group-hover:text-gray-700'
                              }`}
                            />
                          ) : (
                            <span
                              className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                isSubActive ? 'bg-white' : 'bg-gray-300'
                              }`}
                            />
                          )}
                          <span className="truncate">{sub.label}</span>
                        </div>

                        {sub.newTab ? (
                          <ExternalLink className="w-3 h-3 text-gray-400 group-hover:text-gray-700 ml-1 flex-shrink-0" />
                        ) : isSubActive ? (
                          <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full flex-shrink-0 ml-1" />
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer Info */}
      <div className="p-3 border-t border-gray-100 bg-gray-50/50 text-[10px] text-gray-400 text-center">
        <span>©Hikimori 2026</span>
      </div>
    </aside>
  );
}

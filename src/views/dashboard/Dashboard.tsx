'use client';

// ============================================================
// PAGE: Dashboard
// Route: /dashboard
// ============================================================

import { useState, useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { formatRupiah, formatStok, formatTanggal } from '@/shared/lib/utils';
import { ROUTES } from '@/router/routes';
import type { InventoryItem } from '@/shared/types';
import { useDivision } from '@/shared/context/DivisionContext';
import RekapGlobal from './RekapGlobal';
import KesehatanBisnis from './KesehatanBisnis';
import PanelPenjualan from './PanelPenjualan';
import {
  ArrowDownToLine,
  Truck,
  Wallet,
  Boxes,
  AlertTriangle,
} from 'lucide-react';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import KartuStat from '@/shared/components/ui/KartuStat';
import KartuBagian from '@/shared/components/ui/KartuBagian';

// ============================================================
// SECTION: Interfaces & Types
// ============================================================

interface DashboardStatsData {
  totalInventory: number;
  totalSKU: number;
  stokKritis: number;
  barangMasukHariIni: number;
  barangKeluarHariIni: number;
}

interface BrandChartData {
  brand: string;
  stok: number;
}

interface DashboardApiResponse {
  success: boolean;
  data?: {
    stats: DashboardStatsData;
    chartData: BrandChartData[];
    kritisItems: InventoryItem[];
  };
  error?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; name?: string }>;
  label?: string;
}

// Client-safe mounting check (React 18/19 standard via useSyncExternalStore)
const emptySubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

// ============================================================
// SECTION: Custom Recharts Tooltip (dideklarasikan di luar render)
// ============================================================

function CustomChartTooltip({ active, payload, label }: CustomTooltipProps) {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white/95 backdrop-blur-sm border border-gray-100 rounded-xl shadow-lg p-3 text-xs">
        <p className="font-semibold text-gray-800 mb-1">{label}</p>
        <p className="text-emerald-600 font-bold">
          Total Stok:{' '}
          <span className="text-gray-900">
            {payload[0].value.toLocaleString('id-ID')} pcs
          </span>
        </p>
      </div>
    );
  }
  return null;
}

// ============================================================
// SECTION: Main Component
// ============================================================

export default function Dashboard() {
  const isClient = useIsClient();

  const [stats, setStats] = useState<DashboardStatsData>({
    totalInventory: 0,
    totalSKU: 0,
    stokKritis: 0,
    barangMasukHariIni: 0,
    barangKeluarHariIni: 0,
  });
  const [chartData, setChartData] = useState<BrandChartData[]>([]);
  const [kritisItems, setKritisItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState<number>(0);

  // ============================================================
  // SECTION: Data Fetching
  // ============================================================

  const { division, isManufaktur, isFnb } = useDivision();

  useEffect(() => {
    let isCancelled = false;

    async function loadData() {
      try {
        const res = await fetch(`/api/dashboard?divisi=${division}`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        });

        const json: DashboardApiResponse = await res.json();

        if (isCancelled) return;

        if (!res.ok || !json.success) {
          throw new Error(json.error || 'Gagal memuat data dashboard');
        }

        if (json.data) {
          setStats(json.data.stats);
          setChartData(json.data.chartData);
          setKritisItems(json.data.kritisItems);
          setError(null);
        }
      } catch (err: unknown) {
        if (!isCancelled) {
          const msg = err instanceof Error ? err.message : 'Terjadi kesalahan sistem';
          setError(msg);
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    loadData();

    return () => {
      isCancelled = true;
    };
  }, [refreshKey, division]);

  const handleRefresh = () => {
    setLoading(true);
    setRefreshKey((prev) => prev + 1);
  };

  // ============================================================
  // SECTION: Render Loading Skeleton
  // ============================================================

  if (loading && !isClient) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <p className="text-sm font-medium text-gray-500"><MemuatProgres teks="Memuat data dashboard..." /></p>
        </div>
      </div>
    );
  }

  // ============================================================
  // SECTION: Render Main View
  // ============================================================

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {/* 1. Header Hero Banner (Z-Pattern CTA) */}
      <header className="bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-800 rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 text-white shadow-md relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-12 -translate-y-8 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-row items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-base sm:text-lg font-extrabold tracking-tight leading-tight">
              <span className="w-2 h-2 shrink-0 rounded-full bg-emerald-300 animate-pulse" title="Live Monitor" aria-hidden="true" />
              <span className="truncate">Ringkasan Operasional Gudang</span>
            </h1>
            <p className="text-emerald-100 text-[11px] sm:text-xs mt-0.5 truncate">
              {formatTanggal(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={handleRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white/15 hover:bg-white/25 active:scale-95 text-white rounded-lg text-xs font-medium transition backdrop-blur-md border border-white/20"
              title="Perbarui Data"
            >
              <svg
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              <span className="hidden sm:inline">{loading ? 'Menyinkronkan...' : 'Segarkan'}</span>
            </button>

            <Link
              href={ROUTES.INVENTORY}
              className="inline-flex items-center gap-2 px-3 py-1.5 bg-white text-emerald-800 hover:bg-emerald-50 active:scale-95 rounded-lg text-xs font-semibold transition shadow-sm"
            >
              <span>Buka Inventory</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Panel penjualan (pimpinan, finance, sales) */}
      <PanelPenjualan />

      {/* Keuangan & kesehatan bisnis (khusus Direktur Utama & Manager) */}
      <KesehatanBisnis />

      {/* Grafik analitik penjualan (hanya role yang boleh melihat laba) */}
      <RekapGlobal />

      {/* Alert Error If Any */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-5 py-4 rounded-2xl flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <span className="text-xl"></span>
            <div>
              <p className="font-semibold text-sm">Gagal Mengambil Data</p>
              <p className="text-xs text-red-600">{error}</p>
            </div>
          </div>
          <button
            onClick={handleRefresh}
            className="text-xs font-semibold px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-800 rounded-lg transition"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Indikator kunci */}
      <section aria-label="Indikator Kunci Operasional" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
        <KartuStat ikon={Wallet} warna="emerald" label="Total Nilai Inventory" nilai={formatRupiah(stats.totalInventory)} sub="Estimasi aset stok tersedia" memuat={loading} />
        <KartuStat ikon={Boxes} warna="blue" label="Total Master SKU" nilai={`${stats.totalSKU.toLocaleString('id-ID')} SKU`} sub="Varian produk terdaftar" memuat={loading} />
        <KartuStat
          ikon={AlertTriangle}
          warna={stats.stokKritis > 0 ? 'amber' : 'emerald'}
          label="Stok Kritis"
          nilai={`${stats.stokKritis} Barang`}
          sub={stats.stokKritis > 0 ? 'Perlu segera restock' : 'Semua stok aman'}
          nada={stats.stokKritis > 0 ? 'waspada' : 'baik'}
          memuat={loading}
          href={ROUTES.STOK_KRITIS}
        />
        <KartuStat ikon={ArrowDownToLine} warna="teal" label="Barang Masuk (Hari Ini)" nilai={`${stats.barangMasukHariIni} Transaksi`} sub="Aktivitas penerimaan" nada="baik" memuat={loading} />
        <KartuStat ikon={Truck} warna="indigo" label="Barang Keluar (Hari Ini)" nilai={`${stats.barangKeluarHariIni} Transaksi`} sub="Aktivitas pengiriman" memuat={loading} />
      </section>

      {/* Analisis stok & peringatan kritis */}
      <section aria-label="Analisis Stok & Peringatan Kritis" className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <KartuBagian
          className="lg:col-span-7"
          judul="Distribusi Stok per Brand"
          sub="Total kuantitas stok fisik (pcs) dikelompokkan menurut brand"
          aksi={{ teks: 'Kelola Brand', href: ROUTES.INVENTORY }}
        >
          <div className="h-72 w-full pt-2">
            {isClient && chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                  <XAxis
                    dataKey="brand"
                    tick={{ fill: '#6B7280', fontSize: 11 }}
                    axisLine={{ stroke: '#E5E7EB' }}
                    tickLine={false}
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                  />
                  <YAxis tick={{ fill: '#6B7280', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomChartTooltip />} />
                  <Bar dataKey="stok" radius={[8, 8, 0, 0]} maxBarSize={48}>
                    {chartData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={index % 2 === 0 ? '#00C853' : '#009688'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-gray-400">
                <p className="text-sm">Belum ada data barang untuk ditampilkan di grafik</p>
              </div>
            )}
          </div>
          <p className="mt-3 border-t border-gray-100 pt-3 text-xs text-gray-500">Menampilkan brand dengan akumulasi stok tertinggi</p>
        </KartuBagian>

        <KartuBagian
          className="lg:col-span-5"
          judul={
            <>
              Stok Kritis
              {stats.stokKritis > 0 && (
                <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs font-bold rounded-full">{stats.stokKritis} Perlu Restock</span>
              )}
            </>
          }
          sub="Barang dengan sisa stok di bawah batas minimum"
          aksi={{ teks: 'Lihat semua', href: ROUTES.STOK_KRITIS }}
        >
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 bg-gray-50 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : kritisItems.length === 0 ? (
            <div className="py-12 text-center text-gray-400">
              <p className="text-sm font-medium text-gray-700">Semua Stok Dalam Kondisi Aman</p>
              <p className="text-xs text-gray-400 mt-0.5">Tidak ada SKU yang mencapai batas kritis.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {kritisItems.map((item) => {
                const isZero = item.stok <= 0;
                return (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-gray-600 bg-gray-100 px-1.5 py-0.5 rounded">{item.sku}</span>
                        <span className="text-xs font-medium text-gray-400 truncate">{item.brand || 'No Brand'}</span>
                      </div>
                      <p className="text-sm font-semibold text-gray-800 truncate mt-0.5">{item.namaBarang}</p>
                      <p className="text-xs text-gray-500">Min: {item.stokMinimum ?? 10} pcs</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="font-bold text-sm text-gray-900">{formatStok(item.stok, item.pakaiKarton, item.settingPcs)}</div>
                      <span
                        className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded-full mt-1 ${
                          isZero ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isZero ? 'Habis' : 'Kritis'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <Link
            href={ROUTES.INVENTORY}
            className="mt-4 w-full py-2.5 px-4 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition"
          >
            Cek & Pesan Barang di Inventory
          </Link>
        </KartuBagian>
      </section>
    </div>
  );
}

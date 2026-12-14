// ============================================================
// ROUTES — Konstanta path terpusat (magic-string proof)
// 1 entry = 1 halaman = 1 folder di src/pages/
// ============================================================

export const ROUTES = {
  // Auth
  LOGIN: '/login',
  SELECT_MODE: '/select-mode',
  FORGOT_PASSWORD: '/forgot-password',

  // Core
  DASHBOARD: '/dashboard',
  PROFILE: '/profile',
  INVENTORY: '/inventory',
  POS: '/pos',

  // Penjualan & Laporan POS / Gudang
  LAPORAN_PENJUALAN: '/laporan-penjualan',
  PRODUK_TERJUAL: '/produk-terjual',
  LAPORAN_RUSAK_RETUR: '/laporan-rusak-retur',

  // Gudang
  BARANG_MASUK: '/barang-masuk',
  BARANG_KELUAR: '/barang-keluar',
  BARANG_RUSAK: '/barang-rusak',
  MUTASI_BARANG: '/mutasi-barang',
  STOK_KRITIS: '/stok-kritis',

  // Dokumen
  SURAT_JALAN: '/surat-jalan',
  SURAT_JALAN_DETAIL: (id: string) => `/surat-jalan/${id}`,
  PO_LOADING: '/po-loading',
  RETUR_BARANG: '/retur-barang',

  // Keuangan
  KEUANGAN: '/keuangan',
  PIUTANG: '/piutang',
  BIAYA_OPERASIONAL: '/biaya-operasional',
  LAPORAN_OPERASIONAL: '/laporan-operasional',
  NERACA: '/neraca',
  LAPORAN_KEUANGAN: '/laporan-keuangan',
  JURNAL: '/jurnal',
  HUTANG: '/hutang',

  // F&B & Resto (Harmonisasi Plafon Terpadu)
  KALKULATOR_HPP: '/kalkulator-hpp',
  PRODUKSI_DAPUR: '/produksi-dapur',
  ORDER_FRANCHISE: '/order-franchise',
  MONITOR_FRANCHISE: '/monitor-franchise',
  CASH_OPNAME: '/cash-opname',
  PROMO: '/promo',

  // Salesman & Agen
  PENGAJUAN_DISKON: '/pengajuan-diskon',
  MONITOR_SALESMAN: '/monitor-salesman',
  TARGET_KOMISI: '/target-komisi',
  SETORAN: '/setoran',

  // Operasional
  EXPEDISI: '/expedisi',
  KONTAK: '/kontak',
  SUPLIER: '/suplier',

  // Persewaan Alat & Material
  SEWA: '/sewa',
  JADWAL_KIRIM: '/jadwal-kirim',
  ALAT: '/alat',
  SERVIS: '/servis',
  RAK: '/rak',
  TEMPLAT: '/templat',
  PINDAI: '/pindai',
  UANG: '/uang',

  // Admin
  ADMIN: '/admin',
  USERS: '/users',
  CABANG: '/cabang',
  PENGATURAN_PERUSAHAAN: '/pengaturan-perusahaan',
  LOGS: '/logs',
} as const;

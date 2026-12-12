'use client';

// ============================================================
// PAGE: Fullscreen Point of Sales (POS) — Smartphone & Desktop
// Route: /pos
// Fitur:
// 1. Mobile-first smartphone & tablet checkout
// 2. Setting POS terpisah (Header nota, footer, sound, thermal 58mm)
// 3. Nota Thermal 58mm print layout (@media print)
// 4. Multi-role: Admin, Direktur Utama, Manager, Gudang, Salesman, Agen
// ============================================================

import { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  ArrowLeft,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Printer,
  Settings,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Banknote,
  QrCode,
  X,
  Volume2,
  VolumeX,
  RotateCcw,
  Sparkles,
  User,
  Sliders,
  Receipt,
  Maximize2,
  Minimize2,
  Factory,
  Coffee,
  ArrowLeftRight,
  Building2,
  Check,
  MapPin,
  ChevronDown,
  ShieldAlert,
  Lock,
  KeyRound,
  ShieldCheck,
  Camera,
  Download,
} from 'lucide-react';
import { formatRupiah } from '@/shared/lib/utils';
import GeserKonfirmasi from '@/shared/components/ui/GeserKonfirmasi';
import { gambarNotaPng, simpanPng } from '@/shared/lib/unduh-png';
import { ROUTES } from '@/router/routes';
import { isiKartonOf } from '@/shared/lib/satuan';
import { persenEfektif } from '@/shared/lib/diskon-grosir';
import type { InventoryItem } from '@/shared/types';
import { useDivision, DivisionMode } from '@/shared/context/DivisionContext';
import { useBarcodeScanner } from '@/shared/hooks/useBarcodeScanner';
import CameraBarcodeScanner from '@/shared/components/ui/CameraBarcodeScanner';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import PilihMenu from './PilihMenu';
import PesananFnb from './PesananFnb';
import BarShift from './BarShift';
import PromoAnggota, { type Anggota } from './PromoAnggota';
import { useKunci } from '@/shared/lib/pakai-kunci';
import { hariIniWib, hitungPromoPoin, type Promo } from '@/shared/lib/promo';
import { barisBiaya, hitungTotalKasir, TANPA_BIAYA, TIPE_PESANAN, type AturanKasir, type TipePesanan } from '@/shared/lib/kasir-hitung';
import { dibuatSaatDipesan, kelompokMenu, tambahanUntuk, tampilDiKasir } from '@/shared/lib/menu-fnb';

// ============================================================
// SECTION: Interfaces & Default Settings
// ============================================================

interface CartItem {
  sku: string;
  namaBarang: string;
  qty: number;
  hargaJual: number;
  stokTersedia: number;
  satuan?: string;
  /** Isi pcs per karton bila barang dijual kartonan (0/kosong = tidak). */
  isi?: number;
  /** Diskon grosir manual untuk seluruh baris (Rp), diisi kasir. */
  diskonGrosir?: number;
}

interface PosSettings {
  namaToko: string;
  alamatToko: string;
  teleponToko: string;
  pesanFooter: string;
  ukuranKertas: '58mm' | '80mm';
  autoPrint: boolean;
  enableSound: boolean;
  gridMode: 'compact' | 'normal';
  defaultMetode: 'Tunai' | 'Transfer' | 'QRIS';
  // Anti-Fraud & Proteksi PIN Supervisor
  // Tiga nilai di bawah selalu ditimpa dari /api/pengaturan (diatur Direktur)
  enableSupervisorPin: boolean;
  maxDiskonTanpaPin: number;
  requirePinVoidCart: boolean;
}

const DEFAULT_POS_SETTINGS: PosSettings = {
  namaToko: 'GUDANG MANUFAKTUR HK',
  alamatToko: 'Pusat Distribusi & Pergudangan Utama',
  teleponToko: '0812-3456-7890',
  pesanFooter: 'Terima kasih atas kunjungan Anda!\nBarang yang sudah dibeli tidak dapat ditukar.',
  ukuranKertas: '58mm',
  autoPrint: false,
  enableSound: true,
  gridMode: 'normal',
  defaultMetode: 'Tunai',
  enableSupervisorPin: false,
  maxDiskonTanpaPin: 15,
  requirePinVoidCart: true,
};

// Web Audio API beep synthesizer (zero dependency)
function playBeep(type: 'add' | 'success' | 'error') {
  if (typeof window === 'undefined') return;
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'add') {
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.08);
    } else if (type === 'success') {
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08); // A5
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.25);
    } else if (type === 'error') {
      osc.frequency.setValueAtTime(250, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.2);
    }
  } catch {
    // Ignore audio errors on un-interacted DOM
  }
}

// ============================================================
// MAIN COMPONENT: Point of Sales (POS)
// ============================================================

export default function PosView() {
  const { data: session } = useSession();
  const { division, isManufaktur, isFnb, cabang, setCabang, availableCabang } = useDivision();
  const promoTerkunci = useKunci().includes('FITUR:FNB:promo');
  const user = session?.user as any;
  const [showPosCabang, setShowPosCabang] = useState(false);

  // Master Data
  const [inventoryList, setInventoryList] = useState<InventoryItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('Semua'); // F&B: kategori menu
  const [pilihan, setPilihan] = useState<{ nama: string; varian: InventoryItem[] } | null>(null);

  // Cart & Transaction
  const [cart, setCart] = useState<CartItem[]>([]);
  const [pelanggan, setPelanggan] = useState('Umum (Cash)');
  const [diskonPct, setDiskonPct] = useState<number>(0);
  const [metodePembayaran, setMetodePembayaran] = useState<'Tunai' | 'Transfer' | 'QRIS'>('Tunai');
  const [uangDiterima, setUangDiterima] = useState<number>(0);
  const [catatan, setCatatan] = useState('');
  // F&B: tipe pesanan, meja, dan aturan pajak/layanan/pembulatan dari Pengaturan Perusahaan
  const [tipePesanan, setTipePesanan] = useState<TipePesanan>(TIPE_PESANAN[0]);
  const [meja, setMeja] = useState('');
  const [aturan, setAturan] = useState<AturanKasir>(TANPA_BIAYA);
  // F&B: promo, kupon, pelanggan poin
  const [daftarPromo, setDaftarPromo] = useState<Promo[]>([]);
  const [aturanPoin, setAturanPoin] = useState({ belanja: 0, nilai: 0 });
  const [kodeKupon, setKodeKupon] = useState('');
  const [anggota, setAnggota] = useState<Anggota | null>(null);
  const [tukarPoin, setTukarPoin] = useState(0);

  // UI Modals & Views
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<any>(null);
  // Konfirmasi bayar 2 langkah: klik tombol -> geser bar penuh ke kanan
  const [geserBayar, setGeserBayar] = useState(false);
  const [mengunduhNota, setMengunduhNota] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [waPhone, setWaPhone] = useState('');

  // Cart Persistence: Pulihkan keranjang belanja jika browser ter-refresh / koneksi putus
  useEffect(() => {
    try {
      const savedCart = localStorage.getItem('pos_active_cart');
      if (savedCart) {
        const parsed = JSON.parse(savedCart);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCart(parsed);
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  // Simpan otomatis isi keranjang setiap ada perubahan
  useEffect(() => {
    try {
      if (cart.length > 0) {
        localStorage.setItem('pos_active_cart', JSON.stringify(cart));
      } else {
        localStorage.removeItem('pos_active_cart');
      }
    } catch {
      // Ignore
    }
  }, [cart]);

  // Supervisor PIN Protection States (Anti-Fraud)
  const [isSupervisorModalOpen, setIsSupervisorModalOpen] = useState(false);
  const [supervisorAction, setSupervisorAction] = useState<'discount' | 'void_cart' | null>(null);
  const [pendingDiskon, setPendingDiskon] = useState<number | null>(null);
  // true: PIN diminta karena diskon grosir (bukan karena kolom Diskon %)
  const [pinGrosir, setPinGrosir] = useState(false);
  const [supervisorPinInput, setSupervisorPinInput] = useState('');
  const [supervisorPinError, setSupervisorPinError] = useState<string | null>(null);
  // PIN yang sudah lolos verifikasi untuk diskon; dikirim ke server saat checkout
  const [approvedPin, setApprovedPin] = useState<string | null>(null);
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);

  // POS Settings State (Local to device / independent from backoffice)
  const [posSettings, setPosSettings] = useState<PosSettings>(DEFAULT_POS_SETTINGS);

  // Load POS settings from localStorage, lalu timpa aturan PIN dari server
  useEffect(() => {
    try {
      const saved = localStorage.getItem('gudang_pos_settings_v1');
      if (saved) {
        setPosSettings({ ...DEFAULT_POS_SETTINGS, ...JSON.parse(saved) });
      }
    } catch {
      // Fallback to default
    }
    fetch('/api/pengaturan')
      .then((r) => r.json())
      .then((j) => {
        if (!j?.success) return;
        setAturanPoin({ belanja: Number(j.data.poinBelanja) || 0, nilai: Number(j.data.poinNilai) || 0 });
        setAturan({
          pajakPersen: Number(j.data.kasirPajakPersen) || 0,
          layananPersen: Number(j.data.kasirLayananPersen) || 0,
          pembulatan: Number(j.data.kasirPembulatan) || 0,
        });
        setPosSettings((p) => ({
          ...p,
          enableSupervisorPin: Boolean(j.data.wajibPin),
          maxDiskonTanpaPin: Number(j.data.maxDiskonTanpaPin),
          requirePinVoidCart: Boolean(j.data.pinVoidCart),
        }));
      })
      .catch(() => {
        // Server tetap menolak diskon di atas batas tanpa PIN
      });
  }, []);

  const saveSettings = (newSettings: PosSettings) => {
    setPosSettings(newSettings);
    try {
      localStorage.setItem('gudang_pos_settings_v1', JSON.stringify(newSettings));
    } catch {
      // Storage error fallback
    }
    setIsSettingsModalOpen(false);
  };

  // Fetch Inventory items khusus mode aktif (MANUFAKTUR vs FNB)
  useEffect(() => {
    let isCancelled = false;
    async function fetchInventory() {
      setLoadingItems(true);
      try {
        const res = await fetch(`/api/inventory?divisi=${division}&limit=200`);
        const json = await res.json();
        if (json.success && !isCancelled) {
          setInventoryList(json.data || []);
        }
      } catch (err) {
        console.error('Failed to load inventory for POS', err);
      } finally {
        if (!isCancelled) setLoadingItems(false);
      }
    }
    fetchInventory();
    return () => {
      isCancelled = true;
    };
  }, [division]);

  // Filtered Inventory
  // F&B: hanya yang dijual, disaring per kategori. Manufaktur: semua barang, per brand.
  const dijual = useMemo(() => (isFnb ? inventoryList.filter(tampilDiKasir) : inventoryList), [inventoryList, isFnb]);
  const bidang = isFnb ? 'kategori' : 'brand';
  const brands = useMemo(() => {
    const list = Array.from(new Set(dijual.filter((i) => !(isFnb && i.tambahan)).map((i) => i[bidang]).filter(Boolean))) as string[];
    return ['Semua', ...list];
  }, [dijual, isFnb, bidang]);

  const filteredItems = useMemo(() => {
    return dijual.filter((item) => {
      const matchBrand = selectedBrand === 'Semua' || item[bidang] === selectedBrand;
      const q = searchQuery.toLowerCase();
      const matchSearch = [item.namaBarang, item.sku, isFnb ? item.grupMenu : ''].some((t) => (t ?? '').toLowerCase().includes(q));
      return matchBrand && matchSearch;
    });
  }, [dijual, isFnb, bidang, selectedBrand, searchQuery]);

  const kartu = useMemo(
    () => (isFnb ? kelompokMenu(filteredItems) : filteredItems.map((i) => ({ kunci: i.sku, nama: i.namaBarang, varian: [i] }))),
    [filteredItems, isFnb]
  );
  /** Menu yang bahannya dipotong saat dipesan tidak punya stok jadi: server yang memeriksa bahan. */
  const stokJual = (i: InventoryItem) => (isFnb && dibuatSaatDipesan(i) ? 99999 : i.stok);

  useEffect(() => {
    if (!isFnb) return;
    fetch('/api/pos/promo')
      .then((r) => r.json())
      .then((j) => j?.success && setDaftarPromo(j.data))
      .catch(() => {});
  }, [isFnb, lastReceipt]);

  // Cart Calculations
  const totalItemCount = useMemo(() => cart.reduce((acc, c) => acc + c.qty, 0), [cart]);
  const subtotal = useMemo(() => cart.reduce((acc, c) => acc + c.hargaJual * c.qty, 0), [cart]);
  const grosirBaris = (c: CartItem) => Math.min(Math.max(0, c.diskonGrosir || 0), c.hargaJual * c.qty);
  const diskonGrosir = useMemo(() => cart.reduce((acc, c) => acc + grosirBaris(c), 0), [cart]);
  // dibulatkan sama seperti server, agar total di layar = total yang ditagih
  const nominalDiskon = useMemo(
    () => Math.round((subtotal - diskonGrosir) * Number(diskonPct || 0)) / 100,
    [subtotal, diskonGrosir, diskonPct]
  );
  // Persen potongan gabungan (grosir + %), dipakai untuk batas PIN supervisor
  const persenPotongan = persenEfektif(subtotal, diskonGrosir, Number(diskonPct || 0));
  const hemat = useMemo(
    () =>
      hitungPromoPoin({
        belanja: Math.max(0, Math.round((subtotal - diskonGrosir - nominalDiskon) * 100) / 100),
        promo: isFnb ? daftarPromo : [],
        kode: isFnb ? kodeKupon : '',
        hari: hariIniWib(),
        poinBelanja: aturanPoin.belanja,
        poinNilai: aturanPoin.nilai,
        anggota: isFnb && !!anggota,
        saldo: anggota?.saldo ?? 0,
        tukar: tukarPoin,
      }),
    [subtotal, diskonGrosir, nominalDiskon, isFnb, daftarPromo, kodeKupon, aturanPoin, anggota, tukarPoin]
  );
  const biaya = useMemo(() => hitungTotalKasir(hemat.netto, isFnb ? aturan : TANPA_BIAYA), [hemat.netto, isFnb, aturan]);
  const kosongkanPromo = () => {
    setKodeKupon('');
    setAnggota(null);
    setTukarPoin(0);
  };
  const grandTotal = biaya.total;
  // Tunai: selisih uang diterima dengan tagihan. Kurang > 0 = tombol bayar dikunci.
  const kurangBayar = metodePembayaran === 'Tunai' ? Math.max(0, grandTotal - (uangDiterima || 0)) : 0;
  const kembalian = useMemo(
    () => (metodePembayaran === 'Tunai' ? Math.max(0, uangDiterima - grandTotal) : 0),
    [metodePembayaran, uangDiterima, grandTotal]
  );

  // Cart Actions
  const addToCart = (item: InventoryItem) => {
    const stok = stokJual(item);
    if (stok <= 0) {
      if (posSettings.enableSound) playBeep('error');
      alert(`Stok "${item.namaBarang}" habis!`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((c) => c.sku === item.sku);
      if (existing) {
        if (existing.qty >= stok) {
          if (posSettings.enableSound) playBeep('error');
          alert(`Maksimal stok tercapai (${stok} pcs)`);
          return prev;
        }
        if (posSettings.enableSound) playBeep('add');
        return prev.map((c) => (c.sku === item.sku ? { ...c, qty: c.qty + 1 } : c));
      } else {
        if (posSettings.enableSound) playBeep('add');
        return [
          ...prev,
          {
            sku: item.sku,
            namaBarang: item.namaBarang,
            qty: 1,
            hargaJual: Number(item.hargaJual || 0),
            stokTersedia: stok,
            satuan: 'pcs',
            isi: isiKartonOf(item),
          },
        ];
      }
    });
  };

  const handleBarcodeScanned = (scannedCode: string) => {
    const cleanCode = scannedCode.trim().toLowerCase();
    const matched = dijual.find(
      (i: InventoryItem) =>
        i.sku.toLowerCase() === cleanCode ||
        i.sku.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanCode.replace(/[^a-z0-9]/g, '')
    );

    if (matched) {
      addToCart(matched);
    } else {
      const matchedByName = dijual.find((i: InventoryItem) =>
        i.namaBarang.toLowerCase().includes(cleanCode)
      );
      if (matchedByName) {
        addToCart(matchedByName);
      } else {
        if (posSettings.enableSound) playBeep('error');
        alert(`Produk dengan Barcode/SKU "${scannedCode}" tidak ditemukan di master inventaris`);
      }
    }
  };

  useBarcodeScanner({
    onScan: handleBarcodeScanned,
    enabled: true,
  });

  const updateCartQty = (sku: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.sku === sku) {
            const nextQty = c.qty + delta;
            if (nextQty <= 0) return null;
            if (nextQty > c.stokTersedia) {
              alert(`Maksimal stok tersedia hanya ${c.stokTersedia} pcs`);
              return c;
            }
            return { ...c, qty: nextQty };
          }
          return c;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const ubahGrosir = (sku: string, nilai: number) => {
    setApprovedPin(null); // ubah grosir = otorisasi PIN diulang bila perlu
    setCart((prev) => prev.map((c) => (c.sku === sku ? { ...c, diskonGrosir: Math.max(0, Math.round(nilai) || 0) } : c)));
  };

  const removeFromCart = (sku: string) => {
    setCart((prev) => prev.filter((c) => c.sku !== sku));
  };

  // Anti-Fraud Supervisor Handlers
  const handleDiscountChange = (newVal: number) => {
    const clampedVal = Math.min(100, Math.max(0, newVal));
    if (posSettings.enableSupervisorPin && clampedVal > posSettings.maxDiskonTanpaPin) {
      setPendingDiskon(clampedVal);
      setPinGrosir(false);
      setSupervisorAction('discount');
      setSupervisorPinInput('');
      setSupervisorPinError(null);
      setIsSupervisorModalOpen(true);
    } else {
      setDiskonPct(clampedVal);
    }
  };

  const clearCart = () => {
    if (cart.length === 0) return;
    if (posSettings.enableSupervisorPin && posSettings.requirePinVoidCart) {
      setSupervisorAction('void_cart');
      setSupervisorPinInput('');
      setSupervisorPinError(null);
      setIsSupervisorModalOpen(true);
    } else {
      if (confirm('Kosongkan keranjang belanja?')) {
        setCart([]);
        kosongkanPromo();
        if (anggota) setPelanggan('Umum (Cash)');
      }
    }
  };

  const handleVerifySupervisorPin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isVerifyingPin) return;
    const pin = supervisorPinInput.trim();
    setIsVerifyingPin(true);
    try {
      const res = await fetch('/api/pengaturan/verifikasi-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pin,
          aksi: supervisorAction === 'discount' ? `diskon POS ${pendingDiskon}%` : 'kosongkan keranjang POS',
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setSupervisorPinError(json.message || 'PIN Supervisor salah! Akses otorisasi ditolak.');
        if (posSettings.enableSound) playBeep('error');
        return;
      }
    } catch {
      setSupervisorPinError('Gagal memverifikasi PIN. Periksa koneksi.');
      return;
    } finally {
      setIsVerifyingPin(false);
    }

    if (posSettings.enableSound) playBeep('success');
    if (supervisorAction === 'discount' && pendingDiskon !== null) {
      if (!pinGrosir) setDiskonPct(pendingDiskon);
      setApprovedPin(pin);
      setPendingDiskon(null);
    } else if (supervisorAction === 'void_cart') {
      setCart([]);
      kosongkanPromo();
      if (anggota) setPelanggan('Umum (Cash)');
    }

    setIsSupervisorModalOpen(false);
    setSupervisorPinInput('');
    setSupervisorPinError(null);
    setSupervisorAction(null);
  };

  const handleCancelSupervisorModal = () => {
    setIsSupervisorModalOpen(false);
    setSupervisorPinInput('');
    setSupervisorPinError(null);
    setSupervisorAction(null);
    setPendingDiskon(null);
  };

  // Fullscreen Toggle
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
      }
    }
  };

  // Open Checkout Modal
  const handleOpenCheckout = () => {
    if (cart.length === 0) return;
    // Diskon grosir yang membuat total potongan melewati batas wajib PIN supervisor
    if (diskonGrosir > 0 && posSettings.enableSupervisorPin && persenPotongan > posSettings.maxDiskonTanpaPin && !approvedPin) {
      setPendingDiskon(persenPotongan);
      setPinGrosir(true);
      setSupervisorAction('discount');
      setSupervisorPinInput('');
      setSupervisorPinError(null);
      setIsSupervisorModalOpen(true);
      return;
    }
    setUangDiterima(grandTotal);
    setCheckoutError(null);
    setGeserBayar(false);
    setIsCheckoutModalOpen(true);
  };

  // Process Checkout
  const handleProcessCheckout = async () => {
    if (isSubmitting) return;
    if (metodePembayaran === 'Tunai' && uangDiterima < grandTotal) {
      setCheckoutError('Uang yang diterima kurang dari total pembayaran');
      if (posSettings.enableSound) playBeep('error');
      return;
    }

    setIsSubmitting(true);
    setCheckoutError(null);

    try {
      const res = await fetch('/api/pos/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart,
          pelanggan,
          metodePembayaran,
          diskonPct,
          uangDiterima: metodePembayaran === 'Tunai' ? uangDiterima : grandTotal,
          catatan,
          divisi: division,
          cabang,
          supervisorPin: approvedPin ?? undefined,
          ...(isFnb ? { tipePesanan, meja, kodeKupon, anggotaId: anggota?.id, tukarPoin: hemat.tukar, totalDilihat: grandTotal } : {}),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Gagal memproses checkout POS');
      }

      if (posSettings.enableSound) playBeep('success');
      setApprovedPin(null);
      setLastReceipt(json.data);
      setIsCheckoutModalOpen(false);
      setIsReceiptModalOpen(true);
      setCart([]); // Clear cart
      setCatatan('');
      setMeja('');
      setTipePesanan(TIPE_PESANAN[0]);
      kosongkanPromo();
      if (anggota) setPelanggan('Umum (Cash)');

      // Auto print if enabled
      if (posSettings.autoPrint) {
        setTimeout(() => {
          window.print();
        }, 500);
      }

      // Refresh stock locally
      setInventoryList((prev) =>
        prev.map((item) => {
          const bought = cart.find((c) => c.sku === item.sku);
          if (bought) {
            return { ...item, stok: item.stok - bought.qty };
          }
          return item;
        })
      );
    } catch (err: any) {
      setCheckoutError(err.message || 'Terjadi kesalahan sistem');
      if (posSettings.enableSound) playBeep('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Trigger Native 58mm Thermal Print
  const handlePrintThermal = () => {
    window.print();
  };

  // Kirim Nota via WhatsApp Otomatis
  const handleSendWhatsApp = () => {
    if (!lastReceipt) return;
    const itemsList = lastReceipt.items
      ?.map(
        (it: any) =>
          `• ${it.namaBarang} (${it.qty} x Rp ${it.hargaJual?.toLocaleString('id-ID')}) = Rp ${(
            it.qty * it.hargaJual
          )?.toLocaleString('id-ID')}`
      )
      .join('\n');
    const msg = `*STRUK PEMBAYARAN KASIR*\n*${posSettings.namaToko}*\n${posSettings.alamatToko}\n--------------------------------\nNo: ${lastReceipt.trxId}\nWaktu: ${new Date(lastReceipt.tanggal).toLocaleString('id-ID')}\nKasir: ${lastReceipt.kasir}\nPelanggan: ${lastReceipt.pelanggan}${lastReceipt.tipePesanan ? `\nPesanan: ${lastReceipt.tipePesanan}${lastReceipt.meja ? ` · Meja ${lastReceipt.meja}` : ''}` : ''}\n--------------------------------\n${itemsList}\n--------------------------------\n${barisBiaya(lastReceipt).map(([l, n]) => `${l}: Rp ${n.toLocaleString('id-ID')}\n`).join('')}*TOTAL: Rp ${lastReceipt.grandTotal?.toLocaleString('id-ID')}*\nBayar (${lastReceipt.metodePembayaran}): Rp ${lastReceipt.uangDiterima?.toLocaleString('id-ID')}\nKembalian: Rp ${lastReceipt.kembalian?.toLocaleString('id-ID')}\n--------------------------------\n${posSettings.pesanFooter || 'Terima kasih atas kunjungan Anda!'}`;

    const clean = waPhone.replace(/[^0-9]/g, '');
    const phoneParam = clean ? (clean.startsWith('0') ? '62' + clean.slice(1) : clean) : '';
    const url = phoneParam
      ? `https://api.whatsapp.com/send?phone=${phoneParam}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="palet-asli min-h-screen bg-slate-900 text-slate-100 flex flex-col antialiased selection:bg-emerald-500 selection:text-white">
      {/* ============================================================ */}
      {/* 1. TOP HEADER: Mobile & Desktop POS Bar */}
      {/* ============================================================ */}
      <header className="h-14 sm:h-16 bg-slate-950/80 backdrop-blur-md border-b border-slate-800 px-3 sm:px-6 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Link
            href={ROUTES.DASHBOARD}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition"
            title="Kembali ke Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Dashboard</span>
          </Link>

          <div className="h-4 w-px bg-slate-800 hidden sm:block" />

          <div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <h1 className="text-sm sm:text-base font-bold text-white tracking-tight whitespace-nowrap">
                POS<span className="hidden sm:inline"> Kasir Mobile</span>
              </h1>
              <span className="hidden sm:inline text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono font-medium">
                {posSettings.ukuranKertas}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 hidden sm:block">
              Kasir: <strong className="text-slate-200">{user?.name || 'Administrator'}</strong> ({user?.role || 'Staff'})
            </p>
          </div>
        </div>

        {/* Middle: Mode Badge (Read-only) + Ganti Cabang (Boleh di dalam Apps) */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {/* Mode Badge Status */}
          <div
            className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-xs font-bold border ${
              isManufaktur
                ? 'bg-blue-950/80 border-blue-800 text-blue-300'
                : 'bg-emerald-950/80 border-emerald-800 text-emerald-300'
            }`}
            title="Mode operasional kasir (Ganti mode wajib logout dulu)"
          >
            {isManufaktur ? <Factory className="w-3.5 h-3.5 text-blue-400" /> : <Coffee className="w-3.5 h-3.5 text-emerald-400" />}
            <span className="hidden sm:inline">
              {isManufaktur ? 'POS Manufaktur' : 'POS Food & Beverages'}
            </span>
          </div>

          {/* Ganti Cabang Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowPosCabang((p) => !p)}
              className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-200 text-xs font-semibold transition"
              title="Ganti Cabang Kasir"
            >
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate max-w-[72px] sm:max-w-none">{cabang}</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {showPosCabang && (
              <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 w-56 bg-slate-900 rounded-2xl shadow-2xl border border-slate-800 p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-3 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-800 mb-1">
                  <MapPin className="w-3 h-3" />
                  <span>Pilih Cabang Kasir</span>
                </div>
                {availableCabang.map((c) => {
                  const isActive = cabang === c;
                  return (
                    <button
                      key={c}
                      onClick={() => {
                        setCabang(c);
                        setShowPosCabang(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs text-left transition ${
                        isActive
                          ? 'bg-emerald-600 text-white font-bold shadow-sm'
                          : 'hover:bg-slate-800 text-slate-300'
                      }`}
                    >
                      <span>{c}</span>
                      {isActive && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Action Icons */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Sound Toggle */}
          <button
            onClick={() =>
              setPosSettings((p) => ({ ...p, enableSound: !p.enableSound }))
            }
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition"
            title={posSettings.enableSound ? 'Suara Aktif' : 'Suara Senyap'}
          >
            {posSettings.enableSound ? (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {/* Fullscreen Toggle */}
          <button
            onClick={toggleFullscreen}
            className="hidden sm:flex p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition"
            title="Mode Layar Penuh"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {/* Setting POS Button */}
          <button
            onClick={() => setIsSettingsModalOpen(true)}
            className="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-semibold transition border border-slate-700/60"
            title="Pengaturan Khusus POS"
          >
            <Settings className="w-4 h-4 text-slate-300" />
            <span className="hidden md:inline">Setting POS</span>
          </button>

          {/* Tombol keranjang header: tablet saja; di HP pakai bar bawah */}
          <button
            onClick={() => setMobileCartOpen(true)}
            className="hidden sm:flex lg:hidden relative items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow-lg shadow-emerald-600/30"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{cart.length > 0 ? formatRupiah(grandTotal) : 'Keranjang'}</span>
            {totalItemCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-white text-emerald-950 text-[10px] font-black">
                {totalItemCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* ============================================================ */}
      {/* 2. MAIN BODY: Catalog Grid (Left) + Cart Drawer (Right) */}
      {/* ============================================================ */}
      <div className="flex-1 flex overflow-hidden">
        {/* CATALOG VIEW (Left / Full on Mobile) */}
        <main className="flex-1 flex flex-col overflow-hidden bg-slate-900/60 p-3 pb-24 sm:p-4 sm:pb-4 md:p-6">
          {/* Search & Brand Filter Bar */}
          <div className="space-y-3 mb-4">
            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari SKU, nama barang, atau scan barcode..."
                  className="w-full bg-slate-950/70 border border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition shadow-inner"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsCameraOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-md transition shrink-0"
                title="Pindai Barcode / QR dengan Kamera HP"
              >
                <Camera className="w-4 h-4" />
                <span className="hidden sm:inline">Scan Kamera</span>
              </button>
            </div>

            {/* Brand Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
              {brands.map((brand) => (
                <button
                  key={brand}
                  onClick={() => setSelectedBrand(brand)}
                  className={`px-3 py-1.5 rounded-full whitespace-nowrap font-medium transition ${
                    selectedBrand === brand
                      ? 'bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-500/20'
                      : 'bg-slate-800/80 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {brand}
                </button>
              ))}
            </div>
          </div>

          {/* Product Grid */}
          <div className="flex-1 overflow-y-auto pr-1">
            {loadingItems ? (
              <div className="flex items-center justify-center h-64 text-slate-500 text-sm">
                <MemuatProgres teks="Memuat katalog produk inventory..." />
              </div>
            ) : kartu.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-slate-500 text-sm gap-2">
                <AlertCircle className="w-8 h-8 text-slate-600" />
                <p>Tidak ada produk ditemukan</p>
              </div>
            ) : (
              <section
                aria-label="Katalog Produk POS"
                className={`grid gap-2.5 sm:gap-3 ${
                  posSettings.gridMode === 'compact'
                    ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5'
                    : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-3 xl:grid-cols-4'
                }`}
              >
                {kartu.map((k) => {
                  const item = k.varian[0];
                  const banyak = k.varian.length > 1;
                  const ekstra = isFnb ? tambahanUntuk(item, inventoryList) : [];
                  const jumlah = cart.filter((c) => k.varian.some((v) => v.sku === c.sku)).reduce((s, c) => s + c.qty, 0);
                  const isOutOfStock = k.varian.every((v) => stokJual(v) <= 0);
                  const foto = isFnb ? k.varian.find((v) => (v.fotoVersi ?? 0) > 0) : undefined;

                  return (
                    <article key={k.kunci}>
                      <button
                        onClick={() =>
                          banyak || ekstra.length > 0 ? setPilihan({ nama: k.nama, varian: k.varian }) : addToCart(item)
                        }
                        disabled={isOutOfStock}
                        className={`w-full h-full relative flex flex-col text-left p-3 rounded-2xl border transition-all duration-150 active:scale-95 group ${
                          isOutOfStock
                            ? 'bg-slate-950/40 border-slate-800/40 opacity-50 cursor-not-allowed'
                            : jumlah > 0
                            ? 'bg-slate-800 border-emerald-500/70 shadow-lg shadow-emerald-500/10'
                            : 'bg-slate-950/80 hover:bg-slate-800/90 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {/* In-Cart Badge */}
                        {jumlah > 0 && (
                          <span className="absolute top-2 right-2 flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500 text-slate-950 font-black text-xs shadow-md">
                            {jumlah}
                          </span>
                        )}

                        {foto && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/fnb/menu/foto/${encodeURIComponent(foto.sku)}?v=${foto.fotoVersi}`}
                            alt=""
                            loading="lazy"
                            className="w-full aspect-[4/3] rounded-xl object-cover mb-2"
                          />
                        )}

                        {/* Brand/kategori & SKU */}
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 mb-1">
                          <span className="font-semibold uppercase truncate">{isFnb ? item.kategori || 'Menu' : item.brand || 'Duta Pangan'}</span>
                          <span className="font-mono text-slate-500">{banyak ? `${k.varian.length} varian` : item.sku}</span>
                        </div>

                        {/* Name */}
                        <h3 className="font-semibold text-slate-100 text-xs sm:text-sm line-clamp-2 leading-snug mb-2 group-hover:text-emerald-300 transition">
                          {k.nama}
                        </h3>

                        <div className="mt-auto pt-2 border-t border-slate-800/80 flex items-center justify-between">
                          <div>
                            <div className="text-[11px] font-bold text-emerald-400 sm:text-xs">
                              {banyak && <span className="font-normal text-slate-400">mulai </span>}
                              {formatRupiah(Number(item.hargaJual || 0))}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {isFnb && k.varian.every(dibuatSaatDipesan) ? (
                                'Dibuat saat dipesan'
                              ) : banyak ? (
                                isOutOfStock ? 'Habis' : 'Pilih varian'
                              ) : (
                                <>Stok: <strong className={item.stok <= 5 ? 'text-amber-400' : 'text-slate-300'}>{item.stok}</strong></>
                              )}
                            </div>
                          </div>

                          <div className="w-7 h-7 rounded-xl bg-slate-800 group-hover:bg-emerald-500 group-hover:text-slate-950 flex items-center justify-center text-slate-400 transition">
                            <Plus className="w-4 h-4" />
                          </div>
                        </div>
                      </button>
                    </article>
                  );
                })}
              </section>
            )}
          </div>
        </main>

        {pilihan && (
          <PilihMenu
            nama={pilihan.nama}
            varian={pilihan.varian}
            tambahan={tambahanUntuk(pilihan.varian[0], inventoryList)}
            onClose={() => setPilihan(null)}
            onPilih={(items) => {
              items.forEach(addToCart);
              setPilihan(null);
            }}
          />
        )}

        {/* ============================================================ */}
        {/* 3. CART DRAWER: Desktop Sidebar & Mobile Slide-Over */}
        {/* ============================================================ */}
        <aside
          className={`fixed inset-y-0 right-0 z-50 w-full sm:w-96 lg:static lg:w-96 bg-slate-950 border-l border-slate-800 flex flex-col transition-transform duration-300 ${
            mobileCartOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
          }`}
        >
          {/* Cart Header */}
          <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-emerald-400" />
              <h2 className="font-bold text-sm text-white">Keranjang POS</h2>
              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold font-mono">
                {totalItemCount} pcs
              </span>
            </div>

            <div className="flex items-center gap-1">
              {cart.length > 0 && (
                <button
                  onClick={clearCart}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-900 transition"
                  title="Hapus Semua"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={() => setMobileCartOpen(false)}
                className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Cart Customer Select / Quick Input */}
          <div className="p-3 border-b border-slate-800 bg-slate-900/40">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">
              Nama Pelanggan
            </label>
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-slate-500" />
              <input
                type="text"
                value={pelanggan}
                onChange={(e) => setPelanggan(e.target.value)}
                placeholder="Pelanggan umum..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {isFnb && <BarShift cabang={cabang} />}
          {isFnb && (
            <PesananFnb
              cabang={cabang}
              cart={cart}
              onCart={setCart}
              tipe={tipePesanan}
              onTipe={setTipePesanan}
              meja={meja}
              onMeja={setMeja}
              pelanggan={pelanggan}
              onPelanggan={setPelanggan}
              catatan={catatan}
              onCatatan={setCatatan}
              onDisimpan={() => {
                setCart([]);
                setDiskonPct(0);
                setApprovedPin(null);
                setCatatan('');
                setPelanggan('Umum (Cash)');
                setMeja('');
                kosongkanPromo();
              }}
            />
          )}
          {isFnb && !promoTerkunci && (
            <PromoAnggota
              adaKupon={daftarPromo.some((x) => x.kode !== null)}
              adaPoin={aturanPoin.belanja > 0 || aturanPoin.nilai > 0}
              kode={kodeKupon}
              onKode={setKodeKupon}
              kuponDitolak={cart.length > 0 && hemat.kuponDitolak}
              anggota={anggota}
              onAnggota={(a) => {
                setAnggota(a);
                setPelanggan(a?.nama ?? 'Umum (Cash)');
              }}
              tukar={tukarPoin}
              onTukar={setTukarPoin}
              dipakai={hemat.tukar}
              dapat={hemat.dapat}
            />
          )}

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {cart.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-600 text-xs gap-2 py-12">
                <ShoppingCart className="w-10 h-10 stroke-[1.5]" />
                <p>Keranjang masih kosong</p>
                <p className="text-[11px] text-slate-500">Pilih produk di katalog untuk ditambahkan</p>
              </div>
            ) : (
              cart.map((item) => (
                <div
                  key={item.sku}
                  className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-2.5"
                >
                  <div className="flex-1 min-w-0">
                    <h4 className="text-xs font-semibold text-slate-200 truncate">{item.namaBarang}</h4>
                    <div className="text-[11px] text-emerald-400 font-mono font-medium">
                      {formatRupiah(item.hargaJual)} &times; {item.qty} ={' '}
                      <strong className="text-slate-100">{formatRupiah(item.hargaJual * item.qty - grosirBaris(item))}</strong>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500" htmlFor={`grosir-${item.sku}`}>
                        Diskon grosir Rp
                      </label>
                      <input
                        id={`grosir-${item.sku}`}
                        type="number"
                        min={0}
                        value={item.diskonGrosir || ''}
                        placeholder="0"
                        onChange={(e) => ubahGrosir(item.sku, Number(e.target.value))}
                        className="w-24 rounded-md border border-slate-800 bg-slate-950 px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-200 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    {(item.isi ?? 0) > 1 && (
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.sku, item.isi as number)}
                          className="rounded border border-slate-700 px-1.5 py-0.5 font-semibold text-slate-300 hover:bg-slate-800"
                        >
                          +1 karton ({item.isi} pcs)
                        </button>
                        {item.qty >= (item.isi as number) && (
                          <span className="font-mono">
                            Harga karton: {formatRupiah(((item.hargaJual * item.qty - grosirBaris(item)) / item.qty) * (item.isi as number))}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quantity Stepper */}
                  <div className="flex items-center gap-1 bg-slate-950 rounded-lg border border-slate-800 p-0.5">
                    <button
                      onClick={() => updateCartQty(item.sku, -1)}
                      className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-slate-800 active:scale-95"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold font-mono text-white">
                      {item.qty}
                    </span>
                    <button
                      onClick={() => updateCartQty(item.sku, 1)}
                      className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-slate-800 active:scale-95"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <button
                    onClick={() => removeFromCart(item.sku)}
                    className="text-slate-500 hover:text-red-400 p-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Cart Summary & Checkout CTA */}
          <div className="p-4 border-t border-slate-800 bg-slate-950 space-y-3">
            {/* Diskon Input with Anti-Fraud Indicator */}
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Diskon Transaksi (%)</span>
                {posSettings.enableSupervisorPin && (
                  <span
                    className="text-[9px] px-1 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-mono"
                    title={`Diskon di atas ${posSettings.maxDiskonTanpaPin}% butuh otorisasi PIN Supervisor`}
                  >
                    Max {posSettings.maxDiskonTanpaPin}%
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 w-24">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={diskonPct}
                  onChange={(e) => handleDiscountChange(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-right text-xs text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                />
                <span className="text-slate-500 font-mono">%</span>
              </div>
            </div>

            {/* Calculations Breakdown */}
            <div className="space-y-1 pt-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Subtotal ({totalItemCount} pcs)</span>
                <span className="font-mono text-slate-200">{formatRupiah(subtotal)}</span>
              </div>
              {nominalDiskon > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>Potongan Diskon</span>
                  <span className="font-mono">- {formatRupiah(nominalDiskon)}</span>
                </div>
              )}
              {barisBiaya({ ...biaya, namaPromo: hemat.promo, potonganPromo: hemat.potonganPromo, potonganPoin: hemat.potonganPoin }).map(([label, n]) => (
                <div key={label} className="flex justify-between text-slate-400">
                  <span>{label}</span>
                  <span className="font-mono text-slate-200">{formatRupiah(n)}</span>
                </div>
              ))}
              <div className="flex justify-between text-base font-extrabold text-white pt-2 border-t border-slate-800">
                <span>Grand Total</span>
                <span className="text-emerald-400 font-mono">{formatRupiah(grandTotal)}</span>
              </div>
            </div>

            {/* Checkout Action Button */}
            <button
              onClick={handleOpenCheckout}
              disabled={cart.length === 0}
              className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-black text-sm transition shadow-xl shadow-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <span>Bayar & Cetak Nota</span>
              <span className="font-mono">({formatRupiah(grandTotal)})</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Bar keranjang bawah (HP): selalu terlihat, buka drawer keranjang untuk edit & bayar */}
      {!mobileCartOpen && (
        <div className="sm:hidden fixed inset-x-0 bottom-0 z-30 p-3 bg-slate-950/95 backdrop-blur-md border-t border-slate-800">
          <button
            onClick={() => setMobileCartOpen(true)}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-emerald-500 active:scale-[0.98] text-slate-950 font-black text-sm transition shadow-xl shadow-emerald-500/20"
          >
            <ShoppingCart className="w-5 h-5 shrink-0" />
            <span className="text-left leading-tight">
              <span className="block">{cart.length > 0 ? 'Keranjang & Bayar' : 'Keranjang kosong'}</span>
              <span className="block text-[11px] font-bold opacity-75">{totalItemCount} item</span>
            </span>
            <span className="ml-auto font-mono">{formatRupiah(grandTotal)}</span>
          </button>
        </div>
      )}

      {/* ============================================================ */}
      {/* 4. MODAL: Checkout & Pembayaran — Desktop Landscape */}
      {/* ============================================================ */}
      {isCheckoutModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl lg:rounded-3xl w-full max-w-lg lg:max-w-5xl max-h-[92vh] overflow-hidden shadow-2xl flex flex-col animate-in zoom-in-95 duration-150">
            <div className="p-5 sm:px-8 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900">
              <div>
                <h3 className="font-bold text-base lg:text-lg text-white">Pembayaran Kasir POS</h3>
                <p className="text-xs text-slate-400">Pilih metode bayar dan konfirmasi transaksi</p>
              </div>
              <button
                type="button"
                onClick={() => setIsCheckoutModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:px-8 sm:p-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6">
                {/* Kolom Kiri: Tagihan & Metode */}
                <div className="space-y-4">
                  {/* Grand Total Display */}
                  <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 text-center">
                    <span className="text-xs text-slate-400 uppercase tracking-wider font-semibold">
                      Total Tagihan
                    </span>
                    <div className="text-3xl lg:text-4xl font-black text-emerald-400 font-mono mt-1">
                      {formatRupiah(grandTotal)}
                    </div>
                  </div>

                  {/* Payment Methods */}
                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-2">
                      Metode Pembayaran
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['Tunai', 'Transfer', 'QRIS'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMetodePembayaran(m)}
                          className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 text-xs font-bold transition ${
                            metodePembayaran === m
                              ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400 shadow-md shadow-emerald-500/10'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {m === 'Tunai' && <Banknote className="w-5 h-5" />}
                          {m === 'Transfer' && <CreditCard className="w-5 h-5" />}
                          {m === 'QRIS' && <QrCode className="w-5 h-5" />}
                          <span>{m}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Catatan / Keterangan Optional */}
                  <div>
                    <label className="text-xs font-semibold text-slate-400 block mb-1">
                      Catatan Tambahan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={catatan}
                      onChange={(e) => setCatatan(e.target.value)}
                      placeholder="e.g. Pembelian take away / meja 4..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Kolom Kanan: Uang Diterima & Kembalian */}
                <div className="space-y-4">
                  {/* Cash Tendered Input (jika Tunai) */}
                  {metodePembayaran === 'Tunai' ? (
                    <div className="space-y-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          Uang Diterima Kasir (Rp)
                        </label>
                        <input
                          type="number"
                          value={uangDiterima || ''}
                          onChange={(e) => setUangDiterima(Number(e.target.value))}
                          placeholder="0"
                          className="w-full bg-slate-950 border-2 border-slate-800 focus:border-emerald-500 rounded-xl px-4 py-3 text-xl font-mono font-bold text-white focus:outline-none"
                        />
                      </div>

                      {/* Quick Cash Suggestions */}
                      <div>
                        <span className="text-[11px] text-slate-500 block mb-1.5 font-medium">Uang Cepat / Pas:</span>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setUangDiterima(grandTotal)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-bold hover:bg-emerald-500/30 border border-emerald-500/30"
                          >
                            Uang Pas
                          </button>
                          {[10000, 20000, 50000, 100000].map((nominal) => (
                            <button
                              key={nominal}
                              type="button"
                              onClick={() => setUangDiterima((prev) => (prev || 0) + nominal)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium hover:bg-slate-700"
                            >
                              +{formatRupiah(nominal)}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Kembalian Calculation */}
                      <div
                        className={`p-4 rounded-xl border flex justify-between items-center text-sm ${
                          kurangBayar > 0 ? 'bg-red-950/40 border-red-800' : 'bg-slate-950 border-slate-800'
                        }`}
                      >
                        <span className={`font-medium ${kurangBayar > 0 ? 'text-red-300' : 'text-slate-400'}`}>
                          {kurangBayar > 0 ? 'Uang Kurang:' : 'Kembalian:'}
                        </span>
                        <span className={`font-mono font-black text-lg ${kurangBayar > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                          {formatRupiah(kurangBayar > 0 ? kurangBayar : kembalian)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-3">
                      <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto">
                        {metodePembayaran === 'QRIS' ? <QrCode className="w-6 h-6" /> : <CreditCard className="w-6 h-6" />}
                      </div>
                      <div className="text-sm font-bold text-white">
                        Pembayaran Non-Tunai ({metodePembayaran})
                      </div>
                      <p className="text-xs text-slate-400 max-w-xs mx-auto">
                        Pastikan pelanggan telah melakukan transfer/scan barcode QRIS sesuai total tagihan sebesar{' '}
                        <span className="text-emerald-400 font-mono font-bold">{formatRupiah(grandTotal)}</span>.
                      </p>
                    </div>
                  )}

                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{checkoutError}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer (Fixed Bottom) */}
            <div className="p-4 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-950 shrink-0">
              {geserBayar ? (
                <div className="w-full space-y-2">
                  <GeserKonfirmasi
                    label={`Geser untuk bayar ${formatRupiah(grandTotal)}`}
                    onKonfirmasi={handleProcessCheckout}
                    memproses={isSubmitting}
                  />
                  <button
                    type="button"
                    onClick={() => setGeserBayar(false)}
                    disabled={isSubmitting}
                    className="w-full py-1.5 text-xs font-semibold text-slate-400 hover:text-white transition disabled:opacity-40"
                  >
                    Batal konfirmasi
                  </button>
                </div>
              ) : (
              <>
              <button
                type="button"
                onClick={() => setIsCheckoutModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  if (kurangBayar > 0) return;
                  // Geser-untuk-bayar hanya di layar sentuh (HP/tablet); desktop langsung proses
                  if (window.matchMedia('(pointer: coarse)').matches) setGeserBayar(true);
                  else void handleProcessCheckout();
                }}
                disabled={isSubmitting || kurangBayar > 0}
                title={kurangBayar > 0 ? `Uang diterima kurang ${formatRupiah(kurangBayar)}` : undefined}
                className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition shadow-lg shadow-emerald-500/20 disabled:bg-slate-700 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed flex items-center gap-2"
              >
                {kurangBayar > 0 && !isSubmitting ? (
                  <span>Uang Kurang {formatRupiah(kurangBayar)}</span>
                ) : isSubmitting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Konfirmasi Pembayaran</span>
                  </>
                )}
              </button>
              </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 5. MODAL: Nota Thermal 58mm & Print Preview */}
      {/* ============================================================ */}
      {isReceiptModalOpen && lastReceipt && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col my-auto animate-in fade-in zoom-in-95 duration-200">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>Transaksi Selesai</span>
              </div>
              <button
                onClick={() => setIsReceiptModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Thermal Receipt Container (Styled strictly for 58mm printer) */}
            <div className="p-4 sm:p-6 sm:px-8 bg-slate-950/60 overflow-y-auto max-h-[65vh]">
              <div className="flex justify-end max-w-[280px] sm:max-w-[300px] mx-auto mb-2">
                <button
                  type="button"
                  disabled={mengunduhNota}
                  onClick={async () => {
                    setMengunduhNota(true);
                    try {
                      const png = await gambarNotaPng(lastReceipt, posSettings);
                      await simpanPng(png, `nota-${lastReceipt.trxId}.png`);
                    } catch {
                      alert('Gagal membuat gambar nota. Coba lagi.');
                    } finally {
                      setMengunduhNota(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 transition disabled:opacity-50"
                  title="Simpan nota sebagai gambar PNG"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{mengunduhNota ? 'Menyiapkan...' : 'Unduh PNG'}</span>
                </button>
              </div>
              <div
                id="thermal-receipt-58mm"
                className="bg-white text-black p-4 rounded-xl shadow-lg font-mono text-[11px] leading-tight max-w-[280px] sm:max-w-[300px] mx-auto border border-gray-200"
              >
                {/* Header Nota */}
                <div className="text-center pb-2 border-b border-dashed border-gray-400">
                  <div className="font-black text-sm uppercase tracking-wide">
                    {posSettings.namaToko}
                  </div>
                  <div className="text-[10px] text-gray-700 whitespace-pre-line mt-0.5">
                    {posSettings.alamatToko}
                  </div>
                  <div className="text-[10px] text-gray-700 mt-0.5">
                    Telp: {posSettings.teleponToko}
                  </div>
                </div>

                {/* Metadata Trx */}
                <div className="py-2 border-b border-dashed border-gray-400 text-[10px] space-y-0.5">
                  <div className="flex justify-between">
                    <span>No Trx:</span>
                    <strong className="font-bold">{lastReceipt.trxId}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Waktu:</span>
                    <span>
                      {new Date(lastReceipt.tanggal).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Kasir:</span>
                    <span>{lastReceipt.kasir}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Pelanggan:</span>
                    <span>{lastReceipt.pelanggan}</span>
                  </div>
                  {lastReceipt.tipePesanan && (
                    <div className="flex justify-between">
                      <span>Pesanan:</span>
                      <span>
                        {lastReceipt.tipePesanan}
                        {lastReceipt.meja ? ` · Meja ${lastReceipt.meja}` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {/* Itemized List */}
                <div className="py-2 border-b border-dashed border-gray-400 space-y-1.5">
                  {lastReceipt.items?.map((it: any, idx: number) => (
                    <div key={idx}>
                      <div className="font-semibold truncate">{it.namaBarang}</div>
                      <div className="flex justify-between text-[10px] text-gray-700">
                        <span>
                          {it.qty} x {it.hargaJual?.toLocaleString('id-ID')}
                        </span>
                        <span>{(it.qty * it.hargaJual)?.toLocaleString('id-ID')}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Totals */}
                <div className="py-2 border-b border-dashed border-gray-400 space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span>Rp {lastReceipt.subtotal?.toLocaleString('id-ID')}</span>
                  </div>
                  {lastReceipt.diskonGrosir > 0 && (
                    <div className="flex justify-between">
                      <span>Diskon grosir:</span>
                      <span>- Rp {lastReceipt.diskonGrosir.toLocaleString('id-ID')}</span>
                    </div>
                  )}
                  {lastReceipt.nominalDiskon > 0 && (
                    <div className="flex justify-between">
                      <span>Diskon ({lastReceipt.diskonPct}%):</span>
                      <span>- Rp {lastReceipt.nominalDiskon?.toLocaleString('id-ID')}</span>
                    </div>
                  )}
                  {barisBiaya(lastReceipt).map(([label, n]) => (
                    <div key={label} className="flex justify-between">
                      <span>{label}:</span>
                      <span>Rp {n.toLocaleString('id-ID')}</span>
                    </div>
                  ))}
                  <div className="flex justify-between text-xs font-black pt-1 border-t border-gray-300">
                    <span>TOTAL:</span>
                    <span>Rp {lastReceipt.grandTotal?.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between pt-1">
                    <span>Bayar ({lastReceipt.metodePembayaran}):</span>
                    <span>Rp {lastReceipt.uangDiterima?.toLocaleString('id-ID')}</span>
                  </div>
                  {lastReceipt.metodePembayaran === 'Tunai' && (
                    <div className="flex justify-between font-bold">
                      <span>Kembali:</span>
                      <span>Rp {lastReceipt.kembalian?.toLocaleString('id-ID')}</span>
                    </div>
                  )}
                </div>

                {/* Footer Greeting */}
                <div className="text-center pt-3 text-[9px] text-gray-600 whitespace-pre-line leading-snug">
                  {posSettings.pesanFooter}
                </div>
              </div>
            </div>

            {/* WhatsApp Share Box */}
            <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 flex items-center gap-2">
              <input
                type="tel"
                placeholder="No. WA Pelanggan (08xx)..."
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-mono"
              />
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-xs flex items-center gap-1.5 transition shadow-sm whitespace-nowrap"
                title="Kirim Struk via WhatsApp"
              >
                <span>Kirim WA</span>
              </button>
            </div>

            {/* Modal Actions */}
            <div className="p-4 border-t border-slate-800 flex items-center justify-between gap-2 bg-slate-950">
              <button
                type="button"
                onClick={() => setIsReceiptModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition"
              >
                Transaksi Baru
              </button>

              <button
                type="button"
                onClick={handlePrintThermal}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition shadow-lg shadow-emerald-500/20 flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Nota (58mm)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 6. MODAL: Setting POS (Terpisah dari BackOffice Gudang) */}
      {/* ============================================================ */}
      {isSettingsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 sm:px-8 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="font-bold text-base text-white">Pengaturan Khusus POS</h3>
                  <p className="text-xs text-slate-400">
                    Konfigurasi printer thermal 58mm, nota, dan audio kasir
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsSettingsModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Settings Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                saveSettings({
                  namaToko: String(fd.get('namaToko') || DEFAULT_POS_SETTINGS.namaToko),
                  alamatToko: String(fd.get('alamatToko') || DEFAULT_POS_SETTINGS.alamatToko),
                  teleponToko: String(fd.get('teleponToko') || DEFAULT_POS_SETTINGS.teleponToko),
                  pesanFooter: String(fd.get('pesanFooter') || DEFAULT_POS_SETTINGS.pesanFooter),
                  ukuranKertas: (fd.get('ukuranKertas') as any) || '58mm',
                  autoPrint: fd.get('autoPrint') === 'on',
                  enableSound: fd.get('enableSound') === 'on',
                  gridMode: (fd.get('gridMode') as any) || 'normal',
                  defaultMetode: (fd.get('defaultMetode') as any) || 'Tunai',
                  // Aturan PIN tidak bisa diubah kasir: tetap nilai dari Pengaturan Perusahaan
                  enableSupervisorPin: posSettings.enableSupervisorPin,
                  maxDiskonTanpaPin: posSettings.maxDiskonTanpaPin,
                  requirePinVoidCart: posSettings.requirePinVoidCart,
                });
              }}
              className="p-5 sm:px-8 space-y-4 overflow-y-auto max-h-[70vh]"
            >
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
                  Header & Kontak Nota Kasir
                </h4>
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Nama Toko / Usaha
                  </label>
                  <input
                    type="text"
                    name="namaToko"
                    defaultValue={posSettings.namaToko}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Alamat pada Nota
                  </label>
                  <textarea
                    name="alamatToko"
                    rows={2}
                    defaultValue={posSettings.alamatToko}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Nomor WhatsApp / Telp
                  </label>
                  <input
                    type="text"
                    name="teleponToko"
                    defaultValue={posSettings.teleponToko}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-slate-800">
                <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
                  Printer Thermal & Kertas
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-1">
                      Ukuran Kertas Thermal
                    </label>
                    <select
                      name="ukuranKertas"
                      defaultValue={posSettings.ukuranKertas}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="58mm">58mm (Kecil / Mobile POS)</option>
                      <option value="80mm">80mm (Standar Kasir Besar)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-1">
                      Tata Letak Produk
                    </label>
                    <select
                      name="gridMode"
                      defaultValue={posSettings.gridMode}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="normal">Normal (Katalog Standar)</option>
                      <option value="compact">Kompak (Banyak Produk di Layar HP)</option>
                    </select>
                  </div>
                </div>

                {/* Toggles */}
                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      name="autoPrint"
                      defaultChecked={posSettings.autoPrint}
                      className="rounded border-slate-700 text-emerald-500 focus:ring-emerald-500"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-slate-200">Auto Print Nota</div>
                      <div className="text-[10px] text-slate-400">
                        Otomatis buka dialog cetak thermal begitu checkout sukses
                      </div>
                    </div>
                  </label>

                  <label className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      name="enableSound"
                      defaultChecked={posSettings.enableSound}
                      className="rounded border-slate-700 text-emerald-500 focus:ring-emerald-500"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-slate-200">Suara Beep Kasir</div>
                      <div className="text-[10px] text-slate-400">
                        Mainkan audio efek saat tambah item dan transaksi berhasil
                      </div>
                    </div>
                  </label>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Pesan Footer Nota
                  </label>
                  <textarea
                    name="pesanFooter"
                    rows={2}
                    defaultValue={posSettings.pesanFooter}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Anti-Fraud & Supervisor PIN Protection Section */}
              <div className="space-y-3 pt-3 border-t border-slate-800">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400" />
                  <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                    Keamanan & Anti-Fraud Kasir (PIN Supervisor)
                  </h4>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1">
                  <div>
                    PIN supervisor:{' '}
                    <span className="font-semibold text-slate-100">
                      {posSettings.enableSupervisorPin ? 'Wajib' : 'Tidak wajib'}
                    </span>
                  </div>
                  {posSettings.enableSupervisorPin && (
                    <>
                      <div>Diskon tanpa PIN maks: <span className="font-mono text-slate-100">{posSettings.maxDiskonTanpaPin}%</span></div>
                      <div>Kosongkan keranjang: {posSettings.requirePinVoidCart ? 'pakai PIN' : 'tanpa PIN'}</div>
                    </>
                  )}
                  <p className="text-[10px] text-slate-500 pt-1">
                    Diatur oleh Direktur Utama di menu Pengaturan Perusahaan.
                  </p>
                </div>
              </div>

              <div className="p-4 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-950 -mx-5 -mb-5 mt-4">
                <button
                  type="button"
                  onClick={() => setIsSettingsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition shadow-lg shadow-emerald-500/20"
                >
                  Simpan Setting POS
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 7. MODAL: Otorisasi PIN Supervisor Kasir (Anti-Fraud) */}
      {/* ============================================================ */}
      {isSupervisorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="pos-supervisor-title"
            className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-150 text-white"
          >
            {/* Header Dialog */}
            <header className="p-5 sm:px-8 border-b border-slate-800 flex items-start justify-between bg-gradient-to-r from-amber-950/40 via-slate-900 to-slate-900">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shadow-xs">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                {/* Triple Line: Title, Sub-Title, Sub-Sub-Title */}
                <div>
                  <h3 id="pos-supervisor-title" className="text-sm sm:text-base font-extrabold text-white tracking-tight leading-tight">
                    Otorisasi Supervisor
                  </h3>
                  <p className="text-xs text-slate-400 font-medium mt-0.5">
                    Verifikasi Keamanan Kasir POS
                  </p>
                  <p className="text-[11px] text-amber-400 font-semibold mt-0.5">
                    {supervisorAction === 'discount'
                      ? `Diskon Khusus > ${posSettings.maxDiskonTanpaPin}%`
                      : 'Pembatalan Keranjang (Void Cart)'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCancelSupervisorModal}
                className="text-slate-400 hover:text-white p-1 rounded-xl transition"
                aria-label="Tutup Dialog Otorisasi"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            {/* Action Summary Info Card (List Dual-Line) */}
            <form onSubmit={handleVerifySupervisorPin} className="p-5 space-y-4">
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
                {supervisorAction === 'discount' ? (
                  <>
                    <div className="flex justify-between items-center text-slate-400">
                      <span>Diskon Diajukan:</span>
                      <span className="font-mono font-bold text-amber-400 text-sm">{pendingDiskon}%</span>
                    </div>
                    <div className="flex justify-between items-center text-slate-400">
                      <span>Batas Kasir Normal:</span>
                      <span className="font-mono text-slate-200">{posSettings.maxDiskonTanpaPin}%</span>
                    </div>
                    <div className="flex justify-between items-center text-slate-400 border-t border-slate-800 pt-1.5">
                      <span>Potongan Diskon:</span>
                      <span className="font-bold text-emerald-400 font-mono">
                        - {formatRupiah((subtotal * Number(pendingDiskon || 0)) / 100)}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between items-center text-slate-400">
                      <span>Aksi Diminta:</span>
                      <span className="font-bold text-red-400">Void / Hapus Keranjang</span>
                    </div>
                    <div className="flex justify-between items-center text-slate-400">
                      <span>Jumlah Item:</span>
                      <span className="font-semibold text-slate-200">{totalItemCount} pcs barang</span>
                    </div>
                    <div className="flex justify-between items-center text-slate-400 border-t border-slate-800 pt-1.5">
                      <span>Total Nilai Dibatalkan:</span>
                      <span className="font-bold text-red-400 font-mono text-sm">{formatRupiah(grandTotal)}</span>
                    </div>
                  </>
                )}
              </div>

              {/* PIN Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                    <span>Ketik PIN Supervisor:</span>
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">Default: 1234</span>
                </label>
                <input
                  type="password"
                  maxLength={6}
                  autoFocus
                  value={supervisorPinInput}
                  onChange={(e) => {
                    setSupervisorPinInput(e.target.value.replace(/\D/g, ''));
                    setSupervisorPinError(null);
                  }}
                  placeholder="PIN..."
                  className="w-full text-center tracking-[0.5em] font-mono text-xl font-bold bg-slate-950 border border-slate-800 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 rounded-xl px-4 py-2.5 outline-none text-white transition"
                />
              </div>

              {/* Error Alert */}
              {supervisorPinError && (
                <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-300 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{supervisorPinError}</span>
                </div>
              )}

              {/* Touchscreen Numeric Keypad for POS Terminal */}
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      if (k === 'C') setSupervisorPinInput('');
                      else if (k === '⌫') setSupervisorPinInput((p) => p.slice(0, -1));
                      else if (supervisorPinInput.length < 6) setSupervisorPinInput((p) => p + k);
                      setSupervisorPinError(null);
                    }}
                    className={`py-2 rounded-xl text-xs font-bold transition active:scale-95 ${
                      k === 'C'
                        ? 'bg-red-950/40 hover:bg-red-900/50 text-red-400 border border-red-800/60'
                        : k === '⌫'
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                        : 'bg-slate-800/80 hover:bg-slate-700 text-white border border-slate-700/80'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={handleCancelSupervisorModal}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!supervisorPinInput}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Setujui Otorisasi</span>
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {/* ============================================================ */}
      {/* 8. DEDICATED PRINT STYLES FOR 58mm THERMAL PRINTER */}
      {/* ============================================================ */}
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #thermal-receipt-58mm,
          #thermal-receipt-58mm * {
            visibility: visible;
          }
          #thermal-receipt-58mm {
            position: absolute;
            left: 0;
            top: 0;
            width: 58mm !important;
            max-width: 58mm !important;
            margin: 0 !important;
            padding: 2mm 3mm !important;
            box-shadow: none !important;
            border: none !important;
            font-size: 9.5px !important;
            color: black !important;
            background: white !important;
          }
          @page {
            size: 58mm auto;
            margin: 0;
          }
        }
      `}</style>

      {/* Camera Barcode Scanner Modal */}
      <CameraBarcodeScanner
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onScan={handleBarcodeScanned}
        title="Pindai Barcode / QR Produk Kasir"
      />
    </div>
  );
}

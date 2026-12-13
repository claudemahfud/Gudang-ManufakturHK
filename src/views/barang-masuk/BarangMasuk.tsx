'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { punyaRole } from '@/shared/lib/auth/roles';
import { Camera, Calendar, DollarSign, Building2, CreditCard, CheckCircle2, AlertCircle, Trash2, Sparkles, FileText, Download, Search, RefreshCw, Plus, ChevronDown, Truck, RotateCcw } from 'lucide-react';
import { formatTanggal, formatTanggalWaktu, formatRupiah, formatUkuranKali } from '@/shared/lib/utils';
import { useBarcodeScanner } from '@/shared/hooks/useBarcodeScanner';
import CameraBarcodeScanner from '@/shared/components/ui/CameraBarcodeScanner';
import { ToastFloater, ToastData } from '@/shared/components/ui/ToastFloater';
import DocumentModalViewer, { DocumentData } from '@/shared/components/documents/DocumentModalViewer';
import { exportToCsv, exportRekapToPdfA4Landscape } from '@/shared/lib/exportDoc';
import DateTimeFilterBar from '@/shared/components/ui/DateTimeFilterBar';
import PoDalamProses from './PoDalamProses';
import FormReturPelanggan from './FormReturPelanggan';
import { AksiHeader, GrupIkon, TombolIkon } from '@/shared/components/ui/AksiHeader';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import PilihSatuan from '@/shared/components/ui/PilihSatuan';
import { normalizeSatuan, satuanDasarOf } from '@/shared/lib/satuan';
import FotoNota from '@/views/biaya-operasional/FotoNota';
import { useDivision } from '@/shared/context/DivisionContext';
import { tulisJumlah } from '@/shared/lib/material-hitung';
import FormBeli from '@/views/material/FormBeli';
import Sertifikat from '@/views/material/Sertifikat';

// ============================================================
// PAGE: Barang Masuk (Purchasing & Penerimaan Stok)
// Route: /barang-masuk
// ============================================================

interface ItemMasuk {
  id: string;
  tanggal: string;
  sku: string;
  namaBarang: string;
  qty: number;
  satuan: string;
  /** Jumlah dan satuan yang diketik (Persewaan); kosong untuk Mode lain. */
  qtyInput?: number | null;
  satuanInput?: string | null;
  langsung?: boolean;
  hargaBeli: string | number | null;
  totalBeli?: string | number | null;
  supplier: string | null;
  skemaBayar?: 'lunas' | 'hutang' | 'retur' | null;
  sumberBeli?: 'pasar' | 'suplier' | null;
  namaPasar?: string | null;
  jenis?: 'PEMBELIAN' | 'RETUR_PELANGGAN';
  jatuhTempo?: string | null;
  noFaktur: string | null;
  keterangan: string | null;
  diterimaOleh?: string | null;
  fotoPenerimaan?: string | null;
  createdBy: string | null;
}

interface InventoryOption {
  sku: string;
  namaBarang: string;
  hargaBeli: string | number | null;
  hargaJual?: string | number | null;
  stok?: string | number | null;
  supplier?: string | null;
  pakaiKarton?: boolean | null;
  settingPcs?: number | null;
  gramasi?: string | null;
  satuanDasar?: string | null;
  hargaBeliKarton?: string | number | null;
}

interface SupplierOption {
  id: number;
  nama: string;
  kode?: string;
  telepon?: string;
}

export default function BarangMasuk() {
  // ============================================================
  // SECTION: State & Hooks
  // ============================================================
  const [data, setData] = useState<ItemMasuk[]>([]);
  const [inventoryList, setInventoryList] = useState<InventoryOption[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterLabel, setFilterLabel] = useState('Semua Waktu');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const router = useRouter();
  const { division, isUmkm, isSewa } = useDivision();
  // PO Loading dan Retur Pelanggan tidak ada di UMKM: tombolnya langsung membuka formulir
  const tanpaPo = isUmkm;
  const [sertifikat, setSertifikat] = useState<ItemMasuk | null>(null);
  const [baruMasuk, setBaruMasuk] = useState<string | null>(null); // Persewaan: ajakan menempatkan di rak
  const { data: session } = useSession();
  // Persewaan: Finance boleh mencatat pembelian, tetapi hapus dan retur milik gudang & pimpinan (sama dengan API)
  const tanpaRetur = tanpaPo || (isSewa && !punyaRole(session?.user as { role?: string; roles?: string[] } | undefined, ['Direktur Utama', 'Manager', 'Manager Umum', 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang']));
  // Dropdown tombol Catat Barang Masuk: PO Loading Baru / Retur Pelanggan
  const [menuCatat, setMenuCatat] = useState(false);
  const refMenuCatat = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuCatat) return;
    const tutup = (e: MouseEvent | TouchEvent) => {
      if (!refMenuCatat.current?.contains(e.target as Node)) setMenuCatat(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenuCatat(false);
    document.addEventListener('mousedown', tutup);
    document.addEventListener('touchstart', tutup);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', tutup);
      document.removeEventListener('touchstart', tutup);
      document.removeEventListener('keydown', esc);
    };
  }, [menuCatat]);
  const [jenisMasuk, setJenisMasuk] = useState<'PEMBELIAN' | 'RETUR'>('PEMBELIAN');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<DocumentData | null>(null);

  // Form State
  const defaultJatuhTempo = () => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  };

  const initialForm = {
    tanggal: new Date().toISOString().split('T')[0],
    sku: '',
    namaBarang: '',
    qty: '',
    satuan: 'pcs',
    isiKarton: '',
    hargaBeli: '',
    supplier: '',
    sumberBeli: 'pasar' as 'pasar' | 'suplier', // hanya dipakai Mode UMKM
    namaPasar: '',
    metodeBayar: 'tunai' as 'tunai' | 'transfer',
    skemaBayar: 'lunas' as 'lunas' | 'hutang',
    jatuhTempo: defaultJatuhTempo(),
    noFaktur: '',
    diterimaOleh: '',
    keterangan: '',
  };

  const [form, setForm] = useState(initialForm);
  const [fotoPenerimaan, setFotoPenerimaan] = useState<string[]>([]);
  const [prosesFoto, setProsesFoto] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);

  const showToast = (
    type: 'success' | 'error' | 'warning' | 'info',
    message: string,
    penyebab?: string,
    title?: string
  ) => {
    setToast({ type, message, penyebab, title });
    setTimeout(() => {
      setToast(null);
    }, 6000);
  };

  const handleBarcodeScanned = (scannedCode: string) => {
    const clean = scannedCode.trim().toLowerCase();
    const matched = inventoryList.find(
      (i) =>
        i.sku.toLowerCase() === clean ||
        i.sku.toLowerCase().replace(/[^a-z0-9]/g, '') === clean.replace(/[^a-z0-9]/g, '')
    );
    if (matched) {
      handleSkuChange(matched.sku);
      showToast('success', `SKU ${matched.sku} terdeteksi`, undefined, 'Scan Barcode Berhasil');
    } else {
      setForm((prev) => ({
        ...prev,
        sku: scannedCode.toUpperCase().trim(),
        namaBarang: prev.namaBarang || scannedCode.toUpperCase().trim(),
      }));
      showToast('info', `Barcode ${scannedCode} dipindai (Barang baru)`, undefined, 'Barcode Baru');
    }
  };

  useBarcodeScanner({
    onScan: handleBarcodeScanned,
    enabled: isModalOpen && !isSewa,
  });

  // ============================================================
  // SECTION: Fetch Data
  // ============================================================
  const fetchData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (search) params.set('search', search);
      params.set('divisi', division);

      const res = await fetch(`/api/barang-masuk?${params.toString()}`);
      const json = await res.json();
      if (json.success) {
        setData(json.data || []);
      } else {
        showToast('error', 'Gagal memuat riwayat barang masuk', json.error, 'Kesalahan Data');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gangguan jaringan';
      showToast('error', 'Gagal memuat data barang masuk', msg, 'Koneksi Gagal');
    } finally {
      setLoading(false);
    }
  };

  const fetchInventory = async () => {
    try {
      const res = await fetch(`/api/inventory?limit=500&divisi=${division}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setInventoryList(json.data);
      }
    } catch {}
  };

  const fetchSuppliers = async () => {
    try {
      const res = await fetch(`/api/suppliers?divisi=${division}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setSuppliers(json.data);
      }
    } catch {}
  };

  useEffect(() => {
    fetchData();
    fetchInventory();
    fetchSuppliers();
  }, [startDate, endDate, division]);

  // ============================================================
  // SECTION: Handlers
  // ============================================================
  const handleSkuChange = (sku: string) => {
    const selected = inventoryList.find((i) => i.sku === sku);
    setForm((prev) => ({
      ...prev,
      sku,
      namaBarang: selected ? selected.namaBarang : '',
      // Satuan kembali ke pcs: harga master (HPP) selalu per pcs
      satuan: 'pcs',
      isiKarton: '',
      hargaBeli: selected?.hargaBeli ? String(selected.hargaBeli) : prev.hargaBeli,
      supplier: selected?.supplier || prev.supplier || (isUmkm ? '' : suppliers[0]?.nama || ''),
    }));
  };

  // Centang karton: harga diambil dari Master Barang (harga per karton / per pcs), tidak dikali otomatis.
  // Tetap bisa diubah bila faktur suplier berbeda.
  const handleKartonToggle = (pakai: boolean) => {
    const sel = inventoryList.find((i) => i.sku === form.sku);
    const hargaMaster = pakai ? Number(sel?.hargaBeliKarton) || 0 : Number(sel?.hargaBeli) || 0;
    setForm((prev) => ({
      ...prev,
      satuan: pakai ? 'karton' : 'pcs',
      hargaBeli: hargaMaster > 0 ? String(hargaMaster) : '',
    }));
  };

  const openModal = (jenis: 'PEMBELIAN' | 'RETUR' = 'PEMBELIAN') => {
    if (!isUmkm && jenis === 'PEMBELIAN' && suppliers.length === 0) {
      showToast(
        'warning',
        'Belum Ada Suplier Terdaftar!',
        'Aturan bisnis mewajibkan pencatatan barang masuk terhubung dengan Suplier resmi. Daftarkan minimal 1 Suplier di menu "Daftar Suplier" terlebih dahulu.',
        'Pendaftaran Suplier Diperlukan'
      );
      return;
    }

    setForm({
      ...initialForm,
      supplier: isUmkm ? '' : suppliers[0]?.nama || '',
      diterimaOleh: session?.user?.name || '',
    });
    setFotoPenerimaan([]);
    setJenisMasuk(jenis);
    setIsModalOpen(true);
  };

  // Pembelian pasar (UMKM): tanpa suplier dan selalu lunas
  const dariPasar = isUmkm && form.sumberBeli === 'pasar';
  const skemaBayar = dariPasar ? 'lunas' : form.skemaBayar;
  const saranPasar = [...new Set(data.map((d) => d.namaPasar).filter((n): n is string => Boolean(n)))];

  const calculatedTotalBeli = Math.max(0, (Number(form.qty) || 0) * (Number(form.hargaBeli) || 0));

  // Perhitungan Moving Average HPP Real-time
  const selectedInv = inventoryList.find((i) => i.sku === form.sku);
  // Isi per karton dari Master Barang; 0 = barang tidak dijual per karton
  const isiMaster =
    selectedInv?.pakaiKarton && Number(selectedInv.settingPcs) > 1 ? Number(selectedInv.settingPcs) : 0;
  const pakaiKarton = form.satuan === 'karton';
  const dasar = satuanDasarOf(selectedInv);
  // Isi karton: dari master bila ada, selain itu dari isian form (disimpan ke master saat simpan)
  const isiKarton = isiMaster || Math.floor(Number(form.isiKarton) || 0);
  const pengali = pakaiKarton && isiKarton > 1 ? isiKarton : 1;
  const curStock = Number(selectedInv?.stok) || 0;
  const curPrice = Number(selectedInv?.hargaBeli) || 0;
  // Harga modal disembunyikan dari akun gudang: server yang mengambilnya dari Master Barang
  const ikutMaster = Boolean(selectedInv) && curPrice === 0 && !Number(form.hargaBeli);
  // Stok & HPP dihitung per pcs (server mengonversi dengan cara yang sama)
  const qtyIn = (Number(form.qty) || 0) * pengali;
  const priceIn = (Number(form.hargaBeli) || 0) / pengali;
  const newStock = curStock + qtyIn;
  const isPriceDifferent = Boolean(
    selectedInv &&
      curPrice > 0 &&
      priceIn > 0 &&
      priceIn !== curPrice
  );
  const estimatedAvg =
    newStock > 0 && curStock > 0
      ? Math.round(((curStock * curPrice + qtyIn * priceIn) / newStock) * 100) / 100
      : priceIn;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!form.sku.trim() || !form.qty) {
      showToast('warning', 'Formulir belum lengkap', 'Kode SKU dan Jumlah (Qty) barang masuk wajib diisi.', 'Validasi Form');
      return;
    }

    if (!dariPasar && !form.supplier?.trim()) {
      showToast('warning', 'Pilih Suplier!', 'Barang masuk wajib mencantumkan asal suplier pemasok.', 'Validasi Form');
      return;
    }

    if (pakaiKarton && isiKarton <= 1) {
      showToast('warning', 'Isi per karton belum diisi', 'Isi jumlah pcs dalam 1 karton (minimal 2).', 'Validasi Form');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        tanggal: form.tanggal,
        sku: form.sku.trim().toUpperCase(),
        namaBarang: form.namaBarang.trim(),
        qty: Number(form.qty),
        satuan: form.satuan,
        isiKarton: pakaiKarton && !isiMaster ? isiKarton : null,
        hargaBeli: Number(form.hargaBeli) || 0,
        totalBeli: calculatedTotalBeli,
        supplier: dariPasar ? '' : form.supplier.trim(),
        divisi: division,
        ...(isUmkm ? { sumberBeli: form.sumberBeli, namaPasar: dariPasar ? form.namaPasar.trim() || null : null, metodeBayar: form.metodeBayar } : {}),
        skemaBayar,
        jatuhTempo: skemaBayar === 'hutang' ? form.jatuhTempo : null,
        noFaktur: form.noFaktur.trim() || null,
        diterimaOleh: form.diterimaOleh.trim() || null,
        fotoPenerimaan: fotoPenerimaan[0] || null,
        keterangan: form.keterangan.trim() || null,
      };

      const res = await fetch('/api/barang-masuk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (json.success) {
        if (json.hargaNol) showToast('warning', 'Harga beli masih Rp 0', 'Stok bertambah, tetapi uang keluar dan hutang tidak tercatat. Minta pimpinan mengisi harga di Master Barang, lalu hapus dan catat ulang penerimaan ini.', 'Periksa Harga');
        else showToast(
          'success',
          `Penerimaan barang ${payload.sku} (${payload.qty} ${payload.satuan}) berhasil dicatat!`,
          payload.skemaBayar === 'lunas'
            ? 'Pengeluaran kas otomatis tercatat di Buku Kas.'
            : `Hutang dagang ke ${payload.supplier} otomatis tercatat di Neraca Liabilitas (Jatuh tempo: ${payload.jatuhTempo}).`,
          'Barang Masuk Berhasil'
        );
        setIsModalOpen(false);
        setForm(initialForm);
        fetchData();
        fetchInventory();
      } else {
        showToast(
          'error',
          json.error || json.message || 'Gagal menyimpan barang masuk',
          json.penyebab || 'Server menolak transaksi. Periksa kembali kelengkapan data.',
          'Pencatatan Gagal'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi gangguan jaringan';
      showToast('error', 'Gagal memproses transaksi barang masuk', msg, 'Koneksi Error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const row = data.find((d) => d.id === id);
    const pesan =
      row?.jenis === 'RETUR_PELANGGAN'
        ? 'Batalkan retur pelanggan ini? Stok dikurangi kembali, potongan piutang dan refund ikut dibalik.'
        : 'Yakin ingin membatalkan/menghapus data barang masuk ini? Stok inventory akan dikurangi kembali.';
    if (!confirm(pesan)) return;

    try {
      const res = await fetch(`/api/barang-masuk/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        showToast('success', 'Riwayat barang masuk berhasil dihapus dan stok dikembalikan.', undefined, 'Berhasil Dihapus');
        fetchData();
        fetchInventory();
      } else {
        showToast('error', json.message || json.error || 'Gagal menghapus', json.penyebab || 'Data tidak dapat dihapus', 'Hapus Gagal');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gangguan jaringan';
      showToast('error', 'Gagal menghapus data', msg, 'Koneksi Gagal');
    }
  };

  const handleViewPoLoadingDoc = (row: ItemMasuk) => {
    const total = Number(row.totalBeli) || Number(row.qty) * (Number(row.hargaBeli) || 0);
    setSelectedDocument({
      type: 'po_loading',
      ...(isSewa ? { divisi: 'SEWA', judul: 'BUKTI BARANG MASUK', subjudul: 'PENERIMAAN BARANG DARI PABRIK' } : {}),
      nomor: row.noFaktur || `PO-${row.id.substring(0, 8).toUpperCase()}`,
      tanggal: row.tanggal,
      pihakTerkaitLabel: 'Suplier Pemasok:',
      pihakTerkaitNama: row.supplier || 'Suplier Resmi',
      noFakturRef: row.noFaktur,
      skemaBayar: row.skemaBayar || 'lunas',
      jatuhTempo: row.jatuhTempo,
      petugasLabel: 'Petugas Penerima:',
      petugasNama: row.createdBy || 'Petugas Gudang',
      items: [
        {
          sku: row.sku,
          namaBarang: row.namaBarang,
          qty: row.qtyInput ?? row.qty,
          satuan: row.satuanInput ?? row.satuan,
          harga: row.qtyInput ? total / row.qtyInput : Number(row.hargaBeli) || 0,
          total: total,
          keterangan: row.keterangan,
        },
      ],
      totalNilai: row.hargaBeli === null ? null : total,
      catatan: row.keterangan || 'Muatan barang masuk telah diverifikasi fisik dan dimasukkan ke stok.',
    });
  };

  // Client-side precise filter by datetime and search
  const filteredData = useMemo(() => {
    return data.filter((item) => {
      // Datetime precision filter
      const itemTime = new Date(item.tanggal).getTime();
      if (startDate && itemTime < new Date(startDate).getTime()) return false;
      if (endDate && itemTime > new Date(endDate).getTime()) return false;

      // Search keyword filter
      if (search) {
        const q = search.toLowerCase();
        const matchSku = item.sku.toLowerCase().includes(q);
        const matchNama = item.namaBarang.toLowerCase().includes(q);
        const matchSup = (item.supplier || item.namaPasar || '').toLowerCase().includes(q);
        const matchFaktur = (item.noFaktur || '').toLowerCase().includes(q);
        if (!matchSku && !matchNama && !matchSup && !matchFaktur) return false;
      }

      return true;
    });
  }, [data, startDate, endDate, search]);

  const handleExportExcel = () => {
    exportToCsv({
      filename: `Rekap_Barang_Masuk_${new Date().toISOString().slice(0, 10)}`,
      data: filteredData,
      columns: [
        { header: 'Tanggal & Jam', accessor: (r) => formatTanggalWaktu(r.tanggal) },
        { header: 'No. Faktur / Ref', accessor: (r) => r.noFaktur || '-' },
        { header: 'SKU', accessor: (r) => r.sku },
        { header: 'Nama Barang', accessor: (r) => r.namaBarang },
        { header: 'Jumlah (Qty)', accessor: (r) => r.qty },
        { header: 'Satuan', accessor: (r) => r.satuan },
        { header: 'Harga Beli (Rp)', accessor: (r) => (r.hargaBeli === null ? '-' : Number(r.hargaBeli || 0)) },
        {
          header: 'Total Pembelian (Rp)',
          accessor: (r) => (r.hargaBeli === null ? '-' : Number(r.totalBeli || Number(r.qty) * Number(r.hargaBeli || 0))),
        },
        { header: 'Suplier Pemasok', accessor: (r) => r.supplier || (r.sumberBeli === 'pasar' ? `Pasar${r.namaPasar ? `: ${r.namaPasar}` : ''}` : '-') },
        {
          header: 'Skema Bayar',
          accessor: (r) => (r.skemaBayar === 'hutang' ? 'Hutang (Tempo)' : 'Bayar Lunas (Kas)'),
        },
        {
          header: 'Jatuh Tempo',
          accessor: (r) => (r.jatuhTempo ? formatTanggal(r.jatuhTempo) : '-'),
        },
        { header: 'Petugas Penerima', accessor: (r) => r.createdBy || '-' },
      ],
    });
  };

  const handleExportPdfA4 = async () => {
    let totalQty = 0;
    let totalBeli = 0;

    const rows = filteredData.map((item, idx) => {
      totalQty += Number(item.qty || 0);
      const subtotal = Number(item.totalBeli || Number(item.qty) * Number(item.hargaBeli || 0));
      totalBeli += subtotal;

      return [
        String(idx + 1),
        formatTanggalWaktu(item.tanggal),
        item.noFaktur || '-',
        item.supplier || 'Suplier Resmi',
        `${item.namaBarang} (${item.sku})`,
        `${item.qty} ${item.satuan || 'pcs'}`,
        item.hargaBeli === null ? '-' : formatRupiah(Number(item.hargaBeli || 0)),
        item.hargaBeli === null ? '-' : formatRupiah(subtotal),
        item.skemaBayar === 'hutang' ? 'Hutang (Tempo)' : 'Lunas (Kas)',
      ];
    });

    const summaryFooter = [
      'TOTAL REKAPITULASI',
      '',
      '',
      '',
      `${filteredData.length} Penerimaan`,
      `${totalQty.toLocaleString('id-ID')} pcs`,
      '',
      filteredData.some((r) => r.hargaBeli === null) ? '-' : formatRupiah(totalBeli),
      '',
    ];

    await exportRekapToPdfA4Landscape({
      title: 'Rekapitulasi Barang Masuk, Pembelian & PO Loading Suplier',
      divisi: 'Divisi Manufaktur (Pabrik & Distribusi)',
      cabang: 'Gudang Pusat',
      periodeFilter: filterLabel || 'Semua Waktu',
      operator: 'Super Administrator',
      columns: [
        'No',
        'Tanggal & Jam',
        'No. Faktur / Ref',
        'Suplier Pemasok',
        'Item Barang (SKU)',
        'Qty Masuk',
        'Harga Beli (Rp)',
        'Total Beli (Rp)',
        'Skema Bayar',
      ],
      rows,
      summaryFooter,
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 28 },
        2: { halign: 'center', cellWidth: 26 },
        3: { cellWidth: 38 },
        4: { fontStyle: 'bold', cellWidth: 55 },
        5: { halign: 'center', fontStyle: 'bold', cellWidth: 24 },
        6: { halign: 'right', cellWidth: 28 },
        7: { halign: 'right', fontStyle: 'bold', cellWidth: 34 },
        8: { halign: 'center', cellWidth: 30 },
      },
      filename: `Rekap_Barang_Masuk_${new Date().toISOString().slice(0, 10)}_A4_Landscape`,
    });
  };

  // ============================================================
  // SECTION: Render
  // ============================================================
  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      {/* Toast Alert Floater dengan Keterangan & Penyebab */}
      <ToastFloater toast={toast} onClose={() => setToast(null)} />

      {/* 1. Header (F-Pattern Top Row — Tata Letak Proporsional & Rapi) */}
      <header className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
              Purchasing &amp; Inbound
            </span>
            <span className="text-xs text-gray-400">&bull; Integrasi Kas &amp; Neraca Otomatis</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">{isSewa ? 'Barang Masuk' : 'Barang Masuk & PO Loading'}</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Pencatatan stok masuk dari Suplier resmi dengan skema bayar Tunai Lunas (Kas) atau Hutang Dagang (Credit).
          </p>
        </div>

        <AksiHeader>
          <GrupIkon>
            <TombolIkon ikon={Download} label="Rekap Excel" onClick={handleExportExcel} warna="hijau" />
            <TombolIkon ikon={FileText} label="Ekspor PDF (A4 Landscape)" onClick={handleExportPdfA4} warna="slate" />
            <TombolIkon ikon={Building2} label={`Data suplier (${suppliers.length})`} href="/suplier" />
          </GrupIkon>
          <div ref={refMenuCatat} className="relative">
            <button
              type="button"
              onClick={() => (tanpaRetur ? openModal('PEMBELIAN') : setMenuCatat((v) => !v))}
              aria-haspopup={tanpaRetur ? 'dialog' : 'menu'}
              aria-expanded={tanpaRetur ? isModalOpen : menuCatat}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white shadow-sm transition-colors bg-emerald-600 hover:bg-emerald-700 active:scale-[0.97] print:hidden"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Catat Barang Masuk</span>
              {!tanpaRetur && <ChevronDown className={`h-3.5 w-3.5 transition-transform ${menuCatat ? 'rotate-180' : ''}`} aria-hidden="true" />}
            </button>
            {menuCatat && (
              <div role="menu" className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl z-40 animate-in fade-in zoom-in-95 duration-150">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuCatat(false);
                    if (isSewa) openModal('PEMBELIAN');
                    else router.push('/po-loading?baru=1');
                  }}
                  className="w-full flex items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-emerald-50"
                >
                  <Truck className="mt-0.5 h-4 w-4 text-emerald-600" aria-hidden="true" />
                  <span>
                    <span className="block text-xs font-bold text-gray-900">{isSewa ? '1. Barang dari Pabrik' : '1. PO Loading Baru'}</span>
                    <span className="block text-[11px] text-gray-500">{isSewa ? 'Barang datang tanpa PO' : 'Pesan barang ke suplier, terima saat datang'}</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuCatat(false);
                    openModal('RETUR');
                  }}
                  className="w-full flex items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-amber-50"
                >
                  <RotateCcw className="mt-0.5 h-4 w-4 text-amber-600" aria-hidden="true" />
                  <span>
                    <span className="block text-xs font-bold text-gray-900">2. Retur Pelanggan</span>
                    <span className="block text-[11px] text-gray-500">Barang kembali dari pelanggan</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        </AksiHeader>
      </header>

      {/* PO Dalam Proses: "Barang Datang" -> Faktur Pembelian -> stok masuk */}
      {baruMasuk && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
          <p><strong>{baruMasuk}</strong> sudah masuk stok. Simpan di rak mana?</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setBaruMasuk(null)} className="h-11 rounded-xl px-4 text-sm font-bold text-emerald-900 hover:bg-emerald-100">Nanti</button>
            <Link href="/rak?tab=tempat" className="inline-flex h-11 items-center rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800">Tempatkan di rak</Link>
          </div>
        </div>
      )}
      {!tanpaPo && !isSewa && (
        <PoDalamProses
          onReceived={fetchData}
          notify={(type, message, penyebab) => showToast(type, message, penyebab)}
        />
      )}

      {/* 2. Filter Periode Custom Fleksibel: Jam, Hari, Minggu, Bulan, Tahun */}
      <DateTimeFilterBar
        initialPreset="ALL"
        onFilterChange={(sIso, eIso, lbl) => {
          setStartDate(sIso);
          setEndDate(eIso);
          setFilterLabel(lbl);
        }}
      />

      {/* 3. Pencarian Cepat & Info Total Data */}
      <div className="bg-white p-3.5 rounded-2xl border border-gray-100 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Cari SKU, Nama Barang, Suplier, No Faktur..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-gray-200 text-xs focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none bg-gray-50/50"
          />
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end text-xs text-gray-500">
          <span>
            Menampilkan <strong className="text-gray-900">{filteredData.length}</strong> dari{' '}
            <strong className="text-gray-900">{data.length}</strong> transaksi masuk
          </span>
          <button
            type="button"
            onClick={fetchData}
            disabled={loading}
            title="Refresh Data"
            className="p-2 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 4. Table Section (F-Pattern Reading Grid) */}
      <section
        id="rekap-barang-masuk-table-container"
        aria-label="Daftar Riwayat Barang Masuk"
        className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50/75 border-b border-gray-100 text-xs font-semibold uppercase tracking-wider text-gray-500">
              <tr>
                <th className="py-3.5 px-4">Tanggal &amp; Waktu</th>
                <th className="py-3.5 px-4">Nama Barang</th>
                <th className="py-3.5 px-4">Jumlah</th>
                <th className="py-3.5 px-4">Harga Beli &amp; Total</th>
                <th className="py-3.5 px-4">Suplier Pemasok</th>
                <th className="py-3.5 px-4">Skema Bayar</th>
                <th className="py-3.5 px-4">No. Faktur</th>
                <th className="py-3.5 px-4">Petugas</th>
                <th className="py-3.5 px-4 text-center">Aksi &amp; Dokumen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-16 text-center text-gray-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <span className="text-xs font-medium text-gray-500"><MemuatProgres teks="Memuat data barang masuk..." /></span>
                    </div>
                  </td>
                </tr>
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-16 text-center text-gray-400">
                    <p className="font-semibold text-gray-600 text-base">Belum ada riwayat barang masuk</p>
                    <p className="text-xs text-gray-400 mt-1">Belum ada transaksi barang masuk pada rentang waktu yang dipilih.</p>
                  </td>
                </tr>
              ) : (
                filteredData.map((row) => {
                  const total = Number(row.totalBeli) || (Number(row.qty) * (Number(row.hargaBeli) || 0));
                  return (
                    <tr key={row.id} className="hover:bg-emerald-50/30 transition group">
                      <td className="py-3.5 px-4 text-xs font-medium text-gray-700 whitespace-nowrap">
                        {formatTanggal(row.tanggal)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-gray-900 group-hover:text-emerald-700 transition-colors">
                          {row.namaBarang}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-emerald-700 whitespace-nowrap">
                        +{row.qtyInput ? tulisJumlah(row.qtyInput, row.satuanInput || row.satuan) : `${row.qty} ${row.satuan}`}
                        {row.langsung && <div className="text-xs font-semibold text-slate-600">Langsung ke pelanggan</div>}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {row.hargaBeli === null ? '-' : (
                          <>
                            <div className="font-semibold text-gray-900">{formatRupiah(total)}</div>
                            <div className="text-[11px] text-gray-400">@{formatRupiah(row.qtyInput ? total / row.qtyInput : row.hargaBeli)}</div>
                          </>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-gray-800">
                        {row.supplier && row.jenis === 'RETUR_PELANGGAN' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 font-medium border border-amber-200">
                            {row.supplier}
                          </span>
                        ) : row.sumberBeli === 'pasar' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-50 text-teal-800 font-medium border border-teal-200">
                            Pasar{row.namaPasar ? `: ${row.namaPasar}` : ''}
                          </span>
                        ) : row.supplier ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 text-blue-800 font-medium border border-blue-200">
                            {row.supplier}
                          </span>
                        ) : (
                          <span className="text-gray-400 italic text-[11px]">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {row.jenis === 'RETUR_PELANGGAN' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Retur Pelanggan
                          </span>
                        ) : row.skemaBayar === 'hutang' ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Hutang (Tempo)
                            </span>
                            {row.jatuhTempo && (
                              <div className="text-[10px] text-amber-700 mt-0.5 font-medium">
                                Tempo: {formatTanggal(row.jatuhTempo)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Lunas (Kas)
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-gray-600 whitespace-nowrap">
                        {row.noFaktur || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-gray-500 whitespace-nowrap">{row.createdBy || '-'}</td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleViewPoLoadingDoc(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg text-xs font-semibold border border-emerald-200 transition"
                            title="Buka Formulir PO Loading (Export PDF / PNG A5)"
                          >
                            <FileText className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{isSewa ? 'Bukti' : 'Formulir PO'}</span>
                          </button>
                          {isSewa && row.jenis !== 'RETUR_PELANGGAN' && (
                            <button type="button" onClick={() => setSertifikat(row)} className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition">
                              Sertifikat
                            </button>
                          )}
                          {(!isSewa || !tanpaRetur) && (
                            <button
                              onClick={() => handleDelete(row.id)}
                              className="text-red-600 hover:text-red-700 hover:bg-red-50 p-1.5 rounded-lg text-xs font-semibold transition"
                              title="Hapus riwayat barang masuk"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Summary Footer */}
        <footer className="px-5 py-3 bg-gray-50/80 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
          <span>Menampilkan <strong>{data.length}</strong> transaksi barang masuk</span>
          <span className="text-[11px] text-gray-400">Semua transaksi terintegrasi dengan Kas, Neraca, dan Master Stok</span>
        </footer>
      </section>

      {/* ============================================================ */}
      {/* SECTION: Modal Tambah Barang Masuk (Architectural Bottom-Sheet / Split-Pane) */}
      {/* ============================================================ */}
      {sertifikat && <Sertifikat masuk={sertifikat} tutup={() => setSertifikat(null)} />}
      {isModalOpen && isSewa && jenisMasuk === 'PEMBELIAN' && (
        <FormBeli
          ragam="terima"
          tutup={() => setIsModalOpen(false)}
          selesai={(h) => {
            setIsModalOpen(false);
            if (h?.hargaNol) showToast('warning', 'Harga beli masih Rp 0', 'Stok bertambah, tetapi hutang tidak tercatat. Minta Finance mengisi harga pabrik, lalu hapus dan catat ulang penerimaan ini.', 'Periksa Harga');
            else showToast('success', `Barang masuk tercatat, faktur ${h?.noFaktur}`, undefined, 'Barang Masuk Berhasil');
            setBaruMasuk(h?.barang.join(', ') ?? null);
            fetchData();
            fetchInventory();
          }}
        />
      )}
      {isModalOpen && !(isSewa && jenisMasuk === 'PEMBELIAN') && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-150 overflow-x-hidden">
          <div className="bg-slate-50 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-xl lg:max-w-5xl max-h-[94dvh] sm:max-h-[92vh] flex flex-col overflow-hidden border border-slate-200/80 animate-in slide-in-from-bottom-4 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-150">
            {/* Architectural Dark Header */}
            <div className="px-5 sm:px-6 py-4 bg-slate-900 text-white flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="font-extrabold text-white text-base sm:text-lg tracking-tight">
                  Catat Barang Masuk ({jenisMasuk === 'RETUR' ? 'Retur Pelanggan' : 'Purchasing'})
                </h2>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  {jenisMasuk === 'RETUR'
                    ? 'Barang dikembalikan pelanggan: stok, piutang, kas, dan menu Retur Barang diperbarui sekaligus.'
                    : 'Input muatan masuk dari Suplier, harga beli terkunci Master, dan skema pembayaran (Kas / Hutang).'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition shrink-0 touch-manipulation"
                aria-label="Tutup modal"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            {jenisMasuk === 'RETUR' ? (
              <FormReturPelanggan
                inventoryList={inventoryList}
                showToast={showToast}
                onBatal={() => setIsModalOpen(false)}
                onTersimpan={() => {
                  setIsModalOpen(false);
                  fetchData();
                  fetchInventory();
                }}
              />
            ) : (
            <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
                  {/* Kolom Kiri: Produk, Tanggal & Jumlah */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider pb-2 border-b border-slate-100 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Informasi Barang &amp; Qty</span>
                    </div>

                    {/* Pilih Produk / SKU */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                          Pilih Produk / SKU <span className="text-red-500">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => setIsCameraOpen(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 transition touch-manipulation"
                          title="Scan Barcode menggunakan Kamera HP / Web"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Scan Barcode</span>
                        </button>
                      </div>
                      <select
                        required
                        value={form.sku}
                        onChange={(e) => handleSkuChange(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none transition bg-white font-semibold text-slate-800"
                      >
                        <option value="">-- Pilih dari Master Barang --</option>
                        {inventoryList.map((item) => (
                          <option key={item.sku} value={item.sku}>
                            {item.sku} - {item.namaBarang}
                          </option>
                        ))}
                      </select>
                      {form.sku && !inventoryList.some((i) => i.sku === form.sku) && (
                        <div className="text-[11px] text-amber-600 mt-1 font-medium">
                          * SKU baru: {form.sku} (akan otomatis didaftarkan ke inventory)
                        </div>
                      )}
                    </div>

                    {/* Tanggal & Jumlah Qty */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">
                          Tanggal Masuk <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={form.tanggal}
                          onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                          className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none transition bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">
                          Jumlah (Qty) <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            required
                            min="1"
                            placeholder="0"
                            value={form.qty}
                            onChange={(e) => setForm({ ...form, qty: e.target.value })}
                            className="w-full h-11 pl-3.5 pr-16 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none transition font-bold text-slate-800 bg-white"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 pointer-events-none">
                            {pakaiKarton ? 'karton' : dasar}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Satuan Barang */}
                    <div className={`p-3.5 rounded-xl border space-y-2 ${pakaiKarton ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-slate-800">Satuan Barang</span>
                        <PilihSatuan
                          value={normalizeSatuan(form.satuan)}
                          onChange={(s) => handleKartonToggle(s === 'karton')}
                          produk={selectedInv}
                          allowKartonBaru
                          ariaLabel="Pilih satuan barang masuk"
                        />
                      </div>
                      {pakaiKarton && (
                        isiMaster > 0 ? (
                          <p className="text-[11px] text-slate-600">
                            Isi per karton: <strong>{isiMaster} pcs</strong> (dari Master Barang)
                          </p>
                        ) : (
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min="2"
                              placeholder="Isi"
                              aria-label="Isi pcs per karton"
                              value={form.isiKarton}
                              onChange={(e) => setForm({ ...form, isiKarton: e.target.value })}
                              className="w-24 h-9 px-3 bg-white border border-slate-300 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                            <span className="text-[11px] text-slate-600">pcs per 1 karton (disimpan ke Master Barang)</span>
                          </div>
                        )
                      )}
                      {(selectedInv || (pakaiKarton && isiKarton > 1)) && (
                        <div className="space-y-0.5 text-[11px] text-slate-600">
                          <p>
                            1 pcs
                            {selectedInv?.gramasi ? ` = ${selectedInv.gramasi}` : ''}
                            {isiKarton > 1 && (
                              <>
                                {' '}· 1 karton = {isiKarton} pcs
                                {selectedInv?.gramasi && formatUkuranKali(selectedInv.gramasi, isiKarton)
                                  ? ` = ${formatUkuranKali(selectedInv.gramasi, isiKarton)}`
                                  : ''}
                              </>
                            )}
                          </p>
                          {qtyIn > 0 && (pengali > 1 || selectedInv?.gramasi) && (
                            <p className="font-semibold text-emerald-700">
                              Stok masuk: {qtyIn.toLocaleString('id-ID')} pcs
                              {selectedInv?.gramasi && formatUkuranKali(selectedInv.gramasi, qtyIn)
                                ? ` = ${formatUkuranKali(selectedInv.gramasi, qtyIn)}`
                                : ''}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Harga Beli Satuan (Modal ke Suplier) */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">
                        {pakaiKarton ? 'Harga Beli per Karton (Rp)' : 'Harga Beli per Pcs (Rp)'} <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        readOnly={Boolean(selectedInv)}
                        placeholder={ikutMaster ? 'Mengikuti Master Barang' : 'Harga beli modal per satuan'}
                        value={ikutMaster ? '' : form.hargaBeli}
                        onChange={(e) => !selectedInv && setForm({ ...form, hargaBeli: e.target.value })}
                        className={`w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm outline-none transition font-semibold ${
                          selectedInv
                            ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                            : 'bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100'
                        }`}
                      />
                      <p className="text-[11px] text-slate-500 mt-1">
                        {selectedInv
                          ? 'Harga beli dikunci dari Master Barang. Perubahan harga hanya dapat dilakukan di menu Master Barang.'
                          : `Harga yang dibayar kepada Suplier untuk 1 ${pakaiKarton ? 'karton' : 'pcs'}.`}
                        {pakaiKarton && isiKarton > 1 && Number(form.hargaBeli) > 0 && (
                          <> Setara <strong>{formatRupiah(Number(form.hargaBeli) / isiKarton)}</strong> per pcs (HPP stok).</>
                        )}
                      </p>
                    </div>

                    {/* Banner Strategi Penerapan: Moving Weighted Average Costing */}
                    {isPriceDifferent && (
                      <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl text-xs space-y-1.5 text-blue-900 animate-in fade-in shadow-xs">
                        <div className="flex items-center gap-1.5 font-bold text-blue-950">
                          <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                          <span>Penerapan Strategi: Moving Average HPP</span>
                        </div>
                        <p className="text-[11px] text-blue-800 leading-relaxed">
                          Harga beli muatan ini (<strong>{formatRupiah(priceIn)}</strong>) berbeda dengan HPP Master saat ini (<strong>{formatRupiah(curPrice)}</strong>).
                          Sistem akan otomatis menghitung HPP rata-rata tertimbang agar nilai neraca persediaan gudang akurat.
                        </p>
                        {qtyIn > 0 && (
                          <div className="pt-1.5 border-t border-blue-200/80 flex items-center justify-between text-[11px]">
                            <span className="text-blue-700">Estimasi HPP Rata-Rata Baru:</span>
                            <span className="font-bold text-blue-950 text-xs">
                              {formatRupiah(estimatedAvg)} / pcs
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Highlight Total Nilai Pembelian */}
                    <div className="p-3.5 rounded-xl bg-slate-900 text-white flex items-center justify-between">
                      <div>
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Total Nilai Pembelian
                        </div>
                        <div className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
                          {form.qty || 0} {form.satuan}{!ikutMaster && <> &times; {formatRupiah(form.hargaBeli || 0)}</>}
                        </div>
                      </div>
                      <div className="text-lg font-extrabold text-emerald-400 tabular-nums">
                        {ikutMaster ? <span className="text-sm">Mengikuti Master Barang</span> : formatRupiah(calculatedTotalBeli)}
                      </div>
                    </div>
                  </div>

                  {/* Kolom Kanan: Suplier, Skema Bayar & Catatan */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider pb-2 border-b border-slate-100 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Suplier &amp; Skema Pembayaran</span>
                    </div>

                    {isUmkm && (
                      <fieldset>
                        <legend className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Beli dari</legend>
                        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                          {(['pasar', 'suplier'] as const).map((s) => (
                            <button
                              key={s}
                              type="button"
                              aria-pressed={form.sumberBeli === s}
                              onClick={() => setForm({ ...form, sumberBeli: s })}
                              className={`h-11 rounded-lg text-xs font-bold touch-manipulation ${form.sumberBeli === s ? 'bg-white text-slate-900 shadow-xs ring-1 ring-emerald-300' : 'text-slate-600 hover:text-slate-900'}`}
                            >
                              {s === 'pasar' ? 'Pasar / tanpa suplier' : 'Suplier'}
                            </button>
                          ))}
                        </div>
                      </fieldset>
                    )}

                    {dariPasar && (
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Nama pasar / toko (boleh kosong)
                        <input
                          type="text"
                          list="saran-pasar"
                          maxLength={150}
                          value={form.namaPasar}
                          onChange={(e) => setForm({ ...form, namaPasar: e.target.value })}
                          className="mt-1.5 w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-semibold normal-case text-slate-800 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                        />
                        <datalist id="saran-pasar">{saranPasar.map((n) => <option key={n} value={n} />)}</datalist>
                      </label>
                    )}

                    {/* Pilih Suplier Resmi */}
                    <div className={dariPasar ? 'hidden' : undefined}>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                          Suplier Pemasok <span className="text-red-500">*</span>
                        </label>
                        <Link
                          href="/suplier"
                          className="text-[11px] text-emerald-600 hover:text-emerald-700 font-bold hover:underline"
                        >
                          + Kelola Suplier
                        </Link>
                      </div>
                      <select
                        required={!dariPasar}
                        aria-label="Suplier pemasok"
                        value={form.supplier}
                        onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                        className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none transition bg-white font-semibold text-slate-800"
                      >
                        <option value="">-- Pilih Suplier Resmi --</option>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.nama}>
                            {s.nama} {s.kode ? `(${s.kode})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {dariPasar && <p className="text-[11px] text-slate-600">Pembelian dari pasar selalu dibayar lunas.</p>}
                    {isUmkm && skemaBayar === 'lunas' && (
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Dibayar dengan
                        <select
                          value={form.metodeBayar}
                          onChange={(e) => setForm({ ...form, metodeBayar: e.target.value as 'tunai' | 'transfer' })}
                          className="mt-1.5 w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold normal-case text-slate-800"
                        >
                          <option value="tunai">Tunai</option>
                          <option value="transfer">Transfer Bank</option>
                        </select>
                      </label>
                    )}

                    {/* Pilihan Skema Pembayaran: Segmented Pill LUNAS vs HUTANG */}
                    <div className={dariPasar ? 'hidden' : undefined}>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                        Skema Bayar ke Suplier <span className="text-red-500">*</span>
                      </label>
                      <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, skemaBayar: 'lunas' })}
                          className={`py-2.5 px-3 rounded-lg text-left transition flex items-center justify-between touch-manipulation ${
                            form.skemaBayar === 'lunas'
                              ? 'bg-white text-slate-900 shadow-xs ring-1 ring-emerald-200'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <div>
                            <div className="font-bold text-xs">Bayar Lunas</div>
                            <div className="text-[10px] text-slate-400">Potong Kas / Bank</div>
                          </div>
                          {form.skemaBayar === 'lunas' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => setForm({ ...form, skemaBayar: 'hutang' })}
                          className={`py-2.5 px-3 rounded-lg text-left transition flex items-center justify-between touch-manipulation ${
                            form.skemaBayar === 'hutang'
                              ? 'bg-white text-slate-900 shadow-xs ring-1 ring-amber-200'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <div>
                            <div className="font-bold text-xs">Hutang / Credit</div>
                            <div className="text-[10px] text-slate-400">Masuk Hutang Dagang</div>
                          </div>
                          {form.skemaBayar === 'hutang' && <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />}
                        </button>
                      </div>
                    </div>

                    {/* Jika Skema Hutang: Input Tanggal Jatuh Tempo */}
                    {skemaBayar === 'hutang' && (
                      <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1.5 animate-in fade-in duration-150">
                        <label className="block text-xs font-bold text-amber-900 uppercase tracking-wider">
                          Tanggal Jatuh Tempo Pembayaran <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={form.jatuhTempo}
                          onChange={(e) => setForm({ ...form, jatuhTempo: e.target.value })}
                          className="w-full h-10 px-3 rounded-xl border border-amber-300 text-sm focus:border-amber-500 outline-none bg-white font-medium"
                        />
                        <p className="text-[10px] text-amber-700">
                          Batas akhir pelunasan hutang pembelian barang ke suplier.
                        </p>
                      </div>
                    )}

                    {/* No Faktur & Diterima Oleh */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">
                          Nomor Faktur Suplier
                        </label>
                        <input
                          type="text"
                          placeholder="Otomatis (BM...) jika kosong"
                          value={form.noFaktur}
                          onChange={(e) => setForm({ ...form, noFaktur: e.target.value })}
                          className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 outline-none transition font-mono bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">
                          Diterima Oleh <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Nama penerima barang"
                          value={form.diterimaOleh}
                          onChange={(e) => setForm({ ...form, diterimaOleh: e.target.value })}
                          className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 outline-none transition font-medium bg-white"
                        />
                      </div>
                    </div>

                    <FotoNota
                      foto={fotoPenerimaan}
                      onChange={setFotoPenerimaan}
                      onProses={setProsesFoto}
                      maks={1}
                      label="Upload Foto Penerimaan Barang / Surat Jalan"
                    />

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">
                        Catatan / Keterangan
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Catatan kondisi muatan, lokasi penerimaan, dll..."
                        value={form.keterangan}
                        onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm focus:border-emerald-500 outline-none transition resize-none bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={submitting}
                  className="flex-1 sm:flex-none h-11 px-5 border border-slate-200 text-slate-700 rounded-xl text-sm font-semibold hover:bg-slate-100 active:scale-95 transition touch-manipulation"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || prosesFoto}
                  className="flex-1 sm:flex-none h-11 px-6 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition disabled:opacity-50 shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 active:scale-95 touch-manipulation"
                >
                  {submitting && (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>Simpan Barang Masuk</span>
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner Modal */}
      <CameraBarcodeScanner
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onScan={handleBarcodeScanned}
        title="Pindai Barcode Barang Masuk"
      />

      {/* Formulir PO Loading Modal Viewer (Export PDF & PNG Kertas A5) */}
      <DocumentModalViewer
        data={selectedDocument}
        isOpen={Boolean(selectedDocument)}
        onClose={() => setSelectedDocument(null)}
      />
    </div>
  );
}

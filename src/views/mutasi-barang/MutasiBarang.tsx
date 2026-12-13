'use client';

import { useState, useEffect, useMemo } from 'react';
import { formatTanggal, formatTanggalWaktu } from '@/shared/lib/utils';
import { FileText, Download, ArrowLeftRight, Search, RefreshCw, Plus } from 'lucide-react';
import DocumentModalViewer, { DocumentData } from '@/shared/components/documents/DocumentModalViewer';
import { exportToCsv, exportRekapToPdfA4Landscape } from '@/shared/lib/exportDoc';
import DateTimeFilterBar from '@/shared/components/ui/DateTimeFilterBar';
import { useDivision } from '@/shared/context/DivisionContext';
import { AksiHeader, GrupIkon, TombolIkon, TombolUtama } from '@/shared/components/ui/AksiHeader';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';

// ============================================================
// PAGE: Mutasi Barang
// Route: /mutasi-barang
// ============================================================

interface ItemMutasi {
  id: string;
  noMutasi?: string | null;
  tanggal: string;
  sku: string;
  namaBarang: string;
  qty: number;
  dari: string;
  ke: string;
  keterangan: string | null;
  createdBy: string | null;
}

interface InventoryOption {
  sku: string;
  namaBarang: string;
  stok: number;
}

export default function MutasiBarang() {
  // Mutasi memindahkan stok antar cabang (Manajemen Cabang)
  const { division, availableCabang, allCabangList, cabang: cabangAktif, isCabangLocked } = useDivision();
  // Tujuan boleh cabang mana pun; asal dibatasi cabang yang boleh diakses pengguna
  const allCabangNames = allCabangList.length ? allCabangList.map((c) => c.namaCabang) : availableCabang;
  const [data, setData] = useState<ItemMutasi[]>([]);
  const [inventoryList, setInventoryList] = useState<InventoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterLabel, setFilterLabel] = useState('Semua Waktu');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    tanggal: new Date().toISOString().split('T')[0],
    sku: '',
    namaBarang: '',
    qty: '',
    dari: '',
    ke: '',
    keterangan: '',
  });

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [selectedDocument, setSelectedDocument] = useState<DocumentData | null>(null);

  // Client-side precise filter by datetime and search
  const filteredData = useMemo(() => {
    return data.filter((item) => {
      // Datetime precision filter
      const itemTime = new Date(item.tanggal).getTime();
      if (startDate && itemTime < new Date(startDate).getTime()) return false;
      if (endDate && itemTime > new Date(endDate).getTime()) return false;

      // Search
      if (search) {
        const q = search.toLowerCase();
        const matchSku = item.sku.toLowerCase().includes(q);
        const matchNama = item.namaBarang.toLowerCase().includes(q);
        const matchDari = (item.dari || '').toLowerCase().includes(q);
        const matchKe = (item.ke || '').toLowerCase().includes(q);
        const matchKet = (item.keterangan || '').toLowerCase().includes(q);
        if (!matchSku && !matchNama && !matchDari && !matchKe && !matchKet) return false;
      }

      return true;
    });
  }, [data, startDate, endDate, search]);

  const handleViewFakturMutasi = (row: ItemMutasi) => {
    setSelectedDocument({
      type: 'faktur_mutasi',
      nomor: `MUT-${row.id.substring(0, 8).toUpperCase()}`,
      tanggal: row.tanggal,
      pihakTerkaitLabel: 'Cabang Tujuan:',
      pihakTerkaitNama: row.ke || 'Cabang Tujuan',
      kontakInfo: `Asal Pengiriman: ${row.dari || 'Gudang Pusat'}`,
      petugasLabel: 'Operator Pengirim:',
      petugasNama: row.createdBy || 'Petugas Mutasi',
      items: [
        {
          sku: row.sku,
          namaBarang: row.namaBarang,
          qty: row.qty,
          satuan: 'pcs',
          keterangan: `Mutasi dari ${row.dari} ke ${row.ke}`,
        },
      ],
      catatan: row.keterangan || 'Surat Jalan / Faktur Mutasi resmi perpindahan stok antar unit cabang.',
    });
  };

  const handleExportExcel = () => {
    exportToCsv({
      filename: `Rekap_Mutasi_Barang_${new Date().toISOString().slice(0, 10)}`,
      data: filteredData,
      columns: [
        { header: 'Tanggal & Jam', accessor: (r) => formatTanggalWaktu(r.tanggal) },
        { header: 'SKU', accessor: (r) => r.sku },
        { header: 'Nama Barang', accessor: (r) => r.namaBarang },
        { header: 'Jumlah (Qty)', accessor: (r) => r.qty },
        { header: 'Dari Lokasi', accessor: (r) => r.dari },
        { header: 'Ke Lokasi', accessor: (r) => r.ke },
        { header: 'Keterangan', accessor: (r) => r.keterangan || '-' },
        { header: 'Operator', accessor: (r) => r.createdBy || '-' },
      ],
    });
  };

  const handleExportPdfA4 = async () => {
    let totalQty = 0;

    const rows = filteredData.map((item, idx) => {
      totalQty += Number(item.qty || 0);
      return [
        String(idx + 1),
        formatTanggalWaktu(item.tanggal),
        `${item.namaBarang} (${item.sku})`,
        `${item.qty} pcs`,
        item.dari,
        item.ke,
        item.keterangan || '-',
        item.createdBy || 'Staff Gudang',
      ];
    });

    const summaryFooter = [
      'TOTAL MUTASI',
      '',
      `${filteredData.length} Mutasi Terpilih`,
      `${totalQty.toLocaleString('id-ID')} pcs`,
      '',
      '',
      '',
      '',
    ];

    await exportRekapToPdfA4Landscape({
      title: 'Rekapitulasi Mutasi Stok Barang Antar Gudang & Cabang',
      divisi: 'Divisi Manufaktur & Distribusi',
      cabang: 'Gudang Pusat',
      periodeFilter: filterLabel || 'Semua Waktu',
      operator: 'Super Administrator',
      columns: [
        'No',
        'Tanggal & Jam',
        'Item Barang (SKU)',
        'Qty Mutasi',
        'Dari Lokasi (Asal)',
        'Ke Lokasi (Tujuan)',
        'Keterangan / Alasan',
        'Operator',
      ],
      rows,
      summaryFooter,
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 32 },
        2: { fontStyle: 'bold', cellWidth: 55 },
        3: { halign: 'center', fontStyle: 'bold', cellWidth: 26 },
        4: { cellWidth: 32 },
        5: { cellWidth: 32 },
        6: { cellWidth: 56 },
        7: { cellWidth: 30 },
      },
      filename: `Rekap_Mutasi_Barang_${new Date().toISOString().slice(0, 10)}_A4_Landscape`,
    });
  };

  // Persewaan adalah usaha terpisah: daftar mutasi dan barangnya hanya milik Mode itu
  const saring = division === 'SEWA' ? '?divisi=SEWA' : '';

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/mutasi-barang${saring}`);
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch {
      showToast('Gagal memuat data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchInventory = async () => {
    try {
      const res = await fetch(`/api/inventory?limit=500${saring.replace('?', '&')}`);
      const json = await res.json();
      if (json.success) setInventoryList(json.data);
    } catch {}
  };

  useEffect(() => {
    fetchData();
    fetchInventory();
  }, [division]);

  const showToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleSkuChange = (sku: string) => {
    const selected = inventoryList.find((i) => i.sku === sku);
    setForm((prev) => ({
      ...prev,
      sku,
      namaBarang: selected ? selected.namaBarang : '',
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!form.sku || !form.qty || !form.dari || !form.ke) {
      showToast('Mohon lengkapi semua kolom wajib', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/mutasi-barang', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, divisi: division }),
      });
      const json = await res.json();
      if (json.success) {
        showToast(`Stok dipindahkan dari ${form.dari} ke ${form.ke}`, 'success');
        setIsModalOpen(false);
        setForm({
          tanggal: new Date().toISOString().split('T')[0],
          sku: '',
          namaBarang: '',
          qty: '',
          dari: '',
          ke: '',
          keterangan: '',
        });
        fetchData();
      } else {
        showToast(json.message || 'Gagal menyimpan', 'error');
      }
    } catch {
      showToast('Terjadi kesalahan', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Yakin ingin menghapus catatan mutasi ini?')) return;
    try {
      const res = await fetch(`/api/mutasi-barang/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        showToast('Data berhasil dihapus', 'success');
        fetchData();
      }
    } catch {
      showToast('Gagal menghapus', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-5 py-3 rounded-xl shadow-lg border text-sm font-medium ${
            toast.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {toast.message}
        </div>
      )}

      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="judul-utama">Mutasi Barang</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-relaxed">
            Pencatatan perpindahan stok antar gudang, rak simpan, atau cabang
          </p>
        </div>
        <AksiHeader>
          <GrupIkon>
            <TombolIkon ikon={Download} label="Rekap Excel" onClick={handleExportExcel} warna="hijau" />
            <TombolIkon ikon={FileText} label="Ekspor PDF (A4 Landscape)" onClick={handleExportPdfA4} warna="slate" />
          </GrupIkon>
          <TombolUtama
            ikon={Plus}
            warna="biru"
            onClick={() => {
              // Default asal = cabang aktif di header
              setForm((p) => ({ ...p, dari: p.dari || (cabangAktif !== 'SEMUA' ? cabangAktif : '') }));
              setIsModalOpen(true);
            }}
          >
            Catat Mutasi
          </TombolUtama>
        </AksiHeader>
      </header>

      <DateTimeFilterBar
        onFilterChange={(sIso, eIso, lbl) => {
          setStartDate(sIso);
          setEndDate(eIso);
          setFilterLabel(lbl);
        }}
      />

      <div className="bg-white p-3.5 rounded-2xl border border-gray-100 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Cari SKU, nama produk, lokasi asal/tujuan, keterangan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-gray-200 text-xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none bg-gray-50/50"
          />
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end text-xs text-gray-500">
          <span>
            Menampilkan <strong className="text-gray-900">{filteredData.length}</strong> data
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

      <div
        id="rekap-mutasi-barang-table-container"
        className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50/75 border-b border-gray-100 text-xs font-semibold uppercase tracking-wider text-gray-500">
              <tr>
                <th className="py-3.5 px-4">Tanggal & Jam</th>
                <th className="py-3.5 px-4">SKU / Nama Barang</th>
                <th className="py-3.5 px-4">Jumlah</th>
                <th className="py-3.5 px-4">Dari Lokasi</th>
                <th className="py-3.5 px-4">Ke Lokasi</th>
                <th className="py-3.5 px-4">Keterangan</th>
                <th className="py-3.5 px-4">Dicatat Oleh</th>
                <th className="py-3.5 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-gray-400">
                    <MemuatProgres teks="Memuat data..." />
                  </td>
                </tr>
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-gray-400">
                    Belum ada riwayat mutasi barang pada periode ini
                  </td>
                </tr>
              ) : (
                filteredData.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50/50 transition">
                    <td className="py-3.5 px-4 text-xs font-medium text-gray-700 whitespace-nowrap">
                      {formatTanggalWaktu(row.tanggal)}
                      {row.noMutasi && <div className="text-[10px] font-mono font-semibold text-gray-400 mt-0.5">{row.noMutasi}</div>}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-gray-800">{row.namaBarang}</div>
                      <div className="text-xs font-mono text-gray-400">{row.sku}</div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-blue-600 whitespace-nowrap">
                      {row.qty} pcs
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-1 rounded bg-gray-100 text-xs font-medium text-gray-700">
                        {row.dari}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-1 rounded bg-blue-50 text-xs font-medium text-blue-700">
                        {row.ke}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-gray-700">{row.keterangan || '-'}</td>
                    <td className="py-3.5 px-4 text-xs text-gray-500">{row.createdBy || '-'}</td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleViewFakturMutasi(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-lg text-xs font-semibold border border-blue-200 transition"
                          title="Buka Formulir Faktur Mutasi (Export PDF / PNG A5)"
                        >
                          <FileText className="w-3.5 h-3.5 text-blue-600" />
                          <span>Faktur Mutasi</span>
                        </button>
                        <button
                          onClick={() => handleDelete(row.id)}
                          className="text-red-500 hover:text-red-700 text-xs font-semibold p-1.5 rounded hover:bg-red-50 transition"
                          title="Hapus riwayat mutasi"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200 overflow-x-hidden">
          <div className="bg-slate-50 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-lg lg:max-w-4xl max-h-[94dvh] sm:max-h-[90vh] flex flex-col overflow-hidden border border-slate-200/80 animate-in slide-in-from-bottom-4 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-150">
            <div className="px-5 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-extrabold text-white text-base sm:text-lg tracking-tight">Catat Mutasi Barang</h2>
                <p className="text-xs text-slate-300 mt-0.5">Perpindahan stok antar cabang gudang secara real-time</p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition touch-manipulation"
                aria-label="Tutup modal"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
                  {/* Kolom Kiri */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider pb-2 border-b border-slate-100">
                      1. Produk &amp; Kuantitas
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Pilih Produk *</label>
                      <select
                        required
                        value={form.sku}
                        onChange={(e) => handleSkuChange(e.target.value)}
                        className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-blue-500 outline-none bg-white font-semibold"
                      >
                        <option value="">-- Pilih Barang --</option>
                        {inventoryList.map((i) => (
                          <option key={i.sku} value={i.sku}>
                            {i.sku} - {i.namaBarang} (Stok: {i.stok})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Tanggal *</label>
                        <input
                          type="date"
                          required
                          value={form.tanggal}
                          onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                          className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-blue-500 outline-none bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Jumlah Mutasi *</label>
                        <input
                          type="number"
                          required
                          min="1"
                          placeholder="0"
                          value={form.qty}
                          onChange={(e) => setForm({ ...form, qty: e.target.value })}
                          className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-blue-500 outline-none font-bold text-blue-700 bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Kolom Kanan */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider pb-2 border-b border-slate-100">
                      2. Rute Cabang &amp; Catatan
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Dari Cabang *</label>
                        <select
                          required
                          value={form.dari}
                          disabled={isCabangLocked}
                          onChange={(e) => setForm({ ...form, dari: e.target.value })}
                          className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-blue-500 outline-none bg-white disabled:bg-slate-100 font-semibold"
                        >
                          <option value="">Pilih cabang asal</option>
                          {availableCabang.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Ke Cabang *</label>
                        <select
                          required
                          value={form.ke}
                          onChange={(e) => setForm({ ...form, ke: e.target.value })}
                          className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-blue-500 outline-none bg-white font-semibold"
                        >
                          <option value="">Pilih cabang tujuan</option>
                          {allCabangNames.filter((c) => c !== form.dari).map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                        {allCabangNames.length < 2 && (
                          <p className="mt-1 text-[11px] text-amber-700">
                            Baru ada 1 cabang. Tambah cabang di menu Manajemen Cabang untuk mutasi antar cabang.
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Catatan / Alasan Mutasi</label>
                      <textarea
                        rows={2}
                        placeholder="Catatan tambahan bila ada..."
                        value={form.keterangan}
                        onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-blue-500 outline-none resize-none bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons (Sticky Footer) */}
              <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-white flex flex-wrap justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 sm:flex-none h-11 px-5 border border-slate-200 text-slate-700 rounded-xl text-sm font-semibold hover:bg-slate-100 active:scale-95 transition touch-manipulation"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 sm:flex-none h-11 px-6 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-md shadow-blue-600/20 active:scale-95 transition disabled:opacity-50 touch-manipulation"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Mutasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Formulir Faktur Mutasi Antar Cabang Modal Viewer (Export PDF & PNG Kertas A5) */}
      <DocumentModalViewer
        data={selectedDocument}
        isOpen={Boolean(selectedDocument)}
        onClose={() => setSelectedDocument(null)}
      />
    </div>
  );
}

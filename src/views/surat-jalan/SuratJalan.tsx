'use client';

import { Plus } from 'lucide-react';

import { useState, useEffect } from 'react';
import { formatTanggal } from '@/shared/lib/utils';
import { AksiHeader, TombolUtama } from '@/shared/components/ui/AksiHeader';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import PilihSatuan from '@/shared/components/ui/PilihSatuan';
import { type SatuanBarang } from '@/shared/lib/satuan';

// ============================================================
// PAGE: Surat Jalan
// Route: /surat-jalan
// ============================================================

interface SuratJalanHeader {
  id: string;
  noSj: string;
  tanggal: string;
  pelanggan: string;
  alamat: string | null;
  ekspedisi: string | null;
  armada: string | null;
  status: string;
  catatan: string | null;
  createdBy: string | null;
}

interface InventoryOption {
  sku: string;
  namaBarang: string;
  stok: number;
  pakaiKarton?: boolean | null;
  settingPcs?: number | null;
}

interface ItemRow {
  sku: string;
  namaBarang: string;
  qty: number;
  satuan: SatuanBarang;
  keterangan: string;
}

export default function SuratJalan() {
  const [data, setData] = useState<SuratJalanHeader[]>([]);
  const [inventoryList, setInventoryList] = useState<InventoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form Header
  const [tanggal, setTanggal] = useState(new Date().toISOString().split('T')[0]);
  const [pelanggan, setPelanggan] = useState('');
  const [alamat, setAlamat] = useState('');
  const [ekspedisi, setEkspedisi] = useState('');
  const [armada, setArmada] = useState('');
  const [catatan, setCatatan] = useState('');
  const [items, setItems] = useState<ItemRow[]>([
    { sku: '', namaBarang: '', qty: 1, satuan: 'pcs', keterangan: '' },
  ]);

  // Detail Modal
  const [selectedDetail, setSelectedDetail] = useState<any | null>(null);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/surat-jalan');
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
      const res = await fetch('/api/inventory?limit=500');
      const json = await res.json();
      if (json.success) setInventoryList(json.data);
    } catch {}
  };

  useEffect(() => {
    fetchData();
    fetchInventory();
  }, []);

  const showToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  const addItemRow = () => {
    setItems((prev) => [...prev, { sku: '', namaBarang: '', qty: 1, satuan: 'pcs', keterangan: '' }]);
  };

  const removeItemRow = (idx: number) => {
    if (items.length === 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateItemRow = (idx: number, field: keyof ItemRow, value: any) => {
    setItems((prev) => {
      const copy = [...prev];
      if (field === 'sku') {
        const prod = inventoryList.find((i) => i.sku === value);
        copy[idx] = {
          ...copy[idx],
          sku: value,
          namaBarang: prod ? prod.namaBarang : '',
          satuan: 'pcs',
        };
      } else {
        copy[idx] = { ...copy[idx], [field]: value };
      }
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!pelanggan) {
      showToast('Nama pelanggan wajib diisi', 'error');
      return;
    }

    const invalid = items.some((i) => !i.sku || i.qty <= 0);
    if (invalid) {
      showToast('Lengkapi semua item barang dan kuantitas', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/surat-jalan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tanggal,
          pelanggan,
          alamat,
          ekspedisi,
          armada,
          catatan,
          items,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Surat jalan berhasil dibuat!', 'success');
        setIsModalOpen(false);
        setPelanggan('');
        setAlamat('');
        setEkspedisi('');
        setArmada('');
        setCatatan('');
        setItems([{ sku: '', namaBarang: '', qty: 1, satuan: 'pcs', keterangan: '' }]);
        fetchData();
      } else {
        showToast(json.message || 'Gagal menyimpan', 'error');
      }
    } catch {
      showToast('Terjadi kesalahan koneksi', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const viewDetail = async (id: string) => {
    try {
      const res = await fetch(`/api/surat-jalan/${id}`);
      const json = await res.json();
      if (json.success) setSelectedDetail(json.data);
    } catch {
      showToast('Gagal memuat detail', 'error');
    }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      const res = await fetch(`/api/surat-jalan/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Status berhasil diubah', 'success');
        if (selectedDetail) setSelectedDetail((p: any) => ({ ...p, status }));
        fetchData();
      }
    } catch {}
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Yakin ingin menghapus Surat Jalan ini?')) return;
    try {
      const res = await fetch(`/api/surat-jalan/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        showToast('Surat Jalan dihapus', 'success');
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
          <h1 className="judul-utama">Dokumen Surat Jalan</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-relaxed">
            Manajemen dokumen legal pengiriman barang, ekspedisi pengantaran, dan bukti serah terima
          </p>
        </div>
        <AksiHeader>
          <TombolUtama ikon={Plus} onClick={() => setIsModalOpen(true)}>
            Buat Surat Jalan Baru
          </TombolUtama>
        </AksiHeader>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50/75 border-b border-gray-100 text-xs font-semibold uppercase tracking-wider text-gray-500">
              <tr>
                <th className="py-3.5 px-4">No. Surat Jalan</th>
                <th className="py-3.5 px-4">Tanggal</th>
                <th className="py-3.5 px-4">Penerima / Pelanggan</th>
                <th className="py-3.5 px-4">Ekspedisi / Armada</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-gray-400">
                    <MemuatProgres teks="Memuat data surat jalan..." />
                  </td>
                </tr>
              ) : data.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-gray-400">
                    Belum ada surat jalan yang diterbitkan
                  </td>
                </tr>
              ) : (
                data.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50/50 transition">
                    <td className="py-3.5 px-4 font-mono font-bold text-xs text-gray-800">
                      <button
                        type="button"
                        onClick={() => viewDetail(row.id)}
                        className="text-left font-mono font-bold text-xs text-emerald-700 hover:text-emerald-900 hover:underline transition"
                        title="Buka Dokumen Surat Jalan"
                      >
                        {row.noSj}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-gray-600 whitespace-nowrap">
                      {formatTanggal(row.tanggal)}
                    </td>
                    <td
                      className="py-3.5 px-4 cursor-pointer"
                      onClick={() => viewDetail(row.id)}
                      title="Klik untuk membuka dokumen surat jalan"
                    >
                      <div className="font-semibold text-gray-800 hover:text-emerald-700 transition">{row.pelanggan}</div>
                      <div className="text-xs text-gray-400 truncate max-w-xs">{row.alamat || '-'}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-gray-700">
                      <div>{row.ekspedisi || 'Internal'}</div>
                      <div className="font-mono text-gray-400">{row.armada || '-'}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          row.status === 'selesai'
                            ? 'bg-emerald-100 text-emerald-800'
                            : row.status === 'dikirim'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {row.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <button
                        onClick={() => viewDetail(row.id)}
                        className="text-emerald-600 hover:text-emerald-800 text-xs font-semibold px-2 py-1 rounded hover:bg-emerald-50 transition mr-1"
                      >
                        Lihat & Cetak
                      </button>
                      <button
                        onClick={() => handleDelete(row.id)}
                        className="text-red-500 hover:text-red-700 text-xs font-semibold px-2 py-1 rounded hover:bg-red-50 transition"
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Buat Surat Jalan */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200 overflow-x-hidden">
          <div className="bg-slate-50 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-3xl max-h-[94dvh] sm:max-h-[90vh] flex flex-col overflow-hidden border border-slate-200/80 animate-in slide-in-from-bottom-4 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200">
            <div className="px-5 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-extrabold text-white text-base sm:text-lg tracking-tight">Terbitkan Surat Jalan</h2>
                <p className="text-xs text-slate-300 mt-0.5">Dokumen pengiriman barang resmi ke pelanggan / ekspedisi</p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup modal"
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition touch-manipulation"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Tanggal *</label>
                  <input
                    type="date"
                    required
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 outline-none bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Pelanggan / Penerima *</label>
                  <input
                    type="text"
                    required
                    placeholder="Nama Toko / Penerima"
                    value={pelanggan}
                    onChange={(e) => setPelanggan(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 outline-none bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Alamat Pengiriman</label>
                <input
                  type="text"
                  placeholder="Jl. Raya No. 123, Kota..."
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 outline-none bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Ekspedisi / Driver</label>
                  <input
                    type="text"
                    placeholder="Armada Toko / Nama Ekspedisi"
                    value={ekspedisi}
                    onChange={(e) => setEkspedisi(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 outline-none bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">No. Polisi Kendaraan</label>
                  <input
                    type="text"
                    placeholder="B 1234 XYZ"
                    value={armada}
                    onChange={(e) => setArmada(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 outline-none bg-white"
                  />
                </div>
              </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Daftar Muatan Barang ({items.length})
                  </span>
                  <button
                    type="button"
                    onClick={addItemRow}
                    className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition touch-manipulation"
                  >
                    + Tambah Barang
                  </button>
                </div>

                <div className="space-y-2.5">
                  {items.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <select
                        required
                        value={row.sku}
                        onChange={(e) => updateItemRow(idx, 'sku', e.target.value)}
                        className="sm:col-span-6 h-10 px-3 rounded-xl border border-slate-200 text-xs font-semibold focus:border-emerald-500 outline-none bg-white"
                      >
                        <option value="">-- Pilih Barang --</option>
                        {inventoryList.map((i) => (
                          <option key={i.sku} value={i.sku}>
                            {i.sku} - {i.namaBarang}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="Qty"
                        value={row.qty}
                        onChange={(e) => updateItemRow(idx, 'qty', parseInt(e.target.value) || 0)}
                        className="sm:col-span-2 h-10 px-2.5 rounded-xl border border-slate-200 text-xs font-bold text-center focus:border-emerald-500 outline-none bg-white"
                      />
                      <div className="sm:col-span-3">
                        <PilihSatuan
                          compact
                          value={row.satuan}
                          onChange={(s) => updateItemRow(idx, 'satuan', s)}
                          produk={inventoryList.find((i) => i.sku === row.sku)}
                          ariaLabel={`Satuan barang baris ${idx + 1}`}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItemRow(idx)}
                        disabled={items.length === 1}
                        aria-label={`Hapus baris ${idx + 1}`}
                        className="sm:col-span-1 h-10 sm:h-9 w-full sm:w-9 rounded-xl text-red-500 hover:text-red-700 hover:bg-red-50 border border-slate-200 sm:border-0 disabled:opacity-25 font-bold flex items-center justify-center touch-manipulation"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              </div>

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
                  className="flex-1 sm:flex-none h-11 px-6 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md shadow-emerald-600/20 active:scale-95 transition disabled:opacity-50 touch-manipulation"
                >
                  {submitting ? 'Menyimpan...' : 'Terbitkan Surat Jalan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detail / Cetak */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200 overflow-x-hidden">
          <div className="bg-slate-50 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[94dvh] sm:max-h-[92vh] overflow-hidden border border-slate-200/80 flex flex-col animate-in slide-in-from-bottom-4 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200">
            <div className="px-5 sm:px-6 py-4 bg-slate-900 text-white flex items-start justify-between shrink-0">
              <div>
                <h3 className="font-extrabold text-base sm:text-lg text-white tracking-tight">SURAT JALAN PENGIRIMAN</h3>
                <div className="text-xs font-mono text-slate-300 mt-0.5">No: {selectedDetail.noSj}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                aria-label="Tutup detail surat jalan"
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition touch-manipulation"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs grid grid-cols-2 text-xs gap-3 text-slate-600">
                <div>Tanggal: <strong className="text-slate-900">{formatTanggal(selectedDetail.tanggal)}</strong></div>
                <div>Penerima: <strong className="text-slate-900">{selectedDetail.pelanggan}</strong></div>
                <div>Alamat: <strong className="text-slate-900">{selectedDetail.alamat || '-'}</strong></div>
                <div>Armada / NoPol: <strong className="text-slate-900">{selectedDetail.armada || '-'}</strong></div>
                <div>Status: <span className="font-bold uppercase text-emerald-700">{selectedDetail.status}</span></div>
                <div>Petugas: <strong className="text-slate-900">{selectedDetail.createdBy || '-'}</strong></div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-900 text-white font-semibold">
                    <tr>
                      <th className="p-3">No</th>
                      <th className="p-3">Barang</th>
                      <th className="p-3 text-center">Jumlah</th>
                      <th className="p-3">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedDetail.items?.map((it: any, i: number) => (
                      <tr key={i}>
                        <td className="p-3 text-slate-400">{i + 1}</td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800">{it.namaBarang}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{it.sku}</div>
                        </td>
                        <td className="p-3 text-center font-bold text-slate-700 tabular-nums">{it.qty} {it.satuan}</td>
                        <td className="p-3 text-slate-500">{it.keterangan || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 grid grid-cols-3 text-center text-xs text-slate-500">
                <div>
                  <p>Penerima,</p>
                  <div className="h-14"></div>
                  <p className="font-bold text-slate-700">( ............................ )</p>
                </div>
                <div>
                  <p>Driver / Ekspedisi,</p>
                  <div className="h-14"></div>
                  <p className="font-bold text-slate-700">( ............................ )</p>
                </div>
                <div>
                  <p>Kepala Gudang,</p>
                  <div className="h-14"></div>
                  <p className="font-bold text-slate-700">( ............................ )</p>
                </div>
              </div>
            </div>

            <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-white flex flex-wrap justify-between items-center gap-2.5 shrink-0">
              <div className="flex gap-2">
                {selectedDetail.status !== 'selesai' && (
                  <button
                    onClick={() => updateStatus(selectedDetail.id, 'selesai')}
                    className="h-10 px-4 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold rounded-xl transition touch-manipulation"
                  >
                    Tandai Selesai
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => window.print()}
                  className="h-10 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition touch-manipulation"
                >
                  Cetak Surat Jalan
                </button>
                <button
                  onClick={() => setSelectedDetail(null)}
                  className="h-10 px-5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition touch-manipulation"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

// ============================================================
// PO Dalam Proses -> "Barang Datang" -> Faktur Pembelian
// PO (status Proses / Datang Sebagian) dikonversi menjadi Faktur Pembelian.
// Qty & harga bisa direvisi sesuai barang yang benar-benar datang.
// Submit = stok masuk. Lalu ditanya: ada barang cacat/rusak? -> formulir Return.
// ============================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { AlertTriangle, PackageCheck, RefreshCw, Truck, X } from 'lucide-react';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { useDivision } from '@/shared/context/DivisionContext';
import { ROUTES } from '@/router/routes';
import { PO_STATUS, PO_STATUS_LABEL } from '@/shared/lib/po-status';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { hargaUntukSatuan, isiKartonOf, normalizeSatuan, satuanDasarOf, type InfoSatuanProduk } from '@/shared/lib/satuan';
import FotoNota from '@/views/biaya-operasional/FotoNota';

interface PoItem {
  id: string;
  sku: string;
  namaBarang: string;
  qtyOrder: number;
  qtyTerima: number;
  satuan: string;
}

interface PoTerbuka {
  id: string;
  noPo: string;
  tanggal: string;
  supplier: string | null;
  armada: string | null;
  status: string;
  cabang: string;
  items: PoItem[];
}

interface FakturRow {
  itemId: string;
  sku: string;
  namaBarang: string;
  satuan: string;
  sisa: number;
  kondisi: 'LENGKAP' | 'KURANG' | 'SEBAGIAN_RUSAK';
  qtyTerima: string;
  qtyRusak: string;
  hargaBeli: string;
  isiKarton: string;
}

interface Hasil {
  noPo: string;
  supplier: string;
  noFaktur: string | null;
  status: string;
  items: { sku: string; namaBarang: string }[];
}

type Notify = (type: 'success' | 'error', message: string, penyebab?: string) => void;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function PoDalamProses({ onReceived, notify }: { onReceived: () => void; notify: Notify }) {
  const router = useRouter();
  const { data: session } = useSession();
  const { division } = useDivision();
  const [list, setList] = useState<PoTerbuka[]>([]);
  const [loading, setLoading] = useState(true);
  const [produkMaster, setProdukMaster] = useState<Record<string, InfoSatuanProduk>>({});
  const [bolehHpp, setBolehHpp] = useState(false);

  // Faktur yang sedang diisi
  const [po, setPo] = useState<PoTerbuka | null>(null);
  const [rows, setRows] = useState<FakturRow[]>([]);
  const [noFaktur, setNoFaktur] = useState('');
  const [tanggal, setTanggal] = useState(today());
  const [skemaBayar, setSkemaBayar] = useState<'lunas' | 'hutang'>('hutang');
  const [jatuhTempo, setJatuhTempo] = useState('');
  const [diterimaOleh, setDiterimaOleh] = useState('');
  const [fotoPenerimaan, setFotoPenerimaan] = useState<string[]>([]);
  const [prosesFoto, setProsesFoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [hasil, setHasil] = useState<Hasil | null>(null);

  // notify dari induk dibuat ulang tiap render: simpan di ref agar load tidak berubah-ubah
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  const load = useCallback(
    () =>
      Promise.all([
        fetch('/api/po-loading?terbuka=1').then((r) => r.json()),
        fetch('/api/inventory?limit=1000').then((r) => r.json()),
      ])
        .then(([poRes, invRes]) => {
          if (poRes.success) setList(poRes.data || []);
          if (invRes.success) {
            const map: Record<string, InfoSatuanProduk> = {};
            let visible = false;
            for (const it of invRes.data || []) {
              const key = String(it.sku || '').trim().toUpperCase();
              map[key] = {
                gramasi: it.gramasi,
                hargaBeli: it.hargaBeli,
                hargaBeliKarton: it.hargaBeliKarton,
                pakaiKarton: it.pakaiKarton,
                settingPcs: it.settingPcs,
              };
              if (it.hargaBeli !== null && it.hargaBeli !== undefined) visible = true;
            }
            setProdukMaster(map);
            // HPP disembunyikan server untuk role yang tidak berhak: kolom harga hanya baca
            setBolehHpp(visible);
          }
        })
        .catch(() => notifyRef.current('error', 'Gagal memuat daftar PO dalam proses'))
        .finally(() => setLoading(false)),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  const bukaFaktur = (p: PoTerbuka) => {
    setPo(p);
    setNoFaktur('');
    setTanggal(today());
    setSkemaBayar('hutang');
    setJatuhTempo('');
    setDiterimaOleh(session?.user?.name || '');
    setFotoPenerimaan([]);
    setRows(
      p.items
        .map((it) => {
          const info = produkMaster[it.sku.trim().toUpperCase()];
          const satuanPo = normalizeSatuan(it.satuan);
          const hargaDefault = info ? hargaUntukSatuan(info, satuanPo, 'beli') : 0;
          return {
            itemId: it.id,
            sku: it.sku,
            namaBarang: it.namaBarang,
            satuan: satuanPo,
            sisa: it.qtyOrder - it.qtyTerima,
            kondisi: 'LENGKAP' as const,
            qtyTerima: String(it.qtyOrder - it.qtyTerima),
            qtyRusak: '0',
            hargaBeli: hargaDefault > 0 ? String(hargaDefault) : '',
            isiKarton: '',
          };
        })
        .filter((r) => r.sisa > 0)
    );
  };

  const setRow = (i: number, patch: Partial<FakturRow>) =>
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const total = rows.reduce((s, r) => s + (Number(r.qtyTerima) || 0) * (Number(r.hargaBeli) || 0), 0);
  const adaQty = rows.some((r) => Number(r.qtyTerima) > 0);
  const qtyInvalid = rows.some((r) => {
    const q = Number(r.qtyTerima);
    return !Number.isInteger(q) || q < 0 || q > r.sisa;
  });
  const isiKartonInvalid = rows.some((r) => {
    const q = Number(r.qtyTerima);
    if (q <= 0 || r.satuan !== 'karton') return false;
    const isiMaster = isiKartonOf(produkMaster[r.sku.trim().toUpperCase()]);
    return isiMaster <= 1 && (!Number.isInteger(Number(r.isiKarton)) || Number(r.isiKarton) < 2);
  });

  const submit = async () => {
    if (!po || !adaQty || qtyInvalid || isiKartonInvalid || prosesFoto) return;
    const adaKurangAtauRusak = rows.some((r) => r.kondisi === 'KURANG' || r.kondisi === 'SEBAGIAN_RUSAK');
    const skuBermasalah = rows
      .filter((r) => r.kondisi === 'KURANG' || r.kondisi === 'SEBAGIAN_RUSAK')
      .map((r) => r.sku);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/po-loading/${po.id}/faktur`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          noFaktur,
          tanggal,
          skemaBayar,
          jatuhTempo: skemaBayar === 'hutang' && jatuhTempo ? jatuhTempo : undefined,
          divisi: division,
          diterimaOleh: diterimaOleh.trim() || null,
          fotoPenerimaan: fotoPenerimaan[0] || null,
          items: rows.map((r) => {
            const isiMaster = isiKartonOf(produkMaster[r.sku.trim().toUpperCase()]);
            return {
              itemId: r.itemId,
              qtyTerima: Number(r.qtyTerima) || 0,
              ...(r.satuan === 'karton' && isiMaster <= 1 && Number(r.isiKarton) >= 2 && { isiKarton: Number(r.isiKarton) }),
            };
          }),
        }),
      });
      const json = await res.json();
      if (!json.success) {
        notify('error', json.message || 'Gagal menyimpan faktur pembelian', json.penyebab);
        return;
      }
      setPo(null);
      notify(
        'success',
        `Faktur pembelian ${json.data.noFaktur || json.data.noPo} tersimpan. Stok sudah bertambah.`,
        adaKurangAtauRusak
          ? 'Ada barang kurang / sebagian rusak — mengarahkan ke Formulir Retur...'
          : json.data.status === PO_STATUS.SEBAGIAN
            ? 'Sebagian barang belum datang: PO tetap ada di daftar ini.'
            : undefined
      );
      load();
      onReceived();

      if (adaKurangAtauRusak) {
        const q = new URLSearchParams({
          returFaktur: json.data.noFaktur || json.data.noPo,
          supplier: json.data.supplier || po.supplier || '',
          skus: skuBermasalah.join(','),
        });
        router.push(`${ROUTES.LAPORAN_RUSAK_RETUR}?${q.toString()}`);
      } else {
        setHasil(json.data);
      }
    } catch {
      notify('error', 'Terjadi kesalahan koneksi saat menyimpan faktur');
    } finally {
      setSubmitting(false);
    }
  };

  const keFormReturn = () => {
    if (!hasil) return;
    const q = new URLSearchParams({
      returFaktur: hasil.noFaktur || hasil.noPo,
      supplier: hasil.supplier,
      skus: hasil.items.map((i) => i.sku).join(','),
    });
    setHasil(null);
    router.push(`${ROUTES.LAPORAN_RUSAK_RETUR}?${q.toString()}`);
  };

  const input =
    'w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none';

  return (
    <section aria-label="PO Dalam Proses" className="bg-white rounded-2xl border border-gray-100 shadow-sm">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-gray-800">PO Dalam Proses</h2>
          <span className="text-xs text-gray-400">({list.length})</span>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            load();
          }}
          className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"
          aria-label="Muat ulang daftar PO"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading && list.length === 0 ? (
        <div className="p-6 text-center text-xs text-gray-400"><MemuatProgres teks="Memuat PO..." /></div>
      ) : list.length === 0 ? (
        <div className="p-6 text-center text-xs text-gray-400">
          Tidak ada PO yang menunggu barang datang. Buat PO di menu PO Loading.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 text-gray-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="py-2.5 px-4">No. PO</th>
                <th className="py-2.5 px-4">Tanggal</th>
                <th className="py-2.5 px-4">Suplier</th>
                <th className="py-2.5 px-4">Cabang</th>
                <th className="py-2.5 px-4 text-center">Barang (datang / pesan)</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {list.map((p) => {
                const pesan = p.items.reduce((s, i) => s + i.qtyOrder, 0);
                const datang = p.items.reduce((s, i) => s + i.qtyTerima, 0);
                return (
                  <tr key={p.id} className="hover:bg-gray-50/60">
                    <td className="py-2.5 px-4 font-mono font-semibold text-gray-800">{p.noPo}</td>
                    <td className="py-2.5 px-4 text-gray-600">{formatTanggal(p.tanggal)}</td>
                    <td className="py-2.5 px-4 font-semibold text-gray-800">{p.supplier || '-'}</td>
                    <td className="py-2.5 px-4 text-gray-600">{p.cabang}</td>
                    <td className="py-2.5 px-4 text-center tabular-nums text-gray-700">
                      {p.items.length} item · {datang}/{pesan}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          p.status === PO_STATUS.SEBAGIAN ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {PO_STATUS_LABEL[p.status] ?? p.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => bukaFaktur(p)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold transition"
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        Barang Datang
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Faktur Pembelian — Redesigned Split-Pane / Mobile Sheet */}
      {po && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-x-hidden bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="faktur-title"
            className="bg-slate-50 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-5xl max-h-[94dvh] sm:max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 animate-in fade-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
          >
            {/* Architectural Dark Header */}
            <div className="bg-slate-900 text-white px-4 sm:px-6 py-4 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-mono font-bold">
                    {po.noPo}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white/10 text-slate-200 text-[10px] font-semibold">
                    {po.supplier}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white/10 text-slate-300 text-[10px]">
                    Cabang {po.cabang}
                  </span>
                </div>
                <h3 id="faktur-title" className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                  Penerimaan &amp; Faktur Pembelian
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPo(null)}
                className="w-9 h-9 rounded-xl bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white flex items-center justify-center shrink-0 transition touch-manipulation"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body: Split-Pane Desktop / Single-Column Mobile */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Kiri (7 col): Daftar Barang Diterima (Card-based, Touch-First) */}
                <section aria-label="Daftar barang diterima" className="lg:col-span-7 space-y-3 min-w-0">
                  <div className="flex items-center justify-between">
                    <h4 className="judul-sub-sub">Daftar Barang ({rows.length} Item)</h4>
                    <span className="text-[11px] text-slate-500">Pilih kondisi tiap barang</span>
                  </div>

                  <div className="space-y-3">
                    {rows.map((r, i) => {
                      const q = Number(r.qtyTerima);
                      const salah = !Number.isInteger(q) || q < 0 || q > r.sisa;
                      const infoProduk = produkMaster[r.sku.trim().toUpperCase()];
                      const dasar = satuanDasarOf(infoProduk);
                      const isi = r.satuan === 'karton' ? isiKartonOf(infoProduk) : 0;
                      const labelSatuan = r.satuan === 'karton' ? 'karton' : dasar;
                      const subtotal = (Number(r.qtyTerima) || 0) * (Number(r.hargaBeli) || 0);

                      return (
                        <article
                          key={r.itemId}
                          className={`rounded-2xl border bg-white p-4 shadow-xs transition ${
                            r.kondisi === 'SEBAGIAN_RUSAK'
                              ? 'border-red-200 ring-1 ring-red-100'
                              : r.kondisi === 'KURANG'
                                ? 'border-amber-200 ring-1 ring-amber-100'
                                : 'border-slate-200'
                          }`}
                        >
                          {/* Top: Nama Produk & Sisa Pesanan */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-extrabold text-slate-900 leading-snug">{r.namaBarang}</div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">{r.sku}</span>
                                {isi > 1 && (
                                  <span className="text-emerald-700 font-semibold">1 karton = {isi} {dasar}</span>
                                )}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pesanan</div>
                              <div className="text-sm font-extrabold tabular-nums text-slate-800">
                                {r.sisa} {labelSatuan}
                              </div>
                            </div>
                          </div>

                          {/* Isi Karton jika belum diset di Master */}
                          {r.satuan === 'karton' && isi <= 1 && q > 0 && (
                            <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
                              <input
                                type="number"
                                min={2}
                                placeholder="Isi/krt"
                                value={r.isiKarton}
                                onChange={(e) => setRow(i, { isiKarton: e.target.value })}
                                aria-label={`Isi per karton ${r.namaBarang}`}
                                className="w-20 h-9 px-2 rounded-lg border border-amber-300 bg-white text-xs font-bold text-center outline-none focus:border-emerald-500"
                              />
                              <span className="text-[11px] font-medium text-amber-800">
                                {dasar} per karton (min. 2, tersimpan ke Master)
                              </span>
                            </div>
                          )}

                          {/* Segmented 3-Button Status Bar (Touchscreen Friendly) */}
                          <div className="mt-3">
                            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
                              {([
                                { id: 'LENGKAP', label: 'Lengkap', activeCls: 'bg-emerald-600 text-white shadow-sm' },
                                { id: 'KURANG', label: 'Kurang', activeCls: 'bg-amber-500 text-white shadow-sm' },
                                { id: 'SEBAGIAN_RUSAK', label: 'Rusak', activeCls: 'bg-red-600 text-white shadow-sm' },
                              ] as const).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    if (opt.id === 'LENGKAP') {
                                      setRow(i, { kondisi: 'LENGKAP', qtyTerima: String(r.sisa), qtyRusak: '0' });
                                    } else if (opt.id === 'KURANG') {
                                      const cur = Number(r.qtyTerima);
                                      setRow(i, {
                                        kondisi: 'KURANG',
                                        qtyTerima: cur >= r.sisa ? String(Math.max(0, r.sisa - 1)) : r.qtyTerima,
                                        qtyRusak: '0',
                                      });
                                    } else {
                                      const defaultRusak = Math.min(1, r.sisa);
                                      setRow(i, {
                                        kondisi: 'SEBAGIAN_RUSAK',
                                        qtyRusak: String(defaultRusak),
                                        qtyTerima: String(Math.max(0, r.sisa - defaultRusak)),
                                      });
                                    }
                                  }}
                                  className={`h-10 rounded-lg text-xs font-bold transition touch-manipulation ${
                                    r.kondisi === opt.id
                                      ? opt.activeCls
                                      : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>

                            {/* Panel Input Kondisional */}
                            {r.kondisi === 'KURANG' && (
                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50/70 border border-amber-200 px-3 py-2">
                                <span className="text-xs font-semibold text-amber-900">Jumlah Datang ({labelSatuan}):</span>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="number"
                                    min={0}
                                    max={r.sisa}
                                    value={r.qtyTerima}
                                    onChange={(e) => setRow(i, { qtyTerima: e.target.value })}
                                    aria-invalid={salah}
                                    aria-label={`Qty datang ${r.namaBarang}`}
                                    className={`w-24 h-9 px-2 rounded-lg border text-center tabular-nums font-bold text-sm outline-none bg-white ${
                                      salah ? 'border-red-400 bg-red-50' : 'border-amber-300 focus:border-emerald-500'
                                    }`}
                                  />
                                  <span className="text-xs text-slate-500">/ {r.sisa}</span>
                                </div>
                              </div>
                            )}

                            {r.kondisi === 'SEBAGIAN_RUSAK' && (
                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50/70 border border-red-200 px-3 py-2">
                                <label className="text-xs font-semibold text-red-900 flex items-center gap-2">
                                  <span>Qty Rusak ({labelSatuan}):</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={r.sisa}
                                    value={r.qtyRusak}
                                    onChange={(e) => {
                                      const rusak = Math.max(0, Math.min(r.sisa, parseInt(e.target.value, 10) || 0));
                                      setRow(i, {
                                        qtyRusak: e.target.value,
                                        qtyTerima: String(Math.max(0, r.sisa - rusak)),
                                      });
                                    }}
                                    aria-label={`Qty rusak ${r.namaBarang}`}
                                    className="w-20 h-9 px-2 rounded-lg border border-red-300 bg-white text-center tabular-nums font-bold text-sm outline-none focus:border-red-500"
                                  />
                                </label>
                                <span className="text-xs font-bold text-emerald-700">
                                  Masuk baik: {q} {labelSatuan}
                                </span>
                              </div>
                            )}

                            {salah && <div className="text-[11px] text-red-600 font-semibold mt-1">Nilai harus antara 0 – {r.sisa}</div>}
                          </div>

                          {/* Footer Card: Harga Satuan (Terkunci) & Subtotal */}
                          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                            <div className="text-slate-500">
                              {bolehHpp ? (
                                <>
                                  Harga: <strong className="text-slate-700 tabular-nums">{formatRupiah(Number(r.hargaBeli) || 0)}</strong>
                                  <span className="text-[10px] text-slate-400"> / {labelSatuan} · Master</span>
                                </>
                              ) : (
                                <span>Harga terkunci (Master)</span>
                              )}
                              {isi > 1 && !salah && q > 0 && (
                                <span className="ml-2 text-emerald-700 font-semibold">(= {(q * isi).toLocaleString('id-ID')} {dasar})</span>
                              )}
                            </div>
                            <div className="text-right font-extrabold text-slate-900 tabular-nums text-sm">
                              {bolehHpp ? formatRupiah(subtotal) : '-'}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>

                {/* Kanan (5 col): Pembayaran, Tanggal, Penerima & Bukti Foto */}
                <aside aria-label="Detail faktur dan serah terima" className="lg:col-span-5 space-y-4 min-w-0">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3.5">
                    <h4 className="judul-sub-sub">Faktur &amp; Skema Pembayaran</h4>

                    {/* Segmented Skema Bayar */}
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                      {([
                        { id: 'hutang', label: 'Hutang (Tempo)' },
                        { id: 'lunas', label: 'Lunas (Tunai)' },
                      ] as const).map((sk) => (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => setSkemaBayar(sk.id)}
                          className={`h-10 rounded-lg text-xs font-bold transition touch-manipulation ${
                            skemaBayar === sk.id
                              ? 'bg-slate-900 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {sk.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
                      <label className="block min-w-0 text-xs font-semibold text-slate-700">
                        Tanggal Terima
                        <input
                          type="date"
                          value={tanggal}
                          onChange={(e) => setTanggal(e.target.value)}
                          className={`${input} mt-1 font-normal`}
                        />
                      </label>
                      {skemaBayar === 'hutang' && (
                        <label className="block min-w-0 text-xs font-semibold text-slate-700">
                          Jatuh Tempo
                          <input
                            type="date"
                            value={jatuhTempo}
                            onChange={(e) => setJatuhTempo(e.target.value)}
                            className={`${input} mt-1 font-normal`}
                          />
                        </label>
                      )}
                    </div>

                    <label className="block min-w-0 text-xs font-semibold text-slate-700">
                      No. Faktur Suplier
                      <input
                        value={noFaktur}
                        onChange={(e) => setNoFaktur(e.target.value)}
                        placeholder="Otomatis (BM...) jika dikosongkan"
                        className={`${input} mt-1 font-mono text-xs`}
                      />
                    </label>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3.5">
                    <h4 className="judul-sub-sub">Serah Terima &amp; Bukti Foto</h4>
                    <label className="block min-w-0 text-xs font-semibold text-slate-700">
                      Diterima Oleh *
                      <input
                        type="text"
                        required
                        placeholder="Nama penerima barang"
                        value={diterimaOleh}
                        onChange={(e) => setDiterimaOleh(e.target.value)}
                        className={`${input} mt-1 font-medium`}
                      />
                    </label>
                    <div className="min-w-0">
                      <FotoNota
                        foto={fotoPenerimaan}
                        onChange={setFotoPenerimaan}
                        onProses={setProsesFoto}
                        maks={1}
                        label="Upload Foto Penerimaan Barang"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed px-1">
                    Jika memilih <strong>Kurang</strong> atau <strong>Rusak</strong>, stok &amp; nominal faktur otomatis disesuaikan dan langsung diarahkan ke <strong>Formulir Retur</strong>.
                  </p>
                </aside>
              </div>
            </div>

            {/* Sticky Bottom Summary Bar */}
            <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                {bolehHpp && (
                  <>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Faktur</div>
                    <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums leading-tight">
                      {formatRupiah(total)}
                    </div>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setPo(null)}
                  disabled={submitting}
                  className="h-11 px-4 rounded-xl border border-slate-200 text-slate-700 text-xs sm:text-sm font-bold hover:bg-slate-50 touch-manipulation"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={submitting || !adaQty || qtyInvalid || isiKartonInvalid || prosesFoto}
                  className="flex-1 sm:flex-none h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold shadow-sm transition touch-manipulation"
                >
                  {submitting ? 'Menyimpan...' : 'Submit Faktur Pembelian'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pop-up setelah submit: ada barang cacat / rusak? */}
      {hasil && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cacat-title"
            className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 text-center space-y-4 border border-gray-100 animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="w-14 h-14 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div>
              <h3 id="cacat-title" className="text-lg font-bold text-gray-900">
                Apakah ada barang cacat / rusak?
              </h3>
              <p className="text-xs text-gray-500 mt-1.5">
                Faktur {hasil.noFaktur || hasil.noPo} dari {hasil.supplier} sudah masuk stok. Jika ada yang cacat atau
                rusak, catat di formulir Return agar stok dikoreksi.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setHasil(null)}
                className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-semibold whitespace-nowrap hover:bg-gray-50"
              >
                Tidak, Tutup
              </button>
              <button
                type="button"
                onClick={keFormReturn}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold whitespace-nowrap"
              >
                Ya, Isi Formulir Return
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

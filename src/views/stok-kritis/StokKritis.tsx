'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { formatRupiah, formatStok } from '@/shared/lib/utils';
import { ROUTES } from '@/router/routes';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { exportToCsv } from '@/shared/lib/export';
import { isiKartonOf } from '@/shared/lib/satuan';
import { saranRestok, pesanRestok, HARI_RIWAYAT, type StatusStok } from '@/shared/lib/restok';

// ============================================================
// PAGE: Monitor Stok Kritis & Saran Restok
// Route: /stok-kritis
// ============================================================

interface Barang {
  id: string;
  sku: string;
  namaBarang: string;
  supplier: string | null;
  stok: number;
  stokMinimum: number | null;
  settingPcs: number;
  pakaiKarton: boolean;
  hargaBeli: string | null;
  metodeStok: string | null;
  keluar30: number;
  dalamPesanan: number;
}

const STATUS: Record<StatusStok, { label: string; lencana: string; teks: string }> = {
  habis: { label: 'HABIS', lencana: 'bg-red-100 text-red-800 border-red-200', teks: 'text-red-600' },
  kritis: { label: 'KRITIS', lencana: 'bg-amber-100 text-amber-800 border-amber-200', teks: 'text-amber-600' },
  segera: { label: 'SEGERA HABIS', lencana: 'bg-violet-100 text-violet-800 border-violet-200', teks: 'text-violet-700' },
  aman: { label: 'AMAN', lencana: 'bg-emerald-100 text-emerald-800 border-emerald-200', teks: 'text-emerald-700' },
};

const tombol =
  'rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-violet-500 outline-none';
const pilihan = 'mt-1 block rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800';

export default function StokKritis() {
  const [barang, setBarang] = useState<Barang[]>([]);
  const [loading, setLoading] = useState(true);
  const [galat, setGalat] = useState('');
  const [hariTarget, setHariTarget] = useState(14);
  const [supplier, setSupplier] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const json = await (await fetch('/api/inventory?limit=5000&analisis=1')).json();
        if (!json.success) throw new Error(json.message);
        setBarang(json.data);
      } catch {
        setGalat('Gagal memuat data stok. Muat ulang halaman.');
      }
      setLoading(false);
    })();
  }, []);

  // menu "saat dipesan" tidak punya stok jadi, jadi tidak pernah perlu direstock
  const perlu = barang
    .filter((b) => b.metodeStok !== 'saat_dipesan')
    .map((b) => {
      const isiKarton = isiKartonOf(b);
      return { ...b, isiKarton, ...saranRestok({ ...b, isiKarton }, hariTarget) };
    })
    .filter((b) => b.status !== 'aman')
    .sort((a, b) => (a.sisaHari ?? Infinity) - (b.sisaHari ?? Infinity) || a.stok - b.stok);

  const daftarSupplier = [...new Set(perlu.map((b) => b.supplier || ''))].filter(Boolean).sort();
  const tampil = supplier ? perlu.filter((b) => b.supplier === supplier) : perlu;
  const dibeli = tampil.filter((b) => b.saran > 0);
  // harga beli '0' bagi role yang tidak boleh melihat HPP: kolom biaya disembunyikan
  const biaya = dibeli.reduce((n, b) => n + b.saran * Number(b.hargaBeli ?? 0), 0);

  const ekspor = () =>
    exportToCsv({
      filename: 'saran_restok',
      data: tampil,
      columns: [
        { header: 'SKU', accessor: (b) => b.sku },
        { header: 'Nama Barang', accessor: (b) => b.namaBarang },
        { header: 'Suplier', accessor: (b) => b.supplier },
        { header: 'Status', accessor: (b) => STATUS[b.status].label },
        { header: 'Stok (pcs)', accessor: (b) => b.stok },
        { header: `Keluar ${HARI_RIWAYAT} hari (pcs)`, accessor: (b) => b.keluar30 },
        { header: 'Perkiraan habis (hari)', accessor: (b) => b.sisaHari },
        { header: 'Dalam pesanan (pcs)', accessor: (b) => b.dalamPesanan },
        { header: 'Saran beli (pcs)', accessor: (b) => b.saran },
      ],
    });

  const kirimWa = () =>
    window.open(`https://wa.me/?text=${encodeURIComponent(pesanRestok(supplier, dibeli))}`, '_blank', 'noopener');

  const ringkasan = [
    { judul: 'Stok habis', nilai: `${perlu.filter((b) => b.status === 'habis').length} SKU`, kotak: 'bg-red-50 border-red-200', teks: 'text-red-700' },
    { judul: 'Di bawah minimum', nilai: `${perlu.filter((b) => b.status === 'kritis').length} SKU`, kotak: 'bg-amber-50 border-amber-200', teks: 'text-amber-700' },
    { judul: 'Habis dalam 7 hari', nilai: `${perlu.filter((b) => b.status === 'segera').length} SKU`, kotak: 'bg-violet-50 border-violet-200', teks: 'text-violet-700' },
    biaya > 0
      ? { judul: 'Perkiraan biaya restok', nilai: formatRupiah(biaya), kotak: 'bg-white border-gray-100', teks: 'text-gray-800' }
      : { judul: 'Perlu dibeli', nilai: `${dibeli.length} SKU`, kotak: 'bg-white border-gray-100', teks: 'text-gray-800' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Monitor Stok Kritis</h1>
          <p className="text-sm text-gray-500 mt-1">
            Saran jumlah beli dari kecepatan barang keluar {HARI_RIWAYAT} hari terakhir, dikurangi PO yang belum datang
          </p>
        </div>
        <Link href={ROUTES.BARANG_MASUK} className={`${tombol} bg-emerald-600 hover:bg-emerald-700 text-white`}>
          Buat Pesanan Masuk (Restock)
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {ringkasan.map((r) => (
          <div key={r.judul} className={`border rounded-2xl p-4 ${r.kotak}`}>
            <div className={`text-xs font-bold uppercase tracking-wider ${r.teks}`}>{r.judul}</div>
            <div className={`text-2xl font-extrabold mt-1 ${r.teks}`}>{loading ? '-' : r.nilai}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-gray-600">
          Beli untuk kebutuhan
          <select value={hariTarget} onChange={(e) => setHariTarget(Number(e.target.value))} className={pilihan}>
            {[7, 14, 30].map((h) => (
              <option key={h} value={h}>{h} hari</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-gray-600">
          Suplier
          <select value={supplier} onChange={(e) => setSupplier(e.target.value)} className={pilihan}>
            <option value="">Semua suplier</option>
            {daftarSupplier.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <button type="button" onClick={ekspor} disabled={!tampil.length} className={`${tombol} border border-gray-300 bg-white text-gray-700 hover:bg-gray-100`}>
            Ekspor Excel
          </button>
          <button type="button" onClick={kirimWa} disabled={!dibeli.length} className={`${tombol} bg-green-700 text-white hover:bg-green-800`}>
            Kirim pesanan via WhatsApp
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50/75 border-b border-gray-100 text-xs font-semibold uppercase tracking-wider text-gray-500">
              <tr>
                {['Status', 'SKU / Nama Barang', 'Suplier', 'Sisa Stok', `Keluar ${HARI_RIWAYAT} hari`, 'Perkiraan habis', 'Dalam pesanan', 'Saran beli', 'Aksi'].map((h) => (
                  <th key={h} className="py-3.5 px-4 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading || galat || !tampil.length ? (
                <tr>
                  <td colSpan={9} className={`py-12 text-center font-semibold ${galat ? 'text-red-600' : 'text-emerald-600'}`}>
                    {loading ? <MemuatProgres teks="Memuat barang stok kritis..." /> : galat || 'Semua stok barang berada dalam batas aman.'}
                  </td>
                </tr>
              ) : (
                tampil.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50/50 transition">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold border ${STATUS[row.status].lencana}`}>
                        {STATUS[row.status].label}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-gray-800">{row.namaBarang}</div>
                      <div className="text-xs font-mono text-gray-400">{row.sku}</div>
                    </td>
                    <td className="py-3.5 px-4 text-gray-700">{row.supplier || '-'}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className={`font-bold ${STATUS[row.status].teks}`}>{formatStok(row.stok, row.pakaiKarton, row.settingPcs)}</div>
                      <div className="text-xs text-gray-400">min {row.stokMinimum ?? 10} pcs</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{row.keluar30} pcs</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{row.sisaHari === null ? '-' : `${row.sisaHari} hari`}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{row.dalamPesanan ? `${row.dalamPesanan} pcs` : '-'}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap font-bold text-gray-900">
                      {row.saran ? formatStok(row.saran, row.pakaiKarton, row.settingPcs) : 'Sudah dipesan'}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <Link href={ROUTES.BARANG_MASUK} className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-xs font-semibold transition inline-block">
                        Restock
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

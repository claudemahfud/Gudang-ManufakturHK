'use client';

// ============================================================
// PAGE: Cash Opname Laci Kasir (Harmonisasi F&B & Retail POS)
// Route: /cash-opname
// ============================================================

import { useState, useEffect } from 'react';
import {
  Coins,
  RefreshCw,
  Printer,
  CheckCircle,
  AlertTriangle,
  AlertCircle,
  Calendar,
  TrendingUp,
} from 'lucide-react';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { AksiHeader, GrupIkon, TombolIkon } from '@/shared/components/ui/AksiHeader';
import { FormBukaShift, FormTutupShift, type ShiftBerjalan } from '@/shared/components/pos/ShiftKasir';
import { useDivision } from '@/shared/context/DivisionContext';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';

export default function CashOpnameView() {
  const { cabang } = useDivision();
  const [data, setData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [terbuka, setTerbuka] = useState<ShiftBerjalan[]>([]);
  const [punyaShift, setPunyaShift] = useState(true);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/fnb/cash-opname');
      const json = await res.json();
      if (json.success) {
        setData(json.data || []);
        setSummary(json.summary || null);
        setTerbuka(json.terbuka || []);
        setPunyaShift((json.terbuka || []).some((s: ShiftBerjalan) => s.milikSaya));
      }
    } catch (err) {
      console.error('Failed to load cash opname', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-50 text-amber-800 rounded-full text-xs font-semibold mb-1 border border-amber-200">
            <Coins className="w-3.5 h-3.5" />
            <span>Plafon Kasir POS & Rekonsiliasi Kas Laci</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
            Shift Kasir & Cash Opname
          </h1>
          <p className="text-xs text-gray-500">
            Buka shift dengan kas awal, tutup dengan menghitung uang di laci. Omset tunai dihitung otomatis dari penjualan kasir.
          </p>
        </div>

        <AksiHeader>
          <GrupIkon>
            <TombolIkon ikon={RefreshCw} label="Segarkan data" onClick={fetchData} putar={loading} />
          </GrupIkon>
        </AksiHeader>
      </div>

      {!loading && !punyaShift && <FormBukaShift cabang={cabang} onSelesai={fetchData} />}
      {terbuka.map((s) => (
        <FormTutupShift key={s.id} shift={s} onSelesai={fetchData} />
      ))}

      {/* 3 Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-gray-200/80 shadow-sm">
          <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
            Total Sesi Opname Hari Ini
          </div>
          <div className="text-xl sm:text-2xl font-bold text-gray-900 font-mono">
            {summary?.totalSesiHariIni || 0}{' '}
            <span className="text-xs text-gray-400 font-normal">sesi shift</span>
          </div>
          <div className="text-[10px] text-gray-400 mt-1">Audit shift kasir harian</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-200/80 shadow-sm">
          <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
            Akumulasi Selisih Kas Hari Ini
          </div>
          <div
            className={`text-xl sm:text-2xl font-extrabold font-mono ${
              (summary?.totalSelisihHariIni || 0) < 0
                ? 'text-red-600'
                : (summary?.totalSelisihHariIni || 0) > 0
                ? 'text-amber-600'
                : 'text-emerald-600'
            }`}
          >
            {formatRupiah(summary?.totalSelisihHariIni || 0)}
          </div>
          <div className="text-[10px] text-gray-400 mt-1">
            {(summary?.totalSelisihHariIni || 0) === 0
              ? 'Seluruh kasir setor pas'
              : (summary?.totalSelisihHariIni || 0) < 0
              ? 'Ada kekurangan fisik kasir'
              : 'Ada kelebihan kas di laci'}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-200/80 shadow-sm">
          <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
            Status Rekonsiliasi
          </div>
          <div className="text-sm font-bold text-gray-800 flex items-center gap-2 mt-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>Tersinkronisasi ke Kas Pusat</span>
          </div>
          <div className="text-[10px] text-gray-400 mt-1">Otomatis mencatat log audit</div>
        </div>
      </div>

      {/* Table of Cash Opname History */}
      <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="font-bold text-sm text-gray-900">Riwayat Cash Opname Shift Kasir</h3>
          <span className="text-xs text-gray-400 font-mono">{data.length} sesi tercatat</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Tanggal & Shift</th>
                <th className="py-3 px-4">Kasir / Petugas</th>
                <th className="py-3 px-4 text-right">Kas Awal</th>
                <th className="py-3 px-4 text-right">Omset Tunai</th>
                <th className="py-3 px-4 text-right">Kas Keluar</th>
                <th className="py-3 px-4 text-right">Kas Seharusnya</th>
                <th className="py-3 px-4 text-right">Kas Fisik Laci</th>
                <th className="py-3 px-4 text-right">Selisih</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-gray-400">
                    <MemuatProgres teks="Memuat riwayat cash opname..." />
                  </td>
                </tr>
              ) : data.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-gray-400">
                    Belum ada riwayat cash opname. Silakan buka form untuk mencatat.
                  </td>
                </tr>
              ) : (
                data.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50/70 transition">
                    <td className="py-3 px-4">
                      <div className="font-bold text-gray-900">{row.shift}</div>
                      <div className="text-[10px] text-gray-400">{formatTanggal(row.tanggal)}</div>
                    </td>
                    <td className="py-3 px-4 font-medium text-gray-800">{row.kasir}</td>
                    <td className="py-3 px-4 text-right font-mono text-gray-600">
                      {formatRupiah(Number(row.kasAwal))}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700 font-bold">
                      {formatRupiah(Number(row.omsetTunai))}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-red-600">
                      {formatRupiah(Number(row.kasKeluar))}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-gray-900">
                      {formatRupiah(Number(row.kasSeharusnya))}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-blue-700">
                      {formatRupiah(Number(row.kasFisik))}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-bold ${
                        Number(row.selisih) < 0
                          ? 'text-red-600'
                          : Number(row.selisih) > 0
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                      }`}
                    >
                      {formatRupiah(Number(row.selisih))}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          row.status === 'buka'
                            ? 'bg-blue-100 text-blue-800'
                            : row.status === 'pas'
                            ? 'bg-emerald-100 text-emerald-800'
                            : row.status === 'lebih'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {row.status}
                      </span>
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

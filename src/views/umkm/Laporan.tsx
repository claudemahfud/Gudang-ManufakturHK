'use client';

// Laporan Penjualan Mode UMKM: omset, margin, laba bersih, per barang, per cara bayar, ekspor Excel.
import { useEffect, useState } from 'react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { exportToCsv } from '@/shared/lib/export';
import { LABEL_METODE, type MetodeBayar } from '@/shared/lib/faktur-hitung';
import { formatRupiah } from '@/shared/lib/utils';
import type { LabaUmkm } from '@/shared/lib/laporan-umkm';
import { hariIni, input, kartu, label } from './bersama';

interface Data {
  dari: string;
  sampai: string;
  laba: LabaUmkm;
  perProduk: { sku: string; nama: string; qty: number; omset: number; hpp: number }[];
  perCara: { cara: MetodeBayar; jumlah: number; total: number; dibayar: number; sisa: number }[];
}

const barisLaba = (l: LabaUmkm): [string, number, boolean?][] => [
  ['Omset', l.omset],
  ['Potongan', -l.potongan],
  ['Modal barang terjual (HPP)', -l.hpp],
  ['Laba kotor', l.labaKotor, true],
  ['Pengeluaran', -l.pengeluaran],
  ['Dipakai sendiri & bonus', -l.pemakaian],
  ['Barang rusak', -l.rusak],
  ['Selisih Stok', -l.selisihStok],
  ['Laba bersih', l.labaBersih, true],
];

export default function LaporanUmkm() {
  const [dari, setDari] = useState(() => `${hariIni().slice(0, 8)}01`);
  const [sampai, setSampai] = useState(hariIni);
  const [hasil, setHasil] = useState<{ kunci: string; data?: Data; galat?: string }>({ kunci: '' });
  const kunci = `${dari}|${sampai}`;

  useEffect(() => {
    let batal = false;
    fetch(`/api/laporan-umkm?${new URLSearchParams({ dari, sampai })}`)
      .then((r) => r.json())
      .then((j) => !batal && setHasil(j.success ? { kunci, data: j.data } : { kunci, galat: j.message || 'Gagal memuat laporan' }))
      .catch(() => !batal && setHasil({ kunci, galat: 'Gagal memuat laporan' }));
    return () => {
      batal = true;
    };
  }, [dari, sampai, kunci]);

  const memuat = hasil.kunci !== kunci;
  const d = memuat ? undefined : hasil.data;

  const eksporLaba = () =>
    d &&
    exportToCsv({
      filename: `laba-umkm_${d.dari}_${d.sampai}`,
      data: [...barisLaba(d.laba), ['Margin laba kotor (%)', d.laba.marginPersen] as [string, number]],
      columns: [{ header: 'Uraian', accessor: (r) => r[0] }, { header: 'Nilai', accessor: (r) => r[1] }],
    });
  const eksporProduk = () =>
    d &&
    exportToCsv({
      filename: `penjualan-per-barang_${d.dari}_${d.sampai}`,
      data: d.perProduk,
      columns: [
        { header: 'SKU', accessor: (r) => r.sku },
        { header: 'Barang', accessor: (r) => r.nama },
        { header: 'Terjual (pcs)', accessor: (r) => r.qty },
        { header: 'Omset', accessor: (r) => r.omset },
        { header: 'Modal', accessor: (r) => r.hpp },
        { header: 'Laba', accessor: (r) => r.omset - r.hpp },
      ],
    });

  const tombol = 'h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';

  return (
    <div className="space-y-4">
      <HeaderHalaman judul="Laporan Penjualan" sub="Omset, margin, dan laba bersih pada rentang tanggal." />
      <div className={`${kartu} grid gap-3 sm:grid-cols-4 sm:items-end`}>
        <label className={label}>Dari<input type="date" value={dari} max={sampai} onChange={(e) => e.target.value && setDari(e.target.value)} className={input} /></label>
        <label className={label}>Sampai<input type="date" value={sampai} min={dari} onChange={(e) => e.target.value && setSampai(e.target.value)} className={input} /></label>
        <button type="button" disabled={!d} onClick={eksporLaba} className={tombol}>Excel: Laba</button>
        <button type="button" disabled={!d || d.perProduk.length === 0} onClick={eksporProduk} className={tombol}>Excel: Per Barang</button>
      </div>

      {memuat && <MemuatProgres teks="Menghitung..." />}
      {!memuat && hasil.galat && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">{hasil.galat}</p>}

      {d && (
        <>
          <section aria-label="Laba" className={kartu}>
            <dl className="divide-y divide-slate-100 text-sm">
              {barisLaba(d.laba).map(([nama, nilai, tebal]) => (
                <div key={nama} className={`flex justify-between gap-3 py-2 ${tebal ? 'font-extrabold text-slate-900' : 'text-slate-700'}`}>
                  <dt>{nama}{nama === 'Laba kotor' ? ` (margin ${d.laba.marginPersen}%)` : ''}</dt>
                  <dd className={`tabular-nums ${nilai < 0 && tebal ? 'text-red-700' : ''}`}>{formatRupiah(nilai)}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-label="Per cara bayar" className={`${kartu} p-0 overflow-x-auto`}>
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-slate-900 text-left text-xs text-white"><tr><th className="p-3">Cara bayar</th><th className="p-3 text-right">Nota</th><th className="p-3 text-right">Total</th><th className="p-3 text-right">Sudah dibayar</th><th className="p-3 text-right">Sisa bon</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {d.perCara.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-slate-500">Belum ada penjualan.</td></tr>}
                {d.perCara.map((c) => (
                  <tr key={c.cara}>
                    <td className="p-3 font-semibold text-slate-900">{c.cara === 'tempo' ? 'Ngebon' : LABEL_METODE[c.cara]}</td>
                    <td className="p-3 text-right tabular-nums">{c.jumlah}</td>
                    <td className="p-3 text-right tabular-nums">{formatRupiah(c.total)}</td>
                    <td className="p-3 text-right tabular-nums">{formatRupiah(c.dibayar)}</td>
                    <td className="p-3 text-right tabular-nums">{formatRupiah(c.sisa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section aria-label="Per barang" className={`${kartu} p-0 overflow-x-auto`}>
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-slate-900 text-left text-xs text-white"><tr><th className="p-3">Barang</th><th className="p-3 text-right">Terjual</th><th className="p-3 text-right">Omset</th><th className="p-3 text-right">Modal</th><th className="p-3 text-right">Laba</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {d.perProduk.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-slate-500">Belum ada barang terjual.</td></tr>}
                {d.perProduk.map((p) => (
                  <tr key={p.sku}>
                    <td className="p-3 font-semibold text-slate-900">{p.nama}</td>
                    <td className="p-3 text-right tabular-nums">{p.qty}</td>
                    <td className="p-3 text-right tabular-nums">{formatRupiah(p.omset)}</td>
                    <td className="p-3 text-right tabular-nums">{formatRupiah(p.hpp)}</td>
                    <td className={`p-3 text-right font-bold tabular-nums ${p.omset - p.hpp < 0 ? 'text-red-700' : 'text-emerald-800'}`}>{formatRupiah(p.omset - p.hpp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <p className="text-xs text-slate-600">Omset dan laba mengikuti tanggal pencatatan; pembatalan dihitung pada hari dibatalkan. Potongan nota tidak dibagi ke rincian per barang.</p>
        </>
      )}
    </div>
  );
}

'use client';

// Laba material Mode Persewaan: omset, HPP, dan laba per barang, tingkat harga, pabrik, atau pelanggan; ekspor Excel.
import { useState } from 'react';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { exportToCsv } from '@/shared/lib/export';
import { formatRupiah } from '@/shared/lib/utils';
import { BarisTab, Galat, input, Kosong, tombolKedua, useMuat } from '@/views/sewa/bersama';
import { hariWib } from '@/views/sewa/potongan';

type Menurut = 'barang' | 'tingkat' | 'pabrik' | 'pelanggan';
type Baris = Data['material']['baris'][number];
interface Data {
  material: {
    dari: string; sampai: string; menurut: Menurut;
    baris: { kunci: string; nama: string; satuan: string | null; qty: number | null; omset: number; hpp: number; laba: number; margin: number | null }[];
    total: { omset: number; hpp: number; laba: number; margin: number | null };
  };
}

const MENURUT = [['barang', 'Barang'], ['tingkat', 'Tingkat harga'], ['pabrik', 'Pabrik'], ['pelanggan', 'Pelanggan']] as const;
const pct = (n: number | null) => (n === null ? '-' : `${n.toLocaleString('id-ID')}%`);
// Excel berbahasa Indonesia membaca koma sebagai desimal; titik membuat 6.3 terbaca sebagai tanggal
const angka = (n: number | null) => (n === null ? '' : n.toLocaleString('id-ID', { useGrouping: false, maximumFractionDigits: 2 }));

export default function LabaMaterial() {
  const hari = hariWib();
  const [dari, setDari] = useState(`${hari.slice(0, 7)}-01`);
  const [sampai, setSampai] = useState(hari);
  const [menurut, setMenurut] = useState<Menurut>('barang');
  const sah = dari && sampai && dari <= sampai;
  const { data, galat, memuat, muat } = useMuat<Data>(sah ? `/api/sewa/laporan?material=${menurut}&dari=${dari}&sampai=${sampai}` : '');
  const m = memuat ? undefined : data?.material; // angka periode lama tidak tampil di bawah tanggal baru
  const judul = MENURUT.find(([k]) => k === menurut)![1];
  const ekspor = () => m && exportToCsv({
    filename: `laba-material-per-${m.menurut}_${m.dari}_${m.sampai}.csv`,
    data: [...m.baris, { kunci: '', nama: 'Total', satuan: null, qty: null, ...m.total }],
    columns: [
      { header: judul, accessor: (b) => b.nama },
      ...(m.menurut === 'barang' ? [{ header: 'SKU', accessor: (b: Baris) => b.kunci }, { header: 'Terjual', accessor: (b: Baris) => angka(b.qty) }, { header: 'Satuan', accessor: (b: Baris) => b.satuan }] : []),
      { header: 'Omset', accessor: (b) => angka(b.omset) },
      { header: 'HPP', accessor: (b) => angka(b.hpp) },
      { header: 'Laba', accessor: (b) => angka(b.laba) },
      { header: 'Margin (%)', accessor: (b) => angka(b.margin) },
    ],
  });

  return (
    <section aria-label="Laba material" className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-bold text-slate-700">Dari
          <input type="date" className={`${input} mt-1 w-44`} value={dari} max={sampai} onChange={(e) => setDari(e.target.value)} />
        </label>
        <label className="text-xs font-bold text-slate-700">Sampai
          <input type="date" className={`${input} mt-1 w-44`} value={sampai} min={dari} max={hari} onChange={(e) => setSampai(e.target.value)} />
        </label>
        <button type="button" className={tombolKedua} disabled={!m || m.baris.length === 0} onClick={ekspor}>Ekspor Excel</button>
      </div>
      <BarisTab daftar={MENURUT} tab={menurut} pilih={setMenurut} nama="Kelompokkan menurut" />
      {!sah ? <Kosong>Tanggal awal harus sebelum tanggal akhir.</Kosong>
        : !m ? (galat && !memuat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Menghitung laba..." />)
        : (
          <>
            <p className="text-sm text-slate-700">Omset {formatRupiah(m.total.omset)}, HPP {formatRupiah(m.total.hpp)}, laba <strong className={m.total.laba < 0 ? 'text-red-700' : ''}>{formatRupiah(m.total.laba)}</strong> ({pct(m.total.margin)}).</p>
            {m.baris.length === 0 ? <Kosong>Belum ada penjualan material di periode ini.</Kosong> : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-bold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">{judul}</th>{menurut === 'barang' && <th className="px-3 py-2 text-right">Terjual</th>}
                      <th className="px-3 py-2 text-right">Omset</th><th className="px-3 py-2 text-right">HPP</th><th className="px-3 py-2 text-right">Laba</th><th className="px-3 py-2 text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {m.baris.map((b) => (
                      <tr key={b.kunci}>
                        <td className="px-3 py-2 font-semibold text-slate-900">{b.nama}{menurut === 'barang' && <span className="block text-xs font-normal text-slate-600">{b.kunci}</span>}</td>
                        {menurut === 'barang' && <td className="px-3 py-2 text-right tabular-nums">{(b.qty ?? 0).toLocaleString('id-ID')} {b.satuan ?? ''}</td>}
                        <td className="px-3 py-2 text-right tabular-nums">{formatRupiah(b.omset)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatRupiah(b.hpp)}</td>
                        <td className={`px-3 py-2 text-right font-bold tabular-nums ${b.laba < 0 ? 'text-red-700' : 'text-slate-900'}`}>{formatRupiah(b.laba)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{pct(b.margin)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-slate-600">Omset setelah diskon dan retur, tanpa PPN. Penjualan dari stok dihitung ke pemasok di Master Barang; kiriman langsung ke pabrik pengirimnya.</p>
          </>
        )}
    </section>
  );
}

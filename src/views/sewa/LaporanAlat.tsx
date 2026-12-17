'use client';

// Laporan Mode Persewaan: Penjualan & Laba yang sudah ada, ditambah laba material, Laporan Alat (utilisasi, laba per unit, modal kembali),
// uang titipan yang belum dikembalikan, dan potongan PPh 23 yang bukti potongnya belum diterima.
import { useState } from 'react';
import Link from 'next/link';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import LaporanPenjualanView from '@/views/laporan-penjualan';
import LabaMaterial from './LabaMaterial';
import { BarisTab, Galat, input, kartu, Kosong, tombolUtama, useMuat, usePesan, useTab } from '@/views/sewa/bersama';
import { useAksi } from '@/views/sewa/potongan';

type Biaya = { servis: number; bbm: number; surat: number; susut: number; bunga: number };
interface Unit {
  id: string; kode: string; nama: string; status: string; perolehan: number; hariTersedia: number; hariTersewa: number; utilWaktu: number | null;
  pendapatan: number; utilNilai: number | null; biaya: Biaya; laba: number; modalKembali: number; modalKembaliPersen: number | null;
}
interface Data {
  alat: { tahun: number; dari: string; sampai: string; baris: Unit[]; total: { perolehan: number; pendapatan: number; laba: number; utilWaktu: number | null } };
  titipan: { id: string; nomor: string; pelanggan: string; status: string; deposit: number; dimuka: number }[];
  bukti: { id: string; noFaktur: string; pelanggan: string; tanggal: string; pph23: number }[];
}

const TAB = [['penjualan', 'Penjualan & Laba'], ['material', 'Material'], ['alat', 'Alat'], ['titipan', 'Titipan & bukti potong']] as const;
const jumlahBiaya = (b: Biaya) => b.servis + b.bbm + b.surat + b.susut + b.bunga;
const pct = (n: number | null) => (n === null ? '-' : `${n.toLocaleString('id-ID')}%`);

export default function LaporanSewa() {
  const [tab, pilih] = useTab(TAB);
  return (
    <div className="space-y-4">
      <BarisTab daftar={TAB} tab={tab} pilih={pilih} nama="Bagian laporan" />
      {tab === 'penjualan' ? <LaporanPenjualanView /> : tab === 'material' ? <LabaMaterial /> : <BagianUang tab={tab} />}
    </div>
  );
}

function BagianUang({ tab }: { tab: 'alat' | 'titipan' }) {
  const [tahun, setTahun] = useState(new Date().getFullYear());
  const { data, galat, muat } = useMuat<Data>(`/api/sewa/laporan?tahun=${tahun}`);
  const { beri, tampil } = usePesan();
  if (!data) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Menyusun laporan..." />;
  const tahunIni = new Date().getFullYear();
  return (
    <>
      {tampil}
      {tab === 'alat' ? (
        <section aria-label="Laporan alat" className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-bold text-slate-700">Tahun
              <select className={`${input} mt-1 w-32`} value={tahun} onChange={(e) => setTahun(Number(e.target.value))}>
                {Array.from({ length: 5 }, (_, i) => tahunIni - i).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <p className="text-sm text-slate-600">{formatTanggal(data.alat.dari)} sampai {formatTanggal(data.alat.sampai)}. Unit disewa {pct(data.alat.total.utilWaktu)} dari waktunya, pendapatan {formatRupiah(data.alat.total.pendapatan)}, laba {formatRupiah(data.alat.total.laba)}.</p>
          </div>
          {data.alat.baris.length === 0 ? <Kosong>Belum ada alat yang siap pakai.</Kosong> : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-slate-50 text-left text-xs font-bold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Unit</th><th className="px-3 py-2 text-right">Disewa</th><th className="px-3 py-2 text-right">Pendapatan</th>
                    <th className="px-3 py-2 text-right">Biaya</th><th className="px-3 py-2 text-right">Laba</th><th className="px-3 py-2 text-right">Modal kembali</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.alat.baris.map((u) => (
                    <tr key={u.id} className="align-top">
                      <td className="px-3 py-2"><Link href={`/alat/${u.kode}`} className="font-bold text-slate-900 hover:underline">{u.kode}</Link><span className="block text-xs text-slate-600">{u.nama}</span></td>
                      <td className="px-3 py-2 text-right tabular-nums">{pct(u.utilWaktu)}<span className="block text-xs text-slate-600">{u.hariTersewa} dari {u.hariTersedia} hari</span></td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatRupiah(u.pendapatan)}<span className="block text-xs text-slate-600">{pct(u.utilNilai)} harga beli setahun</span></td>
                      <td className="px-3 py-2 text-right tabular-nums" title={`Servis ${formatRupiah(u.biaya.servis)}, BBM ${formatRupiah(u.biaya.bbm)}, surat ${formatRupiah(u.biaya.surat)}, penyusutan ${formatRupiah(u.biaya.susut)}, bunga ${formatRupiah(u.biaya.bunga)}`}>
                        {formatRupiah(jumlahBiaya(u.biaya))}<span className="block text-xs text-slate-600">susut {formatRupiah(u.biaya.susut)}</span>
                      </td>
                      <td className={`px-3 py-2 text-right font-bold tabular-nums ${u.laba < 0 ? 'text-red-700' : 'text-slate-900'}`}>{formatRupiah(u.laba)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatRupiah(u.modalKembali)}<span className="block text-xs text-slate-600">{pct(u.modalKembaliPersen)} dari {formatRupiah(u.perolehan)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-slate-600">Laba memakai penyusutan. Modal kembali = pendapatan sejak dibeli dikurangi servis, BBM, surat, dan bunga; tanpa penyusutan.</p>
        </section>
      ) : (
        <div className="space-y-4">
          <section aria-label="Titipan belum kembali" className="space-y-2">
            <h2 className="text-sm font-black text-slate-900">Titipan kontrak selesai yang belum dikembalikan</h2>
            {data.titipan.length === 0 ? <Kosong>Tidak ada titipan yang tertinggal.</Kosong> : data.titipan.map((t) => (
              <Link key={t.id} href={`/sewa/${t.id}`} className={`${kartu} flex items-center justify-between gap-3 hover:border-emerald-500`}>
                <span className="text-sm"><span className="block font-bold text-slate-900">{t.nomor}</span><span className="text-slate-600">{t.pelanggan}</span></span>
                <span className="text-right text-sm tabular-nums">{t.deposit > 0 && <span className="block">Deposit {formatRupiah(t.deposit)}</span>}{t.dimuka > 0 && <span className="block">Uang muka {formatRupiah(t.dimuka)}</span>}</span>
              </Link>
            ))}
          </section>
          <section aria-label="Bukti potong belum diterima" className="space-y-2">
            <h2 className="text-sm font-black text-slate-900">Potongan PPh 23 tanpa bukti potong</h2>
            {data.bukti.length === 0 ? <Kosong>Semua bukti potong sudah dicatat.</Kosong> : data.bukti.map((b) => <BuktiPotong key={b.id} b={b} beri={beri} selesai={muat} />)}
          </section>
        </div>
      )}
    </>
  );
}

function BuktiPotong({ b, beri, selesai }: { b: Data['bukti'][number]; beri: (t: string, g?: boolean) => void; selesai: () => void }) {
  const [nomor, setNomor] = useState('');
  const { sibuk, jalankan } = useAksi('/api/sewa/laporan', beri);
  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await jalankan({ aksi: 'bukti-potong', id: b.id, nomor })) { beri('Bukti potong dicatat'); selesai(); }
  };
  return (
    <form onSubmit={simpan} className={`${kartu} flex flex-wrap items-end gap-3`}>
      <span className="min-w-0 flex-1 text-sm"><span className="block font-bold text-slate-900">{b.noFaktur}, {formatRupiah(b.pph23)}</span><span className="text-slate-600">{b.pelanggan}, dibayar {formatTanggal(b.tanggal)}</span></span>
      <label className="text-xs font-bold text-slate-700">Nomor bukti potong
        <input className={`${input} mt-1 w-48`} value={nomor} onChange={(e) => setNomor(e.target.value)} maxLength={100} required />
      </label>
      <button type="submit" className={tombolUtama} disabled={sibuk || !nomor.trim()}>{sibuk ? 'Menyimpan...' : 'Catat'}</button>
    </form>
  );
}

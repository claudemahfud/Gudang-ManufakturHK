'use client';

// Satu perintah kerja: masalah, suku cadang, jasa, dan penyelesaiannya. Nilai uang hanya dikirim server kepada pimpinan dan Finance.
import { useState } from 'react';
import Link from 'next/link';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { JENIS_WO } from '@/shared/lib/servis-hitung';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { Galat, kartu, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';
import { DeretFoto, useAksi } from '@/views/sewa/potongan';
import { CetakWo } from './CetakServis';
import { DialogWo, LencanaWo, type AksiWo, type Wo } from './DialogServis';

const Rinci = ({ nama, isi }: { nama: string; isi: React.ReactNode }) => (isi === null || isi === undefined || isi === '' ? null : <div className="flex justify-between gap-3 py-2 text-sm"><dt className="text-slate-600">{nama}</dt><dd className="text-right font-bold text-slate-900">{isi}</dd></div>);
const METODE: Record<string, string> = { tunai: 'tunai', transfer: 'bank', hutang: 'hutang' };

export default function HalamanWo({ id }: { id: string }) {
  const url = `/api/servis/${id}`;
  const { beri, tampil } = usePesan();
  const { data: w, galat, muat } = useMuat<Wo>(url);
  const { sibuk, jalankan } = useAksi(url, beri);
  const [aksi, setAksi] = useState<AksiWo | null>(null);
  const [cetak, setCetak] = useState(false);
  if (!w) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat perintah kerja..." />;
  const { hak, uang } = w;
  const buka = w.status === 'buka';
  const beres = (pesan: string) => { beri(pesan); setAksi(null); void muat(); };
  const hapus = async (nama: string, badan: object) => {
    if (confirm(`Batalkan ${nama}?`) && (await jalankan(badan))) beres(`${nama} dibatalkan`);
  };
  const tombol = (a: AksiWo, teks: string, gaya = tombolKedua) => <button type="button" onClick={() => setAksi(a)} className={gaya}>{teks}</button>;
  const baris = (kunci: string, teks: React.ReactNode, batal: boolean, boleh: boolean, klik: () => void) => (
    <li key={kunci} className="flex items-center justify-between gap-3 border-t border-slate-100 py-1 text-sm">
      <span className={batal ? 'text-slate-600 line-through' : 'text-slate-800'}>{teks}</span>
      {boleh && !batal && <button type="button" disabled={sibuk} onClick={klik} className="h-11 rounded-lg px-3 text-xs font-bold text-red-700 hover:bg-red-50">Batalkan</button>}
    </li>
  );
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {tampil}
      <Link href="/servis?tab=wo" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-800 underline">Semua perintah kerja</Link>
      <div className="flex flex-wrap items-start justify-between gap-2"><HeaderHalaman judul={w.nomor} sub={[w.unit.kode, w.unit.jenis, w.unit.merek, w.unit.tipe].filter(Boolean).join(' ')} /><LencanaWo status={w.status} /></div>
      <div className="flex flex-wrap items-center gap-2">
        {buka && hak.kerja && tombol('selesai', 'Selesaikan servis', tombolUtama)}
        {buka && hak.kerja && tombol('suku', 'Pakai suku cadang')}
        {w.status !== 'batal' && hak.uang && tombol('jasa', 'Jasa bengkel')}
        {w.status !== 'batal' && hak.uang && w.kontrak?.berjalan && !w.dariInspeksi && tombol('tagih', 'Tagih ke penyewa')}
        <button type="button" onClick={() => setCetak(true)} className={tombolKedua}>Cetak</button>
        {buka && hak.kerja && tombol('batal', 'Batalkan', 'h-11 rounded-xl px-3 text-sm font-bold text-red-700 hover:bg-red-50')}
      </div>

      <dl className={`${kartu} divide-y divide-slate-100`}>
        <Rinci nama="Alat" isi={<Link href={`/alat/${w.unit.kode}`} className="underline">{w.unit.kode}</Link>} />
        <Rinci nama="Pekerjaan" isi={JENIS_WO[w.jenis]} />
        <Rinci nama="Servis" isi={w.dikerjakan.map((d) => d.nama).join(', ')} />
        <Rinci nama="Keluhan" isi={w.keluhan} />
        <Rinci nama={w.status === 'batal' ? 'Alasan batal' : 'Yang dilakukan'} isi={w.tindakan} />
        <Rinci nama="Mekanik" isi={w.mekanik} />
        <Rinci nama="Mulai" isi={formatTanggal(w.mulai)} />
        <Rinci nama="Selesai" isi={w.selesai && formatTanggal(w.selesai)} />
        <Rinci nama="Hour meter" isi={w.hourMeter?.toLocaleString('id-ID')} />
        <Rinci nama="Kilometer" isi={w.kilometer?.toLocaleString('id-ID')} />
        <Rinci nama="Penyewa" isi={w.kontrak && (hak.uang ? <Link href={`/sewa/${w.kontrak.id}`} className="underline">{w.kontrak.pelanggan}, {w.kontrak.nomor}</Link> : w.kontrak.pelanggan)} />
        <Rinci nama="Biaya ditanggung" isi={w.kontrak && (w.penanggung === 'penyewa' ? 'Penyewa' : 'Kita')} />
        <Rinci nama="Dibuka oleh" isi={w.oleh} />
      </dl>
      {hak.uang && w.dariInspeksi && w.penanggung === 'penyewa' && <p className="text-sm text-slate-700">Ganti ruginya ditagih lewat hasil pemeriksaan di kontrak, jadi tidak ditagih lagi dari sini.</p>}
      <DeretFoto foto={w.foto} nama={w.nomor} />

      <section aria-label="Suku cadang dan jasa" className={kartu}>
        <h2 className="text-sm font-black text-slate-900">Suku cadang dan jasa</h2>
        {!w.suku.length && !w.jasa.length && <p className="mt-2 text-sm text-slate-600">Belum ada.</p>}
        <ul className="mt-2">
          {w.suku.map((s) => baris(s.id, `${s.nama} ${s.qty.toLocaleString('id-ID')} ${s.satuan}${s.nilai !== undefined ? `, ${formatRupiah(s.nilai)}` : ''}`, s.batal, buka && hak.kerja, () => void hapus(s.nama, { aksi: 'batal-suku', id: s.id })))}
          {w.jasa.map((j) => baris(j.id, `${[j.bengkel, j.uraian].filter(Boolean).join(', ')}${j.jumlah !== undefined ? `, ${formatRupiah(j.jumlah)} (${METODE[j.metode!]})` : ''}`, j.batal, hak.uang, () => void hapus(`jasa ${j.bengkel}`, { aksi: 'batal-jasa', id: j.id })))}
        </ul>
        {uang && (uang.total > 0 || uang.ditagih > 0) && (
          <dl className="border-t border-slate-200">
            <Rinci nama="Total biaya" isi={formatRupiah(uang.total)} />
            <Rinci nama="Ditagih ke penyewa" isi={uang.ditagih > 0 ? formatRupiah(uang.ditagih) : null} />
          </dl>
        )}
      </section>
      {aksi && <DialogWo aksi={aksi} w={w} tutup={() => setAksi(null)} selesai={beres} />}
      {cetak && <CetakWo w={w} tutup={() => setCetak(false)} />}
    </div>
  );
}

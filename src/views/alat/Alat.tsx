'use client';

// Alat (Mode Persewaan): Unit, Lokasi, Dokumen, Rencana Beli.
import { useState } from 'react';
import Link from 'next/link';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import LabelQr, { type IsiLabel } from '@/shared/components/LabelQr';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah, formatTanggal, formatTanggalWaktu } from '@/shared/lib/utils';
import { KEJADIAN } from '@/views/pindai/Pindai';
import { BarisTab, Galat, input, kartu, Kosong, Lencana, StatusUnit, tombolKedua, useMuat, useTab } from '@/views/sewa/bersama';
import BeliAlat, { type Jenis } from './BeliAlat';

interface Unit { kode: string; jenis: string; merek: string; tipe: string; jumlah: number; pola: string; status: string; lokasiKode: string | null; noSeri: string | null; perolehan?: number; akumulasi?: number }
interface Dokumen { id: string; kode: string; jenisAlat: string; jenis: string; nomor: string; berlakuSampai: string | null }
interface Lokasi {
  kode: string; jenis: string; merek: string; tipe: string; rak: string | null; diLuar: boolean; lamaTidakDipindai: boolean;
  terakhir: { kejadian: string; lokasiKode: string | null; proyek: string | null; pelanggan: string | null; tempat: string | null; lat: number | null; lng: number | null; akurasiM: number | null; oleh: string; pada: string } | null;
}
interface DataAlat { unit: Unit[]; dokumen: Dokumen[]; lokasi: Lokasi[]; jenis: Jenis[]; hak: { harga: boolean; pimpinan: boolean; setuju: boolean } }

/** Sisa hari surat, dengan warna dan tulisan. */
export function MasaBerlaku({ sampai }: { sampai: string | null }) {
  if (!sampai) return <Lencana warna="abu">Tanpa batas waktu</Lencana>;
  const kini = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  const hari = Math.round((Date.parse(sampai) - Date.parse(kini)) / 86_400_000);
  if (hari < 0) return <Lencana warna="merah">Habis {-hari} hari lalu</Lencana>;
  return <Lencana warna={hari <= 30 ? 'kuning' : 'hijau'}>{hari === 0 ? 'Habis hari ini' : `Sisa ${hari} hari`}</Lencana>;
}

export default function Alat() {
  const { data, galat, muat } = useMuat<DataAlat>('/api/alat');
  const tabs = [['unit', 'Unit'], ['lokasi', 'Lokasi'], ['dokumen', 'Dokumen'], ...(data?.hak.harga ? [['beli', 'Rencana Beli'] as const] : [])] as const;
  const [tab, pilihTab] = useTab<'unit' | 'lokasi' | 'dokumen' | 'beli'>(tabs);
  const [cari, setCari] = useState('');
  const [label, setLabel] = useState<IsiLabel[] | null>(null);

  if (!data) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat alat..." />;
  const cocok = (u: { kode: string; jenis: string; merek: string; tipe: string }) => `${u.kode} ${u.jenis} ${u.merek} ${u.tipe}`.toLowerCase().includes(cari.trim().toLowerCase());
  const unit = data.unit.filter(cocok);
  const aktif = unit.filter((u) => u.jumlah > 0);

  return (
    <div className="space-y-4">
      <HeaderHalaman judul="Alat" sub="Setiap alat punya satu kartu dan satu label QR." />
      <BarisTab daftar={tabs} tab={tab} pilih={pilihTab} nama="Bagian halaman Alat" />
      {(tab === 'unit' || tab === 'lokasi') && data.unit.length > 0 && (
        <div className="flex gap-2">
          <input type="search" aria-label="Cari alat" placeholder="Cari kode, jenis, atau merek" value={cari} onChange={(e) => setCari(e.target.value)} className={`${input} mt-0 flex-1`} />
          {tab === 'unit' && aktif.length > 0 && <button type="button" onClick={() => setLabel(aktif.map((u) => ({ kode: u.kode, teks: `${u.jenis} ${u.merek} ${u.tipe}`.trim() })))} className={tombolKedua}>Cetak label</button>}
        </div>
      )}

      {tab === 'unit' && (
        unit.length === 0 ? (
          <Kosong>{data.unit.length ? 'Tidak ada alat yang cocok.' : `Belum ada alat. ${data.hak.harga ? 'Catat pembelian di tab Rencana Beli; kartu dibuat saat alat diterima.' : 'Kartu alat dibuat pimpinan saat alat diterima.'}`}</Kosong>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {unit.map((u) => (
              <Link key={u.kode} href={`/alat/${u.kode}`} className={`${kartu} block hover:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-400`}>
                <span className="flex items-center justify-between gap-2"><span className="font-black text-slate-900">{u.kode}</span><StatusUnit status={u.status} /></span>
                <span className="mt-1 block text-sm text-slate-700">{u.jenis} {u.merek} {u.tipe}</span>
                <span className="mt-1 block text-xs text-slate-600">{u.pola === 'jumlah' ? `${u.jumlah.toLocaleString('id-ID')} buah` : u.noSeri ? `No. seri ${u.noSeri}` : 'No. seri belum diisi'}{u.lokasiKode && `, di ${u.lokasiKode}`}</span>
                {u.perolehan !== undefined && u.jumlah > 0 && <span className="mt-1 block text-xs font-semibold tabular-nums text-slate-700">Nilai buku {formatRupiah(u.perolehan - (u.akumulasi ?? 0))}</span>}
              </Link>
            ))}
          </div>
        )
      )}

      {tab === 'lokasi' && (
        <div className="space-y-2">
          <p className="text-sm text-slate-700">Letak terakhir menurut pindaian QR. Lokasi ini bukan pelacakan langsung.</p>
          {data.lokasi.filter(cocok).length === 0 && <Kosong>Belum ada alat untuk ditampilkan.</Kosong>}
          {data.lokasi.filter(cocok).map((l) => {
            const t = l.terakhir;
            return (
              <div key={l.kode} className={`${kartu} flex flex-wrap items-center justify-between gap-3`}>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">{l.kode} <span className="font-normal text-slate-600">{l.jenis} {l.merek}</span></p>
                  <p className="text-sm text-slate-700">{t ? `${KEJADIAN[t.kejadian] ?? t.kejadian}: ${t.lokasiKode ?? (t.proyek ? `${t.proyek} (${t.pelanggan})` : t.tempat ?? '-')}` : l.rak ?? 'Belum pernah dipindai'}</p>
                  {t && <p className="text-xs text-slate-600">{formatTanggalWaktu(t.pada)}, oleh {t.oleh}{t.akurasiM !== null && `, ketelitian ${Math.round(t.akurasiM)} m`}</p>}
                </div>
                <div className="flex items-center gap-2">
                  {l.lamaTidakDipindai ? <Lencana warna="kuning">Lama tidak dipindai</Lencana> : <Lencana warna={l.diLuar ? 'biru' : 'hijau'}>{l.diLuar ? 'Di luar' : 'Di gudang'}</Lencana>}
                  {t?.lat != null && t.lng != null && <a href={`https://www.google.com/maps?q=${t.lat},${t.lng}`} target="_blank" rel="noopener noreferrer" className={`${tombolKedua} inline-flex items-center`}>Buka peta</a>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'dokumen' && (
        <div className="space-y-2">
          {data.dokumen.length === 0 && <Kosong>Belum ada surat yang dicatat. Tambahkan dari kartu alat.</Kosong>}
          {data.dokumen.map((d) => (
            <Link key={d.id} href={`/alat/${d.kode}`} className={`${kartu} flex items-center justify-between gap-3`}>
              <span className="min-w-0 text-sm"><span className="block font-bold text-slate-900">{d.jenis}</span><span className="text-slate-600">{d.kode} {d.jenisAlat}{d.nomor && `, no. ${d.nomor}`}{d.berlakuSampai && `, sampai ${formatTanggal(d.berlakuSampai)}`}</span></span>
              <MasaBerlaku sampai={d.berlakuSampai} />
            </Link>
          ))}
        </div>
      )}

      {tab === 'beli' && <BeliAlat jenis={data.jenis} hak={data.hak} berubah={muat} />}
      {label && <LabelQr label={label} tutup={() => setLabel(null)} />}
    </div>
  );
}

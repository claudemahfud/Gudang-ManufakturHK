'use client';

// Sewa (Mode Persewaan): Kalender, Penawaran, Kontrak. Serah terima, timesheet, tagihan, dan uang titipan ada di halaman kontraknya.
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import type { HakSewa } from '@/shared/lib/sewa-isian';
import { geserHari, hariAntara } from '@/shared/lib/sewa-hitung';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { BarisTab, Galat, input, kartu, Kosong, tombolKedua, tombolUtama, useMuat, useTab } from './bersama';
import FormSewa from './FormSewa';
import { hariWib, StatusKontrak, type AlatKalender } from './potongan';

interface Baris { id: string; nomor: string; status: string; pelanggan: string; proyek: string | null; mulai: string; selesai: string; berlakuSampai: string | null; alat: string; terlambat: boolean; nilai?: number }
const TAB = [['kalender', 'Kalender'], ['penawaran', 'Penawaran'], ['kontrak', 'Kontrak']] as const;

export default function Sewa() {
  const router = useRouter();
  const [tab, pilih] = useTab<'kalender' | 'penawaran' | 'kontrak'>(TAB);
  const daftar = useMuat<{ daftar: Baris[]; hak: HakSewa }>(`/api/sewa/kontrak?jenis=${tab === 'penawaran' ? 'penawaran' : 'kontrak'}`);
  const [cari, setCari] = useState('');
  const [form, setForm] = useState(false);
  const tarif = daftar.data?.hak.tarif ?? false;
  const tabs = daftar.data && !tarif ? TAB.filter(([k]) => k !== 'penawaran') : TAB;
  const rows = (daftar.data?.daftar ?? []).filter((k) => `${k.nomor} ${k.pelanggan} ${k.proyek ?? ''} ${k.alat}`.toLowerCase().includes(cari.trim().toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <HeaderHalaman judul="Sewa" sub="Satu kontrak, satu halaman: dari penawaran sampai alat kembali." />
        {tarif && <button type="button" onClick={() => setForm(true)} className={tombolUtama}>Penawaran baru</button>}
      </div>
      <BarisTab daftar={tabs} tab={tab} pilih={pilih} nama="Bagian halaman Sewa" />
      {tab === 'kalender' ? <Kalender /> : (
        <div className="space-y-3">
          {daftar.galat && !daftar.data && <Galat teks={daftar.galat} ulang={daftar.muat} />}
          {!daftar.data && !daftar.galat && <MemuatProgres teks="Memuat..." />}
          {(daftar.data?.daftar.length ?? 0) > 0 && <input type="search" aria-label="Cari kontrak" placeholder="Cari nomor, pelanggan, atau alat" value={cari} onChange={(e) => setCari(e.target.value)} className={input} />}
          {daftar.data && rows.length === 0 && <Kosong>{daftar.data.daftar.length ? 'Tidak ada yang cocok.' : tab === 'penawaran' ? 'Belum ada penawaran. Tekan Penawaran baru untuk memulai.' : 'Belum ada kontrak. Kontrak lahir saat penawaran disetujui.'}</Kosong>}
          <ul className="space-y-2">
            {rows.map((k) => (
              <li key={k.id}>
                <Link href={`/sewa/${k.id}`} className={`${kartu} block hover:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-400`}>
                  <span className="flex flex-wrap items-center justify-between gap-2"><span className="font-black text-slate-900">{k.pelanggan}</span><StatusKontrak status={k.status} terlambat={k.terlambat} /></span>
                  <span className="mt-1 block text-sm text-slate-700">{k.alat || 'Tanpa alat'}{k.proyek && `, ${k.proyek}`}</span>
                  <span className="mt-1 block text-xs text-slate-600">{k.nomor}, {formatTanggal(k.mulai)} sampai {formatTanggal(k.selesai)}{k.nilai !== undefined && `, perkiraan ${formatRupiah(k.nilai)}`}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {form && <FormSewa tutup={() => setForm(false)} selesai={(id) => router.push(`/sewa/${id}`)} />}
    </div>
  );
}

const HARI = 14;
const WARNA: Record<string, string> = { dipesan: 'bg-amber-200 text-amber-950', keluar: 'bg-sky-200 text-sky-950', kembali: 'bg-slate-200 text-slate-800' };
const tulisHari = (t: string) => new Date(`${t}T00:00:00Z`).toLocaleDateString('id-ID', { weekday: 'narrow', timeZone: 'UTC' });

/** Pemakaian tiap alat selama dua minggu. Batangnya membuka kontrak. */
function Kalender() {
  const [dari, setDari] = useState(hariWib());
  const [cari, setCari] = useState('');
  const [kosong, setKosong] = useState(false);
  const sampai = geserHari(dari, HARI - 1);
  const { data, galat, muat } = useMuat<AlatKalender[]>(`/api/sewa/kalender?dari=${dari}&sampai=${sampai}`);
  const hari = Array.from({ length: HARI }, (_, i) => geserHari(dari, i));
  const unit = (data ?? []).filter((u) => `${u.kode} ${u.jenis} ${u.merek}`.toLowerCase().includes(cari.trim().toLowerCase()) && (!kosong || !u.pakai.some((p) => p.status !== 'kembali')));
  const kolom = { gridTemplateColumns: `repeat(${HARI}, minmax(0, 1fr))` };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <button type="button" onClick={() => setDari(geserHari(dari, -HARI))} aria-label="Dua minggu sebelumnya" className={tombolKedua}>Mundur</button>
        <input type="date" aria-label="Mulai tanggal" required value={dari} onChange={(e) => e.target.value && setDari(e.target.value)} className={`${input} w-auto flex-1 sm:flex-none`} />
        <button type="button" onClick={() => setDari(geserHari(dari, HARI))} aria-label="Dua minggu berikutnya" className={tombolKedua}>Maju</button>
        <input type="search" aria-label="Cari alat" placeholder="Cari alat" value={cari} onChange={(e) => setCari(e.target.value)} className={`${input} sm:w-56`} />
        <button type="button" aria-pressed={kosong} onClick={() => setKosong(!kosong)} className={`${tombolKedua} ${kosong ? 'border-emerald-700 bg-emerald-50 text-emerald-900' : ''}`}>Yang kosong saja</button>
      </div>
      <p className="flex flex-wrap gap-3 text-xs font-semibold text-slate-700">
        {[['dipesan', 'Dipesan'], ['keluar', 'Di penyewa'], ['kembali', 'Sudah kembali']].map(([k, t]) => <span key={k} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`h-3 w-3 rounded ${WARNA[k]}`} />{t}</span>)}
      </p>
      {galat && !data && <Galat teks={galat} ulang={muat} />}
      {!data && !galat && <MemuatProgres teks="Memuat kalender..." />}
      {data?.length === 0 && <Kosong>Belum ada alat. Alat tampil di sini setelah diterima di halaman Alat.</Kosong>}
      {data && data.length > 0 && unit.length === 0 && <Kosong>Tidak ada alat yang cocok.</Kosong>}
      {unit.length > 0 && (
        <div className={`${kartu} divide-y divide-slate-100 p-0`}>
          <div className="sticky top-0 z-10 hidden rounded-t-2xl bg-slate-50 px-4 py-2 sm:flex" aria-hidden="true">
            <span className="w-48 shrink-0" />
            <div className="grid flex-1 text-center text-[11px] font-bold text-slate-600" style={kolom}>{hari.map((t) => <span key={t}>{tulisHari(t)}<br />{Number(t.slice(8))}</span>)}</div>
          </div>
          {unit.map((u) => (
            <div key={u.id} className="px-4 py-3 sm:flex sm:items-center">
              <div className="mb-2 sm:mb-0 sm:w-48 sm:shrink-0 sm:pr-3">
                <p className="text-sm font-black text-slate-900">{u.kode} <span className="font-normal text-slate-600">{u.merek}</span></p>
                <p className="text-xs text-slate-600">{u.jenis}{u.pola === 'jumlah' && `, ${u.jumlah.toLocaleString('id-ID')} buah`}{u.status === 'servis' && ', sedang servis'}{u.status === 'inspeksi' && ', belum diperiksa'}{u.status === 'disiapkan' && ', disiapkan'}</p>
              </div>
              <div className="grid flex-1 gap-y-1 rounded-lg bg-slate-50" style={kolom}>
                <div className="col-span-full grid text-center text-[10px] text-slate-600 sm:hidden" style={kolom} aria-hidden="true">{hari.map((t) => <span key={t}>{Number(t.slice(8))}</span>)}</div>
                {u.pakai.length === 0 && <span className="col-span-full flex h-11 items-center px-2 text-xs text-slate-600">Kosong</span>}
                {u.pakai.map((p, i) => {
                  const a = p.mulai < dari ? 1 : hariAntara(dari, p.mulai), b = p.selesai > sampai ? HARI : hariAntara(dari, p.selesai);
                  return (
                    <Link key={i} href={`/sewa/${p.kontrakId}`} style={{ gridColumn: `${a} / ${b + 1}` }} title={`${p.pelanggan}, ${formatTanggal(p.mulai)} sampai ${formatTanggal(p.selesai)}`}
                      aria-label={`${u.kode}: ${p.pelanggan}, ${formatTanggal(p.mulai)} sampai ${formatTanggal(p.selesai)}${p.terlambat ? ', terlambat kembali' : ''}`}
                      className={`flex h-11 min-w-0 items-center overflow-hidden rounded-lg px-2 text-xs font-bold focus-visible:ring-2 focus-visible:ring-emerald-500 ${p.terlambat ? 'bg-red-200 text-red-950' : WARNA[p.status]}`}>
                      <span className="truncate">{u.pola === 'jumlah' && `${p.jumlah} `}{p.pelanggan}{p.terlambat && ', terlambat'}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

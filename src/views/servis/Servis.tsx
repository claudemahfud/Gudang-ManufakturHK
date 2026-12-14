'use client';

// Servis: alat yang jatuh tempo dan perintah kerjanya.
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import type { KeadaanAlat } from '@/shared/lib/servis';
import { JENIS_WO } from '@/shared/lib/servis-hitung';
import type { daftarServis } from '@/shared/lib/servis-lihat';
import { formatTanggal } from '@/shared/lib/utils';
import { BarisTab, Galat, kartu, Kosong, tombolKedua, tombolUtama, useMuat, useTab } from '@/views/sewa/bersama';
import type { Kiriman } from '@/views/sewa/potongan';
import { DialogBukaWo, LencanaServis, LencanaWo } from './DialogServis';

type Data = Kiriman<Awaited<ReturnType<typeof daftarServis>>> & { hak: { kerja: boolean } };
const TAB = [['tempo', 'Jatuh Tempo'], ['wo', 'Perintah Kerja']] as const;
const URUT = ['lewat', 'segera', 'tanpa-meter', 'aman'];
const perluDilihat = (u: KeadaanAlat) => u.keadaan === 'lewat' || u.keadaan === 'segera' || u.meterLama || (u.keadaan === 'tanpa-meter' && u.pola === 'unit');

export default function Servis() {
  const router = useRouter();
  const { data, galat, muat } = useMuat<Data>('/api/servis');
  const [tab, pilih] = useTab(TAB);
  const [buka, setBuka] = useState<{ awal?: string } | null>(null);
  if (!data) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat servis..." />;
  const perlu = data.unit.filter(perluDilihat).sort((a, b) => URUT.indexOf(a.keadaan) - URUT.indexOf(b.keadaan));
  const aman = data.unit.length - perlu.length;
  return (
    <div className="space-y-4">
      <HeaderHalaman judul="Servis" sub="Jadwal servis alat dan pekerjaan mekanik." />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <BarisTab daftar={TAB} tab={tab} pilih={pilih} nama="Bagian servis" />
        {data.hak.kerja && data.unit.some((u) => !u.woId) && <button type="button" onClick={() => setBuka({})} className={tombolUtama}>Buka perintah kerja</button>}
      </div>

      {tab === 'tempo' && (
        <>
          {perlu.length === 0 && <Kosong>{data.unit.length ? 'Semua alat aman, belum ada yang jatuh tempo.' : 'Belum ada alat.'}</Kosong>}
          <ul className="grid gap-3 lg:grid-cols-2">
            {perlu.map((u) => (
              <li key={u.id} className={`${kartu} space-y-2 text-sm ${u.keadaan === 'lewat' ? 'border-red-300' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link href={`/alat/${u.kode}`} className="font-black text-slate-900 underline">{[u.kode, u.jenis, u.merek].filter(Boolean).join(' ')}</Link>
                  <LencanaServis keadaan={u.keadaan} />
                </div>
                <ul className="text-slate-700">{u.jadwal.filter((j) => j.status !== 'aman').map((j) => <li key={j.id}>{j.nama}: <span className="font-bold">{j.teks}</span></li>)}</ul>
                {u.pelanggan && <p className="text-slate-600">Sedang di {[u.pelanggan, u.tempat].filter(Boolean).join(', ')}</p>}
                {u.meterLama && <p className="font-semibold text-amber-900">{u.meterPada ? `Meter terakhir diisi ${formatTanggal(u.meterPada)}.` : 'Meter belum pernah diisi.'} Minta angkanya ke penyewa.</p>}
                <div className="flex flex-wrap gap-2">
                  {u.woId ? <Link href={`/servis/${u.woId}`} className={`${tombolKedua} inline-flex items-center`}>Sedang dikerjakan, {u.woNomor}</Link> : data.hak.kerja && (u.keadaan === 'lewat' || u.keadaan === 'segera') && <button type="button" onClick={() => setBuka({ awal: u.id })} className={tombolKedua}>Kerjakan</button>}
                  {data.hak.kerja && (u.meterLama || u.keadaan === 'tanpa-meter') && <Link href={`/alat/${u.kode}`} className={`${tombolKedua} inline-flex items-center`}>Isi meter</Link>}
                </div>
              </li>
            ))}
          </ul>
          {perlu.length > 0 && aman > 0 && <p className="text-sm text-slate-600">{aman.toLocaleString('id-ID')} alat lain belum jatuh tempo.</p>}
        </>
      )}

      {tab === 'wo' && (
        <>
          {data.wo.length === 0 && <Kosong>Belum ada perintah kerja.</Kosong>}
          <ul className="space-y-2">
            {data.wo.map((w) => (
              <li key={w.id}>
                <Link href={`/servis/${w.id}`} className={`${kartu} flex min-h-14 items-center justify-between gap-3 text-sm hover:border-emerald-500`}>
                  <span className="min-w-0"><span className="block font-bold text-slate-900">{w.kode} {w.jenisAlat}</span><span className="text-slate-600">{w.nomor}, {JENIS_WO[w.jenis]}, {formatTanggal(w.selesai ?? w.mulai)}{(w.tindakan || w.keluhan) && `. ${w.tindakan || w.keluhan}`}</span></span>
                  <LencanaWo status={w.status} />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {buka && <DialogBukaWo unit={data.unit} awal={buka.awal} tutup={() => setBuka(null)} selesai={(id) => router.push(`/servis/${id}`)} />}
    </div>
  );
}

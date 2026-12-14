'use client';

// Operator alat, dibuka dari Kontak: lisensi, penugasan, dan jam kerja bulan ini. Bukan penggajian.
import { useState } from 'react';
import Link from 'next/link';
import Bingkai from '@/shared/components/ui/Bingkai';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import type { daftarOperator } from '@/shared/lib/sewa-lihat';
import { formatTanggal } from '@/shared/lib/utils';
import { MasaBerlaku } from '@/views/alat/Alat';
import { Formulir, Galat, Isian, kartu, Kosong, Lencana, tombolKedua, tombolUtama, useMuat, usePesan } from './bersama';
import { Centang, useAksi, type Kiriman } from './potongan';

type Data = { operator: Kiriman<Awaited<ReturnType<typeof daftarOperator>>>; bolehUbah: boolean };
const KOSONG = { id: '', nama: '', telepon: '', lisensi: '', lisensiSampai: '', aktif: true };

export default function Operator({ tutup }: { tutup: () => void }) {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<Data>('/api/sewa/operator');
  const { sibuk, jalankan } = useAksi('/api/sewa/operator', beri);
  const [f, setF] = useState<typeof KOSONG | null>(null);
  if (f) {
    return (
      <Formulir judul={f.id ? 'Ubah operator' : 'Tambah operator'} tombol="Simpan" sibuk={sibuk} tutup={() => setF(null)} simpan={() => void jalankan(f).then((h) => { if (h) { beri(`${f.nama} tersimpan`); setF(null); void muat(); } })}>
        {tampil}
        <Isian nama="Nama" wajib nilai={f.nama} ubah={(v) => setF({ ...f, nama: v })} />
        <Isian nama="Telepon (boleh kosong)" nilai={f.telepon} ubah={(v) => setF({ ...f, telepon: v })} />
        <Isian nama="Nomor lisensi (boleh kosong)" nilai={f.lisensi} ubah={(v) => setF({ ...f, lisensi: v })} petunjuk="Contoh: SIO excavator" />
        <Isian nama="Lisensi berlaku sampai" jenis="date" nilai={f.lisensiSampai} ubah={(v) => setF({ ...f, lisensiSampai: v })} />
        {f.id && <Centang nama="Masih bekerja" hidup={f.aktif} ubah={(v) => setF({ ...f, aktif: v })} />}
      </Formulir>
    );
  }
  return (
    <Bingkai judul="Operator Alat" sub="Penugasan dan jam kerja bulan ini" onClose={tutup}>
      <div className="flex-1 space-y-3 overflow-y-auto p-5 sm:px-6">
        {tampil}
        {data?.bolehUbah && <button type="button" onClick={() => setF(KOSONG)} className={tombolUtama}>Tambah operator</button>}
        {galat && !data && <Galat teks={galat} ulang={muat} />}
        {!data && !galat && <MemuatProgres teks="Memuat operator..." />}
        {data?.operator.length === 0 && <Kosong>Belum ada operator.</Kosong>}
        {data?.operator.map((o) => (
          <article key={o.id} className={`${kartu} space-y-1 text-sm text-slate-700`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-black text-slate-900">{o.nama}</p>{o.aktif ? <MasaBerlaku sampai={o.lisensiSampai} /> : <Lencana warna="abu">Tidak bekerja</Lencana>}</div>
            <p>{o.lisensi || 'Lisensi belum dicatat'}{o.lisensiSampai && `, sampai ${formatTanggal(o.lisensiSampai)}`}</p>
            <p>Jam kerja bulan ini {o.jamBulanIni.toLocaleString('id-ID', { maximumFractionDigits: 2 })}</p>
            {o.tugas.map((t, i) => <p key={i}><Link href={`/sewa/${t.kontrakId}`} className="inline-flex min-h-11 items-center font-bold text-emerald-800 underline">{t.kode}, {t.pelanggan}</Link> {formatTanggal(t.mulai)} sampai {formatTanggal(t.selesai)}</p>)}
            {data.bolehUbah && <button type="button" onClick={() => setF({ id: o.id, nama: o.nama, telepon: o.telepon, lisensi: o.lisensi, lisensiSampai: o.lisensiSampai ?? '', aktif: o.aktif })} className={tombolKedua}>Ubah</button>}
          </article>
        ))}
      </div>
    </Bingkai>
  );
}

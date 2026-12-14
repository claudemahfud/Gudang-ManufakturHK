'use client';

// Satu kontrak, satu halaman. Satu tombol besar menunjukkan langkah berikutnya; sisanya di "Lainnya".
import { useState } from 'react';
import Link from 'next/link';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { GOLONGAN, SATUAN_TARIF, SEBAB_HENTI, type Langkah } from '@/shared/lib/sewa-hitung';
import { formatRupiah, formatTanggal, formatTanggalWaktu } from '@/shared/lib/utils';
import { Galat, kartu, Lencana, tombolKedua, tombolUtama, useMuat, usePesan } from './bersama';
import { DialogRancangan, DialogRingkas, DialogTerbit, DialogTitipan, IsiTagihan, namaUnit, type AksiRingkas, type AksiUang } from './DialogKontrak';
import { DialogInspeksi, DialogSerah, DialogTimesheet } from './DialogSerah';
import Dokumen, { type PilihDokumen } from './Dokumen';
import FormSewa from './FormSewa';
import { DeretFoto, StatusKontrak, type Kontrak } from './potongan';

type Buka = { d: AksiRingkas; rujukan?: string } | { d: AksiUang | 'keluar' | 'masuk' | 'inspeksi' | 'timesheet' | 'rancangan' | 'terbit' | 'ubah' };
const LANGKAH: Record<Exclude<Langkah, 'tidak-ada'>, { tombol: string; hak: 'tarif' | 'lapangan' | 'uang'; siapa: string; d: Buka['d'] }> = {
  setujui: { tombol: 'Setujui penawaran', hak: 'tarif', siapa: 'Salesman atau pimpinan', d: 'setujui' },
  'terima-titipan': { tombol: 'Terima uang titipan', hak: 'uang', siapa: 'Finance', d: 'terima-titipan' },
  keluar: { tombol: 'Serah terima keluar', hak: 'lapangan', siapa: 'gudang', d: 'keluar' },
  timesheet: { tombol: 'Isi timesheet hari ini', hak: 'lapangan', siapa: 'gudang', d: 'timesheet' },
  masuk: { tombol: 'Serah terima kembali', hak: 'lapangan', siapa: 'gudang', d: 'masuk' },
  inspeksi: { tombol: 'Periksa alat kembali', hak: 'lapangan', siapa: 'gudang', d: 'inspeksi' },
  tagihan: { tombol: 'Terbitkan tagihan', hak: 'uang', siapa: 'Finance', d: 'terbit' },
  'pakai-titipan': { tombol: 'Pakai titipan untuk tagihan', hak: 'uang', siapa: 'Finance', d: 'pakai-titipan' },
  'kembalikan-titipan': { tombol: 'Kembalikan uang titipan', hak: 'uang', siapa: 'Finance', d: 'kembalikan-titipan' },
};
const NAMA_ARAH = { masuk: 'Diterima', pakai: 'Dipakai', kembali: 'Dikembalikan' } as const;

const TAHAP = ['Dipesan', 'Keluar', 'Dipakai', 'Kembali', 'Selesai'] as const;
function tahapKe(k: Kontrak): number {
  if (k.status === 'selesai') return 4;
  if (k.status === 'dipesan') return 0;
  if (k.unit.some((u) => u.status === 'keluar')) return k.timesheet.length || k.unit.every((u) => u.status !== 'dipesan') ? 2 : 1;
  return k.unit.some((u) => u.status === 'kembali') ? 3 : 1;
}

const Bagian = ({ judul, tombol, children }: { judul: string; tombol?: React.ReactNode; children: React.ReactNode }) => (
  <section aria-label={judul} className={`${kartu} space-y-2`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-black text-slate-900">{judul}</h2>{tombol}</div>
    {children}
  </section>
);
const Rinci = ({ nama, isi }: { nama: string; isi: React.ReactNode }) => (isi === null || isi === undefined || isi === '' ? null : <div className="flex justify-between gap-3 py-2 text-sm"><dt className="text-slate-600">{nama}</dt><dd className="text-right font-bold text-slate-900">{isi}</dd></div>);
const kecil = 'h-11 rounded-lg px-3 text-xs font-bold';

export default function HalamanKontrak({ id }: { id: string }) {
  const { beri, tampil } = usePesan();
  const { data: k, galat, muat } = useMuat<Kontrak>(`/api/sewa/kontrak/${id}`);
  const [buka, setBuka] = useState<Buka | null>(null);
  const [dokumen, setDokumen] = useState<PilihDokumen | null>(null);
  if (!k) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat kontrak..." />;

  const { hak, uang } = k;
  const l = k.langkah === 'tidak-ada' ? null : LANGKAH[k.langkah];
  const bolehLangkah = l ? hak[l.hak] : false;
  const aktif = k.status === 'dipesan' || k.status === 'berjalan';
  const adaKeluar = k.unit.some((u) => u.status === 'keluar');
  const tutup = () => setBuka(null);
  const selesai = (pesan: string) => { beri(pesan); tutup(); void muat(); };
  const cetak = (p: PilihDokumen, teks: string) => <button type="button" onClick={() => setDokumen(p)} className={`${kecil} text-emerald-800 hover:bg-emerald-50`}>{teks}</button>;

  const lainnya = ([
    [k.status === 'penawaran' && hak.tarif, 'Ubah penawaran', 'ubah'],
    [aktif && hak.lapangan && k.unit.some((u) => u.status === 'dipesan'), 'Serah terima keluar', 'keluar'],
    [hak.lapangan && k.status === 'berjalan' && k.unit.some((u) => u.keluarPada), 'Isi timesheet', 'timesheet'],
    [hak.lapangan && adaKeluar, 'Serah terima kembali', 'masuk'],
    [aktif && hak.tarif && k.unit.some((u) => u.status === 'dipesan' || u.status === 'keluar'), 'Perpanjang', 'perpanjang'],
    [k.status === 'berjalan', 'Penyewa lapor selesai', 'lapor-selesai'],
    [aktif && hak.ganti && k.unit.some((u) => u.tunggal && !u.hentiPada && (u.status === 'dipesan' || u.status === 'keluar')), 'Ganti alat', 'ganti'],
    [aktif && hak.operator && k.unit.some((u) => u.denganOperator && !u.hentiPada && (u.status === 'dipesan' || u.status === 'keluar')), 'Tugaskan operator', 'operator'],
    [aktif && hak.pimpinan, 'Pindah lokasi', 'pindah'],
    [aktif && hak.tarif && k.unit.some((u) => u.status === 'dipesan') && k.unit.filter((u) => u.status !== 'batal').length > 1, 'Batalkan satu alat', 'batal-alat'],
    [k.status === 'berjalan' && hak.uang, uang?.rancangan ? 'Ubah rancangan tagihan' : 'Buat tagihan', 'rancangan'],
    [aktif && hak.uang, 'Terima uang titipan atau di muka', 'terima-titipan'],
    [(k.status === 'penawaran' || k.status === 'dipesan') && hak.tarif, k.status === 'penawaran' ? 'Penawaran ditolak' : 'Batalkan kontrak', 'batal'],
  ] as [boolean, string, Buka['d']][]).filter(([boleh, , d]) => boleh && !(bolehLangkah && l?.d === d));

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {tampil}
      <Link href={k.noKontrak ? '/sewa?tab=kontrak' : hak.tarif ? '/sewa?tab=penawaran' : '/sewa'} className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-800 underline">Semua {k.noKontrak ? 'kontrak' : 'penawaran'}</Link>
      <div className="flex flex-wrap items-start justify-between gap-2"><HeaderHalaman judul={k.nomor} sub={`${k.pelanggan}, ${formatTanggal(k.mulai)} sampai ${formatTanggal(k.selesai)}`} /><StatusKontrak status={k.status} terlambat={k.terlambat} /></div>

      {k.noKontrak && k.status !== 'batal' && (
        <ol aria-label="Kemajuan kontrak" className="grid grid-cols-5 gap-1 text-center text-[11px] font-bold sm:text-xs">
          {TAHAP.map((t, i) => { const ke = tahapKe(k); return <li key={t} aria-current={i === ke ? 'step' : undefined} className={`rounded-lg py-2 ${i === ke ? 'bg-emerald-700 text-white' : i < ke ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-600'}`}>{t}</li>; })}
        </ol>
      )}

      <div className="relative flex flex-wrap items-center gap-2">
        {l && (bolehLangkah ? <button type="button" onClick={() => setBuka({ d: l.d } as Buka)} className={tombolUtama}>{l.tombol}</button> : <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">Menunggu {l.siapa}: {l.tombol.toLowerCase()}</p>)}
        {lainnya.length > 0 && (
          <details>
            <summary className={`${tombolKedua} flex cursor-pointer list-none items-center`}>Lainnya</summary>
            <ul className="absolute left-0 z-20 mt-1 w-72 max-w-[85vw] rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
              {lainnya.map(([, teks, d]) => <li key={d}><button type="button" onClick={(e) => { e.currentTarget.closest('details')?.removeAttribute('open'); setBuka({ d } as Buka); }} className={`h-11 w-full rounded-lg px-3 text-left text-sm font-bold hover:bg-slate-50 ${d === 'batal' ? 'text-red-700' : 'text-slate-800'}`}>{teks}</button></li>)}
            </ul>
          </details>
        )}
        {uang && <button type="button" onClick={() => setDokumen({ jenis: k.noKontrak ? 'kontrak' : 'penawaran' })} className={tombolKedua}>Cetak {k.noKontrak ? 'perjanjian' : 'penawaran'}</button>}
      </div>
      {!k.titipanCukup && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">Uang titipan belum diterima penuh. Alat baru boleh keluar setelah titipan diterima{hak.pimpinan ? ', atau dengan alasan izin Anda' : ''}.</p>}
      {k.alasan && <p className="text-sm text-slate-700">Alasan: {k.alasan}</p>}

      <Bagian judul="Alat">
        <ul className="divide-y divide-slate-100">
          {k.unit.map((u) => (
            <li key={u.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-black text-slate-900">{namaUnit(u)}{u.jumlah > 1 && `, ${u.jumlah.toLocaleString('id-ID')} buah`}</span>
                {u.terlambat ? <Lencana warna="merah">Terlambat</Lencana> : u.hentiPada ? <Lencana warna="abu">Diganti, menunggu kembali</Lencana> : u.belumInspeksi ? <Lencana warna="kuning">Belum diperiksa</Lencana> : <Lencana warna={u.status === 'keluar' ? 'biru' : u.status === 'kembali' ? 'hijau' : u.status === 'batal' ? 'abu' : 'kuning'}>{{ tawar: 'Ditawarkan', dipesan: 'Dipesan', keluar: 'Disewa', kembali: 'Kembali', batal: 'Batal' }[u.status as string] ?? u.status}</Lencana>}
              </div>
              <p className="text-slate-600">
                {formatTanggal(u.mulai)} sampai {formatTanggal(u.selesai)}
                {u.tarif !== undefined && `, ${formatRupiah(u.tarif)} ${SATUAN_TARIF[u.satuan]}`}{u.minimum > 0 && `, minimum ${u.minimum.toLocaleString('id-ID')} ${u.satuan}`}
                {u.denganOperator && `, operator ${u.operator ?? 'belum ditentukan'}`}{u.jumlah > 1 && u.status === 'keluar' && `, masih di penyewa ${u.sisa.toLocaleString('id-ID')}`}
              </p>
              {u.servis && <p className={u.servis.keadaan === 'lewat' ? 'font-semibold text-red-800' : u.servis.keadaan === 'segera' ? 'font-semibold text-amber-900' : 'text-slate-600'}>Servis: {u.servis.keadaan === 'aman' ? 'aman' : u.servis.teks}</p>}
              {u.perlengkapan.length > 0 && <p className="text-slate-600">Perlengkapan: {u.perlengkapan.map((p) => `${p.nama} ${p.jumlah}`).join(', ')}</p>}
            </li>
          ))}
        </ul>
        <dl className="divide-y divide-slate-100 border-t border-slate-100">
          <Rinci nama="Lokasi" isi={[k.proyek, k.alamat].filter(Boolean).join(', ')} />
          <Rinci nama="Telepon penyewa" isi={k.telepon && <a href={`tel:${k.telepon}`} className="underline">{k.telepon}</a>} />
          <Rinci nama="Berlaku sampai" isi={k.status === 'penawaran' && k.berlakuSampai ? formatTanggal(k.berlakuSampai) : null} />
          <Rinci nama="Penyewa lapor selesai" isi={k.laporSelesai && formatTanggal(k.laporSelesai)} />
          <Rinci nama="Catatan" isi={k.catatan} />
        </dl>
      </Bagian>

      {uang && (
        <Bagian judul="Uang" tombol={uang.pesanan && <Link href="/barang-keluar?tab=pesanan" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-800 underline">Material: {uang.pesanan.noPesanan}</Link>}>
          <dl className="divide-y divide-slate-100">
            <Rinci nama="Perkiraan nilai sewa" isi={formatRupiah(uang.perkiraan)} />
            <Rinci nama="Uang titipan" isi={uang.deposit || uang.saldo.deposit ? `${formatRupiah(uang.saldo.deposit)} dari ${formatRupiah(uang.deposit)}` : 'Tidak diminta'} />
            <Rinci nama="Sewa dibayar di muka" isi={uang.saldo.dimuka > 0 ? formatRupiah(uang.saldo.dimuka) : null} />
          </dl>
          {uang.rancangan && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
              <p className="text-sm font-bold text-amber-950">{uang.rancangan.akhir ? 'Tagihan akhir' : 'Tagihan'} sampai {formatTanggal(uang.rancangan.sampai)}, belum diterbitkan</p>
              {uang.rancangan.baris.length ? <IsiTagihan t={uang.rancangan} /> : <p className="mt-1 text-sm text-slate-700">Belum ada yang bisa ditagih sampai tanggal itu.</p>}
              {hak.uang && <div className="mt-2 flex flex-wrap gap-2">{k.langkah !== 'tagihan' && <button type="button" onClick={() => setBuka({ d: 'terbit' })} className={tombolUtama}>Terbitkan</button>}<button type="button" onClick={() => setBuka({ d: 'rancangan' })} className={tombolKedua}>Ubah</button></div>}
            </div>
          )}
          {uang.tagihan.map((t, i) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-sm">
              <p><span className="block font-bold text-slate-900">{t.noFaktur}, {formatRupiah(t.total)}</span><span className="text-slate-600">Sampai {formatTanggal(t.sampai)}, jatuh tempo {formatTanggal(t.jatuhTempo)}</span></p>
              <div className="flex flex-wrap items-center">{t.sisa > 0 ? <Lencana warna="kuning">Sisa {formatRupiah(t.sisa)}</Lencana> : <Lencana warna="hijau">Lunas</Lencana>}{cetak({ jenis: 'tagihan', id: t.noFaktur }, 'Cetak')}
                {hak.uang && t.sisa > 0 && <Link href="/piutang" className={`${kecil} inline-flex items-center text-emerald-800 hover:bg-emerald-50`}>Terima bayar</Link>}
                {hak.uang && i === uang.tagihan.length - 1 && t.sisa === t.total && <button type="button" onClick={() => setBuka({ d: 'batal-tagihan', rujukan: t.noFaktur })} className={`${kecil} text-red-700 hover:bg-red-50`}>Batalkan</button>}
              </div>
            </div>
          ))}
          {uang.titipan.length > 0 && (
            <details className="border-t border-slate-100"><summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-slate-800">Riwayat uang titipan dan di muka</summary>
              <ul className="space-y-1">{uang.titipan.map((t) => (
                <li key={t.id} className={`flex flex-wrap items-center justify-between gap-2 text-sm ${t.batalPada ? 'text-slate-600 line-through' : 'text-slate-800'}`}>
                  <span>{t.nomor}, {formatTanggal(t.tanggal)}: {NAMA_ARAH[t.arah]} {formatRupiah(t.jumlah)} ({t.jenis === 'deposit' ? 'titipan' : 'di muka'}){t.noFaktur && ` untuk ${t.noFaktur}`}</span>
                  <span className="flex">{t.arah !== 'pakai' && cetak({ jenis: 'uang', id: t.id }, 'Cetak')}{hak.uang && !t.batalPada && t.arah !== 'pakai' && <button type="button" onClick={() => setBuka({ d: 'batal-titipan', rujukan: t.id })} className={`${kecil} text-red-700 hover:bg-red-50`}>Batalkan</button>}</span>
                </li>
              ))}</ul>
            </details>
          )}
        </Bagian>
      )}

      {k.serah.length > 0 && (
        <Bagian judul="Serah terima">
          {k.serah.map((s) => (
            <details key={s.id} className="border-t border-slate-100 first:border-0">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-slate-800">{s.arah === 'keluar' ? 'Keluar' : 'Kembali'} {formatTanggal(s.tanggal)}: {s.unit.map((u) => `${u.kode}${u.jumlah > 1 ? ` (${u.jumlah})` : ''}`).join(', ')}</summary>
              <div className="space-y-2 pb-3 text-sm text-slate-700">
                <p>{s.nomor}, petugas {s.petugas}, wakil penyewa {s.penerima}.{s.catatan && ` ${s.catatan}`}</p>
                {s.unit.map((u) => (
                  <div key={u.id} className="space-y-1">
                    <p className="font-bold text-slate-900">{u.kode}{u.hourMeter !== null && `, HM ${u.hourMeter.toLocaleString('id-ID')}`}{u.bbm !== null && `, BBM ${u.bbm}%`}</p>
                    <DeretFoto foto={u.foto} nama={u.kode} />
                    {u.temuan.map((t) => <p key={t.id}>{GOLONGAN[t.golongan]}: {t.uraian}{t.biaya ? `, ${formatRupiah(t.biaya)}` : ''}</p>)}
                    {u.noBar && cetak({ jenis: 'rusak', id: u.id }, `Cetak ${u.noBar}`)}
                  </div>
                ))}
                {cetak({ jenis: 'serah', id: s.id }, 'Cetak berita acara')}
              </div>
            </details>
          ))}
        </Bagian>
      )}

      {k.timesheet.length > 0 && (
        <Bagian judul="Timesheet" tombol={cetak({ jenis: 'timesheet' }, 'Cetak timesheet')}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-left text-sm text-slate-700">
              <thead><tr className="border-b border-slate-200 text-xs text-slate-600"><th className="py-2">Tanggal</th><th>Alat</th><th>Hour meter</th><th>Kerja</th><th>Berhenti</th></tr></thead>
              <tbody>{[...k.timesheet].reverse().map((t) => <tr key={t.id} className="border-b border-slate-100"><td className="py-2">{formatTanggal(t.tanggal, { month: 'short' })}</td><td>{k.unit.find((u) => u.id === t.kontrakUnitId)?.kode}</td><td>{t.hmAwal === null ? '-' : `${t.hmAwal.toLocaleString('id-ID')} - ${t.hmAkhir!.toLocaleString('id-ID')}`}</td><td className="font-bold text-slate-900">{t.jamKerja.toLocaleString('id-ID')} jam</td><td>{t.jamHenti > 0 ? `${t.jamHenti.toLocaleString('id-ID')} jam, ${SEBAB_HENTI[t.sebab!]}` : '-'}</td></tr>)}</tbody>
            </table>
          </div>
        </Bagian>
      )}

      {(k.adendum.length > 0 || k.jadwal.length > 0) && (
        <Bagian judul="Perubahan dan pengiriman">
          <ul className="space-y-1 text-sm text-slate-700">
            {k.adendum.map((a) => <li key={a.id}>Adendum {a.urut}, {formatTanggal(a.pada)}: {a.uraian}</li>)}
            {k.jadwal.map((j) => <li key={j.id}>{j.jenis === 'kirim' ? 'Kirim' : 'Jemput'} {formatTanggalWaktu(j.mulai)}, {j.truk} ({j.sopir}), {j.noSj}: {j.status}</li>)}
          </ul>
        </Bagian>
      )}

      {buka?.d === 'ubah' && <FormSewa lama={k} tutup={tutup} selesai={() => selesai('Penawaran tersimpan')} />}
      {(buka?.d === 'keluar' || buka?.d === 'masuk') && <DialogSerah k={k} arah={buka.d} tutup={tutup} selesai={selesai} />}
      {buka?.d === 'inspeksi' && <DialogInspeksi k={k} tutup={tutup} selesai={selesai} />}
      {buka?.d === 'timesheet' && <DialogTimesheet k={k} tutup={tutup} selesai={selesai} />}
      {uang && buka?.d === 'rancangan' && <DialogRancangan k={k} uang={uang} tutup={tutup} selesai={selesai} />}
      {uang && buka?.d === 'terbit' && <DialogTerbit k={k} uang={uang} tutup={tutup} selesai={selesai} />}
      {uang && (buka?.d === 'terima-titipan' || buka?.d === 'pakai-titipan' || buka?.d === 'kembalikan-titipan') && <DialogTitipan k={k} uang={uang} aksi={buka.d} tutup={tutup} selesai={selesai} />}
      {buka && ringkas(buka) && <DialogRingkas k={k} aksi={ringkas(buka)!} rujukan={'rujukan' in buka ? buka.rujukan : undefined} tutup={tutup} selesai={selesai} />}
      {dokumen && <Dokumen k={k} pilih={dokumen} tutup={() => setDokumen(null)} />}
    </div>
  );
}
const RINGKAS: readonly string[] = ['setujui', 'batal', 'perpanjang', 'ganti', 'pindah', 'lapor-selesai', 'operator', 'batal-alat', 'batal-tagihan', 'batal-titipan'] satisfies AksiRingkas[];
const ringkas = (b: Buka) => (RINGKAS.includes(b.d) ? (b.d as AksiRingkas) : null);

'use client';

// Bagian servis di kartu alat: jatuh tempo, riwayat, meter, BBM, dan klaim asuransi.
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { adalahAsuransi, ASAL_BBM, JENIS_WO, STATUS_KLAIM } from '@/shared/lib/servis-hitung';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import FotoNota from '@/views/biaya-operasional/FotoNota';
import { Formulir, Isian, IsianRupiah, kartu, Lencana, Pilihan, tombolKedua } from '@/views/sewa/bersama';
import { DeretFoto, hariWib, useAksi } from '@/views/sewa/potongan';
import { CetakRiwayat } from '@/views/servis/CetakServis';
import { DialogBukaWo, LencanaServis, LencanaWo, PilihBarang, useBarangServis } from '@/views/servis/DialogServis';
import type { DataUnit } from './KartuAlat';

type Dialog = 'meter' | 'ganti-meter' | 'koreksi-meter' | 'bbm' | 'klaim' | 'klaim-status';
const JUDUL: Record<Dialog, string> = { meter: 'Isi meter', 'ganti-meter': 'Ganti meter', 'koreksi-meter': 'Betulkan salah ketik meter', bbm: 'Catat BBM', klaim: 'Ajukan klaim asuransi', 'klaim-status': 'Hasil klaim' };
const LANJUT: Record<string, (readonly [string, string])[]> = { diajukan: [['disetujui', 'Disetujui'], ['ditolak', 'Ditolak']], disetujui: [['dibayar', 'Uang sudah diterima'], ['ditolak', 'Ditolak']], dibayar: [['disetujui', 'Uangnya salah catat']], ditolak: [] };
const merah = 'h-11 rounded-lg px-3 text-xs font-bold text-red-700 hover:bg-red-50';

function IsiBbm({ f, isi, uang }: { f: Record<string, string>; isi: (k: string) => (v: string) => void; uang: boolean }) {
  const { data } = useBarangServis();
  const bbm = data?.barang.filter((b) => b.satuanDasar?.toLowerCase() === 'liter') ?? [];
  return (
    <>
      <Pilihan nama="BBM dari" nilai={f.asal} ubah={isi('asal')} opsi={Object.entries(ASAL_BBM).filter(([k]) => k !== 'beli' || uang)} />
      {f.asal === 'stok' && (data && !bbm.length ? <p className="text-sm font-semibold text-amber-900">Belum ada barang berstok dengan satuan liter di cabang {data.cabang}.</p> : <PilihBarang nama="Barang BBM" barang={bbm} nilai={f.sku} ubah={isi('sku')} />)}
      <div className="grid grid-cols-2 gap-3">
        <Isian nama="Liter" jenis="number" min={0} langkah={f.asal === 'stok' ? '1' : 'any'} wajib nilai={f.liter} ubah={isi('liter')} />
        <Isian nama="Hour meter (boleh kosong)" jenis="number" min={0} langkah="0.1" nilai={f.hourMeter} ubah={isi('hourMeter')} />
      </div>
      {f.asal === 'beli' && <IsianRupiah nama="Harga semua" wajib nilai={f.jumlah} ubah={isi('jumlah')} />}
      {f.asal === 'beli' && <Pilihan nama="Dibayar dari" nilai={f.metode} ubah={isi('metode')} opsi={[['tunai', 'Tunai'], ['transfer', 'Bank']]} />}
      <Isian nama="Tanggal" jenis="date" wajib maks={hariWib()} nilai={f.tanggal} ubah={isi('tanggal')} />
    </>
  );
}

export default function ServisAlat({ u, url, beri, muat }: { u: DataUnit; url: string; beri: (teks: string, galat?: boolean) => void; muat: () => Promise<void> }) {
  const router = useRouter();
  const { sibuk, jalankan } = useAksi(url, beri);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [foto, setFoto] = useState<string[]>([]);
  const [proses, setProses] = useState(false);
  const [buka, setBuka] = useState(false);
  const [cetak, setCetak] = useState(false);
  const isi = (k: string) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const s = u.servis, k = s.keadaan;
  const ada = u.jumlah > 0, perUnit = u.pola === 'unit';
  const polis = u.dokumen.filter((d) => adalahAsuransi(d.jenis));
  const mulai = (d: Dialog, awal: Record<string, string>) => { setF(awal); setFoto([]); setDialog(d); };
  const simpan = async (badan: object, sukses: string) => {
    if (!(await jalankan(badan))) return;
    beri(sukses);
    setDialog(null);
    void muat();
  };
  const biaya = s.biaya && s.biaya.servis + s.biaya.bbm + s.biaya.surat;

  return (
    <>
      <section aria-label="Servis" className={`${kartu} space-y-2 text-sm`}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-black text-slate-900">Servis</h2>{k && k.jadwal.length > 0 && <LencanaServis keadaan={k.keadaan} />}</div>
        {k && !k.jadwal.length && <p className="text-slate-600">Jenis alat ini belum punya jadwal servis. Pimpinan mengisinya di Templat Jenis Alat.</p>}
        {k?.meterLama && <p className="font-semibold text-amber-900">{k.meterPada ? `Meter terakhir diisi ${formatTanggal(k.meterPada)}.` : 'Meter belum pernah diisi.'} Minta angkanya ke penyewa.</p>}
        <ul className="divide-y divide-slate-100">
          {k?.jadwal.map((j) => (
            <li key={j.id} className="flex justify-between gap-3 py-2"><span><span className="block font-bold text-slate-900">{j.nama}</span><span className="text-slate-600">{j.aturan}{j.terakhir && `, terakhir ${formatTanggal(j.terakhir.tanggal)}`}</span></span><span className={`text-right font-bold ${j.status === 'lewat' ? 'text-red-800' : j.status === 'aman' ? 'text-slate-700' : 'text-amber-900'}`}>{j.teks}</span></li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          {k?.woId && <Link href={`/servis/${k.woId}`} className={`${tombolKedua} inline-flex items-center`}>Sedang dikerjakan, {k.woNomor}</Link>}
          {k && !k.woId && u.hak.kerja && <button type="button" onClick={() => setBuka(true)} className={tombolKedua}>Buka perintah kerja</button>}
          {ada && perUnit && u.hak.kerja && <button type="button" onClick={() => mulai('meter', { hourMeter: '', kilometer: '' })} className={tombolKedua}>Isi meter</button>}
          {ada && perUnit && u.hak.kerja && u.status !== 'disewa' && (u.hourMeter !== null || u.kilometer !== null) && <button type="button" onClick={() => mulai('ganti-meter', { jenis: u.hourMeter !== null ? 'jam' : 'km', lama: '', baru: '0', alasan: '' })} className={tombolKedua}>Ganti meter</button>}
          {ada && perUnit && u.hak.lepas && (u.hourMeter !== null || u.kilometer !== null) && <button type="button" onClick={() => mulai('koreksi-meter', { jenis: u.hourMeter !== null ? 'jam' : 'km', angka: '', alasan: '' })} className={tombolKedua}>Betulkan meter</button>}
          <button type="button" onClick={() => setCetak(true)} className={tombolKedua}>Cetak riwayat</button>
        </div>
        {s.biaya && !!biaya && <p className="text-slate-700">Biaya sejak dibeli <b>{formatRupiah(biaya)}</b>: servis {formatRupiah(s.biaya.servis)}, BBM {formatRupiah(s.biaya.bbm)}, surat {formatRupiah(s.biaya.surat)}.</p>}
        {s.wo.length > 0 && (
          <details><summary className="min-h-11 cursor-pointer py-3 font-bold text-slate-800">Riwayat servis ({s.wo.length})</summary>
            <ul className="divide-y divide-slate-100">
              {s.wo.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 py-2">
                  <span><Link href={`/servis/${w.id}`} className="inline-flex min-h-11 items-center font-bold text-emerald-800 underline">{w.nomor}, {formatTanggal(w.selesai ?? w.mulai)}</Link><span className="block text-slate-600">{[w.dikerjakan.join(', ') || JENIS_WO[w.jenis], w.tindakan || w.keluhan].filter(Boolean).join(': ')}{w.hourMeter !== null && `, HM ${w.hourMeter.toLocaleString('id-ID')}`}{!!w.biaya && `, ${formatRupiah(w.biaya)}`}</span></span>
                  <LencanaWo status={w.status} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {perUnit && (ada || s.bbm.length > 0) && (
        <section aria-label="BBM" className={`${kartu} space-y-2 text-sm`}>
          <div className="flex items-center justify-between gap-2"><h2 className="font-black text-slate-900">BBM</h2>{ada && u.hak.catat && <button type="button" onClick={() => mulai('bbm', { asal: u.status === 'disewa' ? 'penyewa' : 'stok', sku: '', liter: '', hourMeter: '', jumlah: '', metode: 'tunai', tanggal: hariWib() })} className={tombolKedua}>Catat BBM</button>}</div>
          {!s.bbm.length && <p className="text-slate-600">Belum ada catatan.</p>}
          <ul className="divide-y divide-slate-100">
            {s.bbm.slice(0, 10).map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                <span className="text-slate-800">{formatTanggal(b.tanggal)}: <b>{b.liter.toLocaleString('id-ID')} liter</b>, {ASAL_BBM[b.asal].toLowerCase()}{!!b.nilai && `, ${formatRupiah(b.nilai)}`}{b.perJam !== null && `, ${b.perJam.toLocaleString('id-ID')} liter per jam`}</span>
                <span className="flex items-center gap-1">{b.boros && <Lencana warna="merah">Boros</Lencana>}{u.hak.catat && (b.asal !== 'beli' || u.hak.uang) && <button type="button" disabled={sibuk} aria-label={`Batalkan BBM ${formatTanggal(b.tanggal)}`} onClick={() => confirm('Batalkan catatan BBM ini?') && void simpan({ aksi: 'batal-bbm', id: b.id }, 'Catatan BBM dibatalkan')} className={merah}>Batalkan</button>}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(polis.length > 0 || s.klaim.length > 0) && (
        <section aria-label="Klaim asuransi" className={`${kartu} space-y-2 text-sm`}>
          <div className="flex items-center justify-between gap-2"><h2 className="font-black text-slate-900">Klaim asuransi</h2>{polis.length > 0 && u.hak.catat && <button type="button" onClick={() => mulai('klaim', { dokumenId: polis[0].id, tanggal: hariWib(), kronologi: '' })} className={tombolKedua}>Ajukan klaim</button>}</div>
          {!s.klaim.length && <p className="text-slate-600">Belum ada klaim.</p>}
          {s.klaim.map((c) => (
            <div key={c.id} className="space-y-2 border-t border-slate-100 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p><span className="block font-bold text-slate-900">{c.nomor}, {formatTanggal(c.tanggal)}</span><span className="text-slate-600">{c.kronologi}{c.catatan && `. ${c.catatan}`}{!!c.jumlah && `. Diterima ${formatRupiah(c.jumlah)}`}</span></p>
                <div className="flex items-center gap-2"><Lencana warna={c.status === 'dibayar' ? 'hijau' : c.status === 'ditolak' ? 'merah' : 'kuning'}>{STATUS_KLAIM[c.status]}</Lencana>{u.hak.uang && LANJUT[c.status].length > 0 && <button type="button" onClick={() => mulai('klaim-status', { id: c.id, dari: c.status, status: LANJUT[c.status][0][0], jumlah: '', metode: 'transfer', tanggal: hariWib(), catatan: '' })} className={tombolKedua}>Ubah</button>}</div>
              </div>
              <DeretFoto foto={c.foto} nama={c.nomor} />
            </div>
          ))}
        </section>
      )}

      {dialog && (
        <Formulir judul={JUDUL[dialog]} sub={u.kode} tombol="Simpan" sibuk={sibuk || proses} tutup={() => setDialog(null)} simpan={() => void simpan({ aksi: dialog, ...f, foto }, `${JUDUL[dialog]}: tersimpan`)}>
          {dialog === 'meter' && (
            <div className="grid grid-cols-2 gap-3">
              <Isian nama="Hour meter" jenis="number" min={0} langkah="0.1" nilai={f.hourMeter} ubah={isi('hourMeter')} bantuan={k?.meter != null ? `Terakhir ${k.meter.toLocaleString('id-ID')}` : 'Boleh kosong'} />
              <Isian nama="Kilometer" jenis="number" min={0} nilai={f.kilometer} ubah={isi('kilometer')} bantuan={u.kilometer !== null ? `Terakhir ${u.kilometer.toLocaleString('id-ID')}` : 'Boleh kosong'} />
            </div>
          )}
          {dialog === 'ganti-meter' && (
            <>
              {u.hourMeter !== null && u.kilometer !== null && <Pilihan nama="Meter yang diganti" nilai={f.jenis} ubah={isi('jenis')} opsi={[['jam', 'Hour meter'], ['km', 'Kilometer']]} />}
              <div className="grid grid-cols-2 gap-3">
                <Isian nama="Angka terakhir meter lama" jenis="number" min={0} langkah={f.jenis === 'jam' ? '0.1' : '1'} wajib nilai={f.lama} ubah={isi('lama')} />
                <Isian nama="Angka awal meter baru" jenis="number" min={0} langkah={f.jenis === 'jam' ? '0.1' : '1'} wajib nilai={f.baru} ubah={isi('baru')} />
              </div>
              <Isian nama="Alasan" wajib nilai={f.alasan} ubah={isi('alasan')} bantuan="Jadwal servis tetap dihitung dari umur total alat." />
            </>
          )}
          {dialog === 'koreksi-meter' && (
            <>
              {u.hourMeter !== null && u.kilometer !== null && <Pilihan nama="Meter yang salah" nilai={f.jenis} ubah={isi('jenis')} opsi={[['jam', 'Hour meter'], ['km', 'Kilometer']]} />}
              <Isian nama="Angka yang benar" jenis="number" min={0} langkah={f.jenis === 'jam' ? '0.1' : '1'} wajib nilai={f.angka} ubah={isi('angka')} bantuan={`Sekarang tercatat ${((f.jenis === 'jam' ? u.hourMeter : u.kilometer) ?? 0).toLocaleString('id-ID')}`} />
              <Isian nama="Alasan" wajib nilai={f.alasan} ubah={isi('alasan')} />
            </>
          )}
          {dialog === 'bbm' && <IsiBbm f={f} isi={isi} uang={u.hak.uang} />}
          {dialog === 'klaim' && (
            <>
              <Pilihan nama="Polis" nilai={f.dokumenId} ubah={isi('dokumenId')} opsi={polis.map((d) => [d.id, [d.jenis, d.penerbit, d.nomor, d.berlakuSampai && `sampai ${formatTanggal(d.berlakuSampai)}`].filter(Boolean).join(', ')] as const)} />
              <Isian nama="Tanggal kejadian" jenis="date" wajib maks={hariWib()} nilai={f.tanggal} ubah={isi('tanggal')} />
              <Isian nama="Kejadiannya" wajib nilai={f.kronologi} ubah={isi('kronologi')} petunjuk="Contoh: Terguling di lereng" />
              <FotoNota kecil label="Foto kejadian" foto={foto} maks={4} onChange={setFoto} onProses={setProses} />
            </>
          )}
          {dialog === 'klaim-status' && (
            <>
              <Pilihan nama="Hasilnya" nilai={f.status} ubah={isi('status')} opsi={LANJUT[f.dari]} />
              {f.status === 'dibayar' && <IsianRupiah nama="Uang yang diterima" wajib nilai={f.jumlah} ubah={isi('jumlah')} />}
              {f.status === 'dibayar' && <Pilihan nama="Masuk ke" nilai={f.metode} ubah={isi('metode')} opsi={[['transfer', 'Bank'], ['tunai', 'Tunai']]} />}
              {f.status === 'dibayar' && <Isian nama="Tanggal" jenis="date" wajib maks={hariWib()} nilai={f.tanggal} ubah={isi('tanggal')} />}
              <Isian nama={f.status === 'ditolak' ? 'Alasan ditolak' : 'Catatan (boleh kosong)'} wajib={f.status === 'ditolak'} nilai={f.catatan} ubah={isi('catatan')} />
            </>
          )}
        </Formulir>
      )}
      {buka && k && <DialogBukaWo unit={[k]} awal={k.id} tutup={() => setBuka(false)} selesai={(id) => router.push(`/servis/${id}`)} />}
      {cetak && <CetakRiwayat u={u} tutup={() => setCetak(false)} />}
    </>
  );
}

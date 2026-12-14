'use client';

// Papan kirim dan jemput per hari: truk, sopir, tujuan, surat jalan, dan bukti terima.
import { useState } from 'react';
import Link from 'next/link';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { geserHari } from '@/shared/lib/sewa-hitung';
import type { papanKirim } from '@/shared/lib/sewa-lihat';
import { formatTanggal } from '@/shared/lib/utils';
import FotoNota from '@/views/biaya-operasional/FotoNota';
import { Formulir, Galat, input, Isian, kartu, Kosong, Lencana, Pilihan, tombolKedua, tombolUtama, useMuat, usePesan } from './bersama';
import { Data, Kertas, LembarCetak, Paraf } from './Dokumen';
import { DeretFoto, hariWib, TandaTangan, useAksi, type Kiriman } from './potongan';

type Papan = Kiriman<Awaited<ReturnType<typeof papanKirim>>> & { bolehKontrak: boolean };
type Jadwal = Papan['jadwal'][number];
const jam = (t: string) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const JENIS: Record<string, string> = { kirim: 'Kirim', jemput: 'Jemput' };

export default function JadwalKirim() {
  const { beri, tampil } = usePesan();
  const [tanggal, setTanggal] = useState(hariWib());
  const { data, galat, muat } = useMuat<Papan>(`/api/sewa/jadwal?tanggal=${tanggal}`);
  const [baru, setBaru] = useState(false);
  const [tutupi, setTutupi] = useState<Jadwal | null>(null);
  const [cetak, setCetak] = useState<Jadwal | null>(null);
  const { sibuk, jalankan } = useAksi(`/api/sewa/jadwal/${tutupi?.id ?? ''}`, beri);
  const batalkan = async (j: Jadwal) => {
    if (!confirm(`Batalkan ${j.noSj}?`)) return;
    const r = await fetch(`/api/sewa/jadwal/${j.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batal: true }) }).then((x) => x.json()).catch(() => null);
    beri(r?.success ? `${j.noSj} dibatalkan` : r?.message || 'Gagal membatalkan', !r?.success);
    if (r?.success) void muat();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {tampil}
      <div className="flex flex-wrap items-start justify-between gap-3"><HeaderHalaman judul="Pengiriman" sub="Kirim dan jemput alat atau material." /><button type="button" disabled={!data} onClick={() => setBaru(true)} className={tombolUtama}>Jadwal baru</button></div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setTanggal(geserHari(tanggal, -1))} aria-label="Hari sebelumnya" className={tombolKedua}>Mundur</button>
        <input type="date" aria-label="Tanggal" value={tanggal} onChange={(e) => e.target.value && setTanggal(e.target.value)} className={`${input} min-w-0 flex-1`} />
        <button type="button" onClick={() => setTanggal(geserHari(tanggal, 1))} aria-label="Hari berikutnya" className={tombolKedua}>Maju</button>
      </div>
      {galat && !data && <Galat teks={galat} ulang={muat} />}
      {!data && !galat && <MemuatProgres teks="Memuat jadwal..." />}
      {data?.jadwal.length === 0 && <Kosong>Tidak ada perjalanan pada {formatTanggal(tanggal)}.</Kosong>}
      <ul className="space-y-2">
        {data?.jadwal.map((j) => (
          <li key={j.id} className={`${kartu} space-y-2 text-sm`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-black text-slate-900">{JENIS[j.jenis]} {jam(j.mulai)} sampai {jam(j.selesai)}, {j.truk}</p><Lencana warna={j.status === 'selesai' ? 'hijau' : j.status === 'batal' ? 'abu' : 'kuning'}>{j.status === 'selesai' ? 'Selesai' : j.status === 'batal' ? 'Batal' : 'Terjadwal'}</Lencana></div>
            <p className="text-slate-700">{j.muatan}<br />{j.jenis === 'kirim' ? 'Ke' : 'Dari'} {j.tujuan}<br />Sopir {j.sopir}, {j.noSj}{j.noKontrak && `, ${j.noKontrak} ${j.pelanggan}`}{j.penerima && <><br />Diterima {j.penerima}</>}</p>
            <DeretFoto foto={j.foto} nama={`Bukti ${j.noSj}`} />
            <div className="flex flex-wrap gap-2">
              {j.status === 'terjadwal' && <button type="button" onClick={() => setTutupi(j)} className={tombolUtama}>Sudah sampai</button>}
              <button type="button" onClick={() => setCetak(j)} className={tombolKedua}>Cetak surat jalan</button>
              {j.status === 'terjadwal' && <button type="button" onClick={() => void batalkan(j)} className="h-11 rounded-xl px-3 text-sm font-bold text-red-700 hover:bg-red-50">Batalkan</button>}
            </div>
          </li>
        ))}
      </ul>
      {baru && data && <JadwalBaru papan={data} tanggal={tanggal} tutup={() => setBaru(false)} selesai={(t, pesan) => { beri(pesan); setBaru(false); if (t === tanggal) void muat(); else setTanggal(t); }} />}
      {tutupi && <BuktiTerima j={tutupi} sibuk={sibuk} tutup={() => setTutupi(null)} simpan={async (b) => { if (await jalankan(b)) { beri(`${tutupi.noSj} selesai`); setTutupi(null); void muat(); } }} />}
      {cetak && (
        <LembarCetak tutup={() => setCetak(null)}>
          {(toko) => (
            <Kertas toko={toko} judul={cetak.jenis === 'kirim' ? 'Surat Jalan' : 'Surat Jalan Penjemputan'} nomor={cetak.noSj}>
              <Data isi={[['Tanggal', `${formatTanggal(cetak.mulai)}, ${jam(cetak.mulai)} WIB`], cetak.pelanggan ? ['Pelanggan', cetak.pelanggan] : null, cetak.noKontrak ? ['Kontrak', cetak.noKontrak] : null, [cetak.jenis === 'kirim' ? 'Tujuan' : 'Dijemput dari', cetak.tujuan], ['Kendaraan', cetak.truk], ['Sopir', cetak.sopir]]} />
              <table><thead><tr><th>Muatan</th></tr></thead><tbody><tr><td>{cetak.muatan}</td></tr></tbody></table>
              <Paraf kiri={['Sopir', cetak.sopir]} kanan={['Penerima', cetak.penerima ?? '', cetak.foto.find((f) => f.jenis === 'ttd_penyewa')?.id]} />
            </Kertas>
          )}
        </LembarCetak>
      )}
      {data?.bolehKontrak && <p className="text-sm text-slate-600">Kondisi alat dan mulainya sewa dicatat lewat serah terima di <Link href="/sewa?tab=kontrak" className="inline-flex min-h-11 items-center font-bold text-emerald-800 underline">halaman kontrak</Link>.</p>}
    </div>
  );
}

function JadwalBaru({ papan, tanggal, tutup, selesai }: { papan: Papan; tanggal: string; tutup: () => void; selesai: (tanggal: string, pesan: string) => void }) {
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi<{ noSj: string }>('/api/sewa/jadwal', beri);
  const [f, setF] = useState({ jenis: 'kirim', kontrakId: '', tanggal, berangkat: '08:00', sampaiTanggal: tanggal, sampai: '12:00', tujuan: '', muatan: '', truk: '', sopir: '' });
  const isi = (n: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [n]: v }));
  const pilih = (jenis: string, kontrakId: string) => {
    const k = papan.kontrak.find((x) => x.id === kontrakId);
    setF((s) => ({ ...s, jenis, kontrakId, ...(k ? { tujuan: [k.proyek, k.alamat].filter(Boolean).join(', ') || k.pelanggan, muatan: jenis === 'kirim' ? k.akanKirim : k.akanJemput } : {}) }));
  };
  return (
    <Formulir judul="Jadwal baru" sub="Nomor surat jalan dibuat otomatis." tombol="Simpan jadwal" sibuk={sibuk} tutup={tutup} simpan={() => void jalankan(f).then((h) => h && selesai(f.tanggal, `${h.data.noSj} tersimpan`))}>
      {tampil}
      <div className="grid grid-cols-2 gap-3">
        <Pilihan nama="Keperluan" nilai={f.jenis} ubah={(v) => pilih(v, f.kontrakId)} opsi={[['kirim', 'Kirim'], ['jemput', 'Jemput']]} />
        <Pilihan nama="Kontrak" nilai={f.kontrakId} ubah={(v) => pilih(f.jenis, v)} opsi={[['', 'Tanpa kontrak'], ...papan.kontrak.map((k) => [k.id, `${k.nomor} ${k.pelanggan}`] as const)]} />
        <Isian nama="Tanggal berangkat" jenis="date" wajib nilai={f.tanggal} ubah={(v) => setF({ ...f, tanggal: v, sampaiTanggal: v })} />
        <Jam nama="Jam berangkat" nilai={f.berangkat} ubah={isi('berangkat')} />
        <Isian nama="Tanggal truk kembali" jenis="date" wajib min={f.tanggal} nilai={f.sampaiTanggal} ubah={isi('sampaiTanggal')} />
        <Jam nama="Jam truk kembali" nilai={f.sampai} ubah={isi('sampai')} />
      </div>
      <Isian nama={f.jenis === 'kirim' ? 'Tujuan' : 'Dijemput dari'} wajib nilai={f.tujuan} ubah={isi('tujuan')} />
      <Isian nama="Muatan" wajib nilai={f.muatan} ubah={isi('muatan')} petunjuk="Contoh: EXC-001, Bucket 2" />
      <div className="grid grid-cols-2 gap-3">
        <Isian nama="Nomor truk" wajib nilai={f.truk} ubah={(v) => setF({ ...f, truk: v.toUpperCase() })} daftar="daftar-truk" />
        <Isian nama="Sopir" wajib nilai={f.sopir} ubah={isi('sopir')} daftar="daftar-sopir" />
      </div>
      <datalist id="daftar-truk">{papan.truk.map((t) => <option key={t} value={t} />)}</datalist>
      <datalist id="daftar-sopir">{papan.sopir.map((t) => <option key={t} value={t} />)}</datalist>
    </Formulir>
  );
}
const Jam = ({ nama, nilai, ubah }: { nama: string; nilai: string; ubah: (v: string) => void }) => <label className="mb-1 block text-xs font-bold text-slate-700">{nama}<input type="time" required value={nilai} onChange={(e) => ubah(e.target.value)} className={input} /></label>;

function BuktiTerima({ j, sibuk, tutup, simpan }: { j: Jadwal; sibuk: boolean; tutup: () => void; simpan: (b: object) => Promise<void> }) {
  const [f, setF] = useState({ penerima: '', foto: [] as string[], ttd: '' });
  const [proses, setProses] = useState(false);
  return (
    <Formulir judul="Bukti terima" sub={`${j.noSj}, ${j.tujuan}`} tombol="Selesai" sibuk={sibuk || proses || f.foto.length === 0} tutup={tutup} simpan={() => void simpan(f)}>
      <Isian nama="Nama penerima" wajib nilai={f.penerima} ubah={(v) => setF({ ...f, penerima: v })} />
      <FotoNota kecil label="Foto bukti (wajib)" maks={4} foto={f.foto} onChange={(foto) => setF((s) => ({ ...s, foto }))} onProses={setProses} />
      <TandaTangan nama="penerima (boleh kosong)" ubah={(v) => setF((s) => ({ ...s, ttd: v }))} />
    </Formulir>
  );
}

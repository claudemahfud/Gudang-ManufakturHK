'use client';

// Kartu satu unit alat: keadaan, surat, riwayat tempat, dan (pimpinan & Finance) nilai serta hutangnya.
import { useState } from 'react';
import Link from 'next/link';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import LabelQr, { type IsiLabel } from '@/shared/components/LabelQr';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah, formatTanggal, formatTanggalWaktu } from '@/shared/lib/utils';
import { KEJADIAN, tempatCatatan, type Catatan } from '@/views/pindai/Pindai';
import { Formulir, Galat, hariIni, Isian, IsianRupiah, kartu, kirim, Pilihan, StatusUnit, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';
import type { RiwayatAlat } from '@/shared/lib/servis-lihat';
import { IsianLain, type Kiriman } from '@/views/sewa/potongan';
import { MasaBerlaku } from './Alat';
import ServisAlat from './ServisAlat';

export interface DataUnit extends Kiriman<RiwayatAlat> {
  kode: string; jenis: string; pola: string; wajibK3: boolean; merek: string; tipe: string; noSeri: string | null; noMesin: string | null; tahun: number | null; kondisi: string; jumlah: number;
  siapPakaiPada: string | null; hourMeter: number | null; kilometer: number | null; lokasiKode: string | null; status: string;
  riwayat: Catatan[];
  perolehan?: number; akumulasi?: number; nilaiSisa?: number; umurBulan?: number; sisaBulan?: number; modalKembali?: number;
  pembelian?: { nomor: string; penjual: string; tanggal: string }; pinjaman?: { pemberi: string; jaminan: string | null; status: string; sisaPokok: number } | null;
  catatan?: { tanggal: string; keterangan: string }[];
  hak: { uang: boolean; kerja: boolean; catat: boolean; lepas: boolean; izin: boolean };
}
const Rinci = ({ nama, isi }: { nama: string; isi: React.ReactNode }) => (isi === null || isi === undefined || isi === '' ? null : <div className="flex justify-between gap-3 py-2 text-sm"><dt className="text-slate-600">{nama}</dt><dd className="text-right font-bold tabular-nums text-slate-900">{isi}</dd></div>);

export default function KartuAlat({ kode }: { kode: string }) {
  const { beri, tampil } = usePesan();
  const url = `/api/alat/${encodeURIComponent(kode)}`;
  const { data: u, galat, muat } = useMuat<DataUnit>(url);
  const [dialog, setDialog] = useState<'siap' | 'dokumen' | 'lepas' | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [sibuk, setSibuk] = useState(false);
  const [label, setLabel] = useState<IsiLabel[] | null>(null);
  const isi = (k: string) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  if (!u) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat kartu alat..." />;
  const ada = u.jumlah > 0;
  const dijaminkan = u.pinjaman?.status === 'berjalan';
  const buka = (d: typeof dialog, awal: Record<string, string>) => { setF(awal); setDialog(d); };
  const simpan = async (body: object, sukses: string) => {
    setSibuk(true);
    const h = await kirim(url, body);
    setSibuk(false);
    if (!h.ok) return beri(h.pesan || 'Gagal menyimpan', true);
    beri(sukses);
    setDialog(null);
    void muat();
  };
  const kirimDialog = () => {
    if (dialog === 'siap') return simpan({ aksi: 'siap', tanggal: f.tanggal }, `${u.kode} siap dipakai`);
    if (dialog === 'dokumen') return simpan({ aksi: 'dokumen', ...f }, 'Surat tersimpan');
    return simpan({ aksi: 'lepas', cara: f.cara, jumlah: Number(f.jumlah), hargaJual: Number(f.hargaJual) || 0, metode: f.metode, tanggal: f.tanggal, izin: f.izin || null }, `${u.kode} dicatat`);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {tampil}
      <Link href="/alat" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-800 underline">Semua alat</Link>
      <HeaderHalaman judul={u.kode} sub={[u.jenis, u.merek, u.tipe].filter(Boolean).join(' ')} />
      <div className="flex flex-wrap items-center gap-2">
        {u.status === 'disiapkan' && u.hak.kerja && <button type="button" onClick={() => buka('siap', { tanggal: hariIni() })} className={tombolUtama}>Siap dipakai</button>}
        {u.status === 'servis' && u.servis.keadaan?.woId && <Link href={`/servis/${u.servis.keadaan.woId}`} className={`${tombolUtama} inline-flex items-center`}>{u.hak.kerja ? 'Selesaikan servis' : 'Lihat servis'}</Link>}
        {ada && <Link href={`/pindai/${u.kode}`} className={`${(u.status === 'disiapkan' && u.hak.kerja) || u.status === 'servis' ? tombolKedua : tombolUtama} inline-flex items-center`}>Catat tempat</Link>}
        {ada && <button type="button" onClick={() => setLabel([{ kode: u.kode, teks: [u.jenis, u.merek, u.tipe].filter(Boolean).join(' ') }])} className={tombolKedua}>Cetak label</button>}
        {ada && u.hak.lepas && <button type="button" onClick={() => buka('lepas', { cara: 'dijual', jumlah: String(u.jumlah), hargaJual: '', metode: 'transfer', tanggal: hariIni(), izin: '' })} className="h-11 rounded-xl px-3 text-sm font-bold text-red-700 hover:bg-red-50">Jual, rusak, atau hilang</button>}
      </div>

      <dl className={`${kartu} divide-y divide-slate-100`}>
        <Rinci nama="Status" isi={<StatusUnit status={u.status} />} />
        {u.pola === 'jumlah' && <Rinci nama="Jumlah" isi={u.jumlah.toLocaleString('id-ID')} />}
        <Rinci nama="Alamat di gudang" isi={u.lokasiKode} />
        <Rinci nama="Kondisi saat dibeli" isi={u.kondisi === 'baru' ? 'Baru' : 'Bekas'} />
        <Rinci nama="Nomor seri" isi={u.noSeri} />
        <Rinci nama="Nomor mesin" isi={u.noMesin} />
        <Rinci nama="Tahun" isi={u.tahun} />
        <Rinci nama="Hour meter" isi={(u.servis.keadaan?.meter ?? u.hourMeter)?.toLocaleString('id-ID')} />
        <Rinci nama="Kilometer" isi={u.kilometer?.toLocaleString('id-ID')} />
        <Rinci nama="Siap pakai sejak" isi={u.siapPakaiPada && formatTanggal(u.siapPakaiPada)} />
      </dl>

      {u.perolehan !== undefined && (
        <section aria-label="Nilai alat" className={kartu}>
          <h2 className="text-sm font-black text-slate-900">Nilai dan hutang</h2>
          {ada && dijaminkan && <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">Masih dijaminkan ke {u.pinjaman?.pemberi}. Sisa hutang pembelian ini {formatRupiah(u.pinjaman?.sisaPokok ?? 0)}.</p>}
          <dl className="divide-y divide-slate-100">
            <Rinci nama="Harga perolehan" isi={formatRupiah(u.perolehan)} />
            <Rinci nama="Sudah disusutkan" isi={formatRupiah(u.akumulasi ?? 0)} />
            <Rinci nama="Nilai buku" isi={formatRupiah(u.perolehan - (u.akumulasi ?? 0))} />
            {!!u.modalKembali && <Rinci nama="Modal kembali" isi={`${formatRupiah(u.modalKembali)} (${Math.round((u.modalKembali / (u.perolehan || 1)) * 100)}%)`} />}
            <Rinci nama="Sisa umur pakai" isi={`${u.sisaBulan} dari ${u.umurBulan} bulan`} />
            <Rinci nama="Dibeli dari" isi={u.pembelian && `${u.pembelian.penjual}, ${formatTanggal(u.pembelian.tanggal)} (${u.pembelian.nomor})`} />
          </dl>
          {!!u.catatan?.length && (
            <details><summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-slate-800">Riwayat pembukuan</summary>
              <ul className="space-y-1 text-sm text-slate-700">{u.catatan.map((c, i) => <li key={i}>{formatTanggal(c.tanggal)}: {c.keterangan}</li>)}</ul>
            </details>
          )}
        </section>
      )}

      <ServisAlat u={u} url={url} beri={beri} muat={muat} />

      <section aria-label="Surat alat" className={`${kartu} space-y-2`}>
        <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-black text-slate-900">Surat alat</h2>{u.hak.catat && ada && <button type="button" onClick={() => buka('dokumen', { jenis: '', nomor: '', berlakuSampai: '', mulai: '', penerbit: '', cakupan: '', biaya: '', metode: 'transfer', dibayarPada: hariIni() })} className={tombolKedua}>Tambah surat</button>}</div>
        {u.wajibK3 && !u.dokumen.length && <p className="text-sm font-semibold text-amber-900">Jenis alat ini wajib punya surat K3, tetapi belum ada yang dicatat.</p>}
        {!u.dokumen.length && !u.wajibK3 && <p className="text-sm text-slate-600">Belum ada surat.</p>}
        {u.dokumen.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-sm">
            <p><span className="block font-bold text-slate-900">{d.jenis}</span><span className="text-slate-600">{[d.penerbit, d.nomor && `No. ${d.nomor}`, d.berlakuSampai && `sampai ${formatTanggal(d.berlakuSampai)}`, d.cakupan].filter(Boolean).join(', ')}</span>
              {!!d.biaya && <span className="block text-slate-600">{formatRupiah(d.biaya)}{(d.bulan ?? 0) > 1 && `, sudah dibebankan ${d.terbeban} dari ${d.bulan} bulan`}</span>}</p>
            <div className="flex items-center gap-1"><MasaBerlaku sampai={d.berlakuSampai} />{u.hak.catat && (!d.berbiaya || u.hak.uang) && <button type="button" disabled={sibuk} aria-label={`Hapus ${d.jenis}`} onClick={() => confirm(`Hapus ${d.jenis}?${d.berbiaya ? ' Pembayarannya ikut dibatalkan.' : ''}`) && void simpan({ aksi: 'hapus-dokumen', id: d.id }, 'Surat dihapus')} className="h-11 rounded-lg px-3 text-xs font-bold text-red-700 hover:bg-red-50">Hapus</button>}</div>
          </div>
        ))}
      </section>

      <section aria-label="Riwayat tempat" className={kartu}>
        <h2 className="text-sm font-black text-slate-900">Riwayat tempat</h2>
        {!u.riwayat.length && <p className="mt-2 text-sm text-slate-600">Belum pernah dipindai.</p>}
        <ol className="divide-y divide-slate-100">
          {u.riwayat.map((c, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
              <p><span className="font-bold text-slate-900">{KEJADIAN[c.kejadian] ?? c.kejadian}</span>: {tempatCatatan(c)}<span className="block text-xs text-slate-600">{formatTanggalWaktu(c.pada)}, oleh {c.oleh}</span></p>
              {c.lat !== null && c.lng !== null && <a href={`https://www.google.com/maps?q=${c.lat},${c.lng}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-800 underline">Peta</a>}
            </li>
          ))}
        </ol>
      </section>

      {dialog && (
        <Formulir judul={{ siap: 'Alat siap dipakai', dokumen: 'Tambah surat', lepas: 'Jual, rusak, atau hilang' }[dialog]} sub={u.kode} tombol="Simpan" sibuk={sibuk} tutup={() => setDialog(null)} simpan={() => void kirimDialog()}>
          {dialog === 'siap' && <Isian nama="Siap sejak tanggal" nilai={f.tanggal} ubah={isi('tanggal')} jenis="date" maks={hariIni()} wajib bantuan="Penyusutan mulai bulan berikutnya." />}
          {dialog === 'dokumen' && (
            <>
              <Isian nama="Nama surat" nilai={f.jenis} ubah={isi('jenis')} wajib daftar="nama-surat" petunjuk="Contoh: Surat K3" />
              <datalist id="nama-surat">{['Surat K3', 'STNK', 'KIR', 'Asuransi', 'BPKB'].map((s) => <option key={s} value={s} />)}</datalist>
              <Isian nama="Nomor (boleh kosong)" nilai={f.nomor} ubah={isi('nomor')} />
              <Isian nama="Berlaku sampai (boleh kosong)" nilai={f.berlakuSampai} ubah={isi('berlakuSampai')} jenis="date" />
              {u.hak.uang && <IsianRupiah nama="Biaya (boleh kosong)" nilai={f.biaya} ubah={isi('biaya')} bantuan="Biaya untuk beberapa bulan dibebankan sedikit demi sedikit tiap bulan" />}
              {u.hak.uang && Number(f.biaya) > 0 && <div className="grid grid-cols-2 gap-3"><Pilihan nama="Dibayar dari" nilai={f.metode} ubah={isi('metode')} opsi={[['transfer', 'Bank'], ['tunai', 'Tunai']]} /><Isian nama="Tanggal bayar" nilai={f.dibayarPada} ubah={isi('dibayarPada')} jenis="date" maks={hariIni()} wajib /></div>}
              <IsianLain>
                <Isian nama="Mulai berlaku" nilai={f.mulai} ubah={isi('mulai')} jenis="date" />
                <Isian nama="Penerbit" nilai={f.penerbit} ubah={isi('penerbit')} petunjuk="Contoh: nama perusahaan asuransi" />
                <Isian nama="Yang ditanggung" nilai={f.cakupan} ubah={isi('cakupan')} petunjuk="Contoh: rusak total dan hilang" />
              </IsianLain>
            </>
          )}
          {dialog === 'lepas' && (
            <>
              <Pilihan nama="Yang terjadi" nilai={f.cara} ubah={isi('cara')} opsi={[['dijual', 'Dijual'], ['rusak', 'Rusak total'], ['hilang', 'Hilang']]} />
              {u.jumlah > 1 && <Isian nama="Jumlah" nilai={f.jumlah} ubah={isi('jumlah')} jenis="number" min={1} maks={u.jumlah} wajib />}
              {f.cara === 'dijual' && <IsianRupiah nama="Harga jual (semua)" nilai={f.hargaJual} ubah={isi('hargaJual')} wajib />}
              {f.cara === 'dijual' && <Pilihan nama="Uang masuk ke" nilai={f.metode} ubah={isi('metode')} opsi={[['transfer', 'Bank'], ['tunai', 'Tunai']]} />}
              <Isian nama="Tanggal" nilai={f.tanggal} ubah={isi('tanggal')} jenis="date" maks={hariIni()} wajib />
              {f.cara === 'dijual' && dijaminkan && (u.hak.izin
                ? <Isian nama="Alasan mengizinkan penjualan alat yang masih dijaminkan" nilai={f.izin} ubah={isi('izin')} wajib />
                : <p className="text-sm font-semibold text-red-800">Alat ini masih dijaminkan. Hanya Direktur Utama yang boleh menjualnya.</p>)}
              <p className="text-sm text-slate-700">Nilai buku alat dikeluarkan dari pembukuan dan tidak bisa dikembalikan lewat aplikasi.</p>
            </>
          )}
        </Formulir>
      )}
      {label && <LabelQr label={label} tutup={() => setLabel(null)} />}
    </div>
  );
}

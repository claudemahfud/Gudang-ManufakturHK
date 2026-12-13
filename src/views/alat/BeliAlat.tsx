'use client';

// Rencana beli, simulasi lunas/hutang, pengajuan pembelian, persetujuan, dan penerimaan alat.
import { useState } from 'react';
import Link from 'next/link';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { jadwalAngsuran, jatuhTempoKe, simulasi, type HasilSimulasi, type MasukanSimulasi } from '@/shared/lib/alat-hitung';
import { Formulir, Galat, hariIni, Isian, IsianRupiah, kartu, kirim, Kosong, Lencana, Pilihan, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';

export interface Jenis { id: number; nama: string; pola: string; umurBulan: number | null }
interface Rencana {
  id: string; jenisId: number; jenis: string; spesifikasi: string; kondisi: string; prioritas: number; alasan: string;
  permintaanDitolak: number; simulasi: MasukanSimulasi | null; dibuatOleh: string; diajukan: string | null;
}
interface Baris { id: string; jenis: string; pola: string; umurBulan: number | null; merek: string; tipe: string; harga: number; jumlah: number; perolehan: number | null; unit: { urutan: number; kode: string }[] }
interface Pembelian { id: string; nomor: string; penjual: string; tanggal: string; total: number; dibayar: number; sumberDana: string; status: string; diajukanOleh: string; alasanTolak: string | null; baris: Baris[] }

// Cermin SUMBER_DANA di alat.ts (berkas server)
const SUMBER = [['sendiri', 'Uang usaha (kas atau bank)'], ['modal', 'Modal pemilik'], ['bank', 'Pinjaman bank'], ['leasing', 'Leasing'], ['penjual', 'Cicilan ke penjual']] as const;
const METODE = [['transfer', 'Bank'], ['tunai', 'Tunai']] as const;
const STATUS: Record<string, readonly [string, 'kuning' | 'hijau' | 'merah' | 'abu']> = { diajukan: ['Menunggu persetujuan', 'kuning'], dibukukan: ['Disetujui', 'hijau'], ditolak: ['Ditolak', 'merah'], dibatalkan: ['Dibatalkan', 'abu'] };
const ISIAN_SIMULASI: readonly (readonly [keyof MasukanSimulasi, string, 'rp' | 'angka'])[] = [
  ['harga', 'Harga sampai siap pakai', 'rp'], ['uangMuka', 'Uang muka bila hutang', 'rp'], ['bungaPersenTahun', 'Bunga per tahun (%)', 'angka'], ['lamaBulan', 'Lama cicilan (bulan)', 'angka'],
  ['tarif', 'Perkiraan tarif sewa per jam', 'rp'], ['jamPerBulan', 'Perkiraan jam sewa per bulan', 'angka'], ['biayaPerJam', 'Biaya per jam (operator, servis)', 'rp'], ['biayaTetap', 'Biaya tetap per bulan', 'rp'],
  ['nilaiSisa', 'Perkiraan harga jual nanti', 'rp'], ['umurBulan', 'Umur pakai (bulan)', 'angka'],
];
const SIMULASI_KOSONG = Object.fromEntries(ISIAN_SIMULASI.map(([k]) => [k, ''])) as Record<keyof MasukanSimulasi, string>;
const angkaSimulasi = (s: Record<string, string>) => Object.fromEntries(ISIAN_SIMULASI.map(([k]) => [k, Number(s[k]) || 0])) as unknown as MasukanSimulasi;

function TabelSimulasi({ isi }: { isi: MasukanSimulasi }) {
  if (!isi.harga || !isi.umurBulan) return <p className="text-sm text-slate-600">Isi harga dan umur pakai untuk melihat perbandingan.</p>;
  const { lunas, hutang } = simulasi(isi);
  const jam = (n: number | null) => (n === null ? 'Tarif terlalu rendah' : `${n} jam`);
  const baris: [string, (h: HasilSimulasi) => string, ((h: HasilSimulasi) => boolean)?][] = [
    ['Uang keluar di awal', (h) => formatRupiah(h.uangAwal)], ['Angsuran per bulan', (h) => formatRupiah(h.angsuran)], ['Total bunga', (h) => formatRupiah(h.totalBunga)],
    ['Penyusutan per bulan', (h) => formatRupiah(h.penyusutan)], ['Jam minimum agar tidak rugi', (h) => jam(h.jamLaba)], ['Jam minimum agar kas cukup', (h) => jam(h.jamKas)],
    [`Laba bila tersewa ${isi.jamPerBulan} jam`, (h) => formatRupiah(h.laba), (h) => h.laba < 0], [`Perubahan kas bila tersewa ${isi.jamPerBulan} jam`, (h) => formatRupiah(h.kas), (h) => h.kas < 0],
  ];
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-xs sm:text-sm">
          <thead className="bg-slate-900 text-white"><tr><th className="p-2 text-left">Per bulan</th><th className="p-2 text-right">Lunas</th><th className="p-2 text-right">Hutang</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {baris.map(([nama, isiSel, merah]) => (
              <tr key={nama}><th scope="row" className="p-2 text-left font-normal text-slate-700">{nama}</th>{[lunas, hutang].map((h, i) => <td key={i} className={`p-2 text-right font-bold tabular-nums ${merah?.(h) ? 'text-red-700' : 'text-slate-900'}`}>{isiSel(h)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {hutang.kas < 0 && hutang.laba >= 0 && <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">Dengan hutang, alat ini terlihat untung tetapi kas berkurang setiap bulan.</p>}
      <p className="text-xs text-slate-600">Alat bantu hitung, bukan jaminan untung. Pajak belum dihitung. Bunga memakai bulan pertama.</p>
    </div>
  );
}

type BarisBeli = { jenisId: string; merek: string; tipe: string; harga: string; jumlah: string };
const barisKosong = (): BarisBeli => ({ jenisId: '', merek: '', tipe: '', harga: '', jumlah: '1' });
type Dialog =
  | { jenis: 'rencana' } | { jenis: 'simulasi'; rencana: Rencana } | { jenis: 'beli'; rencana: Rencana | null }
  | { jenis: 'terima'; beli: Pembelian; baris: Baris; urutan: number } | { jenis: 'alasan'; beli: Pembelian; aksi: 'tolak' | 'batal' };

export default function BeliAlat({ jenis, hak, berubah }: { jenis: Jenis[]; hak: { pimpinan: boolean; setuju: boolean }; berubah: () => void }) {
  const { beri, tampil } = usePesan();
  const rencana = useMuat<Rencana[]>('/api/alat/rencana');
  const beli = useMuat<{ pembelian: Pembelian[]; ppn: boolean }>('/api/alat/pembelian');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [baris, setBaris] = useState<BarisBeli[]>([barisKosong()]);
  const [sibuk, setSibuk] = useState(false);
  const isi = (k: string) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const ubahBaris = (i: number, k: keyof BarisBeli) => (v: string) => setBaris((s) => s.map((b, n) => (n === i ? { ...b, [k]: v } : b)));
  const opsiJenis = [['', 'Pilih jenis'], ...jenis.map((j) => [String(j.id), j.nama] as const)] as const;

  const galat = rencana.galat ?? beli.galat;
  if (!rencana.data || !beli.data) return galat ? <Galat teks={galat} ulang={() => { void rencana.muat(); void beli.muat(); }} /> : <MemuatProgres teks="Memuat rencana beli..." />;

  const buka = (d: Dialog, awal: Record<string, string>) => { setF(awal); setDialog(d); };
  const simpan = async (url: string, body: object, sukses: string, method = 'POST') => {
    setSibuk(true);
    const h = await kirim(url, body, method);
    setSibuk(false);
    if (!h.ok) return beri(h.pesan || 'Gagal menyimpan', true);
    beri(sukses);
    setDialog(null);
    void rencana.muat();
    void beli.muat();
    berubah();
  };
  const bukaSimulasi = (r: Rencana) => buka({ jenis: 'simulasi', rencana: r }, {
    ...SIMULASI_KOSONG, umurBulan: String(jenis.find((j) => j.id === r.jenisId)?.umurBulan ?? ''),
    ...(r.simulasi ? Object.fromEntries(Object.entries(r.simulasi).map(([k, v]) => [k, String(v)])) : {}),
  });
  const bukaBeli = (r: Rencana | null) => {
    const s = r?.simulasi;
    setBaris([{ ...barisKosong(), jenisId: r ? String(r.jenisId) : '', tipe: r?.spesifikasi.slice(0, 100) ?? '', harga: s?.harga ? String(s.harga) : '' }]);
    buka({ jenis: 'beli', rencana: r }, {
      penjual: '', tanggal: hariIni(), sumberDana: 'sendiri', metode: 'transfer', dibayar: s?.uangMuka ? String(s.uangMuka) : '', ongkos: '', biayaLain: '', ppn: '',
      pemberi: '', bungaPersen: String(s?.bungaPersenTahun ?? ''), lamaBulan: String(s?.lamaBulan || ''), angsuranPertama: jatuhTempoKe(hariIni(), 2), noKontrak: '', biayaAdmin: '', jaminan: '',
    });
  };

  const total = baris.reduce((s, b) => s + (Number(b.harga) || 0) * (Number(b.jumlah) || 0), 0) + (Number(f.ongkos) || 0) + (Number(f.biayaLain) || 0) + (Number(f.ppn) || 0);
  const berhutang = ['bank', 'leasing', 'penjual'].includes(f.sumberDana);
  const sisaHutang = berhutang ? Math.max(0, total - (Number(f.dibayar) || 0)) : 0;
  const lama = Number(f.lamaBulan);
  const angsuran = sisaHutang > 0 && Number.isInteger(lama) && lama > 0 && lama <= 240 ? jadwalAngsuran(sisaHutang, Number(f.bungaPersen) || 0, lama)[0].jumlah : 0;

  const kirimDialog = () => {
    if (!dialog) return;
    if (dialog.jenis === 'rencana') return simpan('/api/alat/rencana', { jenisId: Number(f.jenisId), spesifikasi: f.spesifikasi, kondisi: f.kondisi, prioritas: Number(f.prioritas), alasan: f.alasan }, 'Rencana tersimpan');
    if (dialog.jenis === 'simulasi') return simpan('/api/alat/rencana', { id: dialog.rencana.id, aksi: 'simulasi', simulasi: angkaSimulasi(f) }, 'Simulasi tersimpan', 'PATCH');
    if (dialog.jenis === 'alasan') return simpan(`/api/alat/pembelian/${dialog.beli.id}`, { aksi: dialog.aksi, alasan: f.alasan }, dialog.aksi === 'tolak' ? 'Pembelian ditolak' : 'Pembelian dibatalkan');
    if (dialog.jenis === 'terima') {
      return simpan(`/api/alat/pembelian/${dialog.beli.id}`, {
        aksi: 'terima', barisId: dialog.baris.id, urutan: dialog.urutan, kondisi: f.kondisi, noSeri: f.noSeri, noMesin: f.noMesin, tahun: f.tahun, hourMeter: f.hourMeter, kilometer: f.kilometer,
        nilaiSisa: Number(f.nilaiSisa) || 0, umurBulan: Number(f.umurBulan),
      }, 'Alat diterima dan kartunya dibuat');
    }
    return simpan('/api/alat/pembelian', {
      rencanaId: dialog.rencana?.id ?? null, penjual: f.penjual, tanggal: f.tanggal, ongkos: Number(f.ongkos) || 0, biayaLain: Number(f.biayaLain) || 0, ppn: Number(f.ppn) || 0,
      dibayar: berhutang ? Number(f.dibayar) || 0 : total, metode: f.metode, sumberDana: f.sumberDana,
      baris: baris.map((b) => ({ jenisId: Number(b.jenisId), merek: b.merek, tipe: b.tipe, harga: Number(b.harga) || 0, jumlah: Number(b.jumlah) || 0 })),
      pinjaman: sisaHutang > 0 ? { pemberi: f.pemberi, noKontrak: f.noKontrak, bungaPersen: Number(f.bungaPersen) || 0, lamaBulan: lama, angsuranPertama: f.angsuranPertama, biayaAdmin: Number(f.biayaAdmin) || 0, jaminan: f.jaminan } : null,
    }, 'Pembelian diajukan. Uang dan hutang dicatat setelah disetujui Direktur Utama.');
  };
  const JUDUL = { rencana: 'Rencana beli baru', simulasi: 'Simulasi lunas atau hutang', beli: 'Ajukan pembelian alat', terima: 'Terima alat', alasan: dialog?.jenis === 'alasan' && dialog.aksi === 'tolak' ? 'Tolak pembelian' : 'Batalkan pembelian' };

  return (
    <div className="space-y-5">
      {tampil}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => bukaBeli(null)} className={tombolUtama}>Ajukan pembelian</button>
        <button type="button" onClick={() => buka({ jenis: 'rencana' }, { jenisId: '', spesifikasi: '', kondisi: 'bekas', prioritas: '2', alasan: '' })} className={tombolKedua}>Tambah rencana</button>
      </div>

      <section aria-label="Pembelian alat" className="space-y-2">
        <h2 className="text-sm font-black text-slate-900">Pembelian</h2>
        {beli.data.pembelian.length === 0 && <Kosong>Belum ada pembelian alat.</Kosong>}
        {beli.data.pembelian.map((b) => {
          const [teks, warna] = STATUS[b.status] ?? [b.status, 'abu'];
          const adaUnit = b.baris.some((r) => r.unit.length > 0);
          return (
            <article key={b.id} className={`${kartu} space-y-3`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm"><span className="block font-black text-slate-900">{b.nomor} dari {b.penjual}</span><span className="text-slate-600">{formatTanggal(b.tanggal)}, diajukan {b.diajukanOleh}</span></p>
                <Lencana warna={warna}>{teks}</Lencana>
              </div>
              <p className="text-sm tabular-nums text-slate-700">Total {formatRupiah(b.total)}, dibayar {formatRupiah(b.dibayar)}{b.total > b.dibayar && `, hutang ${formatRupiah(b.total - b.dibayar)}`}</p>
              {b.alasanTolak && <p className="text-sm text-red-800">Alasan: {b.alasanTolak}</p>}
              <ul className="space-y-2">
                {b.baris.map((r) => {
                  const perlu = r.pola === 'jumlah' ? 1 : r.jumlah;
                  const berikut = Array.from({ length: perlu }, (_, i) => i + 1).find((n) => !r.unit.some((u) => u.urutan === n));
                  return (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm">
                      <span><span className="font-bold text-slate-900">{r.jumlah.toLocaleString('id-ID')} {r.jenis} {r.merek} {r.tipe}</span>{r.unit.length > 0 && <span className="block text-slate-600">Diterima: {r.unit.map((u, i) => <span key={u.kode}>{i > 0 && ', '}<Link href={`/alat/${u.kode}`} className="font-bold text-emerald-800 underline">{u.kode}</Link></span>)}</span>}</span>
                      {b.status === 'dibukukan' && berikut && hak.pimpinan && (
                        <button type="button" className={tombolUtama} onClick={() => buka({ jenis: 'terima', beli: b, baris: r, urutan: berikut }, { kondisi: 'bekas', noSeri: '', noMesin: '', tahun: '', hourMeter: '', kilometer: '', nilaiSisa: '', umurBulan: String(r.umurBulan ?? '') })}>
                          {r.pola === 'jumlah' ? 'Terima barang' : `Terima unit ${berikut} dari ${perlu}`}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {hak.setuju && b.status === 'diajukan' && (
                <div className="flex gap-2">
                  <button type="button" disabled={sibuk} onClick={() => confirm(`Setujui ${b.nomor}? Uang keluar ${formatRupiah(b.dibayar)} dan hutang ${formatRupiah(b.total - b.dibayar)} langsung dibukukan.`) && void simpan(`/api/alat/pembelian/${b.id}`, { aksi: 'setujui' }, `${b.nomor} disetujui dan dibukukan`)} className={tombolUtama}>Setujui</button>
                  <button type="button" disabled={sibuk} onClick={() => buka({ jenis: 'alasan', beli: b, aksi: 'tolak' }, { alasan: '' })} className={tombolKedua}>Tolak</button>
                </div>
              )}
              {hak.setuju && b.status === 'dibukukan' && !adaUnit && <button type="button" onClick={() => buka({ jenis: 'alasan', beli: b, aksi: 'batal' }, { alasan: '' })} className="h-11 rounded-xl px-3 text-sm font-bold text-red-700 hover:bg-red-50">Batalkan pembelian</button>}
            </article>
          );
        })}
      </section>

      <section aria-label="Rencana beli" className="space-y-2">
        <h2 className="text-sm font-black text-slate-900">Rencana beli</h2>
        {rencana.data.length === 0 && <Kosong>Belum ada rencana. Catat alat yang sering ditanya pelanggan tetapi belum dimiliki.</Kosong>}
        {rencana.data.map((r) => (
          <article key={r.id} className={`${kartu} space-y-3`}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm"><span className="block font-black text-slate-900">{r.jenis} {r.spesifikasi}</span><span className="text-slate-600">{r.kondisi === 'baru' ? 'Baru' : 'Bekas'}, permintaan yang ditolak: {r.permintaanDitolak}{r.alasan && `. ${r.alasan}`}</span></p>
              <Lencana warna={r.prioritas === 1 ? 'merah' : r.prioritas === 2 ? 'kuning' : 'abu'}>{['', 'Penting', 'Sedang', 'Nanti'][r.prioritas]}</Lencana>
            </div>
            {r.diajukan ? <p className="text-sm text-slate-700">Sudah diajukan: {r.diajukan}</p> : (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => bukaSimulasi(r)} className={tombolKedua}>Simulasi</button>
                <button type="button" onClick={() => bukaBeli(r)} className={tombolKedua}>Ajukan pembelian</button>
                <button type="button" disabled={sibuk} onClick={() => void simpan('/api/alat/rencana', { id: r.id, aksi: 'ditolak' }, 'Permintaan dicatat', 'PATCH')} className={tombolKedua}>Ada yang minta</button>
                <button type="button" disabled={sibuk} onClick={() => confirm('Hapus rencana ini?') && void simpan('/api/alat/rencana', { id: r.id, aksi: 'batal' }, 'Rencana dihapus', 'PATCH')} className="h-11 rounded-xl px-3 text-sm font-bold text-red-700 hover:bg-red-50">Hapus</button>
              </div>
            )}
          </article>
        ))}
      </section>

      {dialog && (
        <Formulir
          judul={JUDUL[dialog.jenis]} sibuk={sibuk} tutup={() => setDialog(null)} simpan={() => void kirimDialog()}
          sub={dialog.jenis === 'terima' ? `${dialog.baris.jenis} ${dialog.baris.merek} ${dialog.baris.tipe}` : dialog.jenis === 'simulasi' ? `${dialog.rencana.jenis} ${dialog.rencana.spesifikasi}` : dialog.jenis === 'alasan' ? dialog.beli.nomor : undefined}
          tombol={dialog.jenis === 'beli' ? 'Ajukan' : dialog.jenis === 'terima' ? 'Terima' : 'Simpan'}
        >
          {dialog.jenis === 'rencana' && (
            <>
              <Pilihan nama="Jenis alat" nilai={f.jenisId} ubah={isi('jenisId')} opsi={opsiJenis} wajib />
              <Isian nama="Spesifikasi" nilai={f.spesifikasi} ubah={isi('spesifikasi')} petunjuk="Contoh: kelas 5 ton" />
              <Pilihan nama="Kondisi" nilai={f.kondisi} ubah={isi('kondisi')} opsi={[['bekas', 'Bekas'], ['baru', 'Baru']]} />
              <Pilihan nama="Prioritas" nilai={f.prioritas} ubah={isi('prioritas')} opsi={[['1', 'Penting'], ['2', 'Sedang'], ['3', 'Nanti']]} />
              <Isian nama="Alasan (boleh kosong)" nilai={f.alasan} ubah={isi('alasan')} />
            </>
          )}
          {dialog.jenis === 'simulasi' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {ISIAN_SIMULASI.map(([k, nama, tipe]) => (tipe === 'rp' ? <IsianRupiah key={k} nama={nama} nilai={f[k]} ubah={isi(k)} /> : <Isian key={k} nama={nama} nilai={f[k]} ubah={isi(k)} jenis="number" min={0} maks={k === 'bungaPersenTahun' ? 100 : 720} langkah={k === 'bungaPersenTahun' ? 'any' : '1'} />))}
              </div>
              <TabelSimulasi isi={angkaSimulasi(f)} />
            </>
          )}
          {dialog.jenis === 'alasan' && <Isian nama="Alasan" nilai={f.alasan} ubah={isi('alasan')} wajib />}
          {dialog.jenis === 'beli' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Isian nama="Penjual" nilai={f.penjual} ubah={isi('penjual')} wajib />
                <Isian nama="Tanggal beli" nilai={f.tanggal} ubah={isi('tanggal')} jenis="date" maks={hariIni()} wajib />
              </div>
              {baris.map((b, i) => (
                <fieldset key={i} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
                  <legend className="px-1 text-xs font-bold text-slate-700">Alat {baris.length > 1 ? i + 1 : ''}</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Pilihan nama="Jenis" nilai={b.jenisId} ubah={ubahBaris(i, 'jenisId')} opsi={opsiJenis} wajib />
                    <Isian nama="Jumlah" nilai={b.jumlah} ubah={ubahBaris(i, 'jumlah')} jenis="number" min={1} wajib />
                    <Isian nama="Merek" nilai={b.merek} ubah={ubahBaris(i, 'merek')} />
                    <Isian nama="Tipe" nilai={b.tipe} ubah={ubahBaris(i, 'tipe')} />
                  </div>
                  <IsianRupiah nama="Harga satuan" nilai={b.harga} ubah={ubahBaris(i, 'harga')} wajib />
                  {baris.length > 1 && <button type="button" onClick={() => setBaris((s) => s.filter((_, n) => n !== i))} className="h-11 text-sm font-bold text-red-700">Hapus baris</button>}
                </fieldset>
              ))}
              <button type="button" onClick={() => setBaris((s) => [...s, barisKosong()])} className={tombolKedua}>Tambah jenis alat lain</button>
              <details className="rounded-xl border border-slate-200 bg-white p-3">
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-slate-800">Ongkos kirim dan biaya lain</summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <IsianRupiah nama="Ongkos kirim" nilai={f.ongkos} ubah={isi('ongkos')} />
                  <IsianRupiah nama="Biaya sampai siap pakai" nilai={f.biayaLain} ubah={isi('biayaLain')} />
                  {beli.data.ppn && <IsianRupiah nama="PPN" nilai={f.ppn} ubah={isi('ppn')} />}
                </div>
              </details>
              <div className="grid gap-3 sm:grid-cols-2">
                <Pilihan nama="Uang dari" nilai={f.sumberDana} ubah={isi('sumberDana')} opsi={SUMBER} />
                <Pilihan nama="Dibayar lewat" nilai={f.metode} ubah={isi('metode')} opsi={METODE} />
              </div>
              {berhutang && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
                  <IsianRupiah nama="Uang muka" nilai={f.dibayar} ubah={isi('dibayar')} bantuan="Kosongkan bila tanpa uang muka" />
                  <div className="grid gap-3 sm:grid-cols-2">
                    {f.sumberDana !== 'penjual' && <Isian nama="Pemberi pinjaman" nilai={f.pemberi} ubah={isi('pemberi')} wajib />}
                    <Isian nama="Bunga per tahun (%)" nilai={f.bungaPersen} ubah={isi('bungaPersen')} jenis="number" min={0} maks={100} langkah="any" bantuan="0 bila tanpa bunga" />
                    <Isian nama="Lama cicilan (bulan)" nilai={f.lamaBulan} ubah={isi('lamaBulan')} jenis="number" min={1} maks={240} wajib />
                    <Isian nama="Angsuran pertama" nilai={f.angsuranPertama} ubah={isi('angsuranPertama')} jenis="date" wajib />
                  </div>
                  <details>
                    <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-slate-800">Isian lain</summary>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      <Isian nama="Nomor kontrak" nilai={f.noKontrak} ubah={isi('noKontrak')} />
                      <IsianRupiah nama="Biaya administrasi" nilai={f.biayaAdmin} ubah={isi('biayaAdmin')} />
                      <Isian nama="Jaminan" nilai={f.jaminan} ubah={isi('jaminan')} petunjuk="Contoh: BPKB, alat itu sendiri" />
                    </div>
                  </details>
                </div>
              )}
              <div aria-live="polite" className="rounded-xl bg-slate-900 p-3 text-sm tabular-nums text-white">
                <p className="flex justify-between gap-3"><span>Total harga alat</span><strong>{formatRupiah(total)}</strong></p>
                {berhutang && <p className="mt-1 flex justify-between gap-3"><span>Sisa hutang</span><strong>{formatRupiah(sisaHutang)}</strong></p>}
                {angsuran > 0 && <p className="mt-1 flex justify-between gap-3"><span>Angsuran per bulan</span><strong>{formatRupiah(angsuran)}</strong></p>}
              </div>
            </>
          )}
          {dialog.jenis === 'terima' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Pilihan nama="Kondisi" nilai={f.kondisi} ubah={isi('kondisi')} opsi={[['bekas', 'Bekas'], ['baru', 'Baru']]} />
                <Isian nama="Umur pakai (bulan)" nilai={f.umurBulan} ubah={isi('umurBulan')} jenis="number" min={1} maks={600} wajib bantuan="Dipakai untuk menghitung penyusutan" />
                {dialog.baris.pola !== 'jumlah' && <Isian nama="Nomor seri" nilai={f.noSeri} ubah={isi('noSeri')} />}
                <IsianRupiah nama="Perkiraan harga jual nanti" nilai={f.nilaiSisa} ubah={isi('nilaiSisa')} bantuan="Boleh 0" />
              </div>
              {dialog.baris.pola !== 'jumlah' && (
                <details className="rounded-xl border border-slate-200 bg-white p-3">
                  <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-slate-800">Isian lain</summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <Isian nama="Nomor mesin" nilai={f.noMesin} ubah={isi('noMesin')} />
                    <Isian nama="Tahun" nilai={f.tahun} ubah={isi('tahun')} jenis="number" min={1950} />
                    <Isian nama="Hour meter" nilai={f.hourMeter} ubah={isi('hourMeter')} jenis="number" min={0} />
                    <Isian nama="Kilometer" nilai={f.kilometer} ubah={isi('kilometer')} jenis="number" min={0} />
                  </div>
                </details>
              )}
            </>
          )}
        </Formulir>
      )}
    </div>
  );
}

'use client';

// Dokumen sewa ukuran A4, dicetak atau disimpan sebagai PDF lewat dialog cetak browser.
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { getIdentitasPerusahaan, type IdentitasPerusahaan } from '@/shared/lib/identitas-perusahaan';
import { GOLONGAN, SATUAN_TARIF, SEBAB_HENTI } from '@/shared/lib/sewa-hitung';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { Galat, tombolKedua, tombolUtama, useMuat } from './bersama';
import type { Kontrak, Serah, Tagihan, Uang, UnitKontrak } from './potongan';

const angka = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
const namaAlat = (u: { kode: string; merek: string; tipe: string; jenis?: string }) => [u.kode, u.jenis, u.merek, u.tipe].filter(Boolean).join(' ');

/** Kop surat dan aturan cetak. Isi menerima identitas agar nama usaha di badan dokumen sama dengan kopnya. */
export function LembarCetak({ tutup, children }: { tutup: () => void; children: (toko: IdentitasPerusahaan) => ReactNode }) {
  const [toko, setToko] = useState<IdentitasPerusahaan | null>(null);
  useEffect(() => {
    let batal = false;
    void getIdentitasPerusahaan('SEWA').then((t) => !batal && setToko(t));
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && tutup();
    window.addEventListener('keydown', esc);
    return () => {
      batal = true;
      window.removeEventListener('keydown', esc);
    };
  }, [tutup]);
  return createPortal(
    <div data-cetak-a4 role="dialog" aria-modal="true" aria-label="Dokumen" className="fixed inset-0 z-[70] overflow-auto bg-slate-200 p-3 sm:p-6">
      <style>{`@media print {
        @page { size: A4; margin: 14mm; }
        html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
        body > *:not([data-cetak-a4]) { display: none !important; }
        [data-cetak-a4] { position: static !important; padding: 0 !important; overflow: visible !important; background: #fff !important; }
        [data-cetak-a4] .kertas { width: auto !important; min-height: 0 !important; padding: 0 !important; margin: 0 !important; box-shadow: none !important; }
        [data-cetak-a4] .kertas + .kertas { break-before: page; }
      }
      [data-cetak-a4] .kertas { font: 10pt/1.45 Arial, Helvetica, sans-serif; color: #000; background: #fff; }
      [data-cetak-a4] .kertas :is(h1, h2, p, td, th, dt, dd, li) { color: #000; }
      [data-cetak-a4] .kertas table { width: 100%; border-collapse: collapse; margin: 3mm 0; }
      [data-cetak-a4] .kertas :is(th, td) { border: 1px solid #555; padding: 1.2mm 2mm; text-align: left; vertical-align: top; }
      [data-cetak-a4] .kertas th { background: #eee; font-weight: 700; }
      [data-cetak-a4] .kertas .kanan { text-align: right; white-space: nowrap; }
      [data-cetak-a4] .kertas :is(tr, .utuh) { break-inside: avoid; }
      [data-cetak-a4] .kertas thead { display: table-header-group; }`}</style>
      <div className="sticky top-0 z-10 mx-auto mb-3 flex max-w-[210mm] justify-end gap-2 print:hidden">
        <button type="button" autoFocus onClick={tutup} className={tombolKedua}>Tutup</button>
        <button type="button" disabled={!toko} onClick={() => window.print()} className={tombolUtama}>Cetak atau simpan PDF</button>
      </div>
      {toko ? children(toko) : <MemuatProgres teks="Menyiapkan dokumen..." />}
    </div>,
    document.body
  );
}

export function Kertas({ toko, judul, nomor, children }: { toko: IdentitasPerusahaan; judul: string; nomor?: string; children: ReactNode }) {
  return (
    <article className="kertas mx-auto mb-4 min-h-[297mm] w-[210mm] p-[14mm] shadow-lg">
      <header className="flex items-center gap-[4mm] border-b-2 border-black pb-[3mm]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {toko.logo && <img src={toko.logo} alt="" className="h-[16mm] w-[16mm] object-contain" />}
        <div>
          <p className="text-[13pt] font-bold">{toko.namaPerusahaan}</p>
          <p>{toko.alamat}</p>
          <p>{[toko.telepon && `Telp ${toko.telepon}`, toko.email, toko.npwp && `NPWP ${toko.npwp}`].filter(Boolean).join(' | ')}</p>
        </div>
      </header>
      <h1 className="mt-[5mm] text-center text-[13pt] font-bold uppercase">{judul}</h1>
      <p className="mb-[4mm] text-center">{nomor && `Nomor: ${nomor}`}</p>
      {children}
    </article>
  );
}

export const Data = ({ isi }: { isi: (readonly [string, ReactNode] | false | null | undefined)[] }) => (
  <dl className="grid grid-cols-[38mm_1fr] gap-x-[2mm]">{isi.filter((x) => !!x).map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>: {v}</dd></div>)}</dl>
);

export const Paraf = ({ kiri, kanan, meterai }: { kiri: readonly [string, string, string?]; kanan: readonly [string, string, string?]; meterai?: boolean }) => (
  <div className="utuh mt-[10mm] grid grid-cols-2 gap-[10mm] text-center">
    {[kiri, kanan].map(([peran, nama, foto], i) => (
      <div key={peran}>
        <p>{peran}</p>
        <div className="flex h-[24mm] items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {foto ? <img src={`/api/sewa/foto/${foto}`} alt={`Tanda tangan ${nama}`} className="max-h-[22mm]" /> : meterai && i === 1 && <span className="flex h-[18mm] w-[26mm] items-center justify-center border border-dashed border-black text-[8pt]">Meterai 10000</span>}
        </div>
        <p className="font-bold">( {nama || '................................'} )</p>
      </div>
    ))}
  </div>
);

const ttd = (s: Serah, jenis: string) => s.foto.find((f) => f.jenis === jenis)?.id;
export const FotoCetak = ({ foto, nama }: { foto: { id: string; jenis: string }[]; nama: string }) => {
  const tampil = foto.filter((f) => f.jenis === 'foto');
  return tampil.length ? (
    <div className="utuh my-[3mm]">
      <p className="font-bold">Foto {nama}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div className="flex flex-wrap gap-[2mm]">{tampil.map((f, i) => <img key={f.id} src={`/api/sewa/foto/${f.id}`} alt={`${nama} ${i + 1}`} className="h-[42mm] object-contain" />)}</div>
    </div>
  ) : null;
};

/** `sampai` = akhir kontrak: alat yang kembali lebih awal tetap dicetak dengan masa sewa yang disepakati. */
function TabelAlat({ unit, sampai }: { unit: UnitKontrak[]; sampai: string }) {
  return (
    <table>
      <thead><tr><th>Alat</th><th>Jumlah</th><th>Masa sewa</th><th className="kanan">Tarif</th><th>Minimum</th><th className="kanan">Antar</th><th className="kanan">Jemput</th></tr></thead>
      <tbody>
        {unit.map((u) => (
          <tr key={u.id}>
            <td><b>{namaAlat(u)}</b>{u.noSeri && <><br />No. seri {u.noSeri}</>}{u.denganOperator && <><br />Termasuk operator</>}{u.perlengkapan.length > 0 && <><br />Perlengkapan: {u.perlengkapan.map((p) => `${p.nama} ${p.jumlah}`).join(', ')}</>}</td>
            <td>{u.jumlah}</td><td>{formatTanggal(u.mulai)} sampai {formatTanggal(u.status === 'kembali' && !u.hentiPada ? sampai : u.selesai)}</td><td className="kanan">{formatRupiah(u.tarif)}<br />{SATUAN_TARIF[u.satuan]}</td><td>{u.minimum ? `${angka(u.minimum)} ${u.satuan}` : '-'}</td>
            <td className="kanan">{formatRupiah(u.mobilisasi)}</td><td className="kanan">{formatRupiah(u.demobilisasi)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ketentuan = (k: Kontrak, uang: Uang) => [
  `Uang titipan ${uang.deposit ? `${formatRupiah(uang.deposit)}, diterima sebelum alat keluar dan dikembalikan setelah alat kembali, diperiksa, dan tagihan lunas` : 'tidak diminta'}.`,
  `Tagihan dibayar paling lambat ${k.tempoHari} hari setelah tanggal tagihan.`,
  `BBM selama pemakaian ditanggung ${k.bbm === 'penyewa' ? 'Penyewa' : 'Pemilik'}.`,
  `Jam berhenti karena hujan atau menunggu ${k.hujanDitagih ? 'tetap ditagih' : 'tidak ditagih'}. Jam berhenti karena alat rusak tidak ditagih.`,
  k.hentiTagih === 'tiba' ? 'Hitungan sewa berhenti saat alat tiba di gudang Pemilik.' : 'Hitungan sewa berhenti pada tanggal Penyewa memberi tahu selesai.',
  ...(uang.dendaPerHari ? [`Keterlambatan pengembalian dikenakan denda ${formatRupiah(uang.dendaPerHari)} per hari di luar sewa yang tetap berjalan.`] : []),
  ...(uang.pajak.ppn ? ['Harga belum termasuk PPN.'] : []),
];
const daftarKetentuan = (k: Kontrak, uang: Uang) => <ol className="list-decimal pl-[6mm]">{ketentuan(k, uang).map((t) => <li key={t}>{t}</li>)}</ol>;
const pihak = (k: Kontrak) => [['Penyewa', k.pelanggan], ['Alamat', k.alamatPelanggan || '-'], ['Telepon', k.telepon || '-'], ['Lokasi kerja', [k.proyek, k.alamat].filter(Boolean).join(', ') || '-']] as const;

export type PilihDokumen = { jenis: 'penawaran' } | { jenis: 'kontrak' } | { jenis: 'timesheet' } | { jenis: 'serah'; id: string } | { jenis: 'rusak'; id: string } | { jenis: 'uang'; id: string } | { jenis: 'tagihan'; id: string };

export default function Dokumen({ k, pilih, tutup }: { k: Kontrak; pilih: PilihDokumen; tutup: () => void }) {
  return (
    <LembarCetak tutup={tutup}>
      {(toko) => {
        const uang = k.uang;
        if (pilih.jenis === 'penawaran' && uang) return <Penawaran k={k} uang={uang} toko={toko} />;
        if (pilih.jenis === 'kontrak' && uang) return <Perjanjian k={k} uang={uang} toko={toko} />;
        if (pilih.jenis === 'timesheet') return <Timesheet k={k} toko={toko} />;
        if (pilih.jenis === 'serah') { const s = k.serah.find((x) => x.id === pilih.id); return s ? <BeritaAcara k={k} s={s} toko={toko} /> : null; }
        if (pilih.jenis === 'rusak') return <Kerusakan k={k} id={pilih.id} toko={toko} />;
        if (pilih.jenis === 'uang' && uang) return <Kuitansi k={k} uang={uang} id={pilih.id} toko={toko} />;
        if (pilih.jenis === 'tagihan') return <CetakTagihan noFaktur={pilih.id} toko={toko} />;
        return null;
      }}
    </LembarCetak>
  );
}

function Penawaran({ k, uang, toko }: { k: Kontrak; uang: Uang; toko: IdentitasPerusahaan }) {
  const material = uang.material.reduce((s, m) => s + (m.harga ?? 0) * m.qty, 0);
  return (
    <Kertas toko={toko} judul="Surat Penawaran" nomor={k.noPenawaran}>
      <Data isi={[['Tanggal', formatTanggal(k.tanggal)], ...pihak(k), ['Masa sewa', `${formatTanggal(k.mulai)} sampai ${formatTanggal(k.selesai)}`], k.berlakuSampai ? ['Berlaku sampai', formatTanggal(k.berlakuSampai)] : null]} />
      <TabelAlat unit={k.unit} sampai={k.selesai} />
      {uang.material.length > 0 && (
        <table>
          <thead><tr><th>Material</th><th>Jumlah</th><th className="kanan">Harga</th><th className="kanan">Total</th></tr></thead>
          <tbody>{uang.material.map((m, i) => <tr key={i}><td>{m.namaBarang}</td><td>{angka(m.qty)} {m.satuan}</td><td className="kanan">{m.harga === null ? 'Harga berlaku' : formatRupiah(m.harga)}</td><td className="kanan">{m.harga === null ? '-' : formatRupiah(m.harga * m.qty)}</td></tr>)}</tbody>
        </table>
      )}
      <p className="text-right font-bold">Perkiraan seluruhnya {formatRupiah(uang.perkiraan + material)}</p>
      <p className="mt-[3mm] font-bold">Ketentuan</p>
      {daftarKetentuan(k, uang)}
      {k.catatan && <p className="mt-[3mm]">Catatan: {k.catatan}</p>}
      <Paraf kiri={[`Hormat kami, ${toko.namaPerusahaan}`, k.createdBy]} kanan={['Disetujui penyewa', '']} />
    </Kertas>
  );
}

function Perjanjian({ k, uang, toko }: { k: Kontrak; uang: Uang; toko: IdentitasPerusahaan }) {
  return (
    <>
      <Kertas toko={toko} judul="Surat Perjanjian Sewa Alat" nomor={k.noKontrak ?? '-'}>
        <p>Pada tanggal {formatTanggal(k.disetujuiPada)}, {toko.namaPerusahaan}, beralamat di {toko.alamat || '-'}, selanjutnya disebut Pemilik, dan pihak di bawah ini, selanjutnya disebut Penyewa, sepakat mengadakan perjanjian sewa alat.</p>
        <div className="my-[3mm]"><Data isi={[...pihak(k), ['Jangka waktu', `${formatTanggal(k.mulai)} sampai ${formatTanggal(k.selesai)}`]]} /></div>
        <TabelAlat unit={k.unit.filter((u) => u.status !== 'batal')} sampai={k.selesai} />
        <p className="font-bold">Ketentuan khusus</p>
        {daftarKetentuan(k, uang)}
        {uang.pasal.split(/\n\s*\n/).map((p, i) => { const [judul, ...isi] = p.trim().split('\n'); return isi.length ? <section key={i} className="utuh mt-[3mm]"><p className="font-bold">{judul}</p><p className="whitespace-pre-line text-justify">{isi.join('\n')}</p></section> : <p key={i} className="mt-[3mm] whitespace-pre-line text-justify">{judul}</p>; })}
        <Paraf meterai kiri={['Pemilik', '']} kanan={['Penyewa', '']} />
      </Kertas>
      {k.adendum.map((a) => (
        <Kertas key={a.id} toko={toko} judul={`Adendum ${a.urut}`} nomor={`${k.noKontrak}/ADD-${a.urut}`}>
          <p>Pada tanggal {formatTanggal(a.pada)}, Pemilik dan Penyewa ({k.pelanggan}) sepakat mengubah Surat Perjanjian Sewa Alat nomor {k.noKontrak} sebagai berikut:</p>
          <p className="my-[4mm] font-bold">{a.uraian}.</p>
          <p>Ketentuan lain dalam perjanjian tetap berlaku.</p>
          <Paraf meterai kiri={['Pemilik', '']} kanan={['Penyewa', '']} />
        </Kertas>
      ))}
    </>
  );
}

function BeritaAcara({ k, s, toko }: { k: Kontrak; s: Serah; toko: IdentitasPerusahaan }) {
  const masuk = s.arah === 'masuk';
  return (
    <Kertas toko={toko} judul={`Berita Acara Serah Terima Alat ${masuk ? 'Kembali' : 'Keluar'}`} nomor={s.nomor}>
      <Data isi={[['Tanggal', formatTanggal(s.tanggal)], ['Kontrak', k.nomor], ...pihak(k)]} />
      <table>
        <thead><tr><th>Alat</th><th>Jumlah</th><th>Hour meter</th><th>Kilometer</th><th>BBM</th><th>Kondisi dan perlengkapan</th></tr></thead>
        <tbody>
          {s.unit.map((u) => {
            const buruk = u.periksa.filter((p) => !p.baik).map((p) => p.nama);
            return (
              <tr key={u.id}>
                <td><b>{namaAlat(u)}</b></td><td>{masuk ? u.jumlah - (u.inspeksiPada ? 0 : u.jumlahHilang) : u.jumlah}{masuk && u.jumlahHilang > 0 && <><br />Hilang {u.jumlahHilang}</>}</td><td>{u.hourMeter === null ? '-' : angka(u.hourMeter)}</td><td>{u.kilometer === null ? '-' : angka(u.kilometer)}</td><td>{u.bbm === null ? '-' : `${u.bbm}%`}</td>
                <td>{buruk.length ? `Tidak baik: ${buruk.join(', ')}` : 'Semua butir pemeriksaan baik'}{u.perlengkapan.length > 0 && <><br />{u.perlengkapan.map((p) => `${p.nama} ${masuk ? `${p.ada} dari ${p.jumlah}` : p.jumlah}`).join(', ')}</>}{u.catatan && <><br />{u.catatan}</>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {s.catatan && <p>Catatan: {s.catatan}</p>}
      <p>{masuk ? 'Alat di atas telah dikembalikan Penyewa dan diterima Pemilik. Kerusakan yang ditemukan saat pemeriksaan dicatat dalam berita acara tersendiri.' : 'Alat di atas telah diserahkan Pemilik dan diterima Penyewa dalam keadaan sebagaimana tercantum.'}</p>
      <Paraf kiri={[masuk ? 'Diterima petugas' : 'Diserahkan petugas', s.petugas, ttd(s, 'ttd_petugas')]} kanan={['Wakil penyewa', s.penerima, ttd(s, 'ttd_penyewa')]} />
      {s.unit.map((u) => <FotoCetak key={u.id} foto={u.foto} nama={u.kode} />)}
    </Kertas>
  );
}

function Kerusakan({ k, id, toko }: { k: Kontrak; id: string; toko: IdentitasPerusahaan }) {
  const s = k.serah.find((x) => x.unit.some((u) => u.id === id));
  const u = s?.unit.find((x) => x.id === id);
  if (!s || !u?.noBar) return null;
  const berbiaya = u.temuan.some((t) => t.biaya !== undefined);
  return (
    <Kertas toko={toko} judul="Berita Acara Kerusakan atau Kehilangan" nomor={u.noBar}>
      <Data isi={[['Tanggal periksa', formatTanggal(u.inspeksiPada)], ['Kontrak', k.nomor], ['Alat', namaAlat(u)], ['Dikembalikan', `${formatTanggal(s.tanggal)} (${s.nomor})`], ...pihak(k)]} />
      <table>
        <thead><tr><th>Temuan</th><th>Golongan</th>{berbiaya && <th className="kanan">Ganti rugi</th>}</tr></thead>
        <tbody>{u.temuan.map((t) => <tr key={t.id}><td>{t.uraian}</td><td>{GOLONGAN[t.golongan]}</td>{berbiaya && <td className="kanan">{t.biaya ? formatRupiah(t.biaya) : '-'}</td>}</tr>)}</tbody>
      </table>
      <p>Kerusakan lama dan aus wajar ditanggung Pemilik. Kerusakan baru dan kehilangan ditanggung Penyewa sesuai perjanjian.</p>
      <Paraf kiri={['Diperiksa oleh', u.inspeksiOleh ?? '']} kanan={['Penyewa', '']} />
      {u.temuan.map((t) => <FotoCetak key={t.id} foto={t.foto} nama={t.uraian} />)}
    </Kertas>
  );
}

function Timesheet({ k, toko }: { k: Kontrak; toko: IdentitasPerusahaan }) {
  return (
    <>
      {k.unit.filter((u) => k.timesheet.some((t) => t.kontrakUnitId === u.id)).map((u) => {
        const baris = k.timesheet.filter((t) => t.kontrakUnitId === u.id);
        return (
          <Kertas key={u.id} toko={toko} judul="Timesheet dan Berita Acara Pemakaian Alat" nomor={k.noTimesheet ?? '-'}>
            <Data isi={[['Kontrak', k.nomor], ['Alat', namaAlat(u)], ...pihak(k)]} />
            <table>
              <thead><tr><th>Tanggal</th><th>HM awal</th><th>HM akhir</th><th>Jam kerja</th><th>Berhenti</th><th>Operator</th><th>Paraf penyewa</th></tr></thead>
              <tbody>
                {baris.map((t) => <tr key={t.id}><td>{formatTanggal(t.tanggal, { month: 'short' })}</td><td>{t.hmAwal === null ? '-' : angka(t.hmAwal)}</td><td>{t.hmAkhir === null ? '-' : angka(t.hmAkhir)}</td><td>{angka(t.jamKerja)}</td><td>{t.jamHenti > 0 ? `${angka(t.jamHenti)} jam, ${SEBAB_HENTI[t.sebab!]}` : '-'}{t.catatan && <><br />{t.catatan}</>}</td><td>{t.operator}</td><td>{t.paraf}</td></tr>)}
                <tr><td colSpan={3}><b>Jumlah</b></td><td><b>{angka(baris.reduce((s, t) => s + t.jamKerja, 0))}</b></td><td><b>{angka(baris.reduce((s, t) => s + t.jamHenti, 0))}</b></td><td colSpan={2} /></tr>
              </tbody>
            </table>
            <Paraf kiri={['Petugas', '']} kanan={['Wakil penyewa', '']} />
          </Kertas>
        );
      })}
    </>
  );
}

function Kuitansi({ k, uang, id, toko }: { k: Kontrak; uang: Uang; id: string; toko: IdentitasPerusahaan }) {
  const t = uang.titipan.find((x) => x.id === id);
  if (!t) return null;
  const nama = t.jenis === 'deposit' ? 'uang titipan (bukan pembayaran sewa)' : 'sewa dibayar di muka';
  const terima = t.arah === 'masuk';
  return (
    <Kertas toko={toko} judul={terima ? 'Kuitansi' : 'Bukti Pengembalian Uang'} nomor={t.nomor}>
      <Data isi={[['Tanggal', formatTanggal(t.tanggal)], [terima ? 'Diterima dari' : 'Dikembalikan kepada', k.pelanggan], ['Jumlah', <b key="j">{formatRupiah(t.jumlah)}</b>], ['Untuk', `${nama}, kontrak ${k.nomor}`], ['Cara bayar', t.metode === 'tunai' ? 'Tunai' : 'Transfer bank']]} />
      {t.batalPada && <p className="mt-[3mm] font-bold">DIBATALKAN {formatTanggal(t.batalPada)}</p>}
      <Paraf meterai={t.jumlah > 5_000_000} kiri={[terima ? 'Penyetor' : 'Penerima', '']} kanan={[terima ? 'Penerima' : 'Yang menyerahkan', t.oleh]} />
    </Kertas>
  );
}

function CetakTagihan({ noFaktur, toko }: { noFaktur: string; toko: IdentitasPerusahaan }) {
  const { data: t, galat, muat } = useMuat<Tagihan>(`/api/sewa/tagihan/${encodeURIComponent(noFaktur)}`);
  if (!t) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat tagihan..." />;
  return (
    <Kertas toko={toko} judul="Tagihan Sewa" nomor={t.noFaktur}>
      <Data isi={[['Tanggal', formatTanggal(t.tanggal)], ['Jatuh tempo', formatTanggal(t.jatuhTempo)], ['Kepada', t.pelanggan], ['Alamat', t.alamat || '-'], ['Kontrak', t.noKontrak ?? '-'], t.proyek ? ['Proyek', t.proyek] : null]} />
      <table>
        <thead><tr><th>Uraian</th><th className="kanan">Jumlah</th><th className="kanan">Harga</th><th className="kanan">Total</th></tr></thead>
        <tbody>
          {t.baris.map((b, i) => <tr key={i}><td>{b.uraian}</td><td className="kanan">{angka(b.qty)} {b.satuan}</td><td className="kanan">{formatRupiah(b.harga)}</td><td className="kanan">{formatRupiah(b.total)}</td></tr>)}
          <tr><td colSpan={3} className="kanan">Jumlah</td><td className="kanan">{formatRupiah(t.subtotal)}</td></tr>
          {t.ppn > 0 && <tr><td colSpan={3} className="kanan">PPN</td><td className="kanan">{formatRupiah(t.ppn)}</td></tr>}
          <tr><td colSpan={3} className="kanan"><b>Total tagihan</b></td><td className="kanan"><b>{formatRupiah(t.total)}</b></td></tr>
          {t.dibayar > 0 && <tr><td colSpan={3} className="kanan">Sudah dibayar</td><td className="kanan">{formatRupiah(t.dibayar)}</td></tr>}
          {t.dibayar > 0 && <tr><td colSpan={3} className="kanan"><b>Sisa</b></td><td className="kanan"><b>{formatRupiah(t.sisa)}</b></td></tr>}
        </tbody>
      </table>
      {t.pph23 > 0 && <p>Bila Penyewa memotong PPh 23 sebesar {formatRupiah(t.pph23)}, bukti potongnya mohon dikirim kepada kami.</p>}
      <p>Dokumen ini bukan faktur pajak.</p>
      <Paraf kiri={['Penerima', '']} kanan={[`Hormat kami, ${toko.namaPerusahaan}`, '']} />
    </Kertas>
  );
}

/** Semua tagihan sewa dan material satu pelanggan yang belum lunas. Dibuka dari Kontak. */
export function RekapTagihan({ kontakId, tutup }: { kontakId: string; tutup: () => void }) {
  const { data, galat, muat } = useMuat<{ pelanggan: { nama: string; alamat: string | null; telepon: string | null }; faktur: { noFaktur: string; tanggal: string; jatuhTempo: string | null; total: number; dibayar: number; sisa: number; proyek: string | null; jenis: string }[] }>(`/api/sewa/rekap/${kontakId}`);
  return (
    <LembarCetak tutup={tutup}>
      {(toko) => !data ? (galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat tagihan..." />) : (
        <Kertas toko={toko} judul="Rekap Tagihan" nomor={`per ${formatTanggal(new Date())}`}>
          <Data isi={[['Kepada', data.pelanggan.nama], ['Alamat', data.pelanggan.alamat || '-'], ['Telepon', data.pelanggan.telepon || '-']]} />
          {data.faktur.length === 0 ? <p className="mt-[4mm] font-bold">Tidak ada tagihan yang belum lunas.</p> : (
            <table>
              <thead><tr><th>Nomor</th><th>Untuk</th><th>Tanggal</th><th>Jatuh tempo</th><th className="kanan">Total</th><th className="kanan">Dibayar</th><th className="kanan">Sisa</th></tr></thead>
              <tbody>
                {data.faktur.map((f) => <tr key={f.noFaktur}><td>{f.noFaktur}</td><td>{f.jenis}{f.proyek && <><br />{f.proyek}</>}</td><td>{formatTanggal(f.tanggal, { month: 'short' })}</td><td>{formatTanggal(f.jatuhTempo, { month: 'short' })}</td><td className="kanan">{formatRupiah(f.total)}</td><td className="kanan">{formatRupiah(f.dibayar)}</td><td className="kanan">{formatRupiah(f.sisa)}</td></tr>)}
                <tr><td colSpan={6} className="kanan"><b>Jumlah yang harus dibayar</b></td><td className="kanan"><b>{formatRupiah(data.faktur.reduce((s, f) => s + f.sisa, 0))}</b></td></tr>
              </tbody>
            </table>
          )}
          <p>Dokumen ini bukan faktur pajak.</p>
          <Paraf kiri={['Penerima', '']} kanan={[`Hormat kami, ${toko.namaPerusahaan}`, '']} />
        </Kertas>
      )}
    </LembarCetak>
  );
}

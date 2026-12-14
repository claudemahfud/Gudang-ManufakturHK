'use client';

// Cetakan servis ukuran A4: perintah kerja untuk mekanik (tanpa harga) dan kartu riwayat satu alat.
import { JENIS_WO, STATUS_KLAIM, STATUS_WO } from '@/shared/lib/servis-hitung';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import type { DataUnit } from '@/views/alat/KartuAlat';
import { Data, FotoCetak, Kertas, LembarCetak, Paraf } from '@/views/sewa/Dokumen';
import type { Wo } from './DialogServis';

const angka = (n: number | null | undefined) => (n === null || n === undefined ? '-' : n.toLocaleString('id-ID'));
const namaAlat = (u: { kode: string; jenis: string; merek: string; tipe: string }) => [u.kode, u.jenis, u.merek, u.tipe].filter(Boolean).join(' ');

export function CetakWo({ w, tutup }: { w: Wo; tutup: () => void }) {
  const suku = w.suku.filter((s) => !s.batal), jasa = w.jasa.filter((j) => !j.batal);
  return (
    <LembarCetak tutup={tutup}>
      {(toko) => (
        <Kertas toko={toko} judul="Perintah Kerja" nomor={w.nomor}>
          <Data isi={[['Alat', namaAlat(w.unit)], ['Nomor seri', w.unit.noSeri ?? '-'], ['Pekerjaan', JENIS_WO[w.jenis]], w.dikerjakan.length > 0 && ['Servis', w.dikerjakan.map((d) => d.nama).join(', ')], ['Keluhan', w.keluhan || '-'], w.kontrak && ['Penyewa', w.kontrak.pelanggan], ['Mekanik', w.mekanik || '................................'], ['Mulai', formatTanggal(w.mulai)], ['Selesai', w.selesai ? formatTanggal(w.selesai) : '................................'], ['Hour meter', w.hourMeter !== null ? angka(w.hourMeter) : '................................']]} />
          <table>
            <thead><tr><th>Suku cadang dan jasa</th><th>Jumlah</th></tr></thead>
            <tbody>
              {suku.map((s) => <tr key={s.id}><td>{s.nama}</td><td>{angka(s.qty)} {s.satuan}</td></tr>)}
              {jasa.map((j) => <tr key={j.id}><td>Jasa {[j.bengkel, j.uraian].filter(Boolean).join(', ')}</td><td>1</td></tr>)}
              {w.status === 'buka' && [1, 2, 3, 4].map((n) => <tr key={n}><td>&nbsp;</td><td /></tr>)}
            </tbody>
          </table>
          <p><b>{w.status === 'batal' ? 'Dibatalkan' : 'Yang dilakukan'}:</b> {w.tindakan}</p>
          {w.status === 'buka' && <div className="h-[30mm]" />}
          <Paraf kiri={['Mekanik', w.mekanik]} kanan={['Mengetahui', '']} />
          <FotoCetak foto={w.foto} nama={w.unit.kode} />
        </Kertas>
      )}
    </LembarCetak>
  );
}

export function CetakRiwayat({ u, tutup }: { u: DataUnit; tutup: () => void }) {
  const s = u.servis;
  const harga = s.biaya !== undefined;
  return (
    <LembarCetak tutup={tutup}>
      {(toko) => (
        <Kertas toko={toko} judul="Kartu Riwayat Alat" nomor={u.kode}>
          <Data isi={[['Alat', namaAlat(u)], ['Nomor seri', u.noSeri ?? '-'], ['Nomor mesin', u.noMesin ?? '-'], ['Tahun', u.tahun ?? '-'], ['Hour meter', angka(s.keadaan?.meter ?? u.hourMeter)], ['Kilometer', angka(u.kilometer)]]} />
          <table>
            <thead><tr><th>Tanggal</th><th>Nomor</th><th>Pekerjaan</th><th>HM</th><th>Mekanik</th>{harga && <th className="kanan">Biaya</th>}</tr></thead>
            <tbody>
              {s.wo.filter((w) => w.status !== 'batal').map((w) => (
                <tr key={w.id}><td>{formatTanggal(w.selesai ?? w.mulai, { month: 'short' })}</td><td>{w.nomor}</td><td>{[w.dikerjakan.join(', ') || JENIS_WO[w.jenis], w.keluhan, w.tindakan].filter(Boolean).join('. ')}{w.status === 'buka' && ` (${STATUS_WO.buka})`}</td><td>{angka(w.hourMeter)}</td><td>{w.mekanik}</td>{harga && <td className="kanan">{formatRupiah(w.biaya ?? 0)}</td>}</tr>
              ))}
              {!s.wo.length && <tr><td colSpan={harga ? 6 : 5}>Belum pernah diservis</td></tr>}
            </tbody>
          </table>
          {s.ganti.length > 0 && <p>Ganti meter: {s.ganti.map((g) => `${formatTanggal(g.pada)} ${g.jenis === 'jam' ? 'hour meter' : 'kilometer'} ${angka(g.lama)} menjadi ${angka(g.baru)} (${g.alasan})`).join('; ')}</p>}
          {u.dokumen.length > 0 && (
            <table>
              <thead><tr><th>Surat</th><th>Nomor</th><th>Penerbit</th><th>Berlaku sampai</th></tr></thead>
              <tbody>{u.dokumen.map((d) => <tr key={d.id}><td>{d.jenis}</td><td>{d.nomor}</td><td>{d.penerbit}</td><td>{d.berlakuSampai ? formatTanggal(d.berlakuSampai) : '-'}</td></tr>)}</tbody>
            </table>
          )}
          {s.klaim.length > 0 && <p>Klaim asuransi: {s.klaim.map((k) => `${k.nomor} ${formatTanggal(k.tanggal)}, ${k.kronologi} (${STATUS_KLAIM[k.status]})`).join('; ')}</p>}
          {s.biaya && <p><b>Biaya sejak dibeli:</b> servis {formatRupiah(s.biaya.servis)}, BBM {formatRupiah(s.biaya.bbm)}, surat {formatRupiah(s.biaya.surat)}</p>}
        </Kertas>
      )}
    </LembarCetak>
  );
}

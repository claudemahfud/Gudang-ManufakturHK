'use client';

// Angsuran pembelian alat (Mode Persewaan): bayar, lunasi, dan menyamakan jadwal dengan kontrak.
import { useState } from 'react';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah, formatTanggal, formatTanggalWaktu } from '@/shared/lib/utils';
import { Formulir, Galat, hariIni, Isian, IsianRupiah, kartu, kirim, Kosong, Lencana, Pilihan, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';

interface Angsuran { ke: number; jatuhTempo: string; pokok: number; bunga: number; denda: number; dibayarPada: string | null }
interface Pinjaman { id: string; pemberi: string; noKontrak: string | null; pokok: number; bungaPersen: number; lamaBulan: number; jaminan: string | null; status: string; nomor: string; unit: string | null; sisaPokok: number; angsuran: Angsuran[] }
type BarisJadwal = { ke: number; jatuhTempo: string; pokok: string; bunga: string };
type Dialog = { jenis: 'bayar' | 'lunasi'; pinjaman: Pinjaman; angsuran: Angsuran } | { jenis: 'jadwal'; pinjaman: Pinjaman };

export default function AngsuranAlat() {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<Pinjaman[]>('/api/alat/angsuran');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [f, setF] = useState({ tanggal: '', metode: 'transfer', denda: '', bunga: '' });
  const [jadwal, setJadwal] = useState<BarisJadwal[]>([]);
  const [sibuk, setSibuk] = useState(false);
  const isi = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const ubahJadwal = (i: number, k: 'jatuhTempo' | 'pokok' | 'bunga') => (v: string) => setJadwal((s) => s.map((b, n) => (n === i ? { ...b, [k]: v } : b)));

  if (!data) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat angsuran..." />;
  const simpan = async (body: object, sukses: string) => {
    setSibuk(true);
    const h = await kirim('/api/alat/angsuran', body);
    setSibuk(false);
    if (!h.ok) return beri(h.pesan || 'Gagal menyimpan', true);
    beri(sukses);
    setDialog(null);
    void muat();
  };
  const kirimDialog = () => {
    if (!dialog) return;
    const pinjamanId = dialog.pinjaman.id;
    if (dialog.jenis === 'jadwal') return simpan({ aksi: 'jadwal', pinjamanId, baris: jadwal.map((b) => ({ ...b, pokok: Number(b.pokok) || 0, bunga: Number(b.bunga) || 0 })) }, 'Jadwal disesuaikan');
    const uang = { pinjamanId, denda: Number(f.denda) || 0, metode: f.metode, tanggal: f.tanggal };
    if (dialog.jenis === 'lunasi') return simpan({ aksi: 'lunasi', bunga: Number(f.bunga) || 0, ...uang }, `Pinjaman ${dialog.pinjaman.pemberi} lunas`);
    return simpan({ aksi: 'bayar', ke: dialog.angsuran.ke, ...uang }, `Angsuran ke-${dialog.angsuran.ke} tercatat`);
  };
  const bukaUang = (jenis: 'bayar' | 'lunasi', pinjaman: Pinjaman, angsuran: Angsuran) => {
    setF({ tanggal: hariIni(), metode: 'transfer', denda: '', bunga: String(angsuran.bunga) });
    setDialog({ jenis, pinjaman, angsuran });
  };
  const pokokJadwal = jadwal.reduce((s, b) => s + (Number(b.pokok) || 0), 0);
  const totalBayar = dialog && dialog.jenis !== 'jadwal'
    ? (dialog.jenis === 'bayar' ? dialog.angsuran.pokok + dialog.angsuran.bunga : dialog.pinjaman.sisaPokok + (Number(f.bunga) || 0)) + (Number(f.denda) || 0)
    : 0;

  return (
    <div className="space-y-3">
      {tampil}
      {data.length === 0 && <Kosong>Belum ada pembelian alat dengan hutang.</Kosong>}
      {data.map((p) => {
        const berikut = p.angsuran.find((a) => !a.dibayarPada);
        const akhir = [...p.angsuran].reverse().find((a) => a.dibayarPada);
        const telat = berikut && berikut.jatuhTempo < hariIni();
        return (
          <article key={p.id} className={`${kartu} space-y-3 ${telat ? 'border-red-300' : ''}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-sm"><span className="block font-black text-slate-900">{p.pemberi}</span><span className="text-slate-600">{p.unit ?? 'Alat belum diterima'}, {p.nomor}{p.noKontrak && `, kontrak ${p.noKontrak}`}</span></p>
              <Lencana warna={!berikut ? 'hijau' : telat ? 'merah' : 'kuning'}>{!berikut ? 'Lunas' : telat ? 'Terlambat' : 'Berjalan'}</Lencana>
            </div>
            <p className="text-sm tabular-nums text-slate-700">Sisa hutang <strong className="text-slate-900">{formatRupiah(p.sisaPokok)}</strong> dari {formatRupiah(p.pokok)}</p>
            {berikut && (
              <div className="rounded-xl bg-slate-50 p-3 text-sm">
                <p className="font-bold tabular-nums text-slate-900">Angsuran ke-{berikut.ke}: {formatRupiah(berikut.pokok + berikut.bunga)}</p>
                <p className={telat ? 'font-semibold text-red-800' : 'text-slate-600'}>Jatuh tempo {formatTanggal(berikut.jatuhTempo)}. Pokok {formatRupiah(berikut.pokok)}, bunga {formatRupiah(berikut.bunga)}</p>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {berikut && <button type="button" onClick={() => bukaUang('bayar', p, berikut)} className={tombolUtama}>Bayar</button>}
              {berikut && <button type="button" onClick={() => bukaUang('lunasi', p, berikut)} className={tombolKedua}>Lunasi semua</button>}
              {berikut && <button type="button" onClick={() => { setJadwal(p.angsuran.filter((a) => !a.dibayarPada).map((a) => ({ ke: a.ke, jatuhTempo: a.jatuhTempo, pokok: String(a.pokok), bunga: String(a.bunga) }))); setDialog({ jenis: 'jadwal', pinjaman: p }); }} className={tombolKedua}>Sesuaikan jadwal</button>}
            </div>
            <details>
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-slate-800">Semua angsuran ({p.angsuran.filter((a) => a.dibayarPada).length} dari {p.angsuran.length} dibayar)</summary>
              <ol className="max-h-96 divide-y divide-slate-100 overflow-y-auto text-sm">
                {p.angsuran.map((a) => (
                  <li key={a.ke} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span><span className="font-bold text-slate-900">Ke-{a.ke}</span> {formatTanggal(a.jatuhTempo)}<span className="block text-xs tabular-nums text-slate-600">Pokok {formatRupiah(a.pokok)}, bunga {formatRupiah(a.bunga)}{a.denda > 0 && `, denda ${formatRupiah(a.denda)}`}</span></span>
                    <span className="text-right">{a.dibayarPada ? <span className="text-xs font-semibold text-emerald-800">Dibayar {formatTanggalWaktu(a.dibayarPada).split(',')[0]}</span> : <span className="text-xs text-slate-600">Belum dibayar</span>}
                      {akhir?.ke === a.ke && <button type="button" disabled={sibuk} onClick={() => confirm(`Batalkan pembayaran angsuran ke-${a.ke}? Uangnya kembali ke catatan.`) && void simpan({ aksi: 'batal', pinjamanId: p.id, ke: a.ke }, 'Pembayaran dibatalkan')} className="block h-11 text-xs font-bold text-red-700">Batalkan pembayaran</button>}
                    </span>
                  </li>
                ))}
              </ol>
            </details>
          </article>
        );
      })}

      {dialog && (
        <Formulir
          judul={{ bayar: 'Bayar angsuran', lunasi: 'Lunasi pinjaman', jadwal: 'Sesuaikan jadwal' }[dialog.jenis]} sub={dialog.pinjaman.pemberi}
          tombol={dialog.jenis === 'jadwal' ? 'Simpan jadwal' : 'Simpan pembayaran'} sibuk={sibuk} tutup={() => setDialog(null)} simpan={() => void kirimDialog()}
        >
          {dialog.jenis === 'jadwal' ? (
            <>
              <p className="text-sm text-slate-700">Samakan dengan jadwal resmi pemberi pinjaman. Jumlah pokok harus tetap {formatRupiah(dialog.pinjaman.sisaPokok)}.</p>
              <p role="status" className={`text-sm font-bold tabular-nums ${pokokJadwal === dialog.pinjaman.sisaPokok ? 'text-emerald-800' : 'text-red-800'}`}>Jumlah pokok sekarang {formatRupiah(pokokJadwal)}{pokokJadwal !== dialog.pinjaman.sisaPokok && `, selisih ${formatRupiah(pokokJadwal - dialog.pinjaman.sisaPokok)}`}</p>
              {jadwal.map((b, i) => (
                <fieldset key={b.ke} className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-3">
                  <legend className="px-1 text-xs font-bold text-slate-700">Ke-{b.ke}</legend>
                  <div className="col-span-2 sm:col-span-1"><Isian nama="Jatuh tempo" nilai={b.jatuhTempo} ubah={ubahJadwal(i, 'jatuhTempo')} jenis="date" wajib /></div>
                  <IsianRupiah nama="Pokok" nilai={b.pokok} ubah={ubahJadwal(i, 'pokok')} wajib />
                  <IsianRupiah nama="Bunga" nilai={b.bunga} ubah={ubahJadwal(i, 'bunga')} wajib />
                </fieldset>
              ))}
            </>
          ) : (
            <>
              <p className="rounded-xl bg-slate-900 p-3 text-sm tabular-nums text-white">{dialog.jenis === 'bayar' ? `Angsuran ke-${dialog.angsuran.ke}` : 'Seluruh sisa hutang'}: <strong>{formatRupiah(totalBayar)}</strong></p>
              {dialog.jenis === 'lunasi' && <IsianRupiah nama="Bunga dari pemberi pinjaman" nilai={f.bunga} ubah={isi('bunga')} />}
              <IsianRupiah nama="Denda" nilai={f.denda} ubah={isi('denda')} bantuan="Kosongkan bila tidak ada" />
              <Pilihan nama="Dibayar dari" nilai={f.metode} ubah={isi('metode')} opsi={[['transfer', 'Bank'], ['tunai', 'Tunai']]} />
              <Isian nama="Tanggal" nilai={f.tanggal} ubah={isi('tanggal')} jenis="date" maks={hariIni()} wajib />
            </>
          )}
        </Formulir>
      )}
    </div>
  );
}

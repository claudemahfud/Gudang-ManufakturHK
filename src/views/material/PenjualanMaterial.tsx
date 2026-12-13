'use client';

// Halaman Penjualan Mode Persewaan: riwayat faktur (halaman yang sudah ada) dan pesanan bertahap.
import { useState } from 'react';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { tulisKemajuan } from '@/shared/lib/material-hitung';
import { formatTanggal } from '@/shared/lib/utils';
import BarangKeluar from '@/views/barang-keluar';
import { BarisTab, Galat, kartu, kirim, Kosong, Lencana, tombolKedua, tombolUtama, useMuat, usePesan, useTab } from '@/views/sewa/bersama';
import FormJual, { tulisTanggalKirim, type HasilJual, type Pesanan } from './FormJual';

const TAB = [['jual', 'Penjualan'], ['pesanan', 'Pesanan']] as const;
const STATUS = { menunggu: ['Belum dikirim', 'kuning'], sebagian: ['Dikirim sebagian', 'biru'], selesai: ['Selesai', 'hijau'], batal: ['Batal', 'abu'] } as const;

export default function PenjualanMaterial() {
  const [tab, pilih] = useTab(TAB);
  return (
    <div className="space-y-5">
      <BarisTab daftar={TAB} tab={tab} pilih={pilih} nama="Bagian penjualan" />
      {tab === 'jual' ? <BarangKeluar /> : <DaftarPesanan />}
    </div>
  );
}

function DaftarPesanan() {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<Pesanan[]>('/api/material/pesanan');
  const [form, setForm] = useState<{ ragam: 'pesan' } | { ragam: 'kirim'; pesanan: Pesanan } | null>(null);
  const [hasil, setHasil] = useState<HasilJual | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const batal = async (p: Pesanan) => {
    if (sibuk || !window.confirm(`Batalkan sisa ${p.noPesanan}? Barang yang sudah dikirim tidak berubah.`)) return;
    setSibuk(true);
    const h = await kirim(`/api/material/pesanan/${p.id}`, { aksi: 'batal' });
    setSibuk(false);
    beri(h.ok ? `Sisa ${p.noPesanan} dibatalkan` : h.pesan || 'Gagal membatalkan', !h.ok);
    if (h.ok) void muat();
  };

  return (
    <section className="space-y-4">
      {tampil}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Pesanan</h1>
        <button type="button" onClick={() => setForm({ ragam: 'pesan' })} className={tombolUtama}>Pesanan baru</button>
      </header>
      {hasil && <HasilKirim hasil={hasil} tutup={() => setHasil(null)} />}
      {galat && !data && <Galat teks={galat} ulang={muat} />}
      {!data && !galat && <MemuatProgres teks="Memuat pesanan..." />}
      {data?.length === 0 && <Kosong>Belum ada pesanan. Pakai pesanan bila barang dikirim bertahap atau belum dikirim hari ini.</Kosong>}
      <ul className="space-y-3">
        {data?.map((p) => (
          <li key={p.id} className={`${kartu} space-y-3`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-bold text-slate-900">{p.pelanggan}{p.proyek && `, ${p.proyek}`}</h2>
                <p className="text-sm text-slate-600">{p.noPesanan}, {formatTanggal(p.tanggal)}{p.alamat && `, ${p.alamat}`}</p>
              </div>
              <Lencana warna={STATUS[p.status][1]}>{STATUS[p.status][0]}</Lencana>
            </div>
            <ul className="space-y-1 text-sm text-slate-700">
              {p.baris.map((b) => <li key={b.id} className="flex justify-between gap-3"><span className="min-w-0">{b.namaBarang}</span><span className="shrink-0 tabular-nums">{tulisKemajuan(b.terkirim, b.qty, b.satuan, b.isi, b.dasar)}</span></li>)}
            </ul>
            {p.kiriman.length > 0 && <p className="text-xs text-slate-600">Surat jalan: {p.kiriman.map(tulisTanggalKirim).join('; ')}</p>}
            {(p.status === 'menunggu' || p.status === 'sebagian') && (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setForm({ ragam: 'kirim', pesanan: p })} className={tombolUtama}>Kirim</button>
                <button type="button" disabled={sibuk} onClick={() => void batal(p)} className={tombolKedua}>Batalkan sisa</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {form && (
        <FormJual ragam={form.ragam} pesanan={form.ragam === 'kirim' ? form.pesanan : undefined} tutup={() => setForm(null)}
          selesai={(h) => { setForm(null); setHasil(h); if (!h) beri('Pesanan tersimpan'); void muat(); }} />
      )}
    </section>
  );
}

/** Hasil satu pengiriman: nomor dokumen, rak asal barang, dan peringatan rugi untuk yang boleh melihat modal. */
export function HasilKirim({ hasil, tutup }: { hasil: HasilJual; tutup: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
      <div className="min-w-0 space-y-1">
        <p><strong>{hasil.noFaktur}</strong> dan surat jalan <strong>{hasil.noSj}</strong> tersimpan.</p>
        {hasil.ambil.length > 0 && <p><strong>Ambil dari:</strong> {hasil.ambil.map((a) => `${a.namaBarang}: ${a.kode} (${a.qty.toLocaleString('id-ID')})`).join(', ')}</p>}
        {hasil.rugi.length > 0 && <p className="font-bold text-red-800">Dijual di bawah modal: {hasil.rugi.join(', ')}</p>}
      </div>
      <button type="button" onClick={tutup} className="h-11 shrink-0 rounded-xl px-4 text-sm font-bold text-emerald-900 hover:bg-emerald-100">Tutup</button>
    </div>
  );
}

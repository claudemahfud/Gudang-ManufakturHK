'use client';

// Halaman Barang Masuk Mode Persewaan: riwayat penerimaan (halaman yang sudah ada) dan PO ke pabrik.
import { useState } from 'react';
import DocumentModalViewer, { type DocumentData } from '@/shared/components/documents/DocumentModalViewer';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { tulisKemajuan } from '@/shared/lib/material-hitung';
import { PO_STATUS } from '@/shared/lib/po-status';
import { formatTanggal } from '@/shared/lib/utils';
import BarangMasuk from '@/views/barang-masuk';
import { BarisTab, Galat, kartu, kirim, Kosong, Lencana, tombolKedua, tombolUtama, useMuat, usePesan, useTab } from '@/views/sewa/bersama';
import FormBeli, { type Po } from './FormBeli';

const TAB = [['masuk', 'Barang Masuk'], ['po', 'PO']] as const;
const STATUS: Record<string, readonly [string, 'kuning' | 'biru' | 'hijau' | 'abu']> = {
  [PO_STATUS.PROSES]: ['Belum datang', 'kuning'], [PO_STATUS.SEBAGIAN]: ['Datang sebagian', 'biru'], [PO_STATUS.SELESAI]: ['Selesai', 'hijau'], [PO_STATUS.BATAL]: ['Batal', 'abu'],
};

export default function MasukMaterial() {
  const [tab, pilih] = useTab(TAB);
  return (
    <div className="space-y-5">
      <BarisTab daftar={TAB} tab={tab} pilih={pilih} nama="Bagian barang masuk" />
      {tab === 'masuk' ? <BarangMasuk /> : <DaftarPo />}
    </div>
  );
}

function cetak(p: Po): DocumentData {
  const lihat = p.items.every((i) => i.harga !== null);
  const items = p.items.map((i) => {
    const qty = Math.round((i.qtyOrder / (i.isi || 1)) * 1e4) / 1e4;
    return { sku: i.sku, namaBarang: i.namaBarang, qty, satuan: i.satuanInput || 'pcs', harga: i.harga, total: lihat ? qty * (i.harga ?? 0) : null };
  });
  return {
    type: 'po_loading', judul: 'PESANAN PEMBELIAN (PO)', subjudul: 'PESANAN BARANG KE PABRIK', nomor: p.noPo, tanggal: p.tanggal, divisi: 'SEWA', cabang: p.cabang,
    pihakTerkaitLabel: 'Pabrik / Suplier', pihakTerkaitNama: p.supplier, petugasLabel: 'Dibuat oleh', petugasNama: p.createdBy, items, totalNilai: lihat ? items.reduce((s, i) => s + (i.total ?? 0), 0) : null, catatan: p.catatan,
  };
}

function DaftarPo() {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<Po[]>('/api/material/po');
  const [form, setForm] = useState<{ po?: Po } | null>(null);
  const [dokumen, setDokumen] = useState<DocumentData | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const batal = async (p: Po) => {
    if (sibuk || !window.confirm(`Batalkan sisa ${p.noPo}? Barang yang sudah diterima tidak berubah.`)) return;
    setSibuk(true);
    const h = await kirim(`/api/material/po/${p.id}`, { aksi: 'batal' });
    setSibuk(false);
    beri(h.ok ? `${p.noPo} dibatalkan` : h.pesan || 'Gagal membatalkan', !h.ok);
    if (h.ok) void muat();
  };

  return (
    <section className="space-y-4">
      {tampil}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">PO ke Pabrik</h1>
        <button type="button" onClick={() => setForm({})} className={tombolUtama}>PO baru</button>
      </header>
      {galat && !data && <Galat teks={galat} ulang={muat} />}
      {!data && !galat && <MemuatProgres teks="Memuat PO..." />}
      {data?.length === 0 && <Kosong>Belum ada PO. Pakai PO bila barang dipesan dulu dan datang belakangan.</Kosong>}
      <ul className="space-y-3">
        {data?.map((p) => {
          const buka = p.status === PO_STATUS.PROSES || p.status === PO_STATUS.SEBAGIAN;
          const [teks, warna] = STATUS[p.status] ?? [p.status, 'abu'];
          return (
            <li key={p.id} className={`${kartu} space-y-3`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h2 className="font-bold text-slate-900">{p.supplier}</h2><p className="text-sm text-slate-600">{p.noPo}, {formatTanggal(p.tanggal)}</p></div>
                <Lencana warna={warna}>{teks}</Lencana>
              </div>
              <ul className="space-y-1 text-sm text-slate-700">
                {p.items.map((i) => <li key={i.id} className="flex justify-between gap-3"><span className="min-w-0">{i.namaBarang}</span><span className="shrink-0 tabular-nums">{tulisKemajuan(i.qtyTerima, i.qtyOrder, i.satuanInput || 'pcs', i.isi || 1, i.dasar)}</span></li>)}
              </ul>
              <div className="flex flex-wrap gap-2">
                {buka && <button type="button" onClick={() => setForm({ po: p })} className={tombolUtama}>Terima barang</button>}
                <button type="button" onClick={() => setDokumen(cetak(p))} className={tombolKedua}>Cetak</button>
                {buka && <button type="button" disabled={sibuk} onClick={() => void batal(p)} className={tombolKedua}>Batalkan sisa</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {form && <FormBeli ragam={form.po ? 'terima' : 'po'} po={form.po} tutup={() => setForm(null)} selesai={(h) => { setForm(null); beri(h?.hargaNol ? 'Barang masuk, tetapi harganya Rp 0. Minta Finance mengisi harga pabrik.' : h ? `Barang masuk tercatat, faktur ${h.noFaktur}` : 'PO tersimpan', h?.hargaNol); void muat(); }} />}
      <DocumentModalViewer data={dokumen} isOpen={Boolean(dokumen)} onClose={() => setDokumen(null)} />
    </section>
  );
}

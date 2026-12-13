'use client';

// Satu formulir untuk barang masuk dari pabrik (dengan atau tanpa PO) dan untuk membuat PO.
import { useState } from 'react';
import { satuanEnak, tulisJumlah } from '@/shared/lib/material-hitung';
import { formatRupiah } from '@/shared/lib/utils';
import { ambil } from '@/views/laporan-keuangan/util';
import { Formulir, Galat, hariIni, Isian, Pilihan, useMuat, usePesan } from '@/views/sewa/bersama';
import { barisBaru, HargaPabrik, hitungBaris, IsiBaris, kirimBaris, type Baris, type Katalog, type Pelanggan } from './bersama';
import { BayarPabrik } from './FormJual';

export interface Po {
  id: string; noPo: string; tanggal: string; supplier: string; status: string; cabang: string; catatan: string | null; createdBy: string | null;
  items: { id: string; dasar: string | null; sku: string; namaBarang: string; qtyOrder: number; qtyTerima: number; satuanInput: string | null; isi: number | null; harga: number | null }[];
}
export interface HasilTerima { noFaktur: string; hargaNol: boolean; barang: string[]; total: number | null }

export default function FormBeli({ ragam, po, tutup, selesai }: { ragam: 'terima' | 'po'; po?: Po; tutup: () => void; selesai: (h: HasilTerima | null) => void }) {
  const { beri, tampil } = usePesan();
  const kat = useMuat<Katalog>(`/api/material/barang${po ? `?cabang=${encodeURIComponent(po.cabang)}` : ''}`);
  const kontak = useMuat<Pelanggan[]>('/api/kontak?divisi=SEWA');
  const [f, setF] = useState({ tanggal: hariIni(), supplier: po?.supplier ?? '', noFaktur: '', keterangan: '', ppn: '', skemaBayar: 'hutang', metodeBayar: 'transfer', jatuhTempo: '' });
  const [baris, setBaris] = useState<Baris[]>(() => po
    ? po.items.filter((i) => i.qtyOrder > i.qtyTerima).map((i) => {
        const isi = i.isi || 1;
        const s = satuanEnak([i.qtyOrder - i.qtyTerima], i.satuanInput || 'pcs', isi, i.dasar);
        const sisa = (i.qtyOrder - i.qtyTerima) / s.isi;
        return barisBaru({ sku: i.sku, asal: i.id, satuan: s.satuan, isi: String(s.isi), qty: String(sisa), harga: i.harga ? String(Math.round((i.harga / isi) * s.isi)) : '', catatan: `Belum datang ${tulisJumlah(sisa, s.satuan)}` });
      })
    : [barisBaru()]);
  const [sibuk, setSibuk] = useState(false);
  const [foto, setFoto] = useState(false);
  const lihatModal = kat.data?.lihatModal ?? false;
  const total = baris.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.harga) || 0), 0) + (Number(f.ppn) || 0);

  const simpan = async () => {
    if (foto) return beri('Tunggu foto selesai diproses', true);
    setSibuk(true);
    const r = await ambil<HasilTerima>(ragam === 'po' ? '/api/material/po' : '/api/material/terima', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...f, catatan: f.keterangan, poId: po?.id ?? null, cabang: po?.cabang, baris: baris.map((x) => ({ ...kirimBaris(x), poItemId: x.asal ?? null, sertifikat: x.sertifikat })) }),
    });
    setSibuk(false);
    if (r.ok) return selesai(ragam === 'terima' ? r.data : null);
    beri(r.pesan, true);
  };

  return (
    <Formulir judul={ragam === 'po' ? 'PO Baru' : po ? `Terima ${po.noPo}` : 'Barang Masuk'} sub={ragam === 'po' ? 'Stok dan hutang baru berubah saat barang datang.' : 'Stok, hutang, dan kas tercatat otomatis.'} tombol={ragam === 'po' ? 'Simpan PO' : 'Terima barang'} sibuk={sibuk || !kat.data} tutup={tutup} simpan={() => void simpan()} lebar="max-w-2xl">
      {tampil}
      {kat.galat && <Galat teks={kat.galat} ulang={kat.muat} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {po ? <p className="self-center text-sm font-bold text-slate-900">{po.supplier}</p> : (
          <Pilihan nama="Pabrik / suplier" wajib nilai={f.supplier} ubah={(v) => setF({ ...f, supplier: v })} opsi={[['', 'Pilih pabrik'], ...(kontak.data ?? []).filter((k) => k.tipe !== 'pelanggan').map((k) => [k.nama, k.nama] as const)]} />
        )}
        <Isian nama="Tanggal" jenis="date" wajib maks={ragam === 'terima' ? hariIni() : undefined} nilai={f.tanggal} ubah={(v) => setF({ ...f, tanggal: v })} />
      </div>
      <IsiBaris baris={baris} ubah={setBaris} barang={kat.data?.barang ?? []} sertifikat={ragam === 'terima'} prosesFoto={setFoto} harga={lihatModal ? { nama: 'Harga beli', wajib: true } : undefined}
        bawah={(r, b) => {
          const x = hitungBaris(b, r);
          return lihatModal && x.isi !== null ? <HargaPabrik sku={b.sku} isi={x.isi} satuan={r.satuan} pilih={po ? undefined : (harga, supplier) => { setBaris((lama) => lama.map((y) => (y.id === r.id ? { ...y, harga } : y))); setF((lama) => ({ ...lama, supplier })); }} /> : null;
        }} />
      <div className="grid gap-3 sm:grid-cols-2">
        {ragam === 'terima' && <Isian nama="Nomor faktur pabrik (boleh kosong)" nilai={f.noFaktur} ubah={(v) => setF({ ...f, noFaktur: v })} />}
        {ragam === 'terima' && lihatModal && <BayarPabrik l={f} ubah={(v) => setF({ ...f, ...v })} />}
        <Isian nama="Catatan (boleh kosong)" nilai={f.keterangan} ubah={(v) => setF({ ...f, keterangan: v })} />
      </div>
      {lihatModal
        ? <p aria-live="polite" className="flex justify-between rounded-xl bg-slate-100 p-3 text-base font-bold text-slate-900"><span>Total</span><span className="tabular-nums">{formatRupiah(total)}</span></p>
        : ragam === 'terima' && <p className="text-sm text-slate-600">Harga diambil dari PO atau harga pabrik terakhir, dan dicatat sebagai hutang.</p>}
    </Formulir>
  );
}

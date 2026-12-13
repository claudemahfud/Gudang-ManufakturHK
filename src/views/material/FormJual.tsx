'use client';

// Satu formulir untuk tiga hal: jual sekarang, catat pesanan, dan kirim sisa pesanan.
import Link from 'next/link';
import { useState } from 'react';
import { hargaBerlaku, satuanEnak, tulisJumlah } from '@/shared/lib/material-hitung';
import { hitungFaktur, type MetodeBayar } from '@/shared/lib/faktur-hitung';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { ambil } from '@/views/laporan-keuangan/util';
import { Formulir, Galat, hariIni, Isian, IsianRupiah, Pilihan, useMuat, usePesan } from '@/views/sewa/bersama';
import { barisBaru, HargaPabrik, hitungBaris, IsiBaris, kirimBaris, Sakelar, type Baris, type Katalog, type Pelanggan } from './bersama';

export interface Pesanan {
  id: string; noPesanan: string; tanggal: string; kontakId: string; pelanggan: string; proyekId: string | null; proyek: string | null; alamat: string; salesman: string | null; cabang: string; catatan: string | null;
  status: 'menunggu' | 'sebagian' | 'selesai' | 'batal';
  baris: { id: string; dasar: string | null; sku: string; namaBarang: string; qty: number; satuan: string; isi: number; harga: number; tingkat: string; terkirim: number; sisa: number }[];
  kiriman: { noFaktur: string; noSj: string | null; tanggal: string }[];
}
export interface HasilJual { noFaktur: string; noSj: string; ambil: { namaBarang: string; kode: string; qty: number }[]; rugi: string[] }
interface Kredit { batas: number | null; status: string; catatan: string | null; piutang: number; lewat: number; telat: number }

export default function FormJual({ ragam, pesanan, tutup, selesai }: { ragam: 'jual' | 'pesan' | 'kirim'; pesanan?: Pesanan; tutup: () => void; selesai: (h: HasilJual | null) => void }) {
  const { beri, tampil } = usePesan();
  const [kontakId, setKontakId] = useState(pesanan?.kontakId ?? '');
  const kat = useMuat<Katalog>(`/api/material/barang?kontak=${kontakId}${pesanan ? `&cabang=${encodeURIComponent(pesanan.cabang)}` : ''}`);
  const kontak = useMuat<Pelanggan[]>('/api/kontak?divisi=SEWA');
  const [f, setF] = useState({
    tanggal: hariIni(), pelanggan: '', proyekId: pesanan?.proyekId ?? '', alamat: pesanan?.alamat ?? '', salesman: pesanan?.salesman ?? '', catatan: '', ongkir: '', izin: '',
    metodeBayar: 'tunai' as MetodeBayar, dibayar: '', jatuhTempo: '',
  });
  const [l, setL] = useState({ aktif: false, supplier: '', noFaktur: '', ppn: '', skemaBayar: 'hutang', metodeBayar: 'transfer', jatuhTempo: '' });
  const [beli, setBeli] = useState<Record<string, string>>({});
  const kunci = (r: Baris) => `${r.id}:${r.sku}:${r.satuan}`; // ganti barang atau satuan = harga pabrik diketik ulang
  const [baris, setBaris] = useState<Baris[]>(() => pesanan
    ? pesanan.baris.filter((b) => b.sisa > 0).map((b) => {
        const s = satuanEnak([b.sisa], b.satuan, b.isi, b.dasar);
        return barisBaru({ sku: b.sku, asal: b.id, satuan: s.satuan, qty: String(b.sisa / s.isi), isi: String(s.isi), catatan: `Sisa ${tulisJumlah(b.sisa / s.isi, s.satuan)}, ${formatRupiah(b.harga * b.isi)} per ${b.satuan}` });
      })
    : [barisBaru()]);
  const [butuhIzin, setButuhIzin] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [foto, setFoto] = useState(false);
  const proyek = useMuat<{ id: string; nama: string; alamat: string | null; aktif: boolean }[]>(kontakId && `/api/proyek?kontak=${kontakId}`);

  const uang = ragam !== 'pesan';
  const barang = kat.data?.barang ?? [];
  const jumlahSku = new Map<string, number>();
  for (const r of baris) jumlahSku.set(r.sku, (jumlahSku.get(r.sku) ?? 0) + (hitungBaris(barang.find((b) => b.sku === r.sku), r).qtyDasar ?? 0));
  /** Harga per satuan dasar yang berlaku untuk satu baris. */
  const berlaku = (r: Baris) => {
    const p = pesanan?.baris.find((x) => x.id === r.asal);
    if (p) return { harga: p.harga, nama: p.tingkat };
    const b = barang.find((x) => x.sku === r.sku);
    return b ? hargaBerlaku({ ecer: b.ecer, tingkat: b.tingkat, khusus: b.khusus, qty: jumlahSku.get(r.sku) ?? 0, kontakId: kontakId || null, proyekId: f.proyekId || null, hari: kat.data?.pimpinan ? f.tanggal : hariIni() }) : { harga: 0, nama: '' };
  };
  const h = hitungFaktur(baris.map((r) => {
    const { isi } = hitungBaris(barang.find((b) => b.sku === r.sku), r);
    return { qty: Number(r.qty) || 0, hargaJual: r.harga ? Number(r.harga) : Math.round(berlaku(r).harga * (isi ?? 0) * 100) / 100, diskon: 0 };
  }), { diskonFaktur: 0, ppnPersen: kat.data?.ppn ? 11 : 0, ongkir: Number(f.ongkir) || 0, metodeBayar: f.metodeBayar, dibayar: f.dibayar === '' ? undefined : Number(f.dibayar) });

  const simpan = async () => {
    if (foto) return beri('Tunggu foto selesai diproses', true);
    if (uang && !kontakId && h.sisaPiutang > 0) return beri('Penjualan tempo harus memakai pelanggan dari Kontak', true);
    setSibuk(true);
    const badan = {
      ...f, kontakId: kontakId || null, proyekId: f.proyekId || null, dibayar: f.dibayar === '' ? null : f.dibayar,
      baris: baris.map((r) => (r.asal ? { barisId: r.asal, qty: Number(r.qty), satuan: r.satuan, isi: r.isi } : kirimBaris(r))),
      langsung: uang && l.aktif ? { ...l, barang: baris.map((r) => ({ sku: r.sku, harga: beli[kunci(r)] ?? '', sertifikat: r.sertifikat })) } : null,
      ...(pesanan ? { aksi: 'kirim' } : {}),
    };
    const url = pesanan ? `/api/material/pesanan/${pesanan.id}` : ragam === 'pesan' ? '/api/material/pesanan' : '/api/material/jual';
    const r = await ambil<HasilJual>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(badan) });
    setSibuk(false);
    if (r.ok) return selesai(uang ? r.data : null);
    if (r.pesan.includes('alasan izin')) setButuhIzin(true);
    beri(r.pesan, true);
  };

  const judul = ragam === 'jual' ? 'Jual Material' : ragam === 'pesan' ? 'Pesanan Baru' : `Kirim ${pesanan?.noPesanan}`;
  const tombol = ragam === 'jual' ? 'Simpan penjualan' : ragam === 'pesan' ? 'Simpan pesanan' : 'Kirim barang';
  const daftarPelanggan = (kontak.data ?? []).filter((k) => k.tipe !== 'supplier');
  const daftarPabrik = (kontak.data ?? []).filter((k) => k.tipe !== 'pelanggan');
  return (
    <Formulir judul={judul} sub={ragam === 'pesan' ? 'Harga terkunci. Stok dan uang baru berubah saat barang dikirim.' : 'Faktur dan surat jalan dibuat bersamaan.'} tombol={tombol} sibuk={sibuk || !kat.data} tutup={tutup} simpan={() => void simpan()} lebar="max-w-2xl">
      {tampil}
      {kat.galat && <Galat teks={kat.galat} ulang={kat.muat} />}
      {pesanan ? <p className="text-sm text-slate-700"><strong className="text-slate-900">{pesanan.pelanggan}</strong>{pesanan.proyek && `, ${pesanan.proyek}`}</p> : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Pilihan nama="Pelanggan" nilai={kontakId} wajib={ragam === 'pesan'} ubah={(v) => { setKontakId(v); setButuhIzin(false); setF({ ...f, proyekId: '', izin: '', dibayar: '', alamat: daftarPelanggan.find((k) => k.id === v)?.alamat ?? '' }); }}
            opsi={[['', ragam === 'pesan' ? 'Pilih pelanggan' : 'Pembeli tunai'], ...daftarPelanggan.map((k) => [k.id, k.nama] as const)]} />
          {kontakId
            ? (proyek.data?.some((p) => p.aktif) ?? false) && <Pilihan nama="Proyek" nilai={f.proyekId} ubah={(v) => setF({ ...f, proyekId: v, alamat: proyek.data?.find((p) => p.id === v)?.alamat || f.alamat })} opsi={[['', 'Tanpa proyek'], ...(proyek.data ?? []).filter((p) => p.aktif).map((p) => [p.id, p.nama] as const)]} />
            : uang && <Isian nama="Nama pembeli (boleh kosong)" nilai={f.pelanggan} ubah={(v) => setF({ ...f, pelanggan: v })} />}
        </div>
      )}
      {kontakId && uang && <InfoKredit kontakId={kontakId} />}

      <IsiBaris baris={baris} ubah={setBaris} barang={barang} sertifikat={l.aktif} prosesFoto={setFoto} harga={pesanan ? undefined : { nama: 'Harga lain', wajib: false }}
        bawah={(r, b) => {
          const x = hitungBaris(b, r);
          const p = berlaku(r);
          const bawahHarga = x.isi !== null && r.harga !== '' && Number(r.harga) / x.isi < p.harga - 0.005 / x.isi;
          return (
            <div className="space-y-2 text-sm text-slate-700">
              {!pesanan && x.isi !== null && <p>{p.harga > 0 ? <>Harga {p.nama}: <strong>{formatRupiah(p.harga * x.isi)}</strong> per {r.satuan}</> : 'Harga jual belum diatur di Master Barang'}</p>}
              {bawahHarga && !kat.data?.pimpinan && <p className="font-semibold text-amber-900">Di bawah harga yang berlaku. {kat.data?.bolehAjukan ? <>Perlu persetujuan di <Link href="/pengajuan-diskon" className="underline">Pengajuan Harga</Link>.</> : 'Minta pimpinan menyimpan penjualan ini, atau sales mengajukan harga.'}</p>}
              {uang && !l.aktif && x.qtyDasar !== null && (jumlahSku.get(b.sku) ?? 0) > b.stok && <p className="font-semibold text-red-700">Stok hanya {tulisJumlah(b.stok, b.satuanDasar || 'pcs')}</p>}
              {uang && l.aktif && x.isi !== null && (
                <>
                  <IsianRupiah nama={`Harga beli pabrik per ${r.satuan}`} wajib nilai={beli[kunci(r)] ?? ''} ubah={(v) => setBeli((lama) => ({ ...lama, [kunci(r)]: v }))} />
                  <HargaPabrik sku={b.sku} isi={x.isi} satuan={r.satuan} pilih={(harga, supplier) => { setBeli((lama) => ({ ...lama, [kunci(r)]: harga })); setL((lama) => ({ ...lama, supplier })); }} />
                </>
              )}
            </div>
          );
        }} />

      {uang && kat.data?.lihatModal && <Sakelar nama="Kirim langsung dari pabrik" bantuan="Barang tidak masuk gudang. Pembelian dan penjualan dicatat sekaligus." hidup={l.aktif} ubah={(v) => setL({ ...l, aktif: v })} />}
      {uang && l.aktif && (
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2">
          <Pilihan nama="Pabrik" wajib nilai={l.supplier} ubah={(v) => setL({ ...l, supplier: v })} opsi={[['', 'Pilih pabrik'], ...daftarPabrik.map((k) => [k.nama, k.nama] as const)]} />
          <Isian nama="Nomor faktur pabrik (boleh kosong)" nilai={l.noFaktur} ubah={(v) => setL({ ...l, noFaktur: v })} />
          <BayarPabrik l={l} ubah={(v) => setL({ ...l, ...v })} />
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Isian nama="Tanggal" jenis="date" wajib maks={hariIni()} nilai={f.tanggal} ubah={(v) => setF({ ...f, tanggal: v })} />
        <Isian nama="Alamat kirim" nilai={f.alamat} ubah={(v) => setF({ ...f, alamat: v })} />
        {!pesanan && <Isian nama="Salesman (boleh kosong)" nilai={f.salesman} ubah={(v) => setF({ ...f, salesman: v })} />}
        {uang && <IsianRupiah nama="Ongkos kirim" nilai={f.ongkir} ubah={(v) => setF({ ...f, ongkir: v })} />}
        {uang && <Pilihan nama="Pembayaran" nilai={f.metodeBayar} ubah={(v) => setF({ ...f, metodeBayar: v as MetodeBayar, dibayar: '' })} opsi={[['tunai', 'Tunai'], ['transfer', 'Transfer'], ['tempo', 'Tempo']]} />}
        {uang && f.metodeBayar === 'tempo' && <Isian nama="Jatuh tempo" jenis="date" min={f.tanggal} nilai={f.jatuhTempo} ubah={(v) => setF({ ...f, jatuhTempo: v })} bantuan="Kosong = 30 hari" />}
        {uang && kontakId && <IsianRupiah nama={f.metodeBayar === 'tempo' ? 'Uang muka tunai' : 'Dibayar sekarang'} nilai={f.dibayar} ubah={(v) => setF({ ...f, dibayar: v })} bantuan={f.metodeBayar === 'tempo' ? 'Kosong = belum ada' : 'Kosong = lunas'} />}
        <Isian nama="Catatan (boleh kosong)" nilai={f.catatan} ubah={(v) => setF({ ...f, catatan: v })} />
      </div>
      {butuhIzin && kat.data?.pimpinan && <Isian nama="Alasan izin melewati batas kredit" wajib nilai={f.izin} ubah={(v) => setF({ ...f, izin: v })} />}
      <dl aria-live="polite" className="space-y-1 rounded-xl bg-slate-100 p-3 text-sm text-slate-700">
        {h.ppn > 0 && <div className="flex justify-between"><dt>PPN 11%</dt><dd className="tabular-nums">{formatRupiah(h.ppn)}</dd></div>}
        <div className="flex justify-between text-base font-bold text-slate-900"><dt>Total</dt><dd className="tabular-nums">{formatRupiah(h.grandTotal)}</dd></div>
        {uang && h.sisaPiutang > 0 && <div className="flex justify-between"><dt>Sisa piutang</dt><dd className="tabular-nums">{formatRupiah(h.sisaPiutang)}</dd></div>}
      </dl>
    </Formulir>
  );
}

/** Cara membayar pabrik: dipakai kiriman langsung dan barang masuk. */
export function BayarPabrik({ l, ubah }: { l: { ppn: string; skemaBayar: string; metodeBayar: string; jatuhTempo: string }; ubah: (v: Partial<{ ppn: string; skemaBayar: string; metodeBayar: string; jatuhTempo: string }>) => void }) {
  return (
    <>
      <Pilihan nama="Bayar ke pabrik" nilai={l.skemaBayar === 'hutang' ? 'hutang' : l.metodeBayar} ubah={(v) => ubah(v === 'hutang' ? { skemaBayar: v } : { skemaBayar: 'lunas', metodeBayar: v })} opsi={[['hutang', 'Hutang'], ['transfer', 'Lunas transfer'], ['tunai', 'Lunas tunai']]} />
      {l.skemaBayar === 'hutang' && <Isian nama="Jatuh tempo ke pabrik" jenis="date" nilai={l.jatuhTempo} ubah={(v) => ubah({ jatuhTempo: v })} bantuan="Kosong = 30 hari" />}
      <IsianRupiah nama="PPN di faktur pabrik" nilai={l.ppn} ubah={(v) => ubah({ ppn: v })} bantuan="Kosong bila tidak ada" />
    </>
  );
}

function InfoKredit({ kontakId }: { kontakId: string }) {
  const { data: k } = useMuat<Kredit>(`/api/material/kredit/${kontakId}`);
  if (!k || (k.status === 'normal' && k.batas === null && k.piutang <= 0)) return null;
  const buruk = k.status !== 'normal' || k.lewat > 0;
  return (
    <p role="status" className={`rounded-xl border p-3 text-sm ${buruk ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-slate-200 bg-white text-slate-700'}`}>
      {k.status === 'hitam' && <strong>Daftar hitam. </strong>}{k.status === 'tahan' && <strong>Kredit ditahan. </strong>}
      Piutang {formatRupiah(k.piutang)}{k.batas !== null && ` dari batas ${formatRupiah(k.batas)}`}{k.lewat > 0 && `, lewat jatuh tempo ${formatRupiah(k.lewat)}`}.{k.catatan && ` ${k.catatan}`}
    </p>
  );
}

export const tulisTanggalKirim = (k: Pesanan['kiriman'][number]) => `${k.noSj ?? k.noFaktur}, ${formatTanggal(k.tanggal)}`;

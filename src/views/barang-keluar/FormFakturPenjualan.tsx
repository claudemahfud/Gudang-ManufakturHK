'use client';

// ============================================================
// Formulir Faktur Penjualan (grosir)
// Pelanggan, item + diskon, diskon faktur, PPN, ongkir, grand total,
// metode bayar & uang muka, sisa piutang. Perhitungan = hitungFaktur (sama dengan server).
// ============================================================

import { useEffect, useMemo, useState } from 'react';
import { Plus, Receipt, Trash2, X } from 'lucide-react';
import { formatRupiah, formatUkuranKali } from '@/shared/lib/utils';
import { hitungFaktur, LABEL_STATUS, type MetodeBayar } from '@/shared/lib/faktur-hitung';
import PilihSatuan from '@/shared/components/ui/PilihSatuan';
import { satuanDasarOf } from '@/shared/lib/satuan';
import { useDivision } from '@/shared/context/DivisionContext';

export interface InventoryOption {
  sku: string;
  namaBarang: string;
  stok: number;
  hargaJual: string | null;
  gramasi?: string | null;
  settingPcs?: number;
  pakaiKarton?: boolean;
}

/** Isi pcs per karton; 0 bila barang tidak dijual per karton. */
export const isiKarton = (p?: InventoryOption) =>
  p?.pakaiKarton && (p.settingPcs ?? 1) > 1 ? (p.settingPcs as number) : 0;

interface Kontak {
  id: string;
  nama: string;
  tipe: string;
  telepon: string | null;
  alamat: string | null;
}

interface Baris {
  sku: string;
  qty: number;
  hargaJual: number;
  diskon: number;
  satuan: 'pcs' | 'karton';
  isiKarton?: number;
}

const barisKosong = (): Baris => ({ sku: '', qty: 1, hargaJual: 0, diskon: 0, satuan: 'pcs' });
const hariIni = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const METODE: { id: MetodeBayar; label: string; hint: string }[] = [
  { id: 'tunai', label: 'Tunai', hint: 'Bayar di tempat' },
  { id: 'transfer', label: 'Transfer', hint: 'Transfer bank' },
  { id: 'tempo', label: 'Tempo', hint: 'Piutang, bayar nanti' },
];

// Usaha rumahan: tunai, transfer, QRIS, atau ngebon
const METODE_UMKM: { id: MetodeBayar; label: string; hint: string }[] = [
  { id: 'tunai', label: 'Tunai', hint: 'Uang pas' },
  { id: 'transfer', label: 'Transfer', hint: 'Ke bank' },
  { id: 'qris', label: 'QRIS', hint: 'Scan kode' },
  { id: 'tempo', label: 'Ngebon', hint: 'Bayar nanti' },
];

const input =
  'w-full h-10 px-3 rounded-xl border border-gray-200 bg-white text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none transition';
const label = 'block text-[11px] font-bold text-gray-600 mb-1 uppercase tracking-wider';

export default function FormFakturPenjualan({
  inventoryList,
  onClose,
  onSaved,
  notify,
}: {
  inventoryList: InventoryOption[];
  onClose: () => void;
  onSaved: (noFaktur: string, ambil?: { namaBarang: string; kode: string; qty: number }[]) => void;
  notify: (message: string, type: 'success' | 'error') => void;
}) {
  const { division, isUmkm } = useDivision();
  const [metodeUangMuka, setMetodeUangMuka] = useState<'tunai' | 'transfer' | 'qris'>('tunai');
  const [kontak, setKontak] = useState<Kontak[]>([]);
  const [tanggal, setTanggal] = useState(hariIni());
  const [pelanggan, setPelanggan] = useState('');
  const [telepon, setTelepon] = useState('');
  const [alamat, setAlamat] = useState('');
  const [salesman, setSalesman] = useState('');
  const [baris, setBaris] = useState<Baris[]>([barisKosong()]);
  const [diskonFaktur, setDiskonFaktur] = useState('');
  const [ppnPersen, setPpnPersen] = useState('0');
  const [ongkir, setOngkir] = useState('');
  const [metode, setMetode] = useState<MetodeBayar>('tunai');
  const [dibayar, setDibayar] = useState(''); // '' = otomatis (lunas utk tunai/transfer, 0 utk tempo)
  const [jatuhTempo, setJatuhTempo] = useState('');
  const [catatan, setCatatan] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch(`/api/kontak?divisi=${division}`)
      .then((r) => r.json())
      .then((j) => setKontak((j.data || []).filter((k: Kontak) => k.tipe === 'pelanggan' || k.tipe === 'keduanya')))
      .catch(() => {});
  }, [division]);

  const pelangganTerpilih = kontak.find((k) => k.nama.toLowerCase() === pelanggan.trim().toLowerCase());
  const invBySku = useMemo(() => new Map(inventoryList.map((i) => [i.sku, i])), [inventoryList]);

  const h = hitungFaktur(baris, {
    diskonFaktur: Number(diskonFaktur) || 0,
    ppnPersen: Number(ppnPersen) || 0,
    ongkir: Number(ongkir) || 0,
    metodeBayar: metode,
    dibayar: dibayar === '' ? undefined : Number(dibayar) || 0,
  });

  const pilihPelanggan = (nama: string) => {
    setPelanggan(nama);
    const k = kontak.find((x) => x.nama.toLowerCase() === nama.trim().toLowerCase());
    if (k) {
      setTelepon(k.telepon || '');
      setAlamat(k.alamat || '');
    }
  };

  const ubahBaris = (i: number, patch: Partial<Baris>) =>
    setBaris((prev) => prev.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));

  const pilihProduk = (i: number, sku: string) => {
    const p = invBySku.get(sku);
    ubahBaris(i, { sku, satuan: 'pcs', hargaJual: p?.hargaJual ? parseFloat(p.hargaJual) : 0 });
  };

  /** Ganti pcs <-> karton; harga ikut dikonversi dari harga jual per pcs master. */
  const gantiSatuan = (i: number, satuan: Baris['satuan']) => {
    const p = invBySku.get(baris[i].sku);
    const hargaPcs = p?.hargaJual ? parseFloat(p.hargaJual) : 0;
    const isiMaster = isiKarton(p);
    const isi = isiMaster > 1 ? isiMaster : (baris[i].isiKarton || 12);
    ubahBaris(i, {
      satuan,
      ...(satuan === 'karton' && isiMaster <= 1 && !baris[i].isiKarton ? { isiKarton: isi } : {}),
      hargaJual: satuan === 'karton' ? hargaPcs * isi : hargaPcs,
    });
  };

  const isiEfektif = (b: Baris) => {
    const m = isiKarton(invBySku.get(b.sku));
    return m > 1 ? m : Math.max(1, Number(b.isiKarton) || 1);
  };
  const qtyPcs = (b: Baris) => (b.satuan === 'karton' ? b.qty * isiEfektif(b) : b.qty);
  const stokKurang = baris.some((b) => b.sku && qtyPcs(b) > (invBySku.get(b.sku)?.stok ?? 0));
  const isiKartonKurang = baris.some(
    (b) => b.sku && b.satuan === 'karton' && isiKarton(invBySku.get(b.sku)) <= 1 && (!b.isiKarton || b.isiKarton < 2)
  );
  const barisTidakLengkap = baris.some((b) => !b.sku || !(b.qty > 0));

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!isUmkm && !pelanggan.trim()) return notify('Pelanggan wajib diisi', 'error');
    if (isUmkm && h.sisaPiutang > 0 && !pelanggan.trim()) return notify('Nama pelanggan wajib diisi untuk ngebon', 'error');
    if (barisTidakLengkap) return notify('Lengkapi produk dan jumlah di setiap baris', 'error');
    if (isiKartonKurang) return notify('Isi per karton minimal 2 pcs untuk barang yang dijual kartonan', 'error');
    if (stokKurang) return notify('Ada barang yang jumlahnya melebihi stok', 'error');

    setSubmitting(true);
    try {
      const res = await fetch('/api/barang-keluar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tanggal,
          pelanggan: pelanggan.trim(),
          pelangganId: pelangganTerpilih?.id,
          telepon,
          alamat,
          salesman,
          keterangan: catatan,
          items: baris,
          diskonFaktur: Number(diskonFaktur) || 0,
          ppnPersen: Number(ppnPersen) || 0,
          ongkir: Number(ongkir) || 0,
          metodeBayar: metode,
          divisi: division,
          ...(isUmkm ? { metodeUangMuka } : {}),
          dibayar: dibayar === '' ? undefined : Number(dibayar) || 0,
          jatuhTempo: h.sisaPiutang > 0 && jatuhTempo ? jatuhTempo : undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) return notify(json.message || 'Gagal menyimpan faktur', 'error');
      notify(isUmkm ? `Penjualan ${json.noFaktur} tersimpan` : `Faktur penjualan ${json.noFaktur} tersimpan`, 'success');
      onSaved(json.noFaktur, json.ambil);
    } catch {
      notify('Terjadi kesalahan koneksi', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200 overflow-x-hidden">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="faktur-jual-title"
        className="bg-slate-50 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-7xl max-h-[94dvh] sm:max-h-[92vh] flex flex-col overflow-hidden border border-slate-200/80 animate-in fade-in slide-in-from-bottom-4 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200"
      >
        {/* Architectural Dark Header */}
        <div className="px-5 sm:px-6 py-4 bg-slate-900 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/20 text-emerald-300 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="faktur-jual-title" className="font-extrabold text-white text-base sm:text-lg tracking-tight">
                {isUmkm ? 'Jual Barang' : 'Faktur Penjualan'}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                {isUmkm ? 'Stok berkurang dan uang masuk tercatat otomatis.' : 'Nomor faktur dibuat otomatis saat disimpan. Stok berkurang dan pembayaran tercatat di kas.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition shrink-0 touch-manipulation"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={simpan} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
              {/* Kolom Kiri (Utama): Pelanggan & Rincian Barang */}
              <div className="lg:col-span-8 space-y-4">
                {/* 1. Ditagihkan Kepada */}
                <fieldset className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                  <legend className="px-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {isUmkm ? 'Pembeli' : 'Ditagihkan Kepada'}
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="fj-pelanggan" className={label}>
                        {isUmkm ? (h.sisaPiutang > 0 ? 'Nama pelanggan (wajib)' : 'Nama pelanggan (boleh kosong)') : <>Pelanggan / Toko <span className="text-red-500">*</span></>}
                      </label>
                      <input
                        id="fj-pelanggan"
                        list="fj-daftar-pelanggan"
                        required={!isUmkm || h.sisaPiutang > 0}
                        value={pelanggan}
                        onChange={(e) => pilihPelanggan(e.target.value)}
                        placeholder="Ketik / pilih dari daftar kontak"
                        className={`${input} h-10 font-semibold`}
                      />
                      <datalist id="fj-daftar-pelanggan">
                        {kontak.map((k) => (
                          <option key={k.id} value={k.nama} />
                        ))}
                      </datalist>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {pelangganTerpilih ? 'Terhubung ke daftar kontak' : 'Pelanggan baru / tidak terdaftar'}
                      </p>
                    </div>
                    <div>
                      <label htmlFor="fj-telepon" className={label}>Telepon</label>
                      <input id="fj-telepon" value={telepon} onChange={(e) => setTelepon(e.target.value)} className={`${input} h-10`} />
                    </div>
                    <div className={isUmkm ? 'hidden' : 'sm:col-span-2'}>
                      <label htmlFor="fj-alamat" className={label}>Alamat Kirim</label>
                      <input id="fj-alamat" value={alamat} onChange={(e) => setAlamat(e.target.value)} className={`${input} h-10`} />
                    </div>
                  </div>
                </fieldset>

                {/* 2. Rincian Barang (Card-Based Touch Ready) */}
                <section aria-labelledby="fj-barang" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 id="fj-barang" className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Rincian Barang ({baris.length})
                      </h3>
                      <p className="text-[11px] text-slate-400">Pilih produk, satuan jual, jumlah, dan diskon per item</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBaris((p) => [...p, barisKosong()])}
                      className="inline-flex items-center gap-1.5 h-10 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs active:scale-95 transition touch-manipulation shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      Tambah Barang
                    </button>
                  </div>

                  <div className="space-y-3">
                    {baris.map((b, i) => {
                      const produk = invBySku.get(b.sku);
                      const stok = produk?.stok;
                      const isi = isiKarton(produk);
                      const lebih = !!b.sku && qtyPcs(b) > (stok ?? 0);
                      return (
                        <div
                          key={i}
                          className={`rounded-2xl border p-3.5 transition ${
                            lebih ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-slate-50/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="w-6 h-6 rounded-lg bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                                {i + 1}
                              </span>
                              <select
                                required
                                aria-label={`Produk baris ${i + 1}`}
                                value={b.sku}
                                onChange={(e) => pilihProduk(i, e.target.value)}
                                className={`${input} h-10 font-semibold bg-white`}
                              >
                                <option value="">Pilih barang…</option>
                                {inventoryList.map((p) => (
                                  <option key={p.sku} value={p.sku}>
                                    {p.sku} · {p.namaBarang} (stok {p.stok})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <button
                              type="button"
                              onClick={() => setBaris((p) => p.filter((_, idx) => idx !== i))}
                              disabled={baris.length === 1}
                              aria-label={`Hapus baris ${i + 1}`}
                              className="w-10 h-10 flex items-center justify-center rounded-xl text-red-600 bg-white border border-slate-200 hover:bg-red-50 disabled:opacity-30 shrink-0 touch-manipulation"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-start">
                            <div className="sm:col-span-3">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Qty</span>
                              <input
                                type="number"
                                min={1}
                                required
                                aria-label={`Qty baris ${i + 1}`}
                                aria-invalid={lebih}
                                value={b.qty}
                                onChange={(e) => ubahBaris(i, { qty: parseInt(e.target.value, 10) || 0 })}
                                className={`${input} h-10 bg-white text-center font-bold tabular-nums ${lebih ? 'border-red-400 bg-red-50 text-red-700' : ''}`}
                              />
                              {lebih && (
                                <div className="text-[10px] font-semibold text-red-600 mt-1">
                                  Stok {stok ?? 0} {satuanDasarOf(produk)}
                                  {isUmkm && (
                                    <a href={`/stock-balancing?sku=${encodeURIComponent(b.sku)}`} className="ml-1 underline">
                                      Sesuaikan stok
                                    </a>
                                  )}
                                </div>
                              )}
                              {!lebih && b.satuan === 'karton' && (
                                <div className="text-[10px] text-slate-500 mt-1 tabular-nums">
                                  = {qtyPcs(b)} {satuanDasarOf(produk)}
                                  {produk?.gramasi && formatUkuranKali(produk.gramasi, qtyPcs(b))
                                    ? ` (${formatUkuranKali(produk.gramasi, qtyPcs(b))})`
                                    : ''}
                                </div>
                              )}
                            </div>

                            <div className="sm:col-span-3">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Satuan</span>
                              <PilihSatuan
                                compact
                                value={b.satuan}
                                onChange={(s) => gantiSatuan(i, s)}
                                produk={produk}
                                ariaLabel={`Satuan beli baris ${i + 1}`}
                              />
                              {b.satuan === 'karton' && isi <= 0 && (
                                <div className="mt-1.5 flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={2}
                                    value={b.isiKarton ?? ''}
                                    onChange={(e) => {
                                      const newIsi = parseInt(e.target.value, 10) || 0;
                                      const hargaPcs = produk?.hargaJual ? parseFloat(produk.hargaJual) : 0;
                                      ubahBaris(i, {
                                        isiKarton: newIsi,
                                        ...(hargaPcs > 0 && newIsi >= 2 ? { hargaJual: hargaPcs * newIsi } : {}),
                                      });
                                    }}
                                    placeholder="Isi"
                                    aria-label={`Isi per karton baris ${i + 1}`}
                                    className="w-16 h-8 px-2 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold outline-none focus:border-emerald-500"
                                  />
                                  <span className="text-[10px] text-amber-700 font-semibold">pcs/krt</span>
                                </div>
                              )}
                            </div>

                            <div className="sm:col-span-3">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Harga / Satuan</span>
                              <input
                                type="number"
                                min={0}
                                aria-label={`Harga baris ${i + 1}`}
                                value={b.hargaJual}
                                onChange={(e) => ubahBaris(i, { hargaJual: parseFloat(e.target.value) || 0 })}
                                className={`${input} h-10 bg-white text-right tabular-nums font-semibold`}
                              />
                              {b.satuan === 'karton' && (() => {
                                const normal = (produk?.hargaJual ? parseFloat(produk.hargaJual) : 0) * isiEfektif(b);
                                const selisih = normal - b.hargaJual;
                                return normal > 0 && selisih > 0 ? (
                                  <div className="mt-1 flex items-center justify-between gap-1 text-[10px] font-semibold text-amber-700">
                                    <span>Grosir: hemat {formatRupiah(selisih)} / karton dari harga normal</span>
                                    <button type="button" onClick={() => ubahBaris(i, { hargaJual: normal })} className="underline">
                                      Normal
                                    </button>
                                  </div>
                                ) : (
                                  <div className="mt-1 text-[10px] text-slate-400">Ubah harga untuk harga grosir karton</div>
                                );
                              })()}
                            </div>

                            <div className="sm:col-span-3 flex flex-col justify-between">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Disk % & Subtotal</span>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  aria-label={`Diskon baris ${i + 1}`}
                                  value={b.diskon}
                                  onChange={(e) =>
                                    ubahBaris(i, { diskon: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) })
                                  }
                                  className={`${input} w-16 h-10 bg-white text-center tabular-nums shrink-0`}
                                />
                                <div className="flex-1 text-right font-extrabold text-sm text-slate-900 tabular-nums truncate">
                                  {formatRupiah(h.totalBaris[i] ?? 0)}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Kolom Kanan (Sidebar): Detail Faktur, Pembayaran & Ringkasan */}
              <div className="lg:col-span-4 space-y-4">
                {/* Detail Faktur & Pembayaran */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Detail & Pembayaran
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="fj-tanggal" className={label}>
                        Tanggal <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="fj-tanggal"
                        type="date"
                        required
                        value={tanggal}
                        onChange={(e) => setTanggal(e.target.value)}
                        className={`${input} h-10`}
                      />
                    </div>
                    <div className={isUmkm ? 'hidden' : undefined}>
                      <label htmlFor="fj-salesman" className={label}>Salesman</label>
                      <input
                        id="fj-salesman"
                        value={salesman}
                        onChange={(e) => setSalesman(e.target.value)}
                        placeholder="Nama salesman"
                        className={`${input} h-10`}
                      />
                    </div>
                  </div>

                  <div>
                    <span className={label}>Metode Pembayaran</span>
                    <div role="radiogroup" aria-label="Metode pembayaran" className={`grid gap-1.5 bg-slate-100 p-1 rounded-xl ${isUmkm ? 'grid-cols-2' : 'grid-cols-3'}`}>
                      {(isUmkm ? METODE_UMKM : METODE).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          aria-checked={metode === m.id}
                          onClick={() => {
                            setMetode(m.id);
                            setDibayar('');
                          }}
                          className={`py-2 px-2 rounded-lg text-center transition touch-manipulation ${
                            metode === m.id
                              ? 'bg-white text-slate-900 shadow-xs font-bold ring-1 ring-slate-200'
                              : 'text-slate-500 hover:text-slate-800 font-medium'
                          }`}
                        >
                          <div className="text-xs">{m.label}</div>
                          <div className="text-[9px] text-slate-400 truncate">{m.hint}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className={h.sisaPiutang > 0 ? '' : 'col-span-2'}>
                      <label htmlFor="fj-dibayar" className={label}>
                        {metode === 'tempo' ? 'Uang Muka (DP)' : 'Jumlah Dibayar'}
                      </label>
                      <input
                        id="fj-dibayar"
                        type="number"
                        min={0}
                        value={dibayar === '' ? h.dibayar : dibayar}
                        onChange={(e) => setDibayar(e.target.value)}
                        className={`${input} h-10 text-right tabular-nums font-bold`}
                      />
                    </div>
                    {h.sisaPiutang > 0 && (
                      <div>
                        <label htmlFor="fj-tempo" className={label}>Jatuh Tempo</label>
                        <input
                          id="fj-tempo"
                          type="date"
                          value={jatuhTempo}
                          min={tanggal}
                          onChange={(e) => setJatuhTempo(e.target.value)}
                          className={`${input} h-10`}
                        />
                        <p className="text-[10px] text-slate-400 mt-0.5">Kosong = 30 hari</p>
                      </div>
                    )}
                  </div>

                  {isUmkm && metode === 'tempo' && h.dibayar > 0 && (
                    <div>
                      <label htmlFor="fj-uang-muka" className={label}>Uang muka dibayar lewat</label>
                      <select
                        id="fj-uang-muka"
                        value={metodeUangMuka}
                        onChange={(e) => setMetodeUangMuka(e.target.value as typeof metodeUangMuka)}
                        className={`${input} h-10 font-semibold`}
                      >
                        <option value="tunai">Tunai</option>
                        <option value="transfer">Transfer</option>
                        <option value="qris">QRIS</option>
                      </select>
                    </div>
                  )}

                  <div>
                    <label htmlFor="fj-catatan" className={label}>Catatan Faktur</label>
                    <textarea
                      id="fj-catatan"
                      rows={2}
                      value={catatan}
                      onChange={(e) => setCatatan(e.target.value)}
                      placeholder="Syarat pembayaran, nomor rekening, instruksi pengiriman…"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none resize-none"
                    />
                  </div>
                </div>

                {/* Ringkasan Tagihan */}
                <dl className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs text-sm space-y-2.5">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider pb-1 border-b border-slate-100">
                    Ringkasan Tagihan
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-600">Subtotal</dt>
                    <dd className="tabular-nums font-semibold text-slate-900">{formatRupiah(h.subtotal)}</dd>
                  </div>
                  <div className="flex justify-between items-center gap-3">
                    <dt className="text-slate-600">
                      <label htmlFor="fj-diskon">Diskon (Rp)</label>
                    </dt>
                    <dd>
                      <input
                        id="fj-diskon"
                        type="number"
                        min={0}
                        value={diskonFaktur}
                        onChange={(e) => setDiskonFaktur(e.target.value)}
                        placeholder="0"
                        className="w-32 h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-right tabular-nums outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </dd>
                  </div>
                  <div className={isUmkm ? 'hidden' : 'flex justify-between text-slate-500 text-xs'}>
                    <dt>DPP (setelah diskon)</dt>
                    <dd className="tabular-nums">{formatRupiah(h.dpp)}</dd>
                  </div>
                  <div className={isUmkm ? 'hidden' : 'flex justify-between items-center gap-3'}>
                    <dt className="text-slate-600 flex items-center gap-2">
                      <label htmlFor="fj-ppn">PPN</label>
                      <select
                        id="fj-ppn"
                        value={ppnPersen}
                        onChange={(e) => setPpnPersen(e.target.value)}
                        className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-xs outline-none focus:border-emerald-500"
                      >
                        <option value="0">Tanpa PPN</option>
                        <option value="11">11%</option>
                        <option value="12">12%</option>
                      </select>
                    </dt>
                    <dd className="tabular-nums font-semibold">{formatRupiah(h.ppn)}</dd>
                  </div>
                  <div className={isUmkm ? 'hidden' : 'flex justify-between items-center gap-3'}>
                    <dt className="text-slate-600">
                      <label htmlFor="fj-ongkir">Ongkir (Rp)</label>
                    </dt>
                    <dd>
                      <input
                        id="fj-ongkir"
                        type="number"
                        min={0}
                        value={ongkir}
                        onChange={(e) => setOngkir(e.target.value)}
                        placeholder="0"
                        className="w-32 h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-right tabular-nums outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </dd>
                  </div>
                  <div className="flex justify-between items-baseline pt-3 mt-1 border-t border-slate-200">
                    <dt className="font-bold text-slate-900 uppercase tracking-wide text-xs">Grand Total</dt>
                    <dd className="text-2xl font-black text-emerald-700 tabular-nums">{formatRupiah(h.grandTotal)}</dd>
                  </div>
                  <div className="flex justify-between text-slate-600 text-xs">
                    <dt>Dibayar</dt>
                    <dd className="tabular-nums font-semibold">{formatRupiah(h.dibayar)}</dd>
                  </div>
                  <div className="flex justify-between items-center pt-1">
                    <dt className="font-semibold text-slate-800 text-xs">{isUmkm ? 'Sisa Bon' : 'Sisa Piutang'}</dt>
                    <dd className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          h.status === 'lunas'
                            ? 'bg-emerald-100 text-emerald-800'
                            : h.status === 'sebagian'
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {LABEL_STATUS[h.status]}
                      </span>
                      <span className={`tabular-nums font-bold ${h.sisaPiutang > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
                        {formatRupiah(h.sisaPiutang)}
                      </span>
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white">
            <div className="text-xs text-slate-600 font-medium">
              <span className="font-bold text-slate-900">{baris.length}</span> barang ·{' '}
              <span className="font-bold text-slate-900">{baris.reduce((s, b) => s + (b.qty || 0), 0)}</span> item ·{' '}
              <span className="font-extrabold text-emerald-700">{formatRupiah(h.grandTotal)}</span>
            </div>
            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-none h-11 px-5 border border-slate-200 text-slate-700 rounded-xl text-sm font-semibold hover:bg-slate-100 active:scale-95 transition touch-manipulation"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting || stokKurang}
                className="flex-1 sm:flex-none h-11 px-6 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 active:scale-95 transition touch-manipulation"
              >
                {submitting && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {isUmkm ? 'Simpan Penjualan' : 'Simpan Faktur'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

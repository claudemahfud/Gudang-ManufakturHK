'use client';

// Saldo Awal (Mode UMKM): posisi usaha yang sudah berjalan. Diisi bertahap, bisa dibatalkan, bukan laba.
import { useCallback, useEffect, useState } from 'react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import { formatRupiah } from '@/shared/lib/utils';
import {
  InputKartonPcs, JUMLAH_KOSONG, hariIni, input, kartu, kirim, label, tombolUtama, totalPcs, useBarangUmkm, usePesan,
} from '@/views/umkm/bersama';

const BAGIAN = { stok: 'Stok barang', uang: 'Uang', hutang: 'Hutang ke suplier', bon: 'Bon pelanggan' } as const;
type Bagian = keyof typeof BAGIAN;

interface Isian {
  id: string;
  jenis: Bagian;
  uraian: string;
  jumlah: string;
  dibatalkanPada: string | null;
}

const KOSONG = { sku: '', harga: '', akun: 'tunai', nama: '', telepon: '', jumlah: '', jatuhTempo: '' };

export default function SaldoAwal() {
  const { barang, muat: muatBarang } = useBarangUmkm();
  const { beri, tampil } = usePesan();
  const [bagian, setBagian] = useState<Bagian>('stok');
  const [items, setItems] = useState<Isian[]>([]);
  const [selesai, setSelesai] = useState(false);
  const [form, setForm] = useState(KOSONG);
  const [tanggal, setTanggal] = useState(hariIni);
  const [qty, setQty] = useState(JUMLAH_KOSONG);
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    const json = await (await fetch('/api/saldo-awal')).json();
    if (!json.success) return beri(json.message || 'Gagal memuat saldo awal', true);
    setItems(json.data.items);
    setSelesai(json.data.selesai);
  }, [beri]);
  useEffect(() => {
    void Promise.resolve().then(muat).catch(() => beri('Gagal memuat saldo awal', true));
  }, [muat, beri]);

  const produk = barang.find((b) => b.sku === form.sku);
  const pcs = totalPcs(qty, produk);
  const ubah = (k: keyof typeof KOSONG) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const proses = async (body: object, sukses: string) => {
    if (sibuk) return false;
    setSibuk(true);
    const hasil = await kirim('/api/saldo-awal', body);
    setSibuk(false);
    if (!hasil.ok) {
      beri(hasil.pesan || 'Gagal menyimpan', true);
      return false;
    }
    beri(sukses);
    void muat();
    void muatBarang();
    return true;
  };

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bagian === 'stok' && (!produk || !pcs)) return beri('Pilih barang dan isi jumlahnya', true);
    const body =
      bagian === 'stok'
        ? { jenis: 'stok', sku: form.sku, qtyPcs: pcs, hargaBeliPcs: Number(form.harga) }
        : bagian === 'uang'
          ? { jenis: 'uang', akun: form.akun, jumlah: Number(form.jumlah) }
          : { jenis: bagian, nama: form.nama, telepon: form.telepon, jumlah: Number(form.jumlah), tanggal, jatuhTempo: form.jatuhTempo };
    if (await proses(body, 'Tersimpan')) {
      setForm(KOSONG);
      setQty(JUMLAH_KOSONG);
    }
  };

  const daftar = items.filter((i) => i.jenis === bagian);

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul="Saldo Awal" sub="Catat posisi usaha saat ini. Boleh bertahap dan bisa dibatalkan. Tidak dihitung sebagai penjualan atau laba." />

      <div className={`${kartu} flex flex-wrap items-center justify-between gap-2`}>
        <p className="text-sm text-slate-700">{selesai ? 'Saldo Awal sudah ditandai selesai. Isian tetap bisa ditambah.' : 'Sudah mencatat semua yang diingat? Tandai selesai.'}</p>
        <button type="button" disabled={sibuk} onClick={() => proses({ selesai: !selesai }, selesai ? 'Dibuka lagi' : 'Ditandai selesai')} className="h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
          {selesai ? 'Buka lagi' : 'Tandai selesai'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Bagian saldo awal">
        {(Object.keys(BAGIAN) as Bagian[]).map((b) => (
          <button key={b} type="button" aria-pressed={bagian === b} onClick={() => { setBagian(b); setForm(KOSONG); setQty(JUMLAH_KOSONG); }} className={`h-11 rounded-xl border text-sm font-bold ${bagian === b ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
            {BAGIAN[b]}
          </button>
        ))}
      </div>

      <form onSubmit={simpan} className={`${kartu} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
        {bagian === 'stok' && (
          <>
            <label className={`${label} sm:col-span-2`}>
              Barang (daftarkan dulu di Master Barang)
              <select required value={form.sku} onChange={(e) => { setForm((f) => ({ ...f, sku: e.target.value, harga: barang.find((b) => b.sku === e.target.value)?.hargaBeli ?? '' })); setQty(JUMLAH_KOSONG); }} className={input}>
                <option value="">Pilih barang</option>
                {barang.map((b) => <option key={b.sku} value={b.sku}>{b.namaBarang} (stok {b.stok})</option>)}
              </select>
            </label>
            <div className="sm:col-span-2">
              <span className={label}>Jumlah hasil hitung{pcs ? ` = ${pcs}` : ''}</span>
              <InputKartonPcs nama={produk?.namaBarang ?? 'barang'} nilai={qty} onChange={setQty} produk={produk} />
            </div>
            <label className={`${label} sm:col-span-2`}>
              Harga modal per pcs (boleh perkiraan)
              <input type="number" inputMode="decimal" required min={0} step="any" value={form.harga} onChange={ubah('harga')} className={input} />
              <span className="mt-1 block text-[11px] font-normal text-amber-800">Bila perkiraan, margin barang ini ikut perkiraan.</span>
            </label>
          </>
        )}
        {bagian === 'uang' && (
          <label className={label}>
            Tempat uang
            <select value={form.akun} onChange={ubah('akun')} className={input}>
              <option value="tunai">Tunai</option>
              <option value="transfer">Bank</option>
              <option value="qris">QRIS</option>
            </select>
          </label>
        )}
        {(bagian === 'hutang' || bagian === 'bon') && (
          <>
            <label className={label}>{bagian === 'hutang' ? 'Nama suplier' : 'Nama pelanggan'}<input type="text" required maxLength={150} value={form.nama} onChange={ubah('nama')} className={input} /></label>
            {bagian === 'bon' && <label className={label}>Telepon (boleh kosong)<input type="tel" maxLength={30} value={form.telepon} onChange={ubah('telepon')} className={input} /></label>}
            <label className={label}>Tanggal (kira-kira)<input type="date" required max={hariIni()} value={tanggal} onChange={(e) => setTanggal(e.target.value)} className={input} /></label>
            <label className={label}>Jatuh tempo (kosong = 30 hari)<input type="date" value={form.jatuhTempo} onChange={ubah('jatuhTempo')} className={input} /></label>
          </>
        )}
        {bagian !== 'stok' && <label className={label}>{bagian === 'uang' ? 'Jumlah uang saat ini (Rp)' : 'Sisa yang belum dibayar (Rp)'}<input type="number" inputMode="numeric" required min={1} value={form.jumlah} onChange={ubah('jumlah')} className={input} /></label>}
        <div className="flex items-end justify-end sm:col-span-2 lg:col-span-4">
          <button type="submit" disabled={sibuk} className={`${tombolUtama} w-full sm:w-auto`}>Tambahkan</button>
        </div>
      </form>

      <section aria-label={`Isian ${BAGIAN[bagian]}`} className={`${kartu} p-0`}>
        {daftar.length === 0 && <p className="p-8 text-center text-sm text-slate-500">Belum ada isian {BAGIAN[bagian].toLowerCase()}.</p>}
        <ul className="divide-y divide-slate-100">
          {daftar.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
              <span className={`flex-1 min-w-40 font-semibold ${i.dibatalkanPada ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{i.uraian}</span>
              <span className="tabular-nums font-bold text-slate-900">{formatRupiah(Number(i.jumlah))}</span>
              {i.dibatalkanPada ? (
                <span className="text-xs font-semibold text-red-700">Dibatalkan</span>
              ) : (
                <button type="button" disabled={sibuk} onClick={() => confirm(`Batalkan "${i.uraian}"?`) && proses({ batalkan: i.id }, 'Dibatalkan')} className="h-9 rounded-lg border border-red-300 px-3 text-xs font-semibold text-red-700 hover:bg-red-50">Batalkan</button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

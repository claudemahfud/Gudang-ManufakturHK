'use client';

// Barang Keluar (dipakai sendiri / bonus) dan Barang Rusak Mode UMKM: dua menu, satu layar.
import { useCallback, useEffect, useState } from 'react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { InputKartonPcs, JUMLAH_KOSONG, hariIni, input, kartu, kirim, label, tombolUtama, totalPcs, useBarangUmkm, usePesan } from './bersama';

interface Catatan {
  id: string;
  tanggal: string;
  sku: string;
  namaBarang: string;
  qty: number;
  keterangan: string | null;
  hpp?: string | null;
}

const TEKS = {
  pakai: {
    judul: 'Barang Keluar',
    sub: 'Barang yang keluar bukan karena dijual: dipakai sendiri atau bonus. Stok berkurang, modalnya masuk biaya.',
    daftar: '/api/pemakaian',
    batal: (id: string) => `/api/pemakaian/${id}`,
  },
  rusak: {
    judul: 'Barang Rusak',
    sub: 'Barang rusak atau kedaluwarsa. Stok berkurang dan dicatat sebagai kerugian.',
    daftar: '/api/barang-rusak?divisi=UMKM',
    batal: (id: string) => `/api/barang-rusak/${id}`,
  },
} as const;

export default function KeluarStok({ ragam }: { ragam: keyof typeof TEKS }) {
  const t = TEKS[ragam];
  const { barang, muat: muatBarang } = useBarangUmkm();
  const { beri, tampil } = usePesan();
  const [data, setData] = useState<Catatan[]>([]);
  const [sku, setSku] = useState('');
  const [jumlah, setJumlah] = useState(JUMLAH_KOSONG);
  const [jenis, setJenis] = useState<'dipakai' | 'bonus'>('dipakai');
  const [tanggal, setTanggal] = useState(hariIni);
  const [keterangan, setKeterangan] = useState('');
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    const json = await (await fetch(t.daftar)).json();
    if (json.success) setData(json.data);
    else beri(json.message || 'Gagal memuat data', true);
  }, [t.daftar, beri]);
  useEffect(() => {
    void Promise.resolve().then(muat).catch(() => beri('Gagal memuat data', true));
  }, [muat, beri]);

  const produk = barang.find((b) => b.sku === sku);
  const pcs = totalPcs(jumlah, produk);
  const lebih = produk !== undefined && pcs !== null && pcs > produk.stok;

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sibuk) return;
    if (!produk || !pcs) return beri('Pilih barang dan isi jumlahnya', true);
    setSibuk(true);
    const hasil =
      ragam === 'pakai'
        ? await kirim('/api/pemakaian', { sku, qty: pcs, satuan: 'pcs', jenis, tanggal, keterangan })
        : await kirim('/api/barang-rusak', { sku, namaBarang: produk.namaBarang, qty: pcs, divisi: 'UMKM', tanggal, keterangan });
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal menyimpan', true);
    beri('Tersimpan');
    setSku('');
    setJumlah(JUMLAH_KOSONG);
    setKeterangan('');
    void muat();
    void muatBarang();
  };

  const batalkan = async (c: Catatan) => {
    if (sibuk || !confirm(`Batalkan catatan ${c.namaBarang} (${c.qty})? Stok dikembalikan.`)) return;
    setSibuk(true);
    const hasil = await kirim(t.batal(c.id), undefined, 'DELETE');
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal membatalkan', true);
    beri('Dibatalkan, stok kembali');
    void muat();
    void muatBarang();
  };

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul={t.judul} sub={t.sub} />
      <form onSubmit={simpan} className={`${kartu} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
        <label className={`${label} sm:col-span-2`}>
          Barang
          <select required value={sku} onChange={(e) => { setSku(e.target.value); setJumlah(JUMLAH_KOSONG); }} className={input}>
            <option value="">Pilih barang</option>
            {barang.map((b) => (
              <option key={b.sku} value={b.sku}>{b.namaBarang} (stok {b.stok})</option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-2">
          <span className={label}>Jumlah{pcs ? ` = ${pcs}` : ''}</span>
          <InputKartonPcs nama={produk?.namaBarang ?? 'barang'} nilai={jumlah} onChange={setJumlah} produk={produk} />
          {lebih && (
            <p className="mt-1 text-xs font-semibold text-red-700">
              Melebihi stok tercatat ({produk.stok}). <a className="underline" href={`/stock-balancing?sku=${encodeURIComponent(sku)}`}>Sesuaikan stok</a>
            </p>
          )}
        </div>
        {ragam === 'pakai' && (
          <label className={label}>
            Jenis
            <select value={jenis} onChange={(e) => setJenis(e.target.value as typeof jenis)} className={input}>
              <option value="dipakai">Dipakai sendiri</option>
              <option value="bonus">Bonus / sampel</option>
            </select>
          </label>
        )}
        <label className={label}>
          Tanggal
          <input type="date" required max={hariIni()} value={tanggal} onChange={(e) => setTanggal(e.target.value)} className={input} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Catatan (boleh kosong)
          <input type="text" maxLength={500} value={keterangan} onChange={(e) => setKeterangan(e.target.value)} className={input} />
        </label>
        <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
          <button type="submit" disabled={sibuk || lebih} className={`${tombolUtama} w-full sm:w-auto`}>Simpan</button>
        </div>
      </form>

      <section aria-label="Riwayat" className={`${kartu} p-0 overflow-x-auto`}>
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-slate-900 text-left text-xs text-white">
            <tr>
              <th className="p-3">Tanggal</th>
              <th className="p-3">Barang</th>
              <th className="p-3 text-right">Jumlah</th>
              <th className="p-3">Catatan</th>
              {ragam === 'pakai' && <th className="p-3 text-right">Modal</th>}
              <th className="p-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.length === 0 && (
              <tr><td colSpan={6} className="p-8 text-center text-slate-500">Belum ada catatan.</td></tr>
            )}
            {data.map((c) => (
              <tr key={c.id}>
                <td className="p-3 whitespace-nowrap">{formatTanggal(c.tanggal)}</td>
                <td className="p-3 font-semibold text-slate-900">{c.namaBarang}</td>
                <td className="p-3 text-right tabular-nums">{c.qty}</td>
                <td className="p-3 text-slate-600">{c.keterangan || '-'}</td>
                {ragam === 'pakai' && <td className="p-3 text-right tabular-nums">{formatRupiah(Number(c.hpp) || 0)}</td>}
                <td className="p-3 text-right">
                  <button type="button" disabled={sibuk} onClick={() => batalkan(c)} className="h-9 rounded-lg border border-red-300 px-3 text-xs font-semibold text-red-700 hover:bg-red-50">Batalkan</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

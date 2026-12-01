'use client';

// Stock Balancing (Mode UMKM): samakan stok aplikasi dengan hitungan aktual. Semua hitungan tercatat.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import { exportToCsv } from '@/shared/lib/export';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { ALASAN_SELISIH, alasanDari, type AlasanSelisih } from '@/shared/lib/stock-balancing-aturan';
import {
  InputKartonPcs, JUMLAH_KOSONG, input, kartu, kirim, label, tombolUtama, totalPcs, useBarangUmkm, usePesan,
  type BarangUmkm, type IsianJumlah,
} from '@/views/umkm/bersama';

interface Hitung {
  sku: string;
  stokTercatat: number;
  jumlah: IsianJumlah;
  alasan: AlasanSelisih;
  keterangan: string;
}

interface Riwayat {
  sesi_id: string;
  tanggal: string;
  created_by: string | null;
  pembalik_dari: string | null;
  dibatalkan: boolean;
  sku: string;
  nama_barang: string;
  stok_sistem: number;
  stok_fisik_aktual: number;
  selisih: number;
  nilai: number;
  alasan: string;
  keterangan: string | null;
}

const baru = (b: BarangUmkm): Hitung => ({ sku: b.sku, stokTercatat: b.stok, jumlah: JUMLAH_KOSONG, alasan: 'belum_tahu', keterangan: '' });
const tanda = (n: number) => (n > 0 ? `+${n}` : String(n));
// kolom waktu tanpa zona disimpan dalam UTC
const waktu = (v: string) => new Date(/[zZ]|\+\d\d/.test(v) ? v : `${v.replace(' ', 'T')}Z`);

export default function StockBalancing() {
  const { barang, muat: muatBarang } = useBarangUmkm();
  const { beri, tampil } = usePesan();
  const [daftar, setDaftar] = useState<Hitung[]>([]);
  const [riwayat, setRiwayat] = useState<Riwayat[]>([]);
  const [dari, setDari] = useState('');
  const [sampai, setSampai] = useState('');
  const [saring, setSaring] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const sudahPraPilih = useRef(false);

  const muatRiwayat = useCallback(async () => {
    const q = new URLSearchParams({ dari, sampai, sku: saring });
    const json = await (await fetch(`/api/stock-balancing?${q}`)).json();
    if (json.success) setRiwayat(json.data);
    else beri(json.message || 'Gagal memuat riwayat', true);
  }, [dari, sampai, saring, beri]);
  useEffect(() => {
    void Promise.resolve().then(muatRiwayat).catch(() => beri('Gagal memuat riwayat', true));
  }, [muatRiwayat, beri]);

  // Dari tombol "Sesuaikan stok": /stock-balancing?sku=...
  useEffect(() => {
    if (sudahPraPilih.current || barang.length === 0) return;
    sudahPraPilih.current = true;
    const target = barang.find((b) => b.sku === new URLSearchParams(window.location.search).get('sku'));
    if (target) void Promise.resolve().then(() => setDaftar([baru(target)]));
  }, [barang]);

  const bySku = useMemo(() => new Map(barang.map((b) => [b.sku, b])), [barang]);
  const rinci = daftar.map((h) => {
    const produk = bySku.get(h.sku);
    const aktual = totalPcs(h.jumlah, produk);
    const selisih = aktual === null ? null : aktual - h.stokTercatat;
    return { ...h, produk, aktual, selisih, nilai: selisih === null ? 0 : selisih * (Number(produk?.hargaBeli) || 0) };
  });
  const ubah = (sku: string, patch: Partial<Hitung>) => setDaftar((d) => d.map((h) => (h.sku === sku ? { ...h, ...patch } : h)));

  const simpan = async () => {
    if (sibuk || rinci.length === 0) return;
    if (rinci.some((r) => r.aktual === null)) return beri('Isi jumlah aktual setiap barang (isi 0 bila habis)', true);
    const total = rinci.reduce((s, r) => s + r.nilai, 0);
    if (!confirm(`Simpan hitungan ${rinci.length} barang? Nilai selisih ${formatRupiah(total)}. Stok mengikuti jumlah aktual.`)) return;
    setSibuk(true);
    const hasil = await kirim('/api/stock-balancing', {
      items: rinci.map((r) => ({ sku: r.sku, stokTercatat: r.stokTercatat, aktualPcs: r.aktual, alasan: r.alasan, keterangan: r.keterangan })),
    });
    if (hasil.status === 409) {
      // stok berubah saat menghitung: tampilkan angka terbaru, hitungan aktual tetap untuk diperiksa lagi
      const terbaru = new Map((await muatBarang()).map((b) => [b.sku, b.stok]));
      setDaftar((d) => d.map((h) => ({ ...h, stokTercatat: terbaru.get(h.sku) ?? h.stokTercatat })));
    }
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal menyimpan', true);
    beri('Stok disesuaikan');
    setDaftar([]);
    void muatBarang();
    void muatRiwayat();
  };

  const batalkan = async (sesiId: string) => {
    if (sibuk || !confirm('Batalkan hitungan ini? Stok dikembalikan seperti sebelum disesuaikan.')) return;
    setSibuk(true);
    const hasil = await kirim('/api/stock-balancing', { batalkan: sesiId });
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal membatalkan', true);
    beri('Hitungan dibatalkan');
    void muatBarang();
    void muatRiwayat();
  };

  const ekspor = () =>
    exportToCsv({
      filename: 'stock-balancing',
      data: riwayat,
      columns: [
        { header: 'Waktu', accessor: (r) => waktu(r.tanggal).toLocaleString('id-ID') },
        { header: 'SKU', accessor: (r) => r.sku },
        { header: 'Barang', accessor: (r) => r.nama_barang },
        { header: 'Stok Tercatat', accessor: (r) => r.stok_sistem },
        { header: 'Aktual', accessor: (r) => r.stok_fisik_aktual },
        { header: 'Selisih', accessor: (r) => r.selisih },
        { header: 'Nilai', accessor: (r) => r.nilai },
        { header: 'Alasan', accessor: (r) => ALASAN_SELISIH[alasanDari(r.alasan)] },
        { header: 'Catatan', accessor: (r) => r.keterangan ?? '' },
        { header: 'Status', accessor: (r) => (r.pembalik_dari ? 'Pembalik' : r.dibatalkan ? 'Dibatalkan' : '') },
        { header: 'Oleh', accessor: (r) => r.created_by ?? '' },
      ],
    });

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul="Stock Balancing" sub="Hitung barang yang ada, lalu samakan stok aplikasi. Semua hitungan tersimpan, termasuk yang cocok." />

      <section aria-label="Hitungan baru" className={`${kartu} space-y-3`}>
        <label className={label}>
          Tambah barang yang dihitung
          <select
            className={input}
            value=""
            onChange={(e) => {
              const b = bySku.get(e.target.value);
              if (b) setDaftar((d) => [...d, baru(b)]);
            }}
          >
            <option value="">Pilih barang</option>
            {barang.filter((b) => !daftar.some((h) => h.sku === b.sku)).map((b) => (
              <option key={b.sku} value={b.sku}>{b.namaBarang} (stok {b.stok})</option>
            ))}
          </select>
        </label>

        {rinci.map((r) => (
          <div key={r.sku} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-3">
              <p className="text-sm font-bold text-slate-900">{r.produk?.namaBarang ?? r.sku}</p>
              <p className="text-xs text-slate-600">Tercatat: <strong>{r.stokTercatat}</strong></p>
            </div>
            <div className="sm:col-span-4">
              <InputKartonPcs nama={r.produk?.namaBarang ?? r.sku} nilai={r.jumlah} onChange={(jumlah) => ubah(r.sku, { jumlah })} produk={r.produk} />
            </div>
            <label className="text-[11px] font-semibold text-slate-600 sm:col-span-2">
              Alasan
              <select value={r.alasan} onChange={(e) => ubah(r.sku, { alasan: alasanDari(e.target.value) })} className={input}>
                {Object.entries(ALASAN_SELISIH).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-semibold text-slate-600 sm:col-span-2">
              Catatan
              <input type="text" maxLength={500} value={r.keterangan} onChange={(e) => ubah(r.sku, { keterangan: e.target.value })} className={input} />
            </label>
            <button type="button" aria-label={`Keluarkan ${r.produk?.namaBarang ?? r.sku} dari hitungan`} onClick={() => setDaftar((d) => d.filter((h) => h.sku !== r.sku))} className="h-11 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 sm:col-span-1">
              Hapus
            </button>
            <p className={`text-xs font-bold sm:col-span-12 ${r.selisih === null ? 'text-slate-500' : r.selisih < 0 ? 'text-red-700' : r.selisih > 0 ? 'text-sky-800' : 'text-emerald-800'}`}>
              {r.selisih === null ? 'Isi jumlah aktual' : r.selisih === 0 ? 'Cocok, tidak ada selisih' : `Selisih ${tanda(r.selisih)} pcs (${formatRupiah(r.nilai)})`}
            </p>
          </div>
        ))}

        <div className="flex justify-end">
          <button type="button" disabled={sibuk || rinci.length === 0} onClick={simpan} className={`${tombolUtama} w-full sm:w-auto`}>Simpan Hitungan</button>
        </div>
      </section>

      <section aria-label="Riwayat hitungan" className={`${kartu} space-y-3`}>
        <div className="grid gap-2 sm:grid-cols-4 sm:items-end">
          <label className={label}>Dari<input type="date" value={dari} onChange={(e) => setDari(e.target.value)} className={input} /></label>
          <label className={label}>Sampai<input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} className={input} /></label>
          <label className={label}>
            Barang
            <select value={saring} onChange={(e) => setSaring(e.target.value)} className={input}>
              <option value="">Semua barang</option>
              {barang.map((b) => <option key={b.sku} value={b.sku}>{b.namaBarang}</option>)}
            </select>
          </label>
          <button type="button" onClick={ekspor} className="h-11 rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50">Ekspor Excel</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-slate-900 text-left text-xs text-white">
              <tr>
                <th className="p-2.5">Tanggal</th><th className="p-2.5">Barang</th><th className="p-2.5 text-right">Tercatat</th>
                <th className="p-2.5 text-right">Aktual</th><th className="p-2.5 text-right">Selisih</th><th className="p-2.5 text-right">Nilai</th>
                <th className="p-2.5">Alasan</th><th className="p-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {riwayat.length === 0 && <tr><td colSpan={8} className="p-8 text-center text-slate-500">Belum ada hitungan.</td></tr>}
              {riwayat.map((r, i) => (
                <tr key={`${r.sesi_id}-${r.sku}`} className={r.dibatalkan || r.pembalik_dari ? 'text-slate-500' : 'text-slate-900'}>
                  <td className="p-2.5 whitespace-nowrap">{formatTanggal(waktu(r.tanggal).toISOString())}</td>
                  <td className="p-2.5 font-semibold">{r.nama_barang}</td>
                  <td className="p-2.5 text-right tabular-nums">{r.stok_sistem}</td>
                  <td className="p-2.5 text-right tabular-nums">{r.stok_fisik_aktual}</td>
                  <td className="p-2.5 text-right font-bold tabular-nums">{tanda(r.selisih)}</td>
                  <td className="p-2.5 text-right tabular-nums">{formatRupiah(r.nilai)}</td>
                  <td className="p-2.5 text-xs">{ALASAN_SELISIH[alasanDari(r.alasan)]}{r.keterangan ? `: ${r.keterangan}` : ''}</td>
                  <td className="p-2.5 text-right text-xs">
                    {r.pembalik_dari ? 'Pembalik' : r.dibatalkan ? 'Dibatalkan' : riwayat.findIndex((x) => x.sesi_id === r.sesi_id) === i ? (
                      <button type="button" disabled={sibuk} onClick={() => batalkan(r.sesi_id)} className="h-9 rounded-lg border border-red-300 px-3 font-semibold text-red-700 hover:bg-red-50">Batalkan hitungan</button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

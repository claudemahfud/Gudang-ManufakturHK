'use client';

// Pengeluaran usaha (Mode UMKM): dicatat langsung, tanpa persetujuan.
import { useCallback, useEffect, useState } from 'react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { hariIni, input, kartu, kirim, label, tombolUtama, usePesan } from '@/views/umkm/bersama';

interface Item {
  id: string;
  noBiaya: string | null;
  tanggal: string;
  kategori: string;
  jumlah: string;
  keterangan: string | null;
  metode: string | null;
  status: string;
}

export default function Pengeluaran() {
  const { beri, tampil } = usePesan();
  const [items, setItems] = useState<Item[]>([]);
  const [akun, setAkun] = useState<{ kode: string; nama: string }[]>([]);
  const [form, setForm] = useState(() => ({ tanggal: hariIni(), akunKode: '', jumlah: '', metode: 'tunai', keterangan: '' }));
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    const json = await (await fetch('/api/pengeluaran')).json();
    if (!json.success) return beri(json.message || 'Gagal memuat pengeluaran', true);
    setItems(json.data.items);
    setAkun(json.data.akun);
  }, [beri]);
  useEffect(() => {
    void Promise.resolve().then(muat).catch(() => beri('Gagal memuat pengeluaran', true));
  }, [muat, beri]);

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sibuk) return;
    setSibuk(true);
    const hasil = await kirim('/api/pengeluaran', { ...form, jumlah: Number(form.jumlah) });
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal menyimpan', true);
    beri('Pengeluaran tersimpan');
    setForm((f) => ({ ...f, jumlah: '', keterangan: '' }));
    void muat();
  };

  const batalkan = async (i: Item) => {
    if (sibuk || !confirm(`Batalkan pengeluaran ${formatRupiah(Number(i.jumlah))} (${i.kategori})?`)) return;
    setSibuk(true);
    const hasil = await kirim('/api/pengeluaran', { batalkan: i.id });
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal membatalkan', true);
    beri('Pengeluaran dibatalkan');
    void muat();
  };

  const ubah = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul="Pengeluaran" sub="Biaya usaha seperti listrik, kemasan, dan transport. Langsung mengurangi uang dan laba." />
      <form onSubmit={simpan} className={`${kartu} grid gap-3 sm:grid-cols-2 lg:grid-cols-5`}>
        <label className={label}>Tanggal<input type="date" required max={hariIni()} value={form.tanggal} onChange={ubah('tanggal')} className={input} /></label>
        <label className={label}>
          Jenis
          <select required value={form.akunKode} onChange={ubah('akunKode')} className={input}>
            <option value="">Pilih jenis</option>
            {akun.map((a) => <option key={a.kode} value={a.kode}>{a.nama.replace(/^Beban /, '')}</option>)}
          </select>
        </label>
        <label className={label}>Nominal (Rp)<input type="number" inputMode="numeric" required min={1} value={form.jumlah} onChange={ubah('jumlah')} className={input} /></label>
        <label className={label}>
          Dibayar dengan
          <select value={form.metode} onChange={ubah('metode')} className={input}>
            <option value="tunai">Tunai</option>
            <option value="transfer">Transfer Bank</option>
          </select>
        </label>
        <label className={label}>Keterangan<input type="text" required maxLength={500} value={form.keterangan} onChange={ubah('keterangan')} className={input} /></label>
        <div className="flex justify-end sm:col-span-2 lg:col-span-5">
          <button type="submit" disabled={sibuk} className={`${tombolUtama} w-full sm:w-auto`}>Simpan Pengeluaran</button>
        </div>
      </form>

      <section aria-label="Riwayat pengeluaran" className={`${kartu} p-0 overflow-x-auto`}>
        <table className="w-full min-w-[620px] text-sm">
          <thead className="bg-slate-900 text-left text-xs text-white">
            <tr><th className="p-3">Tanggal</th><th className="p-3">Jenis</th><th className="p-3">Keterangan</th><th className="p-3">Cara</th><th className="p-3 text-right">Nominal</th><th className="p-3 text-right">Aksi</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-slate-500">Belum ada pengeluaran.</td></tr>}
            {items.map((i) => {
              const batal = i.status === 'dibatalkan';
              return (
                <tr key={i.id} className={batal ? 'text-slate-500' : 'text-slate-900'}>
                  <td className="p-3 whitespace-nowrap">{formatTanggal(i.tanggal)}</td>
                  <td className="p-3 font-semibold">{i.kategori.replace(/^Beban /, '')}</td>
                  <td className="p-3">{i.keterangan}</td>
                  <td className="p-3">{i.metode === 'transfer' ? 'Transfer' : 'Tunai'}</td>
                  <td className={`p-3 text-right tabular-nums font-bold ${batal ? 'line-through' : ''}`}>{formatRupiah(Number(i.jumlah))}</td>
                  <td className="p-3 text-right text-xs">
                    {batal ? 'Dibatalkan' : <button type="button" disabled={sibuk} onClick={() => batalkan(i)} className="h-9 rounded-lg border border-red-300 px-3 font-semibold text-red-700 hover:bg-red-50">Batalkan</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

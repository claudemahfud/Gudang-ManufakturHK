'use client';

// Uang (Mode UMKM): saldo Tunai / Bank / QRIS, tambah modal, ambil pribadi, pindah uang.
import { useCallback, useEffect, useState } from 'react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { hariIni, input, kartu, kirim, label, tombolUtama, usePesan } from '@/views/umkm/bersama';

type Akun = 'tunai' | 'transfer' | 'qris';
type Jenis = 'modal' | 'prive' | 'pindah';
const NAMA: Record<Akun, string> = { tunai: 'Tunai', transfer: 'Bank', qris: 'QRIS' };
const JENIS: Record<Jenis, { judul: string; arti: string }> = {
  modal: { judul: 'Tambah Modal', arti: 'Uang pribadi masuk ke usaha' },
  prive: { judul: 'Ambil untuk Pribadi', arti: 'Uang usaha dipakai pribadi' },
  pindah: { judul: 'Pindah Uang', arti: 'Mis. setor tunai ke bank' },
};

interface Mutasi {
  id: string;
  tanggal: string;
  keterangan: string;
  nilai: number;
  bisa_batal: boolean;
}

export default function Uang() {
  const { beri, tampil } = usePesan();
  const [saldo, setSaldo] = useState<Record<Akun, number>>({ tunai: 0, transfer: 0, qris: 0 });
  const [peringatan, setPeringatan] = useState<string | null>(null);
  const [akun, setAkun] = useState<Akun>('tunai');
  const [riwayat, setRiwayat] = useState<Mutasi[]>([]);
  const [form, setForm] = useState(() => ({ jenis: 'modal' as Jenis, dari: 'tunai' as Akun, ke: 'tunai' as Akun, jumlah: '', tanggal: hariIni(), keterangan: '' }));
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    const json = await (await fetch(`/api/uang?akun=${akun}`)).json();
    if (!json.success) return beri(json.message || 'Gagal memuat saldo', true);
    setSaldo(json.data.saldo);
    setRiwayat(json.data.riwayat);
    setPeringatan(json.data.peringatan);
  }, [akun, beri]);
  useEffect(() => {
    void Promise.resolve().then(muat).catch(() => beri('Gagal memuat saldo', true));
  }, [muat, beri]);

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sibuk) return;
    setSibuk(true);
    const hasil = await kirim('/api/uang', { ...form, jumlah: Number(form.jumlah) });
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal menyimpan', true);
    beri(hasil.pesan || 'Tersimpan');
    setForm((f) => ({ ...f, jumlah: '', keterangan: '' }));
    void muat();
  };

  const batalkan = async (m: Mutasi) => {
    if (sibuk || !confirm(`Batalkan "${m.keterangan}"?`)) return;
    setSibuk(true);
    const hasil = await kirim('/api/uang', { batalkan: m.id });
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal membatalkan', true);
    beri('Dibatalkan');
    void muat();
  };

  const pilihAkun = (nama: 'dari' | 'ke', teks: string) => (
    <label className={label}>
      {teks}
      <select value={form[nama]} onChange={(e) => setForm((f) => ({ ...f, [nama]: e.target.value as Akun }))} className={input}>
        {(Object.keys(NAMA) as Akun[]).map((a) => <option key={a} value={a}>{NAMA[a]}</option>)}
      </select>
    </label>
  );

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul="Uang" sub="Sisa uang usaha. Modal, ambil pribadi, dan pindah uang tidak mengubah laba." />
      {peringatan && <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{peringatan}</p>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="group" aria-label="Saldo; pilih untuk melihat riwayat">
        {(Object.keys(NAMA) as Akun[]).map((a) => (
          <button key={a} type="button" aria-pressed={akun === a} onClick={() => setAkun(a)} className={`${kartu} text-left ${akun === a ? 'border-emerald-600 ring-2 ring-emerald-200' : ''}`}>
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-600">{NAMA[a]}</span>
            <span className={`mt-1 block text-xl font-black tabular-nums ${saldo[a] < 0 ? 'text-red-700' : 'text-slate-900'}`}>{formatRupiah(saldo[a])}</span>
          </button>
        ))}
      </div>

      <form onSubmit={simpan} className={`${kartu} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
        <fieldset className="sm:col-span-2 lg:col-span-4">
          <legend className={label}>Catat perpindahan uang</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(JENIS) as Jenis[]).map((j) => (
              <button key={j} type="button" aria-pressed={form.jenis === j} onClick={() => setForm((f) => ({ ...f, jenis: j }))} className={`rounded-xl border p-2.5 text-left ${form.jenis === j ? 'border-emerald-600 bg-emerald-50' : 'border-slate-300'}`}>
                <span className="block text-sm font-bold text-slate-900">{JENIS[j].judul}</span>
                <span className="block text-xs text-slate-600">{JENIS[j].arti}</span>
              </button>
            ))}
          </div>
        </fieldset>
        {form.jenis !== 'modal' && pilihAkun('dari', 'Dari')}
        {form.jenis !== 'prive' && pilihAkun('ke', 'Ke')}
        <label className={label}>Nominal (Rp)<input type="number" inputMode="numeric" required min={1} value={form.jumlah} onChange={(e) => setForm((f) => ({ ...f, jumlah: e.target.value }))} className={input} /></label>
        <label className={label}>Tanggal<input type="date" required max={hariIni()} value={form.tanggal} onChange={(e) => setForm((f) => ({ ...f, tanggal: e.target.value }))} className={input} /></label>
        <label className={`${label} sm:col-span-2`}>Catatan (boleh kosong)<input type="text" maxLength={500} value={form.keterangan} onChange={(e) => setForm((f) => ({ ...f, keterangan: e.target.value }))} className={input} /></label>
        <div className="flex justify-end sm:col-span-2 lg:col-span-4">
          <button type="submit" disabled={sibuk} className={`${tombolUtama} w-full sm:w-auto`}>Simpan</button>
        </div>
      </form>

      <section aria-label={`Riwayat ${NAMA[akun]}`} className={`${kartu} p-0 overflow-x-auto`}>
        <table className="w-full min-w-[520px] text-sm">
          <thead className="bg-slate-900 text-left text-xs text-white">
            <tr><th className="p-3">Tanggal</th><th className="p-3">Keterangan ({NAMA[akun]})</th><th className="p-3 text-right">Masuk / Keluar</th><th className="p-3 text-right">Aksi</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {riwayat.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-slate-500">Belum ada pergerakan uang.</td></tr>}
            {riwayat.map((m) => (
              <tr key={m.id}>
                <td className="p-3 whitespace-nowrap">{formatTanggal(m.tanggal)}</td>
                <td className="p-3 text-slate-800">{m.keterangan}</td>
                <td className={`p-3 text-right font-bold tabular-nums ${m.nilai < 0 ? 'text-red-700' : 'text-emerald-800'}`}>{m.nilai > 0 ? '+' : ''}{formatRupiah(m.nilai)}</td>
                <td className="p-3 text-right">
                  {m.bisa_batal && <button type="button" disabled={sibuk} onClick={() => batalkan(m)} className="h-9 rounded-lg border border-red-300 px-3 text-xs font-semibold text-red-700 hover:bg-red-50">Batalkan</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

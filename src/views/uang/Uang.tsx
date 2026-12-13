'use client';

// Uang (Mode UMKM & Persewaan): saldo, tambah modal, ambil pribadi, pindah uang.
// Persewaan menambah ringkasan serta jalan pintas Terima Uang dan Bayar.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useDivision } from '@/shared/context/DivisionContext';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import Bingkai from '@/shared/components/ui/Bingkai';
import { tombolKedua } from '@/views/sewa/bersama';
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

interface Ringkasan { uangKita: number; belumDisetor: number; akanDiterima: number; harusDibayarBulanIni: number; terlambat: { nama: string; jumlah: number }[] }
// Pembayaran dicatat di halamannya masing-masing agar tidak ada dua tempat mencatat uang yang sama
const ARAH = {
  terima: { judul: 'Terima Uang', pilihan: [['/piutang', 'Pembayaran pelanggan', 'Buka Tagihan lalu tekan Terima'], ['/setoran', 'Setoran penjual', 'Uang tunai yang dibawa penjual']] },
  bayar: { judul: 'Bayar', pilihan: [['/hutang', 'Hutang suplier', 'Tagihan pembelian barang'], ['/hutang?tab=angsuran', 'Angsuran alat', 'Cicilan bank, leasing, atau penjual'], ['/biaya-operasional', 'Biaya', 'Bensin, listrik, gaji, dan lainnya']] },
} as const;

export default function Uang() {
  const { isSewa, siap } = useDivision();
  const mode = isSewa ? 'SEWA' : 'UMKM';
  const [ringkasan, setRingkasan] = useState<Ringkasan | null>(null);
  const [bolehModal, setBolehModal] = useState(true);
  const [arah, setArah] = useState<keyof typeof ARAH | null>(null);
  const [isian, setIsian] = useState(false); // Persewaan: formulir baru tampil setelah diminta
  const { beri, tampil } = usePesan();
  const [saldo, setSaldo] = useState<Record<Akun, number>>({ tunai: 0, transfer: 0, qris: 0 });
  const [peringatan, setPeringatan] = useState<string | null>(null);
  const [akun, setAkun] = useState<Akun>('tunai');
  const [riwayat, setRiwayat] = useState<Mutasi[]>([]);
  const [form, setForm] = useState(() => ({ jenis: 'modal' as Jenis, dari: 'tunai' as Akun, ke: 'tunai' as Akun, jumlah: '', tanggal: hariIni(), keterangan: '' }));
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    if (!siap) return;
    const json = await (await fetch(`/api/uang?akun=${akun}&divisi=${mode}`)).json();
    if (!json.success) return beri(json.message || 'Gagal memuat saldo', true);
    setSaldo(json.data.saldo);
    setRiwayat(json.data.riwayat);
    setPeringatan(json.data.peringatan);
    setRingkasan(json.data.ringkasan);
    setBolehModal(json.data.bolehModal);
  }, [akun, beri, mode, siap]);
  useEffect(() => {
    void Promise.resolve().then(muat).catch(() => beri('Gagal memuat saldo', true));
  }, [muat, beri]);

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sibuk) return;
    setSibuk(true);
    const hasil = await kirim('/api/uang', { ...form, divisi: mode, jumlah: Number(form.jumlah) });
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal menyimpan', true);
    beri(hasil.pesan || 'Tersimpan');
    setForm((f) => ({ ...f, jumlah: '', keterangan: '' }));
    setIsian(false);
    void muat();
  };

  const batalkan = async (m: Mutasi) => {
    if (sibuk || !confirm(`Batalkan "${m.keterangan}"?`)) return;
    setSibuk(true);
    const hasil = await kirim('/api/uang', { batalkan: m.id, divisi: mode });
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal membatalkan', true);
    beri('Dibatalkan');
    void muat();
  };

  // QRIS tidak dipakai di Persewaan; hanya tampil bila ternyata bersaldo
  const daftarAkun = (Object.keys(NAMA) as Akun[]).filter((a) => !isSewa || a !== 'qris' || saldo.qris !== 0);
  const daftarJenis = (Object.keys(JENIS) as Jenis[]).filter((j) => bolehModal || j === 'pindah');
  const bukaIsian = (jenis: Jenis) => {
    setArah(null);
    setForm((f) => ({ ...f, jenis, dari: 'tunai', ke: 'transfer' }));
    setIsian(true);
  };

  const pilihAkun = (nama: 'dari' | 'ke', teks: string) => (
    <label className={label}>
      {teks}
      <select value={form[nama]} onChange={(e) => setForm((f) => ({ ...f, [nama]: e.target.value as Akun }))} className={input}>
        {daftarAkun.map((a) => <option key={a} value={a}>{NAMA[a]}</option>)}
      </select>
    </label>
  );

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul="Uang" sub="Sisa uang usaha. Modal, ambil pribadi, dan pindah uang tidak mengubah laba." />
      {peringatan && <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{peringatan}</p>}

      {isSewa && ringkasan && (
        <section aria-label="Ringkasan uang" className={`${kartu} space-y-3`}>
          <dl className="space-y-1 text-sm">
            {([['Uang kita', ringkasan.uangKita, null], ...(ringkasan.belumDisetor ? [['Belum disetor penjual', ringkasan.belumDisetor, '/setoran'] as const] : []), ['Akan diterima', ringkasan.akanDiterima, '/piutang'], ['Harus dibayar bulan ini', ringkasan.harusDibayarBulanIni, '/hutang']] as const).map(([nama, nilai, href]) => (
              <div key={nama} className="flex min-h-9 items-center justify-between gap-3">
                <dt className="text-slate-700">{href ? <Link href={href} className="underline underline-offset-2">{nama}</Link> : nama}</dt>
                <dd className="font-black tabular-nums text-slate-900">{formatRupiah(nilai)}</dd>
              </div>
            ))}
          </dl>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button type="button" onClick={() => setArah('terima')} className={tombolUtama}>Terima Uang</button>
            <button type="button" onClick={() => setArah('bayar')} className={tombolKedua}>Bayar</button>
            <button type="button" onClick={() => bukaIsian('pindah')} className={tombolKedua}>Pindah Uang</button>
          </div>
          {ringkasan.terlambat.length > 0 && <p className="text-sm font-semibold text-red-800">Terlambat: {ringkasan.terlambat.map((t) => `${t.nama} ${formatRupiah(t.jumlah)}`).join(', ')}</p>}
        </section>
      )}
      {arah && (
        <Bingkai judul={ARAH[arah].judul} sub="Untuk apa?" onClose={() => setArah(null)}>
          <div className="space-y-2 overflow-y-auto p-5 sm:px-6">
            {ARAH[arah].pilihan.map(([href, nama, arti]) => (
              <Link key={href} href={href} className={`${kartu} block hover:border-emerald-500`}><span className="block text-sm font-bold text-slate-900">{nama}</span><span className="text-xs text-slate-600">{arti}</span></Link>
            ))}
            {bolehModal && (
              <button type="button" onClick={() => bukaIsian(arah === 'terima' ? 'modal' : 'prive')} className={`${kartu} block w-full text-left hover:border-emerald-500`}>
                <span className="block text-sm font-bold text-slate-900">{JENIS[arah === 'terima' ? 'modal' : 'prive'].judul}</span>
                <span className="text-xs text-slate-600">{JENIS[arah === 'terima' ? 'modal' : 'prive'].arti}</span>
              </button>
            )}
          </div>
        </Bingkai>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="group" aria-label="Saldo; pilih untuk melihat riwayat">
        {daftarAkun.map((a) => (
          <button key={a} type="button" aria-pressed={akun === a} onClick={() => setAkun(a)} className={`${kartu} text-left ${akun === a ? 'border-emerald-600 ring-2 ring-emerald-200' : ''}`}>
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-600">{NAMA[a]}</span>
            <span className={`mt-1 block text-xl font-black tabular-nums ${saldo[a] < 0 ? 'text-red-700' : 'text-slate-900'}`}>{formatRupiah(saldo[a])}</span>
          </button>
        ))}
      </div>

      {(!isSewa || isian) && <form onSubmit={simpan} className={`${kartu} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
        <fieldset className="sm:col-span-2 lg:col-span-4">
          <legend className={label}>Catat perpindahan uang</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {daftarJenis.map((j) => (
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
          {isSewa && <button type="button" onClick={() => setIsian(false)} className={`${tombolKedua} mr-2`}>Batal</button>}
          <button type="submit" disabled={sibuk} className={`${tombolUtama} w-full sm:w-auto`}>Simpan</button>
        </div>
      </form>}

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

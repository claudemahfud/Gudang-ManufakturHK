'use client';

import { useState } from 'react';
import { formatRupiah } from '@/shared/lib/utils';

export interface ShiftBerjalan {
  id: string;
  shift: string;
  kasir: string;
  cabang: string;
  tanggal: string;
  kasAwal: string;
  milikSaya: boolean;
  omset: { tunai: number; nonTunai: number; transaksi: number };
}

const NAMA_SHIFT = ['Shift 1 (Pagi)', 'Shift 2 (Sore)', 'Full Day (Harian)'];

async function kirim(badan: Record<string, unknown>) {
  const res = await fetch('/api/fnb/cash-opname', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(badan),
  });
  const j = await res.json().catch(() => ({}));
  return { ok: res.ok && Boolean(j.success), status: res.status, pesan: String(j.message || 'Gagal menyimpan shift') };
}

function useKirim(onSelesai: () => void) {
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  const jalankan = async (badan: Record<string, unknown>, segarkanSaat?: number) => {
    setSibuk(true);
    setGalat('');
    try {
      const h = await kirim(badan);
      if (!h.ok) setGalat(h.pesan);
      if (h.ok || h.status === segarkanSaat) onSelesai();
    } catch {
      setGalat('Gangguan jaringan');
    } finally {
      setSibuk(false);
    }
  };
  return { sibuk, galat, jalankan };
}

const isian = (gelap: boolean) =>
  `w-full min-h-10 rounded-lg border px-2.5 text-xs focus:outline-none focus:border-emerald-500 ${
    gelap ? 'bg-slate-950 border-slate-800 text-slate-200' : 'bg-white border-gray-300 text-gray-900'
  }`;

export function FormBukaShift({
  cabang,
  gelap = false,
  petty = null,
  pimpinan = false,
  onSelesai,
}: {
  cabang: string;
  gelap?: boolean;
  /** Petty cash tetap cabang ini (kas awal shift sebelumnya); null bila belum pernah ada shift. */
  petty?: number | null;
  pimpinan?: boolean;
  onSelesai: () => void;
}) {
  const [shift, setShift] = useState(NAMA_SHIFT[0]);
  const terkunci = petty !== null && !pimpinan;
  const [kasAwal, setKasAwal] = useState(petty !== null ? String(petty) : '');
  const { sibuk, galat, jalankan } = useKirim(onSelesai);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        jalankan({ aksi: 'buka', shift, kasAwal, cabang });
      }}
      className={gelap ? 'space-y-1.5' : 'bg-white rounded-2xl border border-amber-200 p-4 space-y-2'}
    >
      <p className={`text-xs font-bold ${gelap ? 'text-amber-300' : 'text-gray-900'}`}>
        Shift belum dibuka{gelap ? '' : ` (cabang ${cabang})`}
      </p>
      <div className="grid grid-cols-[1fr_7rem_auto] gap-2">
        <select aria-label="Nama shift" value={shift} onChange={(e) => setShift(e.target.value)} className={isian(gelap)}>
          {NAMA_SHIFT.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <input aria-label="Petty cash (Rp)" type="number" min={0} required readOnly={terkunci} title={terkunci ? 'Petty cash tetap, hanya pimpinan yang bisa mengubah' : undefined} value={kasAwal} onChange={(e) => setKasAwal(e.target.value)} placeholder="Petty cash" className={isian(gelap)} />
        <button type="submit" disabled={sibuk} className="min-h-10 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-50">
          Buka shift
        </button>
      </div>
      {galat && <p role="alert" className="text-[11px] font-semibold text-red-500">{galat}</p>}
    </form>
  );
}

export function FormTutupShift({ shift, onSelesai }: { shift: ShiftBerjalan; onSelesai: () => void }) {
  const [kasFisik, setKasFisik] = useState('');
  const [kasKeluar, setKasKeluar] = useState('');
  const [catatan, setCatatan] = useState('');
  const { sibuk, galat, jalankan } = useKirim(onSelesai);

  const petty = Number(shift.kasAwal);
  const seharusnya = petty + shift.omset.tunai - Number(kasKeluar || 0);
  const selisih = Number(kasFisik || 0) - seharusnya;
  // Setor ke keuangan = total dikurangi petty cash, dirinci tunai dan transfer/QRIS
  const setorTunai = (kasFisik === '' ? seharusnya : Number(kasFisik)) - petty;
  const setorNonTunai = shift.omset.nonTunai;
  const angka = (label: string, nilai: number) => (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className="font-mono font-bold text-gray-900">{formatRupiah(nilai)}</dd>
    </div>
  );

  return (
    <form
      aria-label={`Tutup ${shift.shift} ${shift.kasir}`}
      onSubmit={(e) => {
        e.preventDefault();
        const yakin = window.confirm(
          `Tutup ${shift.shift} (${shift.kasir})?\n\nKas seharusnya: ${formatRupiah(seharusnya)}\nUang fisik: ${formatRupiah(Number(kasFisik))}\nSelisih: ${formatRupiah(selisih)}\n\nShift yang sudah ditutup tidak bisa dibuka lagi.`
        );
        // 409 = angka di layar sudah basi: muat ulang, isian tetap ada
        if (yakin) jalankan({ aksi: 'tutup', id: shift.id, kasFisik, kasKeluar, catatan, tunaiDilihat: shift.omset.tunai }, 409);
      }}
      className="bg-white rounded-2xl border border-blue-200 p-4 space-y-3 text-xs"
    >
      <p className="text-sm font-bold text-gray-900">
        {shift.shift} · {shift.kasir}
        <span className="font-normal text-gray-500">
          {' '}· {shift.cabang} · buka {new Date(shift.tanggal).toLocaleString('id-ID', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
          {' '}· {shift.omset.transaksi} transaksi
        </span>
      </p>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {angka('Petty cash (modal kembalian)', petty)}
        {angka('Total penerimaan cash', shift.omset.tunai)}
        {angka('Total penerimaan transfer / QRIS', shift.omset.nonTunai)}
        {angka('Kas seharusnya di laci', seharusnya)}
      </dl>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <label className="block font-semibold text-gray-700">
          Uang fisik di laci *
          <input type="number" min={0} required value={kasFisik} onChange={(e) => setKasFisik(e.target.value)} className={`mt-1 ${isian(false)}`} />
        </label>
        <label className="block font-semibold text-gray-700">
          Kas keluar operasional
          <input type="number" min={0} value={kasKeluar} onChange={(e) => setKasKeluar(e.target.value)} placeholder="0" className={`mt-1 ${isian(false)}`} />
        </label>
        <label className="block font-semibold text-gray-700">
          Catatan
          <input value={catatan} onChange={(e) => setCatatan(e.target.value)} maxLength={500} className={`mt-1 ${isian(false)}`} />
        </label>
      </div>
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
        <p className="font-bold text-emerald-900">Disetor ke keuangan perusahaan (petty cash {formatRupiah(petty)} tetap di laci)</p>
        <dl className="mt-2 grid grid-cols-3 gap-2">
          {angka('Tunai', setorTunai)}
          {angka('Transfer / QRIS', setorNonTunai)}
          {angka('Total setor', setorTunai + setorNonTunai)}
        </dl>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`font-bold ${kasFisik === '' ? 'text-gray-500' : selisih < 0 ? 'text-red-700' : selisih > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
          {kasFisik === '' ? 'Hitung uang di laci untuk melihat selisih' : `Selisih ${formatRupiah(selisih)}`}
        </p>
        <button type="submit" disabled={sibuk} className="min-h-11 rounded-xl bg-amber-600 px-5 font-bold text-white hover:bg-amber-700 disabled:opacity-50">
          {sibuk ? 'Menutup...' : 'Tutup shift'}
        </button>
      </div>
      {galat && <p role="alert" className="font-semibold text-red-700">{galat}</p>}
    </form>
  );
}

'use client';

// Nilai dan batas kredit satu pelanggan (Mode Persewaan), dibuka dari Kontak.
import { useState } from 'react';
import Bingkai from '@/shared/components/ui/Bingkai';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah } from '@/shared/lib/utils';
import { Sakelar } from '@/views/material/bersama';
import { Galat, Isian, IsianRupiah, kirim, Pilihan, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';

interface Kredit { nama: string; batas: number | null; status: string; catatan: string | null; piutang: number; lewat: number; telat: number; bebasPph23: boolean; bolehUbah: boolean }
const STATUS = [['normal', 'Normal'], ['tahan', 'Tahan: tidak boleh tempo'], ['hitam', 'Daftar hitam: tidak dilayani']] as const;

export default function KreditKontak({ kontak, tutup }: { kontak: { id: string; nama: string }; tutup: () => void }) {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<Kredit>(`/api/material/kredit/${kontak.id}`);
  return (
    <Bingkai judul="Kredit Pelanggan" sub={kontak.nama} onClose={tutup}>
      <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:px-6">
        {tampil}
        {galat && !data && <Galat teks={galat} ulang={muat} />}
        {!data && !galat && <MemuatProgres teks="Memuat kredit..." />}
        {data && (
          <>
            <dl className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
              <div className="flex justify-between"><dt>Piutang sekarang</dt><dd className="font-bold tabular-nums text-slate-900">{formatRupiah(data.piutang)}</dd></div>
              <div className="flex justify-between"><dt>Lewat jatuh tempo</dt><dd className="font-bold tabular-nums text-slate-900">{formatRupiah(data.lewat)}</dd></div>
              <div className="flex justify-between"><dt>Pernah terlambat bayar</dt><dd className="font-bold tabular-nums text-slate-900">{data.telat} faktur</dd></div>
            </dl>
            {data.bolehUbah
              ? <Ubah k={data} simpan={async (b) => { const h = await kirim(`/api/material/kredit/${kontak.id}`, b, 'PUT'); beri(h.ok ? 'Kredit tersimpan' : h.pesan || 'Gagal menyimpan', !h.ok); if (h.ok) void muat(); }} />
              : <p className="text-sm text-slate-700">Batas piutang: {data.batas === null ? 'tanpa batas' : formatRupiah(data.batas)}. Status: {STATUS.find(([s]) => s === data.status)?.[1]}.{data.catatan && ` ${data.catatan}`}</p>}
          </>
        )}
      </div>
    </Bingkai>
  );
}

function Ubah({ k, simpan }: { k: Kredit; simpan: (b: object) => Promise<void> }) {
  const [f, setF] = useState({ batas: k.batas === null ? '' : String(Math.round(k.batas)), status: k.status, catatan: k.catatan ?? '', bebasPph23: k.bebasPph23 });
  const [sibuk, setSibuk] = useState(false);
  return (
    <form onSubmit={async (e) => { e.preventDefault(); if (sibuk) return; setSibuk(true); await simpan(f); setSibuk(false); }} className="space-y-3">
      <IsianRupiah nama="Batas piutang" nilai={f.batas} ubah={(v) => setF({ ...f, batas: v })} bantuan="Kosong = tanpa batas. Isi 0 = harus lunas." />
      <Pilihan nama="Status" nilai={f.status} ubah={(v) => setF({ ...f, status: v })} opsi={STATUS} />
      <Isian nama={f.status === 'normal' ? 'Catatan (boleh kosong)' : 'Alasan'} wajib={f.status !== 'normal'} nilai={f.catatan} ubah={(v) => setF({ ...f, catatan: v })} />
      <Sakelar nama="Tidak memotong PPh 23" hidup={f.bebasPph23} ubah={(v) => setF({ ...f, bebasPph23: v })} bantuan="Untuk penyewa perorangan. Hanya berlaku bila sakelar PPh 23 aktif." />
      <button type="submit" disabled={sibuk} className={tombolUtama}>{sibuk ? 'Menyimpan...' : 'Simpan'}</button>
    </form>
  );
}

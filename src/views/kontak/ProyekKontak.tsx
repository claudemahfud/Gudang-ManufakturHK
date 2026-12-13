'use client';

// Proyek milik satu pelanggan (Mode Persewaan), dipakai saat memindai alat di lapangan.
import { useState } from 'react';
import Bingkai from '@/shared/components/ui/Bingkai';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { Galat, Isian, kirim, Lencana, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';

interface Proyek { id: string; nama: string; alamat: string | null; aktif: boolean }

export default function ProyekKontak({ kontak, tutup }: { kontak: { id: string; nama: string }; tutup: () => void }) {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<Proyek[]>(`/api/proyek?kontak=${kontak.id}`);
  const [f, setF] = useState({ nama: '', alamat: '' });
  const [sibuk, setSibuk] = useState(false);
  const simpan = async (body: object, sukses: string, method = 'POST') => {
    if (sibuk) return;
    setSibuk(true);
    const h = await kirim('/api/proyek', body, method);
    setSibuk(false);
    if (!h.ok) return beri(h.pesan || 'Gagal menyimpan', true);
    beri(sukses);
    setF({ nama: '', alamat: '' });
    void muat();
  };
  return (
    <Bingkai judul="Proyek" sub={kontak.nama} onClose={tutup}>
      <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:px-6">
        {tampil}
        <form onSubmit={(e) => { e.preventDefault(); void simpan({ kontakId: kontak.id, ...f }, 'Proyek tersimpan'); }} className="space-y-3">
          <Isian nama="Nama proyek" nilai={f.nama} ubah={(v) => setF({ ...f, nama: v })} wajib petunjuk="Contoh: Ruko A" />
          <Isian nama="Alamat (boleh kosong)" nilai={f.alamat} ubah={(v) => setF({ ...f, alamat: v })} />
          <button type="submit" disabled={sibuk} className={tombolUtama}>Tambah proyek</button>
        </form>
        {galat && !data && <Galat teks={galat} ulang={muat} />}
        {!data && !galat && <MemuatProgres teks="Memuat proyek..." />}
        <ul className="space-y-2">
          {data?.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <span className="min-w-0"><span className="block font-bold text-slate-900">{p.nama}</span><span className="text-slate-600">{p.alamat}</span></span>
              <span className="flex items-center gap-2">{!p.aktif && <Lencana warna="abu">Selesai</Lencana>}<button type="button" disabled={sibuk} onClick={() => void simpan({ id: p.id, aktif: !p.aktif }, p.aktif ? 'Proyek ditandai selesai' : 'Proyek dibuka lagi', 'PATCH')} className={tombolKedua}>{p.aktif ? 'Selesai' : 'Buka lagi'}</button></span>
            </li>
          ))}
        </ul>
      </div>
    </Bingkai>
  );
}

'use client';

// Templat jenis alat: awalan kode, umur pakai bawaan, sakelar surat K3 dan lisensi.
import { useState } from 'react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { Formulir, Galat, Isian, kartu, kirim, Kosong, Lencana, Pilihan, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';

interface Jenis { id: number; nama: string; awalan: string; pola: string; umurBulan: number | null; wajibK3: boolean; wajibLisensi: boolean }
interface Isi { id: number | null; nama: string; awalan: string; pola: string; umurBulan: string; wajibK3: boolean; wajibLisensi: boolean }

export default function Templat() {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<{ jenis: Jenis[]; bolehSakelar: boolean }>('/api/templat');
  const [f, setF] = useState<Isi | null>(null);
  const [sibuk, setSibuk] = useState(false);
  if (!data) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat templat..." />;

  const simpan = async (body: object, sukses: string, method = 'POST') => {
    setSibuk(true);
    const h = await kirim('/api/templat', body, method);
    setSibuk(false);
    if (!h.ok) return beri(h.pesan || 'Gagal menyimpan', true);
    beri(sukses);
    setF(null);
    void muat();
  };
  const sakelar = (k: 'wajibK3' | 'wajibLisensi', teks: string) => f && (
    <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800">
      {teks}
      <input type="checkbox" role="switch" disabled={!data.bolehSakelar} checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} className="h-5 w-5 accent-emerald-700" />
    </label>
  );

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul="Templat Jenis Alat" sub="Isian bawaan saat alat baru diterima." />
      <button type="button" onClick={() => setF({ id: null, nama: '', awalan: '', pola: 'unit', umurBulan: '', wajibK3: false, wajibLisensi: false })} className={tombolUtama}>Tambah jenis</button>
      {data.jenis.length === 0 && <Kosong>Belum ada jenis alat.</Kosong>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.jenis.map((j) => (
          <article key={j.id} className={`${kartu} space-y-2`}>
            <p className="text-sm"><span className="block font-black text-slate-900">{j.nama}</span><span className="text-slate-600">Kode {j.awalan}-001, {j.pola === 'unit' ? 'dicatat per unit' : 'dicatat per jumlah'}{j.umurBulan ? `, umur ${j.umurBulan} bulan` : ''}</span></p>
            <div className="flex flex-wrap gap-1">{j.wajibK3 && <Lencana warna="biru">Wajib surat K3</Lencana>}{j.wajibLisensi && <Lencana warna="biru">Operator wajib lisensi</Lencana>}</div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setF({ ...j, umurBulan: String(j.umurBulan ?? '') })} className={tombolKedua}>Ubah</button>
              <button type="button" disabled={sibuk} onClick={() => confirm(`Hapus jenis ${j.nama}?`) && void simpan({ id: j.id }, `${j.nama} dihapus`, 'DELETE')} className="h-11 rounded-xl px-3 text-sm font-bold text-red-700 hover:bg-red-50">Hapus</button>
            </div>
          </article>
        ))}
      </div>
      {f && (
        <Formulir judul={f.id ? 'Ubah jenis alat' : 'Tambah jenis alat'} tombol="Simpan" sibuk={sibuk} tutup={() => setF(null)} simpan={() => void simpan({ ...f, umurBulan: f.umurBulan || null }, `${f.nama} tersimpan`)}>
          <Isian nama="Nama" nilai={f.nama} ubah={(v) => setF({ ...f, nama: v })} wajib petunjuk="Contoh: Excavator" />
          {!f.id && <Isian nama="Awalan kode (2 sampai 5 huruf)" nilai={f.awalan} ubah={(v) => setF({ ...f, awalan: v.toUpperCase() })} wajib petunjuk="Contoh: EXC" />}
          {!f.id && <Pilihan nama="Cara mencatat" nilai={f.pola} ubah={(v) => setF({ ...f, pola: v })} opsi={[['unit', 'Per unit, tiap alat punya kartu'], ['jumlah', 'Per jumlah, misalnya scaffolding']]} />}
          <Isian nama="Umur pakai (bulan, boleh kosong)" nilai={f.umurBulan} ubah={(v) => setF({ ...f, umurBulan: v })} jenis="number" min={1} maks={600} />
          {sakelar('wajibK3', 'Wajib surat K3')}
          {sakelar('wajibLisensi', 'Operator wajib lisensi')}
          {!data.bolehSakelar && <p className="text-xs text-slate-600">Dua sakelar ini hanya diubah Direktur Utama.</p>}
        </Formulir>
      )}
    </div>
  );
}

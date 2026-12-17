'use client';

// Tab Tutup bulan (Mode Persewaan): pemeriksaan buku terhadap rinciannya, lalu kunci bulan yang sudah beres.
import { useState } from 'react';
import Link from 'next/link';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatRupiah } from '@/shared/lib/utils';
import { Galat, input, kartu, label, Lencana, tombolKedua, tombolUtama, useMuat } from '@/views/sewa/bersama';
import { useAksi } from '@/views/sewa/potongan';

interface Cek { kode: string; nama: string; buku: number; rincian: number; selisih: number; toleransi: number; href: string | null; dokumen: { nomor: string; buku: number; rincian: number }[] }
interface Data { sampai: string | null; calon: string | null; cek: Cek[]; bersih: boolean; halangan: string[]; bolehBuka: boolean }

const namaBulan = (b: string) => new Date(`${b}-15T12:00:00+07:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
const cocok = (c: Cek) => Math.abs(c.selisih) < 0.01 + c.toleransi;

export default function TutupBulan({ notify }: { notify: (pesan: string, jenis: 'success' | 'error') => void }) {
  const { data, galat, muat } = useMuat<Data>('/api/sewa/tutup-bulan');
  const { sibuk, jalankan } = useAksi('/api/sewa/tutup-bulan', (t, g) => notify(t, g ? 'error' : 'success'));
  const [alasan, setAlasan] = useState('');
  const [buka, setBuka] = useState(false);
  if (!data) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memeriksa buku..." />;

  const kunci = async () => {
    if (!data.calon || !confirm(`Kunci pembukuan sampai ${namaBulan(data.calon)}? Sesudah dikunci, transaksi bertanggal bulan itu ditolak.`)) return;
    if (await jalankan({ aksi: 'kunci', bulan: data.calon })) { notify(`${namaBulan(data.calon)} dikunci`, 'success'); void muat(); }
  };
  const bukaKunci = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await jalankan({ aksi: 'buka', sampai: data.sampai, alasan })) { notify('Kunci dibuka satu bulan', 'success'); setBuka(false); setAlasan(''); void muat(); }
  };

  return (
    <div className="space-y-4">
      <section className={kartu} aria-label="Kunci bulan">
        <p className="text-sm text-slate-700">
          {data.sampai ? <>Pembukuan terkunci sampai <strong>{namaBulan(data.sampai)}</strong>.</> : 'Belum ada bulan yang dikunci.'}{' '}
          Bulan yang dikunci tidak bisa diubah lagi, termasuk jurnal manual. Koreksi dicatat di bulan berjalan.
        </p>
        {data.calon && (
          <div className="mt-3 space-y-2">
            {data.halangan.length > 0 ? (
              <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">
                {data.halangan.map((h) => <li key={h}>{h}</li>)}
              </ul>
            ) : <p className="text-sm font-semibold text-emerald-800">{namaBulan(data.calon)} siap dikunci.</p>}
            <button type="button" className={tombolUtama} disabled={sibuk || data.halangan.length > 0} onClick={kunci}>
              {sibuk ? 'Memproses...' : `Kunci ${namaBulan(data.calon)}`}
            </button>
          </div>
        )}
        {data.bolehBuka && data.sampai && !buka && (
          <button type="button" className={`${tombolKedua} mt-3`} onClick={() => setBuka(true)}>Buka kunci {namaBulan(data.sampai)}</button>
        )}
        {buka && (
          <form onSubmit={bukaKunci} className="mt-3 space-y-2">
            <label className={label} htmlFor="alasan-buka">Alasan membuka kunci</label>
            <input id="alasan-buka" className={input} value={alasan} onChange={(e) => setAlasan(e.target.value)} maxLength={200} required />
            <div className="flex gap-2">
              <button type="submit" className={tombolUtama} disabled={sibuk || !alasan.trim()}>{sibuk ? 'Memproses...' : 'Buka kunci'}</button>
              <button type="button" className={tombolKedua} onClick={() => setBuka(false)}>Batal</button>
            </div>
          </form>
        )}
      </section>

      <section aria-label="Pemeriksaan buku" className="space-y-2">
        <h2 className="text-sm font-black text-slate-900">Buku dibanding rinciannya {data.bersih ? '' : '(ada selisih)'}</h2>
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-slate-50 text-left text-xs font-bold text-slate-600">
              <tr><th className="px-3 py-2">Akun</th><th className="px-3 py-2 text-right">Di buku</th><th className="px-3 py-2 text-right">Rincian</th><th className="px-3 py-2">Hasil</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.cek.map((c) => (
                <tr key={c.kode}>
                  <td className="px-3 py-2 font-semibold text-slate-900">{c.href ? <Link href={c.href} className="underline-offset-2 hover:underline">{c.nama}</Link> : c.nama}
                    {c.dokumen.length > 0 && <span className="block text-xs font-normal text-slate-600">Periksa: {c.dokumen.map((d) => d.nomor).join(', ')}</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{c.kode === 'seimbang' ? c.buku : formatRupiah(c.buku)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{c.kode === 'seimbang' ? c.rincian : formatRupiah(c.rincian)}</td>
                  <td className="px-3 py-2">{cocok(c) ? <Lencana warna="hijau">Cocok</Lencana> : <Lencana warna="merah">Selisih {c.kode === 'seimbang' ? c.selisih : formatRupiah(c.selisih)}</Lencana>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

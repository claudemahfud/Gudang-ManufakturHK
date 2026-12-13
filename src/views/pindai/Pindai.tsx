'use client';

// Hasil pindai: isi rak, atau unit alat beserta formulir "di mana alat ini sekarang".
import { useState } from 'react';
import Link from 'next/link';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { useDivision } from '@/shared/context/DivisionContext';
import { formatTanggalWaktu } from '@/shared/lib/utils';
import { Galat, Isian, kartu, kirim, label, Pilihan, StatusUnit, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';

export interface Catatan { kejadian: string; lokasiKode: string | null; proyek: string | null; pelanggan: string | null; tempat: string | null; lat: number | null; lng: number | null; akurasiM: number | null; oleh: string; pada: string }
interface HasilAlat { isi: 'alat'; kode: string; jenis: string; merek: string; tipe: string; status: string; jumlah: number; lokasiKode: string | null; riwayat: Catatan[]; proyek: { id: string; nama: string; pelanggan: string }[] }
interface HasilRak { isi: 'rak'; kode: string; bangunan: string; barang: { sku: string; namaBarang: string; qty: number }[]; alat: { kode: string; merek: string; tipe: string }[] }

// Cermin KEJADIAN di pindai.ts (berkas server)
export const KEJADIAN: Record<string, string> = { keluar: 'Keluar gudang', tiba: 'Tiba di proyek', pindah: 'Pindah tempat', servis: 'Dibawa servis', kembali: 'Kembali ke gudang' };
export const tempatCatatan = (c: Catatan) => c.lokasiKode ?? (c.proyek ? `${c.proyek} (${c.pelanggan})` : c.tempat ?? '-');

/** Titik lokasi saat Simpan ditekan; ditolak atau lebih dari 8 detik = tanpa titik. */
const titikSekarang = () =>
  new Promise<{ lat: number; lng: number; akurasi: number } | null>((selesai) => {
    if (!navigator.geolocation) return selesai(null);
    const batas = setTimeout(() => selesai(null), 8500); // permintaan izin yang diabaikan tidak memanggil apa pun
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(batas); selesai({ lat: p.coords.latitude, lng: p.coords.longitude, akurasi: p.coords.accuracy }); },
      () => { clearTimeout(batas); selesai(null); },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 }
    );
  });

export default function Pindai({ kode }: { kode: string }) {
  const { isSewa } = useDivision(); // QR bisa dibuka dari Mode lain, kartu alat tidak
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<HasilAlat | HasilRak>(`/api/pindai/${encodeURIComponent(kode)}`);
  const [f, setF] = useState({ kejadian: 'tiba', proyekId: '', tempat: '', lokasiKode: '' });
  const [sibuk, setSibuk] = useState(false);

  if (galat && !data) return <Galat teks={galat} ulang={muat} />;
  if (!data) return <MemuatProgres teks="Membuka kode..." />;

  if (data.isi === 'rak') {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <HeaderHalaman judul={data.kode} sub={data.bangunan} />
        <div className={`${kartu} divide-y divide-slate-100`}>
          {data.barang.length + data.alat.length === 0 && <p className="text-sm text-slate-600">Rak ini kosong.</p>}
          {data.barang.map((b) => <p key={b.sku} className="flex justify-between gap-3 py-2 text-sm"><span className="font-bold text-slate-900">{b.namaBarang}</span><span className="tabular-nums">{b.qty.toLocaleString('id-ID')}</span></p>)}
          {data.alat.map((a) => <Link key={a.kode} href={`/pindai/${a.kode}`} className="flex min-h-11 items-center text-sm font-bold text-emerald-800 underline">{a.kode} {a.merek} {a.tipe}</Link>)}
        </div>
        <Link href="/rak" className={`${tombolKedua} inline-flex items-center`}>Buka halaman Rak</Link>
      </div>
    );
  }

  const diGudang = f.kejadian === 'kembali';
  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sibuk) return;
    setSibuk(true);
    const titik = await titikSekarang();
    const h = await kirim(`/api/pindai/${data.kode}`, {
      kejadian: f.kejadian, titik,
      lokasiKode: diGudang ? f.lokasiKode || null : null,
      proyekId: diGudang ? null : f.proyekId || null,
      tempat: diGudang ? (f.lokasiKode ? null : 'Gudang') : f.tempat || null,
    });
    setSibuk(false);
    if (!h.ok) return beri(h.pesan || 'Gagal menyimpan', true);
    beri(titik ? 'Tersimpan beserta titik lokasi' : 'Tersimpan tanpa titik lokasi');
    setF((s) => ({ ...s, tempat: '' }));
    void muat();
  };
  const [terakhir] = data.riwayat;

  return (
    <div className="mx-auto max-w-lg space-y-4">
      {tampil}
      <HeaderHalaman judul={data.kode} sub={[data.jenis, data.merek, data.tipe].filter(Boolean).join(' ')} />
      <div className={`${kartu} space-y-2 text-sm`}>
        <p className="flex items-center justify-between gap-3"><span className="text-slate-600">Status</span><StatusUnit status={data.status} /></p>
        <p className="flex justify-between gap-3"><span className="text-slate-600">Terakhir dipindai</span><span className="text-right font-bold text-slate-900">{terakhir ? `${tempatCatatan(terakhir)}, ${formatTanggalWaktu(terakhir.pada)}, oleh ${terakhir.oleh}` : 'Belum pernah'}</span></p>
        {isSewa && <Link href={`/alat/${data.kode}`} className="flex min-h-11 items-center font-bold text-emerald-800 underline">Buka kartu alat</Link>}
      </div>
      {data.jumlah > 0 && (
        <form onSubmit={simpan} className={`${kartu} space-y-3`}>
          <fieldset>
            <legend className={label}>Apa yang terjadi?</legend>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(KEJADIAN).map(([k, t]) => (
                <button key={k} type="button" aria-pressed={f.kejadian === k} onClick={() => setF((s) => ({ ...s, kejadian: k }))} className={`min-h-11 rounded-xl border px-3 text-sm font-bold ${f.kejadian === k ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-300 text-slate-700'}`}>{t}</button>
              ))}
            </div>
          </fieldset>
          {diGudang ? (
            <Isian nama="Alamat rak (boleh kosong)" nilai={f.lokasiKode} ubah={(v) => setF((s) => ({ ...s, lokasiKode: v.toUpperCase() }))} petunjuk="Contoh: G1-LAP-01" />
          ) : (
            <>
              {data.proyek.length > 0 && <Pilihan nama="Proyek" nilai={f.proyekId} ubah={(v) => setF((s) => ({ ...s, proyekId: v }))} opsi={[['', 'Bukan di proyek'], ...data.proyek.map((p) => [p.id, `${p.nama} (${p.pelanggan})`] as const)]} />}
              <Isian nama={f.proyekId ? 'Keterangan tempat (boleh kosong)' : 'Tempat sekarang'} nilai={f.tempat} ubah={(v) => setF((s) => ({ ...s, tempat: v }))} wajib={!f.proyekId} petunjuk="Contoh: Bengkel Jaya" />
            </>
          )}
          <button type="submit" disabled={sibuk} className={`${tombolUtama} w-full`}>{sibuk ? 'Menyimpan...' : 'Simpan'}</button>
          <p className="text-xs text-slate-600">Ponsel akan meminta izin lokasi. Bila ditolak, catatan tetap tersimpan.</p>
        </form>
      )}
    </div>
  );
}

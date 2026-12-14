'use client';

// Potongan layar kontrak sewa: status, tanda tangan, foto, dan pengirim aksi.
import { useEffect, useRef, useState } from 'react';
import type { HakSewa } from '@/shared/lib/sewa-isian';
import type { RincianKontrak } from '@/shared/lib/sewa-lihat';
import type { pilihanSewa, kalender, tagihanTerbit } from '@/shared/lib/sewa-lihat';
import { ambil } from '@/views/laporan-keuangan/util';
import { Isian, Lencana, tombolKedua } from './bersama';

/** Bentuk data sesudah lewat JSON: Date menjadi teks. */
export type Kiriman<T> = T extends Date ? string : T extends Buffer ? string : T extends (infer U)[] ? Kiriman<U>[] : T extends object ? { [K in keyof T]: Kiriman<T[K]> } : T;
export type Kontrak = Kiriman<RincianKontrak> & { hak: HakSewa };
export type Uang = NonNullable<Kontrak['uang']>;
export type UnitKontrak = Kontrak['unit'][number];
export type Serah = Kontrak['serah'][number];
export type Pilihan = Kiriman<Awaited<ReturnType<typeof pilihanSewa>>>;
export type AlatKalender = Kiriman<Awaited<ReturnType<typeof kalender>>>[number];
export type Tagihan = Kiriman<NonNullable<Awaited<ReturnType<typeof tagihanTerbit>>>>;

const STATUS: Record<string, readonly [string, 'hijau' | 'kuning' | 'merah' | 'biru' | 'abu']> = {
  penawaran: ['Penawaran', 'kuning'], dipesan: ['Dipesan', 'kuning'], berjalan: ['Berjalan', 'biru'], selesai: ['Selesai', 'hijau'], ditolak: ['Ditolak', 'abu'], batal: ['Batal', 'abu'],
};
export const StatusKontrak = ({ status, terlambat }: { status: string; terlambat?: boolean }) => {
  const [teks, warna] = STATUS[status] ?? [status, 'abu'];
  return terlambat ? <Lencana warna="merah">Terlambat kembali</Lencana> : <Lencana warna={warna}>{teks}</Lencana>;
};

/** Hari ini menurut WIB, sama dengan server. */
export const hariWib = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

/** Kirim satu aksi kontrak. Isian izin baru diminta bila server menolak dan pimpinan boleh melewatinya. */
export function useAksi<T = unknown>(url: string, beri: (teks: string, galat?: boolean) => void) {
  const [sibuk, setSibuk] = useState(false);
  const [butuhIzin, setButuhIzin] = useState(false);
  const jalankan = async (badan: object, method = 'POST'): Promise<{ data: T } | null> => {
    if (sibuk) return null;
    setSibuk(true);
    const h = await ambil<T>(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(badan) });
    setSibuk(false);
    if (h.ok) return { data: h.data };
    if (h.pesan.includes('alasan izin')) setButuhIzin(true);
    beri(h.pesan, true);
    return null;
  };
  return { sibuk, butuhIzin, jalankan };
}

const keIsian = (el: HTMLDivElement | null) => el?.querySelector('input')?.focus();
/** Muncul setelah server meminta alasan; langsung difokuskan karena letaknya di bawah formulir panjang. */
export const IsianIzin = ({ nilai, ubah }: { nilai: string; ubah: (v: string) => void }) => <div ref={keIsian}><Isian nama="Alasan izin" wajib nilai={nilai} ubah={ubah} bantuan="Tercatat di Log Audit" /></div>;

/** Kotak tanda tangan dengan jari atau tetikus. Hasilnya gambar, atau kosong bila dihapus. */
export function TandaTangan({ nama, ubah }: { nama: string; ubah: (gambar: string) => void }) {
  const kanvas = useRef<HTMLCanvasElement>(null);
  const menulis = useRef(false);
  const [terisi, setTerisi] = useState(false);
  const bersihkan = () => {
    const c = kanvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
  };
  useEffect(bersihkan, []);
  const titik = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) * e.currentTarget.width) / r.width, ((e.clientY - r.top) * e.currentTarget.height) / r.height] as const;
  };
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-700">Tanda tangan {nama}</span>
        {terisi && <button type="button" onClick={() => { bersihkan(); setTerisi(false); ubah(''); }} className="h-11 rounded-lg px-3 text-xs font-bold text-red-700 hover:bg-red-50">Ulangi</button>}
      </div>
      <canvas
        ref={kanvas} width={500} height={200} role="img" aria-label={`Kotak tanda tangan ${nama}, ${terisi ? 'sudah diisi' : 'belum diisi'}`}
        className="h-32 w-full touch-none rounded-xl border-2 border-dashed border-slate-400 bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          menulis.current = true;
          const g = e.currentTarget.getContext('2d')!;
          g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0f172a';
          const [x, y] = titik(e);
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + 0.1, y); g.stroke();
        }}
        onPointerMove={(e) => { if (menulis.current) { const g = e.currentTarget.getContext('2d')!; g.lineTo(...titik(e)); g.stroke(); } }}
        onPointerUp={(e) => { if (menulis.current) { menulis.current = false; setTerisi(true); ubah(e.currentTarget.toDataURL('image/png')); } }}
        onPointerCancel={() => { menulis.current = false; }}
      />
    </div>
  );
}

/** Foto tersimpan; dibuka penuh di tab baru. */
export function DeretFoto({ foto, nama }: { foto: { id: string; jenis: string }[]; nama: string }) {
  const tampil = foto.filter((f) => f.jenis === 'foto');
  if (!tampil.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {tampil.map((f, i) => (
        <li key={f.id}>
          <a href={`/api/sewa/foto/${f.id}`} target="_blank" rel="noopener noreferrer" className="block rounded-lg focus-visible:ring-2 focus-visible:ring-emerald-400">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/sewa/foto/${f.id}`} alt={`${nama}, foto ${i + 1}`} loading="lazy" className="h-20 w-20 rounded-lg border border-slate-200 object-cover" />
          </a>
        </li>
      ))}
    </ul>
  );
}

export const Centang = ({ nama, hidup, ubah }: { nama: string; hidup: boolean; ubah: (v: boolean) => void }) => (
  <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800">
    <input type="checkbox" checked={hidup} onChange={(e) => ubah(e.target.checked)} className="h-5 w-5 shrink-0 accent-emerald-700" />
    {nama}
  </label>
);

export const IsianLain = ({ judul = 'Isian lain', children }: { judul?: string; children: React.ReactNode }) => (
  <details className="rounded-xl border border-slate-200 bg-white">
    <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-bold text-slate-800">{judul}</summary>
    <div className="space-y-3 border-t border-slate-200 p-3">{children}</div>
  </details>
);

export const TombolHapus = ({ nama, hapus }: { nama: string; hapus: () => void }) => <button type="button" onClick={hapus} aria-label={`Hapus ${nama}`} className={`${tombolKedua} px-3`}>Hapus</button>;

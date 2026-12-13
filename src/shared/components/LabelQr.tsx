'use client';

// Label QR 50 x 30 mm untuk rak dan unit alat. Satu label per halaman cetak (printer label).
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { awalanSlug } from '@/shared/lib/tenant-klien';

export interface IsiLabel { kode: string; teks: string }

/** Alamat yang dibuka saat QR dipindai kamera ponsel. */
export const alamatPindai = (kode: string) => `${window.location.origin}${awalanSlug()}/pindai/${kode}`;

export default function LabelQr({ label, tutup }: { label: IsiLabel[]; tutup: () => void }) {
  const [gambar, setGambar] = useState<string[] | null>(null);
  const [galat, setGalat] = useState(false);

  useEffect(() => {
    let batal = false;
    Promise.all(label.map((l) => QRCode.toString(alamatPindai(l.kode), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })))
      .then((g) => !batal && setGambar(g))
      .catch(() => !batal && setGalat(true));
    return () => {
      batal = true;
    };
  }, [label]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && tutup();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [tutup]);

  // Ditempel langsung ke <body>: saat mencetak, seluruh aplikasi disembunyikan dan hanya label yang tampil
  return createPortal(
    <div data-label-qr role="dialog" aria-modal="true" aria-label="Cetak label QR" className="fixed inset-0 z-[70] overflow-y-auto bg-slate-100 p-4">
      <style>{`@media print {
        @page { size: 50mm 30mm; margin: 0; }
        html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
        body > *:not([data-label-qr]) { display: none !important; }
        [data-label-qr] { position: static !important; padding: 0 !important; overflow: visible !important; background: #fff !important; }
        [data-label-qr] .isi-label { display: block !important; }
        [data-label-qr] .satu-label { border: 0 !important; break-after: page; }
        [data-label-qr] .satu-label:last-child { break-after: auto; }
      }`}</style>
      <div className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm font-bold text-slate-900">{label.length} label, ukuran kertas 50 x 30 mm</p>
        <div className="flex gap-2">
          <button type="button" onClick={tutup} className="h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700">Tutup</button>
          <button type="button" disabled={!gambar} onClick={() => window.print()} className="h-11 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white disabled:opacity-50">Cetak</button>
        </div>
      </div>
      {galat && <p role="alert" className="text-center text-sm font-semibold text-red-700 print:hidden">QR gagal dibuat. Tutup lalu coba lagi.</p>}
      {!gambar && !galat && <p className="text-center text-sm text-slate-600 print:hidden">Menyiapkan label...</p>}
      <div className="isi-label mx-auto flex max-w-4xl flex-wrap justify-center gap-3">
        {gambar?.map((svg, i) => (
          <div key={label[i].kode} className="satu-label flex items-center gap-[2mm] overflow-hidden border border-slate-300 bg-white p-[2mm] text-black" style={{ width: '50mm', height: '30mm' }}>
            {/* svg dibuat pustaka qrcode dari kode kita sendiri, bukan masukan pengguna */}
            <div aria-label={`QR ${label[i].kode}`} role="img" className="h-[25mm] w-[25mm] shrink-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
            <div className="min-w-0 leading-tight">
              <p className="break-words text-[10pt] font-black">{label[i].kode}</p>
              <p className="mt-[1mm] line-clamp-3 break-words text-[6.5pt]">{label[i].teks}</p>
            </div>
          </div>
        ))}
      </div>
    </div>,
    document.body
  );
}

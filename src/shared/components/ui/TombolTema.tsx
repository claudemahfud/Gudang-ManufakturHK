'use client';

import { Moon, Sun } from 'lucide-react';

/** Ganti mode terang (bawaan) / gelap. Pilihan disimpan di peranti; dipasang kembali oleh skrip di layout. */
export default function TombolTema({ className = '' }: { className?: string }) {
  const ganti = () => {
    const el = document.documentElement;
    el.dataset.tema = el.dataset.tema === 'gelap' ? 'terang' : 'gelap';
    try {
      localStorage.setItem('tema', el.dataset.tema);
    } catch {
      // penyimpanan peranti diblokir: pilihan berlaku sampai halaman dimuat ulang
    }
  };
  return (
    <button type="button" onClick={ganti} title="Ganti mode terang / gelap" aria-label="Ganti mode terang / gelap" className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${className}`}>
      <Moon className="ikon-ke-gelap h-4 w-4" aria-hidden="true" />
      <Sun className="ikon-ke-terang h-4 w-4" aria-hidden="true" />
    </button>
  );
}

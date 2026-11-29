'use client';

import React from 'react';

interface HeaderHalamanProps {
  /** Sub-sub-title / kategori singkat di atas judul utama */
  kategori?: React.ReactNode;
  /** Title utama halaman (H1) */
  judul: React.ReactNode;
  /** Sub-title / deskripsi singkat halaman */
  sub?: React.ReactNode;
  /** Slot tombol aksi di kanan (biasanya <AksiHeader>...</AksiHeader>) */
  aksi?: React.ReactNode;
}

/**
 * Header halaman standar ERP: hierarki Title -> Sub-Title -> Sub-Sub-Title
 * dan posisi tombol aksi konsisten di kanan atas (desktop) / rapi di bawah judul (mobile).
 */
export default function HeaderHalaman({ kategori, judul, sub, aksi }: HeaderHalamanProps) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
      <div className="min-w-0">
        {kategori && (
          <div className="judul-sub-sub mb-1 flex items-center gap-1.5 text-emerald-700">
            {kategori}
          </div>
        )}
        <h1 className="judul-utama">{judul}</h1>
        {sub && (
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 leading-relaxed">
            {sub}
          </p>
        )}
      </div>
      {aksi}
    </header>
  );
}

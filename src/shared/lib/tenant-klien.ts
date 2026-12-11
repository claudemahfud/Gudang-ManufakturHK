'use client';

// Alamat member di sisi browser: hikimori.com/<slug>/halaman. Browser selalu menampilkan slug di depan;
// kode halaman tetap memakai jalur tanpa slug (/dashboard, /sales, ...).
import { usePathname } from 'next/navigation';
import { uraiJalur } from '@/shared/lib/langganan';

/** Jalur halaman sekarang tanpa slug member (untuk mencocokkan menu aktif, kunci paket, dll). */
export function useJalur(): string {
  return uraiJalur(usePathname()).rest;
}

/** "/<slug>" untuk halaman member, "" untuk akun database utama. Dipanggil di browser. */
export const awalanSlug = (): string => {
  if (typeof window === 'undefined') return '';
  const { slug } = uraiJalur(window.location.pathname);
  return slug ? `/${slug}` : '';
};

/** Slug member dari alamat browser ("" bila bukan halaman member). */
export const slugDariUrl = (): string => (typeof window === 'undefined' ? '' : (uraiJalur(window.location.pathname).slug ?? ''));

/** Alamat halaman login yang tepat untuk usaha yang sedang dibuka. */
export const jalurLogin = (): string => `${awalanSlug()}/login`;
import { NextResponse } from 'next/server';
import { requireSewa } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import type { UserRole } from '@/shared/types';

// Pembungkus rute API Mode Persewaan dan pembaca isian dari klien.

type Sesi = Extract<Awaited<ReturnType<typeof requireSewa>>, { authorized: true }>['user'];

export interface Konteks {
  req: Request;
  user: Sesi;
  pelaku: { nama: string; username: string };
  /** Parameter alamat, mis. [kode]. */
  params: Record<string, string>;
}

/** Cek sesi, role, dan Mode; hasil `kerja` dikirim sebagai `data`. `pesan` di hasil ikut sebagai `message`. */
export function ruteSewa(label: string, roles: UserRole[] | undefined, kerja: (k: Konteks) => Promise<unknown>) {
  return async (req: Request, ctx: { params: Promise<object> }) => {
    try {
      const auth = await requireSewa(roles);
      if (!auth.authorized) return auth.response;
      const nama = auth.user?.name || auth.user?.username || 'System';
      const data = await kerja({ req, user: auth.user, pelaku: { nama, username: auth.user?.username ?? nama }, params: (await ctx.params) as Record<string, string> });
      return NextResponse.json({ success: true, data: data ?? null });
    } catch (err) {
      return errorResponse(err, label);
    }
  };
}

export async function badan(req: Request): Promise<Record<string, unknown>> {
  const b: unknown = await req.json().catch(() => null);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new BusinessError('Isian tidak valid');
  return b as Record<string, unknown>;
}

export const teks = (v: unknown, maks = 250): string => (typeof v === 'string' ? v.trim().slice(0, maks) : '');
export const teksAtauNull = (v: unknown, maks = 250): string | null => teks(v, maks) || null;
/** Kosong = NaN (ditolak pemeriksa angka), bukan nol. */
export const angka = (v: unknown): number => (v === '' || v === null || v === undefined || typeof v === 'boolean' ? NaN : Number(v));
export const angkaAtauNol = (v: unknown): number => (v === '' || v === null || v === undefined ? 0 : Number(v));
export const angkaAtauNull = (v: unknown): number | null => (v === '' || v === null || v === undefined ? null : Number(v));
export function daftar(v: unknown): Record<string, unknown>[] {
  if (!Array.isArray(v) || v.some((x) => !x || typeof x !== 'object')) throw new BusinessError('Isian daftar tidak valid');
  return v as Record<string, unknown>[];
}
export function wajibUuid(v: unknown, nama: string): string {
  if (typeof v !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)) throw new BusinessError(`${nama} tidak ditemukan`, 404);
  return v;
}
/** 'YYYY-MM-DD' menjadi siang WIB; kosong = sekarang. */
export const tanggalIsian = (v: unknown): Date => (teks(v) ? new Date(`${teks(v, 10)}T12:00:00+07:00`) : new Date());

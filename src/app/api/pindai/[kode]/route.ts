import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { alat, jenisAlat } from '@/shared/lib/db/schema';
import { requireSewa } from '@/shared/lib/auth/rbac';
import { ROLE_MEKANIK } from '@/shared/lib/mode';
import { catatPindai, daftarProyek, riwayatPindai, type Kejadian } from '@/shared/lib/pindai';
import { rincianRak } from '@/shared/lib/rak';
import { kodeDariPindaian } from '@/shared/lib/rak-aturan';
import { angka, badan, ruteSewa, teks, teksAtauNull, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// QR rak dan unit. Kode yang tidak ada dan kode yang bukan hak akun dijawab sama, agar isi gudang tidak bisa ditebak.
const TIDAK_ADA = 'Kode tidak ditemukan';

const lihat = ruteSewa('PINDAI_GET', undefined, async ({ params, user }) => {
  const kode = kodeDariPindaian(decodeURIComponent(params.kode));
  if (!kode) throw new BusinessError(TIDAK_ADA, 404);
  const [u] = await db
    .select({ id: alat.id, kode: alat.kode, jenis: jenisAlat.nama, merek: alat.merek, tipe: alat.tipe, status: alat.status, jumlah: alat.jumlah, lokasiKode: alat.lokasiKode })
    .from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId)).where(eq(alat.kode, kode)).limit(1);
  if (u) {
    const { id, ...unit } = u;
    const proyek = (await daftarProyek(db, { hanyaAktif: true })).map((p) => ({ id: p.id, nama: p.nama, pelanggan: p.pelanggan }));
    return { isi: 'alat', ...unit, riwayat: await riwayatPindai(db, id), proyek };
  }
  const rak = user?.role === ROLE_MEKANIK ? null : await rincianRak(db, kode);
  if (!rak) throw new BusinessError(TIDAK_ADA, 404);
  return { isi: 'rak', ...rak };
});

export async function GET(req: Request, ctx: { params: Promise<{ kode: string }> }) {
  const auth = await requireSewa();
  if (!auth.authorized && auth.response.status === 403) return NextResponse.json({ success: false, message: TIDAK_ADA }, { status: 404 });
  return lihat(req, ctx);
}

// POST {kejadian, lokasiKode?, proyekId?, tempat?, titik?: {lat, lng, akurasi}}
export const POST = ruteSewa('PINDAI_POST', undefined, async ({ req, params, pelaku }) => {
  const b = await badan(req);
  const kode = kodeDariPindaian(decodeURIComponent(params.kode));
  if (!kode) throw new BusinessError(TIDAK_ADA, 404);
  const t = b.titik as Record<string, unknown> | null | undefined;
  await db.transaction((tx) => catatPindai(tx, {
    kode, kejadian: teks(b.kejadian) as Kejadian,
    lokasiKode: teksAtauNull(b.lokasiKode), proyekId: b.proyekId ? wajibUuid(b.proyekId, 'Proyek') : null, tempat: teksAtauNull(b.tempat, 200),
    titik: t && typeof t === 'object' ? { lat: angka(t.lat), lng: angka(t.lng), akurasi: angka(t.akurasi) } : null,
  }, pelaku));
});

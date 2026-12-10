import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs, pengaturanPerusahaan, promo } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_EXECUTIVE, tolakMode } from '@/shared/lib/auth/rbac';
import { modeDiizinkan } from '@/shared/lib/mode';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import { getPengaturan } from '@/shared/lib/pengaturan';
import { rapikanKode } from '@/shared/lib/promo';
import { daftarPromo } from '@/shared/lib/promo-server';

// ============================================================
// API: /api/fnb/promo — pimpinan mengatur promo dan aturan poin.
// ============================================================

async function pimpinan() {
  const auth = await requireAuthRole(ROLES_EXECUTIVE);
  if (!auth.authorized) return { tolak: auth.response, user: null };
  if (!modeDiizinkan(auth.user, 'FNB')) return { tolak: tolakMode(), user: null };
  return { tolak: null, user: auth.user };
}

const idSah = (v: unknown) => /^[0-9a-f-]{36}$/i.test(String(v));
const tanggal = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null);
const catat = (user: string, detail: string) => db.insert(logs).values({ user, aksi: 'UBAH_PROMO', detail });

export async function GET() {
  try {
    const { tolak } = await pimpinan();
    if (tolak) return tolak;
    const p = await getPengaturan();
    return NextResponse.json({ success: true, data: await daftarPromo(db), poin: { belanja: p.poinBelanja, nilai: p.poinNilai } });
  } catch (err) {
    return errorResponse(err, 'PROMO_GET');
  }
}

/** Tambah promo. */
export async function POST(req: Request) {
  try {
    const { tolak, user } = await pimpinan();
    if (tolak) return tolak;
    const b = await req.json();

    const nama = String(b?.nama ?? '').trim().slice(0, 80);
    const tipe = b?.tipe === 'rupiah' ? 'rupiah' : 'persen';
    const nilai = Number(b?.nilai);
    const minBelanja = Number(b?.minBelanja || 0);
    const mulai = tanggal(b?.mulai);
    const selesai = tanggal(b?.selesai);
    if (!nama) throw new BusinessError('Nama promo wajib diisi');
    if (!(nilai > 0) || (tipe === 'persen' && nilai > 100)) throw new BusinessError('Nilai promo harus lebih dari 0 (persen maksimal 100)');
    if (!(minBelanja >= 0)) throw new BusinessError('Minimal belanja tidak boleh negatif');
    if (mulai && selesai && mulai > selesai) throw new BusinessError('Tanggal mulai melewati tanggal selesai');

    const [row] = await db
      .insert(promo)
      .values({ nama, kode: rapikanKode(b?.kode) || null, tipe, nilai: String(nilai), minBelanja: String(minBelanja), mulai, selesai })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new BusinessError('Kode kupon sudah dipakai promo lain', 409);
    await catat(user!.username, `Promo baru: ${nama} (${tipe} ${nilai})`);
    return NextResponse.json({ success: true, data: row }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'PROMO_POST');
  }
}

/** Aktif/nonaktifkan promo ({id, aktif}) atau simpan aturan poin ({poinBelanja, poinNilai}). */
export async function PUT(req: Request) {
  try {
    const { tolak, user } = await pimpinan();
    if (tolak) return tolak;
    const b = await req.json();

    if (b?.id !== undefined) {
      if (!idSah(b.id)) throw new BusinessError('Promo tidak ditemukan', 404);
      const [row] = await db.update(promo).set({ aktif: Boolean(b.aktif) }).where(eq(promo.id, b.id)).returning();
      if (!row) throw new BusinessError('Promo tidak ditemukan', 404);
      await catat(user!.username, `Promo ${row.nama} ${row.aktif ? 'diaktifkan' : 'dinonaktifkan'}`);
      return NextResponse.json({ success: true, data: row });
    }

    const poinBelanja = Number(b?.poinBelanja);
    const poinNilai = Number(b?.poinNilai);
    if (![poinBelanja, poinNilai].every((n) => Number.isInteger(n) && n >= 0 && n <= 100_000_000)) {
      throw new BusinessError('Aturan poin harus bilangan bulat 0 atau lebih');
    }
    const values = { poinBelanja, poinNilai, updatedBy: user!.username, updatedAt: new Date() };
    await db.insert(pengaturanPerusahaan).values({ id: 1, ...values }).onConflictDoUpdate({ target: pengaturanPerusahaan.id, set: values });
    await catat(user!.username, `Aturan poin: 1 poin per Rp ${poinBelanja}, 1 poin = Rp ${poinNilai}`);
    return NextResponse.json({ success: true });
  } catch (err) {
    return errorResponse(err, 'PROMO_PUT');
  }
}

export async function DELETE(req: Request) {
  try {
    const { tolak, user } = await pimpinan();
    if (tolak) return tolak;
    const id = new URL(req.url).searchParams.get('id');
    if (!idSah(id)) throw new BusinessError('Promo tidak ditemukan', 404);
    // nama promo sudah tersalin di baris penjualan, jadi riwayat laporan tetap utuh
    const [row] = await db.delete(promo).where(eq(promo.id, id!)).returning();
    if (!row) throw new BusinessError('Promo tidak ditemukan', 404);
    await catat(user!.username, `Hapus promo: ${row.nama}`);
    return NextResponse.json({ success: true });
  } catch (err) {
    return errorResponse(err, 'PROMO_DELETE');
  }
}

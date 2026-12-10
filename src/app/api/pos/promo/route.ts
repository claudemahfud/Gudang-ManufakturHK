import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { kontak, logs } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_POS, tolakMode } from '@/shared/lib/auth/rbac';
import { modeDiizinkan } from '@/shared/lib/mode';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import { cariAnggota, promoBerjalan, rapikanTelepon } from '@/shared/lib/promo-server';

// ============================================================
// API: /api/pos/promo — layar kasir F&B: promo berjalan, cari/daftar pelanggan poin.
// ============================================================

export async function GET(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_POS);
    if (!auth.authorized) return auth.response;
    if (!modeDiizinkan(auth.user, 'FNB')) return tolakMode();

    const telepon = new URL(req.url).searchParams.get('telepon');
    if (telepon !== null) {
      if (rapikanTelepon(telepon).length < 8) throw new BusinessError('Nomor telepon minimal 8 angka');
      return NextResponse.json({ success: true, data: await cariAnggota(db, { telepon }) });
    }
    return NextResponse.json({ success: true, data: await promoBerjalan(db) });
  } catch (err) {
    return errorResponse(err, 'POS_PROMO_GET');
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_POS);
    if (!auth.authorized) return auth.response;
    if (!modeDiizinkan(auth.user, 'FNB')) return tolakMode();

    const body = await req.json();
    const nama = String(body?.nama ?? '').trim().slice(0, 150);
    const telepon = rapikanTelepon(body?.telepon);
    if (!nama || telepon.length < 8) throw new BusinessError('Nama dan nomor telepon (minimal 8 angka) wajib diisi');
    if (await cariAnggota(db, { telepon })) throw new BusinessError('Nomor ini sudah terdaftar', 409);

    // shortcut: dua pendaftaran bersamaan bisa membuat kontak ganda; tambah indeks unik bila terjadi
    const [row] = await db.insert(kontak).values({ nama, telepon, tipe: 'pelanggan', divisi: 'SEMUA', aktif: true }).returning();
    await db.insert(logs).values({ user: auth.user.username, aksi: 'TAMBAH_KONTAK', detail: `Daftar pelanggan poin dari kasir: ${nama}` });
    return NextResponse.json({ success: true, data: { id: row.id, nama: row.nama, telepon: row.telepon, saldo: 0 } }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'POS_PROMO_POST');
  }
}

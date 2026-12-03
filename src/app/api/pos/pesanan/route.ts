import { NextResponse } from 'next/server';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { logs, pesananTahan } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_POS } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse, normalizeSku, parsePositiveInt, resolveCabang } from '@/shared/lib/stock';
import { TIPE_PESANAN } from '@/shared/lib/kasir-hitung';

// ============================================================
// API: /api/pos/pesanan — pesanan kasir F&B yang ditahan (belum dibayar, stok belum berkurang).
// GET ?cabang=  daftar; POST simpan; DELETE ?id= ambil untuk dilanjutkan (sekali saja).
// ============================================================

const teks = (v: unknown, maks: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, maks) : null);

export async function GET(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_POS);
    if (!auth.authorized) return auth.response;
    const cabang = resolveCabang(auth.user, new URL(req.url).searchParams.get('cabang'));
    const data = await db.select().from(pesananTahan).where(eq(pesananTahan.cabang, cabang)).orderBy(asc(pesananTahan.dibuatPada)).limit(100);
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return errorResponse(err, 'PESANAN_GET');
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_POS);
    if (!auth.authorized) return auth.response;
    const body = await req.json();
    const items = Array.isArray(body?.items) ? body.items : [];
    if (!items.length || items.length > 100) throw new BusinessError('Isi pesanan tidak valid');
    const isi = items.map((i: Record<string, unknown>) => {
      const sku = normalizeSku(i?.sku);
      const qty = parsePositiveInt(i?.qty);
      if (!sku || !qty) throw new BusinessError('Isi pesanan tidak valid');
      // harga hanya untuk tampilan: saat dibayar server memakai harga master
      return { sku, qty, namaBarang: teks(i.namaBarang, 150) ?? sku, hargaJual: Number(i.hargaJual) || 0, stokTersedia: Number(i.stokTersedia) || 0, satuan: 'pcs' };
    });
    const tipe = TIPE_PESANAN.find((t) => t === body.tipe) ?? TIPE_PESANAN[0];
    const [row] = await db
      .insert(pesananTahan)
      .values({
        cabang: resolveCabang(auth.user, body.cabang),
        tipe,
        meja: teks(body.meja, 30),
        pelanggan: teks(body.pelanggan, 150),
        catatan: teks(body.catatan, 250),
        isi,
        dibuatOleh: auth.user.username,
      })
      .returning();
    return NextResponse.json({ success: true, data: row, message: 'Pesanan disimpan' }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'PESANAN_SIMPAN');
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_POS);
    if (!auth.authorized) return auth.response;
    const url = new URL(req.url);
    const id = url.searchParams.get('id') ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BusinessError('Pesanan tidak ditemukan', 404);
    const cabang = resolveCabang(auth.user, url.searchParams.get('cabang'));
    const [row] = await db.delete(pesananTahan).where(and(eq(pesananTahan.id, id), eq(pesananTahan.cabang, cabang))).returning();
    if (!row) throw new BusinessError('Pesanan sudah diambil kasir lain', 409);
    await db.insert(logs).values({ user: auth.user.username, aksi: 'LANJUT_PESANAN', detail: `Melanjutkan pesanan ${row.meja ?? row.pelanggan ?? row.tipe} (${cabang})` });
    return NextResponse.json({ success: true, data: row });
  } catch (err) {
    return errorResponse(err, 'PESANAN_AMBIL');
  }
}
import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { barangKeluar, inventory } from '@/shared/lib/db/schema';
import { requireUmkm } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse, normalizeSku, parsePositiveInt } from '@/shared/lib/stock';
import { konversiKePcs } from '@/shared/lib/barang-masuk';
import { CHANNEL_PAKAI, catatPemakaian, type JenisPakai } from '@/shared/lib/barang-keluar-umkm';

// Barang Keluar Mode UMKM (bukan penjualan).
// GET daftar; POST {sku, qty, satuan: pcs|karton, isiKarton?, jenis: dipakai|bonus, tanggal?, keterangan?}

export async function GET() {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const data = await db
      .select()
      .from(barangKeluar)
      .where(and(eq(barangKeluar.divisi, 'UMKM'), eq(barangKeluar.channel, CHANNEL_PAKAI)))
      .orderBy(desc(barangKeluar.tanggal))
      .limit(300);
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return errorResponse(err, 'PEMAKAIAN_GET');
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const body = await req.json();
    const sku = normalizeSku(body.sku);
    const qty = parsePositiveInt(body.qty);
    if (!sku || !qty) throw new BusinessError('Pilih barang dan isi jumlah lebih dari 0');
    const user = auth.user?.name || auth.user?.username || 'System';
    const data = await db.transaction(async (tx) => {
      const [inv] = await tx.select({ pakaiKarton: inventory.pakaiKarton, settingPcs: inventory.settingPcs }).from(inventory).where(eq(inventory.sku, sku)).limit(1);
      // konversi satuan sama persis dengan Barang Masuk
      const { qtyPcs } = konversiKePcs(body.satuan, qty, 0, inv, Number(body.isiKarton) || null);
      return catatPemakaian(tx, {
        sku,
        qtyPcs,
        jenis: body.jenis as JenisPakai,
        tanggal: body.tanggal ? new Date(`${String(body.tanggal).slice(0, 10)}T12:00:00+07:00`) : new Date(),
        keterangan: typeof body.keterangan === 'string' ? body.keterangan : null,
        user,
      });
    });
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'PEMAKAIAN_POST');
  }
}

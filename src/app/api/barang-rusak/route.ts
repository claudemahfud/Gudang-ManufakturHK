import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { barangRusak, inventory, logs } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_WAREHOUSE, tolakMode, denganUmkm } from '@/shared/lib/auth/rbac';
import { desc, eq, inArray } from 'drizzle-orm';
import { decrementStock, errorResponse, normalizeSku, resolveRequestCabang, wajibSkuMode } from '@/shared/lib/stock';
import { AKUN, posting } from '@/shared/lib/jurnal';
import { modeDiizinkan, modeSaringan } from '@/shared/lib/mode';

// ============================================================
// API: /api/barang-rusak
// GET (list barang rusak) + POST (catat barang rusak & potong stok)
// ============================================================

export async function GET(req: Request) {
  try {
    // Dibaca segar dari DB: akun nonaktif/dihapus langsung ditolak walau token masih berlaku
    const authResult = await requireAuthRole();
    if (!authResult.authorized) return authResult.response;

    const { searchParams } = new URL(req.url);
    const divisi = searchParams.get('divisi');

    const modes = modeSaringan(authResult.user, divisi);
    if (!modes) return tolakMode();

    const items = await db
      .select()
      .from(barangRusak)
      .where(inArray(barangRusak.divisi, modes))
      .orderBy(desc(barangRusak.tanggal))
      .limit(100);

    return NextResponse.json({ success: true, data: items });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireAuthRole(denganUmkm(ROLES_WAREHOUSE));
    if (!authResult.authorized) return authResult.response;

    const body = await req.json();
    const { tanggal, sku, namaBarang, qty, keterangan } = body;
    const divisi = modeDiizinkan(authResult.user, body.divisi);
    if (!divisi) return tolakMode();

    if (!sku || !qty) {
      return NextResponse.json(
        { success: false, message: 'SKU dan Qty wajib diisi' },
        { status: 400 }
      );
    }

    const parsedQty = parseInt(qty, 10);
    if (isNaN(parsedQty) || parsedQty <= 0) {
      return NextResponse.json(
        { success: false, message: 'Qty harus berupa angka lebih dari 0' },
        { status: 400 }
      );
    }

    const normalizedSku = normalizeSku(sku);
    const user = authResult.user?.name || authResult.user?.username || 'System';
    // Usaha rumahan tidak punya cabang
    const cabang = divisi === 'UMKM' ? 'Pusat' : await resolveRequestCabang(authResult.user, body.cabang);

    // Potong stok, catat, dan log dalam satu transaksi atomik
    const row = await db.transaction(async (tx) => {
      await wajibSkuMode(tx, normalizedSku, divisi);
      const inv = await decrementStock(tx, normalizedSku, parsedQty, cabang);

      const [inserted] = await tx
        .insert(barangRusak)
        .values({
          tanggal: tanggal ? new Date(tanggal) : new Date(),
          sku: normalizedSku,
          namaBarang: inv.namaBarang || namaBarang,
          qty: parsedQty,
          divisi,
          cabang,
          keterangan: keterangan || null,
          createdBy: user,
        })
        .returning();

      // Jurnal: kerugian barang rusak senilai HPP, persediaan berkurang
      const [hb] = await tx.select({ hargaBeli: inventory.hargaBeli, divisi: inventory.divisi }).from(inventory).where(eq(inventory.sku, normalizedSku)).limit(1);
      const nilai = Math.round((Number(hb?.hargaBeli) || 0) * parsedQty * 100) / 100;
      await posting(tx, {
        tanggal: inserted.tanggal,
        divisi: hb?.divisi ?? divisi,
        cabang,
        sumber: 'RUSAK',
        referensi: inserted.id,
        keterangan: `Barang rusak ${normalizedSku} x${parsedQty}${keterangan ? `: ${keterangan}` : ''}`,
        user,
        baris: [
          { akun: AKUN.KERUGIAN_RUSAK, debit: nilai },
          { akun: AKUN.PERSEDIAAN, kredit: nilai },
        ],
      });

      await tx.insert(logs).values({
        user,
        aksi: 'BARANG_RUSAK',
        detail: `Mencatat barang rusak SKU: ${normalizedSku} (-${parsedQty} pcs) [${cabang}]. Ket: ${keterangan || '-'}`,
      });

      return inserted;
    });

    return NextResponse.json({ success: true, data: row }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'BARANG_RUSAK_POST');
  }
}

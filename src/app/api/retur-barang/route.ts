import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { returBarang, inventory, logs } from '@/shared/lib/db/schema';
import { ROLES_WAREHOUSE, requireAuthRole } from '@/shared/lib/auth/rbac';
import type { UserRole } from '@/shared/types';
import { desc, eq, ne } from 'drizzle-orm';
import { BusinessError, errorResponse, incrementStock, normalizeSku, parsePositiveInt, resolveRequestCabang, wajibSkuMode } from '@/shared/lib/stock';
import { jurnalReturMasukStok } from '@/shared/lib/retur-pelanggan';
import { punyaRole } from '@/shared/lib/auth/roles';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { dibuatSaatDipesan } from '@/shared/lib/menu-fnb';

// ============================================================
// API: /api/retur-barang
// GET (list retur) + POST (catat pengajuan retur)
// ============================================================

export async function GET() {
  try {
    // Dibaca segar dari DB: akun nonaktif/dihapus langsung ditolak walau token masih berlaku
    const authResult = await requireAuthRole();
    if (!authResult.authorized) return authResult.response;

    const items = await db
      .select()
      .from(returBarang)
      .where(ne(returBarang.divisi, 'SEWA')) // retur Persewaan dibatalkan lewat Barang Masuk / Barang Rusak
      .orderBy(desc(returBarang.tanggal))
      .limit(100);

    return NextResponse.json({ success: true, data: items });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    // Dibaca segar dari DB: akun nonaktif/dihapus langsung ditolak walau token masih berlaku
    const authResult = await requireAuthRole();
    if (!authResult.authorized) return authResult.response;
    const session = { user: authResult.user };

    const body = await req.json();
    const { tanggal, sku, namaBarang, qty, alasan, pelanggan, kembaliKeStok } = body;

    if (!sku || !qty) {
      return NextResponse.json(
        { success: false, message: 'SKU dan Qty wajib diisi' },
        { status: 400 }
      );
    }

    const parsedQty = parsePositiveInt(qty);
    const normalizedSku = normalizeSku(sku);
    if (!parsedQty || !normalizedSku) {
      return NextResponse.json(
        { success: false, message: 'Qty harus berupa bilangan bulat lebih dari 0' },
        { status: 400 }
      );
    }

    const sessionUser = session.user as { name?: string; username?: string; role?: UserRole; roles?: string[]; cabang?: string };
    const user = sessionUser?.name || sessionUser?.username || 'System';
    const cabang = await resolveRequestCabang(sessionUser, body.cabang);

    // Langsung masuk stok = persetujuan retur, hanya untuk tim gudang
    if (kembaliKeStok && !punyaRole(sessionUser, ROLES_WAREHOUSE)) {
      return NextResponse.json(
        { success: false, message: 'Hanya tim gudang yang boleh langsung mengembalikan retur ke stok.' },
        { status: 403 }
      );
    }

    const row = await db.transaction(async (tx) => {
      const [inv] = await tx
        .select({ namaBarang: inventory.namaBarang, divisi: inventory.divisi, metodeStok: inventory.metodeStok })
        .from(inventory)
        .where(eq(inventory.sku, normalizedSku))
        .limit(1);
      if (!inv) throw new BusinessError(`Barang dengan SKU ${normalizedSku} tidak ditemukan`, 404);
      await wajibSkuMode(tx, normalizedSku, 'MANUFAKTUR'); // retur suplier bukan menu UMKM
      if (kembaliKeStok && dibuatSaatDipesan(inv)) throw new BusinessError('Menu yang dibuat saat dipesan tidak bisa masuk stok lagi.');

      const [inserted] = await tx
        .insert(returBarang)
        .values({
          noRetur: await nomorUrut(tx, 'RTRN'),
          tanggal: tanggal ? new Date(tanggal) : new Date(),
          sku: normalizedSku,
          namaBarang: inv.namaBarang || namaBarang,
          divisi: inv.divisi, // ikut barangnya, agar laporan per Mode memuatnya
          qty: parsedQty,
          alasan: alasan || null,
          pelanggan: pelanggan || null,
          status: kembaliKeStok ? 'disetujui' : 'pending',
          cabang,
          createdBy: user,
        })
        .returning();

      // Jika langsung dikembalikan ke stok gudang:
      if (kembaliKeStok) {
        await incrementStock(tx, normalizedSku, parsedQty, cabang);
        await jurnalReturMasukStok(tx, { ...inserted, pelanggan: pelanggan || null }, user);
      }

      await tx.insert(logs).values({
        user,
        aksi: 'RETUR_BARANG',
        detail: `Catat retur SKU ${normalizedSku} (${parsedQty} pcs) dari ${pelanggan || '-'}. Alasan: ${alasan || '-'}`,
      });

      return inserted;
    });

    return NextResponse.json({ success: true, data: row }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'RETUR_POST');
  }
}

import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { barangKeluar, fakturPenjualan } from '@/shared/lib/db/schema';
import { requireAuthRole } from '@/shared/lib/auth/rbac';
import { eq } from 'drizzle-orm';
import { modeDiizinkan } from '@/shared/lib/mode';

// ============================================================
// API: /api/barang-keluar/invoice/[trxId]
// GET data invoice untuk cetak surat jalan / invoice
// ============================================================

export async function GET(
  req: Request,
  { params }: { params: Promise<{ trxId: string }> }
) {
  try {
    // Dibaca segar dari DB: akun nonaktif/dihapus langsung ditolak walau token masih berlaku
    const authResult = await requireAuthRole();
    if (!authResult.authorized) return authResult.response;

    const { trxId } = await params;

    const items = await db
      .select()
      .from(barangKeluar)
      .where(eq(barangKeluar.trxId, trxId));

    if (items.length === 0 || !modeDiizinkan(authResult.user, items[0].divisi)) {
      return NextResponse.json(
        { success: false, message: 'Faktur / Transaksi tidak ditemukan' },
        { status: 404 }
      );
    }

    const first = items[0];
    const totalSemua = items.reduce((acc, curr) => acc + parseFloat(curr.total || '0'), 0);
    // Faktur Penjualan (transaksi baru): ringkasan, pembayaran & piutang. Transaksi lama: null.
    const [faktur] = await db
      .select()
      .from(fakturPenjualan)
      .where(eq(fakturPenjualan.noFaktur, trxId))
      .limit(1);

    return NextResponse.json({
      success: true,
      data: {
        faktur: faktur ?? null,
        trxId: first.trxId,
        tanggal: first.tanggal,
        pelanggan: first.pelanggan,
        salesman: first.salesman,
        createdBy: first.createdBy,
        total: totalSemua,
        items: items.map((i) => ({
          sku: i.sku,
          namaBarang: i.namaBarang,
          qty: i.qty,
          satuan: i.satuanInput ?? i.satuan,
          qtyInput: i.qtyInput,
          hargaJual: i.hargaJual,
          diskon: i.diskon,
          total: i.total,
        })),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

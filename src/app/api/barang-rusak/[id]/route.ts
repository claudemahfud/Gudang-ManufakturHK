import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { barangRusak, logs, returBarang } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_WAREHOUSE, denganUmkm } from '@/shared/lib/auth/rbac';
import { eq } from 'drizzle-orm';
import { BusinessError, errorResponse, incrementStock } from '@/shared/lib/stock';
import { balikJurnal } from '@/shared/lib/jurnal';
import { modeDiizinkan } from '@/shared/lib/mode';

// ============================================================
// API: /api/barang-rusak/[id]
// DELETE barang rusak & kembalikan stok
// Hak Akses: Divisi Gudang & Eksekutif
// ============================================================

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireAuthRole(denganUmkm(ROLES_WAREHOUSE));
    if (!authResult.authorized) return authResult.response;

    const { id } = await params;
    const user = authResult.user?.name || authResult.user?.username || 'System';

    await db.transaction(async (tx) => {
      // Hapus & ambil barisnya dalam satu langkah (aman dari klik ganda)
      const [retur] = await tx.select({ id: returBarang.id }).from(returBarang).where(eq(returBarang.barangRusakId, id)).limit(1);
      if (retur) throw new BusinessError('Catatan rusak ini berasal dari retur pelanggan. Batalkan lewat menu Retur Barang.');

      const [item] = await tx.delete(barangRusak).where(eq(barangRusak.id, id)).returning();
      // Catatan milik Mode yang bukan hak akun diperlakukan seperti tidak ada (transaksi dibatalkan)
      if (!item || !modeDiizinkan(authResult.user, item.divisi)) throw new BusinessError('Data tidak ditemukan', 404);

      await incrementStock(tx, item.sku, item.qty, item.cabang);
      await balikJurnal(tx, { referensi: item.id, sumber: ['RUSAK'], keterangan: `Batal barang rusak ${item.sku} x${item.qty}`, user });

      await tx.insert(logs).values({
        user,
        aksi: 'BATAL_BARANG_RUSAK',
        detail: `Membatalkan pencatatan rusak SKU: ${item.sku} (+${item.qty} pcs)`,
      });
    });

    return NextResponse.json({ success: true, message: 'Data berhasil dihapus' });
  } catch (err) {
    return errorResponse(err, 'BARANG_RUSAK_DELETE');
  }
}

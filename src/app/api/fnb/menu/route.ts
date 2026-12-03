import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { inventory, logs, menuFoto } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_RECIPE_BOM } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse, normalizeSku } from '@/shared/lib/stock';
import { ambilResep } from '@/shared/lib/dapur-pusat';
import { isTimPusat } from '@/shared/lib/order-franchise';
import { METODE_STOK, pakaiPerPorsi, type MetodeStok } from '@/shared/lib/menu-fnb';
import { keWebp } from '@/shared/lib/webp';

// ============================================================
// API: /api/fnb/menu — pengaturan tampilan & metode stok satu menu F&B
// PUT { sku, kategori, grupMenu, metodeStok, tambahan, tampilKasir, foto? }
// foto: dataURL = ganti, null = hapus, tidak dikirim = tetap.
// ============================================================

const teks = (v: unknown, maks: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, maks) : null);

export async function PUT(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_RECIPE_BOM);
    if (!auth.authorized) return auth.response;
    if (!isTimPusat(auth.user)) {
      return NextResponse.json({ success: false, message: 'Pengaturan menu hanya untuk tim Dapur Pusat' }, { status: 403 });
    }
    const body = await req.json();
    const sku = normalizeSku(body?.sku);
    const metodeStok = body?.metodeStok as MetodeStok;
    if (!sku || !METODE_STOK.includes(metodeStok)) throw new BusinessError('Data menu tidak lengkap');
    if (typeof body.foto === 'string' && body.foto.length > 900_000) throw new BusinessError('Ukuran foto terlalu besar', 413);
    const foto = typeof body.foto === 'string'
      ? await keWebp(body.foto, { lebar: 256, tinggi: 256, fit: 'cover', mutu: 75 })
      : body.foto === null ? null : undefined;

    const data = await db.transaction(async (tx) => {
      // kunci baris: produksi / penjualan bersamaan menunggu
      const [produk] = await tx.select().from(inventory).where(eq(inventory.sku, sku)).for('update').limit(1);
      if (!produk || produk.divisi !== 'FNB') throw new BusinessError('Menu F&B tidak ditemukan', 404);

      if (metodeStok === 'saat_dipesan' && produk.metodeStok !== 'saat_dipesan') {
        if (produk.stok > 0) throw new BusinessError(`Stok jadi ${produk.namaBarang} masih ${produk.stok}. Habiskan dulu sebelum diubah.`);
        const resep = await ambilResep(tx, sku);
        if (!resep?.punyaResep) throw new BusinessError('Buat resepnya dulu: bahan dipotong berdasarkan resep');
        const pecahan = resep.bahan.find((b) => pakaiPerPorsi(b.takaran, resep.hasilQty) === null);
        if (pecahan) {
          throw new BusinessError(
            `Takaran ${pecahan.namaBahan} per porsi (${pecahan.takaran} / ${resep.hasilQty}) tidak bulat. Pakai satuan gram/ml/pcs.`
          );
        }
      }

      if (foto === null) await tx.delete(menuFoto).where(eq(menuFoto.sku, sku));
      else if (foto) await tx.insert(menuFoto).values({ sku, foto }).onConflictDoUpdate({ target: menuFoto.sku, set: { foto } });

      const [row] = await tx
        .update(inventory)
        .set({
          kategori: teks(body.kategori, 50),
          grupMenu: teks(body.grupMenu, 100),
          metodeStok,
          tambahan: Boolean(body.tambahan),
          tampilKasir: typeof body.tampilKasir === 'boolean' ? body.tampilKasir : null,
          // angka baru setiap ganti foto agar cache browser tidak menampilkan foto lama
          ...(foto !== undefined && { fotoVersi: foto ? produk.fotoVersi + 1 : 0 }),
          updatedAt: new Date(),
        })
        .where(eq(inventory.sku, sku))
        .returning();
      await tx.insert(logs).values({
        user: auth.user.username,
        aksi: 'ATUR_MENU_FNB',
        detail: `Atur menu ${row.namaBarang} (${sku}): kategori ${row.kategori ?? '-'}, grup ${row.grupMenu ?? '-'}, ${metodeStok}${row.tambahan ? ', tambahan' : ''}`,
      });
      return ambilResep(tx, sku);
    });
    return NextResponse.json({ success: true, data, message: 'Menu tersimpan' });
  } catch (err) {
    return errorResponse(err, 'MENU_FNB_SIMPAN');
  }
}

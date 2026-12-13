import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { barangMasuk, hutangSupplier, inventory, keuangan, logs, returBarang } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_WAREHOUSE, denganUmkm } from '@/shared/lib/auth/rbac';
import { and, eq, gt } from 'drizzle-orm';
import { BusinessError, decrementStock, errorResponse } from '@/shared/lib/stock';
import { batalkanReturPelanggan } from '@/shared/lib/retur-pelanggan';
import { AKUN, akunKas, cabangFranchise, posting } from '@/shared/lib/jurnal';
import { labelAsal } from '@/shared/lib/barang-masuk';
import { kurangiTerimaPo } from '@/shared/lib/material-beli';
import { modeModulUmum, modeDiizinkan } from '@/shared/lib/mode';

const rp = (n: number) => Math.round(n * 100) / 100;

// ============================================================
// API: /api/barang-masuk/[id]
// DELETE barang masuk & rollback stok inventory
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
      // Retur pelanggan: batalkan returnya utuh (stok, piutang, refund, catatan retur)
      const [retur] = await tx.select({ id: returBarang.id, divisi: returBarang.divisi }).from(returBarang).where(eq(returBarang.barangMasukId, id)).limit(1);
      if (retur) {
        // Retur Pelanggan bukan menu UMKM, dan retur Mode yang bukan hak akun diperlakukan seperti tidak ada
        if (!modeModulUmum(authResult.user, retur.divisi)) throw new BusinessError('Data barang masuk tidak ditemukan', 404);
        await batalkanReturPelanggan(tx, retur.id, user);
        return;
      }
      // Hapus & ambil barisnya dalam satu langkah (aman dari klik ganda)
      const [item] = await tx.delete(barangMasuk).where(eq(barangMasuk.id, id)).returning();
      // Catatan milik Mode yang bukan hak akun diperlakukan seperti tidak ada (transaksi dibatalkan)
      if (!item || !modeDiizinkan(authResult.user, item.divisi)) throw new BusinessError('Data barang masuk tidak ditemukan', 404);
      if (item.langsung) throw new BusinessError(`Barang ini dikirim pabrik langsung ke proyek. Batalkan faktur penjualannya (${item.fakturJual}).`);
      const asal = labelAsal(item.supplier, item.namaPasar);

      // PO dikunci sebelum stok, sama dengan urutan saat menerima barang
      if (item.poItemId) await kurangiTerimaPo(tx, item.poItemId, item.qty);

      // Rollback stok; ditolak bila barangnya sudah terjual/terpakai
      try {
        await decrementStock(tx, item.sku, item.qty, item.cabang);
      } catch (e) {
        if (e instanceof BusinessError && e.status === 400) {
          throw new BusinessError(
            `Barang masuk tidak bisa dihapus: sebagian stok ${item.sku} sudah keluar. ${e.message}`
          );
        }
        throw e;
      }

      // Pembelian dibatalkan: kas lunas kembali / hutang suplier berkurang, persediaan keluar.
      // Cabang franchise: barang kiriman Dapur Pusat, bukan pembelian perusahaan.
      const nilaiBeli = rp((Number(item.totalBeli) || 0) + item.ppn);
      if (nilaiBeli > 0 && !(await cabangFranchise(tx, item.cabang))) {
        let akunLawan: string = akunKas(item.metodeBayar);
        if (item.skemaBayar === 'hutang') {
          const [h] = await tx
            .select()
            .from(hutangSupplier)
            .where(and(eq(hutangSupplier.supplier, item.supplier), eq(hutangSupplier.noFaktur, item.noFaktur ?? ''), eq(hutangSupplier.divisi, item.divisi), gt(hutangSupplier.totalHutang, '0')))
            .for('update')
            .limit(1);
          if (!h || Number(h.sisaHutang) + 0.009 < nilaiBeli) {
            throw new BusinessError(
              item.divisi === 'UMKM'
                ? 'Barang masuk tidak bisa dihapus: hutangnya sudah dibayar sebagian. Batalkan dulu pembayarannya di menu Hutang.'
                : 'Barang masuk tidak bisa dihapus: hutang fakturnya tidak ditemukan atau sudah dibayar. Catat retur ke suplier lewat Jurnal Manual.'
            );
          }
          const sisa = rp(Number(h.sisaHutang) - nilaiBeli);
          await tx
            .update(hutangSupplier)
            .set({ totalHutang: String(rp(Number(h.totalHutang) - nilaiBeli)), sisaHutang: String(sisa), status: sisa <= 0 ? 'lunas' : 'belum_lunas', updatedAt: new Date() })
            .where(eq(hutangSupplier.id, h.id));
          akunLawan = AKUN.HUTANG_USAHA;
        } else {
          await tx.insert(keuangan).values({
            tanggal: new Date(),
            jenis: 'masuk',
            kategori: 'Pembatalan Pembelian',
            jumlah: String(nilaiBeli),
            divisi: item.divisi,
            cabang: item.cabang,
            keterangan: `Pembatalan barang masuk ${item.sku} x${item.qty} dari ${asal}. Faktur: ${item.noFaktur || '-'}`,
            createdBy: authResult.user?.username ?? null,
          });
        }
        // Persediaan keluar senilai HPP rata-rata saat ini; bedanya dengan harga beli = selisih persediaan
        const [inv] = await tx.select({ hargaBeli: inventory.hargaBeli }).from(inventory).where(eq(inventory.sku, item.sku)).limit(1);
        const nilaiKeluar = rp(item.qty * Number(inv?.hargaBeli ?? item.hargaBeli ?? 0));
        const selisih = rp(nilaiKeluar + item.ppn - nilaiBeli);
        await posting(tx, {
          tanggal: new Date(),
          divisi: item.divisi,
          cabang: item.cabang,
          sumber: 'BATAL_PEMBELIAN',
          referensi: item.noFaktur ?? item.id,
          keterangan: `Batal barang masuk ${item.sku} x${item.qty} dari ${asal}`,
          user,
          baris: [
            { akun: akunLawan, debit: nilaiBeli },
            { akun: AKUN.PERSEDIAAN, kredit: nilaiKeluar },
            { akun: AKUN.PPN_MASUKAN, kredit: item.ppn },
            { akun: AKUN.SELISIH_PERSEDIAAN, debit: selisih > 0 ? selisih : 0, kredit: selisih < 0 ? -selisih : 0 },
          ],
        });
      }

      await tx.insert(logs).values({
        user,
        aksi: 'HAPUS_BARANG_MASUK',
        detail: `Menghapus barang masuk ID: ${id}, SKU: ${item.sku} (${item.qty} ${item.satuan})`,
      });
    });

    return NextResponse.json({ success: true, message: 'Data barang masuk berhasil dihapus' });
  } catch (err) {
    return errorResponse(err, 'BARANG_MASUK_DELETE');
  }
}

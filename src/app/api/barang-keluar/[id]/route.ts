import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { barangKeluar, keuangan, logs, poinMutasi } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_EXECUTIVE, denganUmkm } from '@/shared/lib/auth/rbac';
import { eq } from 'drizzle-orm';
import { BusinessError, errorResponse, incrementStock } from '@/shared/lib/stock';
import { assertSupervisorPin, getPengaturan } from '@/shared/lib/pengaturan';
import { batalkanFakturPenjualan } from '@/shared/lib/faktur-penjualan';
import { AKUN, AKUN_KAS, barisJurnalAktif, posting } from '@/shared/lib/jurnal';
import { tanggungKantor } from '@/shared/lib/setoran';
import { modeDiizinkan } from '@/shared/lib/mode';
import type { PakaiBahan } from '@/shared/lib/menu-fnb';
import type { BiayaKasir } from '@/shared/lib/kasir-hitung';
import type { PromoKasir } from '@/shared/lib/promo';

const rp = (n: number) => Math.round(n * 100) / 100;

// ============================================================
// API: /api/barang-keluar/[id]
// DELETE barang keluar & rollback stok inventory
// Hak Akses: Administrator, Direktur Utama, Manager (Executive Anti-Fraud)
// ============================================================

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireAuthRole(denganUmkm(ROLES_EXECUTIVE));
    if (!authResult.authorized) return authResult.response;

    const { id } = await params;
    const user = authResult.user?.name || authResult.user?.username || 'System';

    // Catatan milik Mode yang bukan hak akun diperlakukan seperti tidak ada
    const [target] = await db.select({ divisi: barangKeluar.divisi, channel: barangKeluar.channel }).from(barangKeluar).where(eq(barangKeluar.id, id)).limit(1);
    if (!target || !modeDiizinkan(authResult.user, target.divisi)) {
      return NextResponse.json({ success: false, message: 'Data pengeluaran tidak ditemukan' }, { status: 404 });
    }

    if (target.channel === 'PAKAI') {
      return NextResponse.json({ success: false, message: 'Batalkan lewat menu Barang Keluar.' }, { status: 400 });
    }

    // Hapus transaksi wajib PIN supervisor bila Direktur mewajibkannya (usaha rumahan: tanpa persetujuan)
    const pengaturan = await getPengaturan();
    if (target.divisi !== 'UMKM' && pengaturan.wajibPin && pengaturan.pinHapusTransaksi) {
      const body = await req.json().catch(() => ({}));
      await assertSupervisorPin(pengaturan, body?.supervisorPin, authResult.user?.username || 'unknown', `hapus barang keluar ${id}`);
    }

    const batalFaktur = await db.transaction(async (tx) => {
      // Baris bagian dari Faktur Penjualan: batalkan seluruh faktur
      // (total, PPN, pembayaran berlaku per faktur, bukan per baris)
      const [ref] = await tx.select({ trxId: barangKeluar.trxId }).from(barangKeluar).where(eq(barangKeluar.id, id)).limit(1);
      if (ref) {
        const batal = await batalkanFakturPenjualan(tx, ref.trxId, user, authResult.user?.username ?? null);
        if (batal) return batal;
      }

      // Hapus dulu & ambil barisnya: bila dua request hapus bersamaan,
      // hanya satu yang mendapat baris sehingga stok tidak dikembalikan dua kali.
      const [item] = await tx.delete(barangKeluar).where(eq(barangKeluar.id, id)).returning();
      if (!item) throw new BusinessError('Data pengeluaran tidak ditemukan', 404);

      // Rollback stok: menu 'saat_dipesan' mengembalikan bahannya, selain itu stok barang itu sendiri
      const pakai = item.pakaiBahan as PakaiBahan | null;
      for (const b of pakai?.bahan ?? [{ sku: item.sku, qty: item.qty }]) {
        await incrementStock(tx, b.sku, b.qty, item.cabang);
      }

      // Poin baris ini: yang ditukar kembali, yang didapat ditarik
      const hemat = item.promoKasir as PromoKasir | null;
      if (hemat?.kontakId && hemat.tukar !== hemat.dapat) {
        await tx.insert(poinMutasi).values({
          kontakId: hemat.kontakId,
          trxId: item.trxId,
          poin: hemat.tukar - hemat.dapat,
          keterangan: `Batal item ${item.sku}`,
          createdBy: authResult.user?.username ?? null,
        });
      }

      // Penjualan POS sudah tercatat sebagai kas masuk: buat jurnal pembalik
      // agar buku kas tetap sesuai dengan barang yang benar-benar terjual.
      const total = Number(item.total ?? 0);
      // kasir F&B: porsi layanan, pajak, pembulatan baris ini ikut dikembalikan
      const biaya = (item.biayaKasir as BiayaKasir | null) ?? { layanan: 0, pajak: 0, pembulatan: 0 };
      const dibayar = rp(total + biaya.layanan + biaya.pajak + biaya.pembulatan);
      if (item.channel === 'POS' && total > 0) {
        await tx.insert(keuangan).values({
          tanggal: new Date(),
          jenis: 'keluar',
          kategori: 'Pembatalan Penjualan POS',
          jumlah: String(dibayar),
          divisi: item.divisi,
          cabang: item.cabang,
          keterangan: `Pembatalan item ${item.sku} x${item.qty} dari transaksi POS #${item.trxId}`,
          createdBy: authResult.user?.username ?? null,
        });
      }
      if (item.channel === 'POS') {
        // Jurnal pembalik sebagian: kas keluar ke akun kas yang dipakai saat penjualan, persediaan kembali
        const asal = await barisJurnalAktif(tx, item.trxId, ['VERIFIKASI', 'POS']);
        const barisKas =
          asal.find((b) => b.akunKode === AKUN.KAS_SALES && Number(b.debit) > 0) ??
          asal.find((b) => AKUN_KAS.includes(b.akunKode) && Number(b.debit) > 0);
        const kas = barisKas?.akunKode ?? AKUN.KAS_TUNAI;
        const bruto = rp(Number(item.hargaJual ?? 0) * item.qty);
        const neto = rp(total);
        const hpp = rp(Number(item.hpp ?? 0));
        if (kas === AKUN.KAS_SALES && barisKas?.sales && dibayar > 0) {
          await tanggungKantor(tx, { divisi: item.divisi, cabang: item.cabang, referensi: item.trxId, user }, barisKas.sales, dibayar);
        }
        await posting(tx, {
          tanggal: new Date(),
          divisi: item.divisi,
          cabang: item.cabang,
          sumber: 'BATAL_POS',
          referensi: item.trxId,
          keterangan: `Batal item ${item.sku} x${item.qty} dari #${item.trxId}`,
          user,
          baris: [
            { akun: AKUN.PENJUALAN_POS, debit: bruto },
            { akun: AKUN.POTONGAN_PENJUALAN, kredit: rp(bruto - neto) },
            { akun: kas, kredit: dibayar, sales: barisKas?.sales ?? null },
            { akun: AKUN.PENDAPATAN_LAYANAN, debit: biaya.layanan },
            { akun: AKUN.PAJAK_RESTORAN, debit: biaya.pajak },
            { akun: AKUN.PENDAPATAN_LAIN, debit: biaya.pembulatan, kredit: -biaya.pembulatan },
            { akun: AKUN.PERSEDIAAN, debit: rp(hpp - (pakai?.biayaLain ?? 0)) },
            { akun: AKUN.OVERHEAD_DIBEBANKAN, debit: pakai?.biayaLain ?? 0 },
            { akun: AKUN.HPP, kredit: hpp },
          ],
        });
      }

      await tx.insert(logs).values({
        user,
        aksi: 'BATAL_BARANG_KELUAR',
        detail: `Membatalkan item ${item.sku} (${item.qty} ${item.satuan}) dari transaksi ${item.trxId}`,
      });
      return null;
    });

    if (batalFaktur) {
      return NextResponse.json({
        success: true,
        message: `Faktur ${batalFaktur.faktur.noFaktur} dibatalkan: ${batalFaktur.rows.length} barang dikembalikan ke stok`,
      });
    }
    return NextResponse.json({ success: true, message: 'Data berhasil dihapus dan stok dikembalikan' });
  } catch (err) {
    return errorResponse(err, 'BARANG_KELUAR_DELETE');
  }
}

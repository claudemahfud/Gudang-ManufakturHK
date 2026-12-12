import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { inventory, barangKeluar, keuangan, logs, poinMutasi } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_POS, tolakMode } from '@/shared/lib/auth/rbac';
import { eq } from 'drizzle-orm';
import { BusinessError, decrementStock, errorResponse, normalizeSku, parsePositiveInt, wajibSkuMode } from '@/shared/lib/stock';
import { assertSupervisorPin, getPengaturan } from '@/shared/lib/pengaturan';
import { roleUtamaDi } from '@/shared/lib/auth/roles';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { AKUN, penerimaKas, posting } from '@/shared/lib/jurnal';
import { modeNonUmkm } from '@/shared/lib/mode';
import { bagiProporsi, hitungTotalKasir, TANPA_BIAYA, TIPE_PESANAN } from '@/shared/lib/kasir-hitung';
import { grosirSah, persenEfektif } from '@/shared/lib/diskon-grosir';
import { dibuatSaatDipesan } from '@/shared/lib/menu-fnb';
import { potongBahanSaatDipesan } from '@/shared/lib/menu-fnb-server';
import { shiftUntukJual } from '@/shared/lib/shift-kasir';
import { bagiBulat, hariIniWib, hitungPromoPoin, type PromoKasir } from '@/shared/lib/promo';
import { cariAnggota, daftarPromo, pastikanSaldo } from '@/shared/lib/promo-server';

// ============================================================
// API: /api/pos/checkout
// Endpoint kasir POS untuk smartphone & desktop
// Multi-role: Admin, Direktur Utama, Manager, Gudang, Salesman, Agen
// ============================================================

interface CartItemInput {
  sku: string;
  namaBarang: string;
  qty: number;
  hargaJual: number;
  satuan?: string;
  /** Potongan grosir manual untuk seluruh baris ini (Rp), diisi kasir saat checkout. */
  diskonGrosir?: number;
}

export async function POST(req: Request) {
  try {
    const authResult = await requireAuthRole(ROLES_POS);
    if (!authResult.authorized) return authResult.response;

    const { user, userRole } = authResult;
    const body = await req.json();

    const {
      items,
      pelanggan = 'Umum (Cash)',
      metodePembayaran = 'Tunai',
      diskonPct = 0,
      uangDiterima = 0,
      catatan = '',
      divisi = 'MANUFAKTUR',
      cabang = 'Pusat',
      supervisorPin,
      tipePesanan,
      meja,
      kodeKupon,
      anggotaId,
      tukarPoin,
      totalDilihat,
    } = body as {
      kodeKupon?: string;
      anggotaId?: string;
      tukarPoin?: number;
      totalDilihat?: number;
      supervisorPin?: string;
      tipePesanan?: string;
      meja?: string;
      items: CartItemInput[];
      pelanggan?: string;
      metodePembayaran?: 'Tunai' | 'Transfer' | 'QRIS';
      diskonPct?: number;
      uangDiterima?: number;
      catatan?: string;
      divisi?: 'MANUFAKTUR' | 'FNB';
      cabang?: string;
    };

    if (!modeNonUmkm(divisi)) return tolakMode();

    // Isolasi Cabang: Karyawan cabang otomatis dikunci ke cabang penempatannya
    const isExecutive = roleUtamaDi(user, ['Administrator', 'Direktur Utama', 'Manager', 'Manager Umum']);
    const userCabang = (user as any)?.cabang;
    const finalCabang = (!isExecutive && userCabang && userCabang !== 'ALL' && userCabang !== 'Pusat')
      ? userCabang
      : (cabang || 'Pusat');

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Keranjang belanja kosong' },
        { status: 400 }
      );
    }

    // 1. Validasi item & ambil harga resmi dari master inventory.
    //    Harga & nama dari klien diabaikan agar tidak bisa dimanipulasi.
    const lines: { sku: string; namaBarang: string; qty: number; hargaJual: number; hargaBeli: number; satuan: string; saatDipesan: boolean; diskonGrosir: number }[] = [];
    for (const item of items) {
      const sku = normalizeSku(item?.sku);
      const qty = parsePositiveInt(item?.qty);
      if (!sku || !qty) {
        return NextResponse.json(
          { success: false, message: `Data item ${item?.namaBarang || item?.sku || ''} tidak valid` },
          { status: 400 }
        );
      }

      const [inv] = await db
        .select({ namaBarang: inventory.namaBarang, hargaJual: inventory.hargaJual, hargaBeli: inventory.hargaBeli, divisi: inventory.divisi, metodeStok: inventory.metodeStok })
        .from(inventory)
        .where(eq(inventory.sku, sku))
        .limit(1);

      if (!inv) {
        return NextResponse.json(
          { success: false, message: `Barang dengan SKU ${sku} tidak ditemukan di sistem` },
          { status: 404 }
        );
      }

      const hargaJualMaster = Number(inv.hargaJual ?? 0);
      lines.push({
        sku,
        namaBarang: inv.namaBarang,
        qty,
        // Grosir tidak boleh melebihi nilai baris; harga master tetap dari server
        diskonGrosir: grosirSah(item.diskonGrosir, hargaJualMaster * qty),
        hargaJual: hargaJualMaster,
        hargaBeli: Number(inv.hargaBeli ?? 0) || 0,
        satuan: item.satuan || 'pcs',
        saatDipesan: inv.divisi === 'FNB' && dibuatSaatDipesan(inv),
      });
    }

    // 2. Kalkulasi Nilai Transaksi (diskon dibatasi 0-100%)
    const diskon = Math.min(100, Math.max(0, Number(diskonPct) || 0));

    const subtotal = roundRp(lines.reduce((acc, l) => acc + l.hargaJual * l.qty, 0));
    // Diskon grosir manual per baris dipotong dulu, lalu diskon % transaksi dari sisanya
    const diskonGrosir = roundRp(lines.reduce((acc, l) => acc + l.diskonGrosir, 0));
    const nominalDiskon = roundRp(((subtotal - diskonGrosir) * diskon) / 100);
    const belanja = Math.max(0, roundRp(subtotal - diskonGrosir - nominalDiskon));
    // Diskon (grosir + %) di atas batas wajib PIN supervisor bila Direktur mewajibkannya
    const pengaturan = await getPengaturan();
    const persenPotongan = persenEfektif(subtotal, diskonGrosir, diskon);
    const butuhPin = pengaturan.wajibPin && persenPotongan > pengaturan.maxDiskonTanpaPin;
    if (butuhPin) {
      await assertSupervisorPin(pengaturan, supervisorPin, user.username, `diskon POS ${persenPotongan}%`);
    }
    // Pajak, layanan, pembulatan, tipe pesanan, promo, poin: hanya kasir F&B
    const fnb = divisi === 'FNB';
    // Fitur promo terkunci di paket: tidak ada promo, kupon, maupun poin
    const pakaiPromo = fnb && !(user as { kunci?: string[] }).kunci?.includes('FITUR:FNB:promo');
    const anggota = pakaiPromo && /^[0-9a-f-]{36}$/i.test(String(anggotaId ?? '')) ? await cariAnggota(db, { id: String(anggotaId) }) : null;
    if (pakaiPromo && anggotaId && !anggota) throw new BusinessError('Pelanggan poin tidak ditemukan', 404);
    const hemat = hitungPromoPoin({
      belanja,
      promo: pakaiPromo ? await daftarPromo(db) : [],
      kode: pakaiPromo ? String(kodeKupon ?? '') : '',
      hari: hariIniWib(),
      poinBelanja: pakaiPromo ? pengaturan.poinBelanja : 0,
      poinNilai: pakaiPromo ? pengaturan.poinNilai : 0,
      anggota: !!anggota,
      saldo: anggota?.saldo ?? 0,
      tukar: Number(tukarPoin) || 0,
    });
    if (hemat.kuponDitolak) throw new BusinessError('Kupon tidak berlaku untuk belanja ini');
    const netto = hemat.netto;
    const namaPelanggan = anggota?.nama ?? pelanggan;
    const biaya = hitungTotalKasir(netto, fnb
      ? { pajakPersen: Number(pengaturan.kasirPajakPersen), layananPersen: Number(pengaturan.kasirLayananPersen), pembulatan: pengaturan.kasirPembulatan }
      : TANPA_BIAYA);
    const grandTotal = biaya.total;
    // Promo/poin bisa berubah sejak layar dimuat: jangan menagih angka yang tidak dilihat pelanggan
    if (fnb && totalDilihat !== undefined && (hemat.potonganPromo > 0 || hemat.potonganPoin > 0 || Number(totalDilihat) < grandTotal) && Number(totalDilihat) !== grandTotal) {
      throw new BusinessError('Total berubah (harga, promo, atau poin). Muat ulang halaman kasir.', 409);
    }
    const tipe = fnb ? TIPE_PESANAN.find((t) => t === tipePesanan) ?? TIPE_PESANAN[0] : null;
    const nomorMeja = fnb && typeof meja === 'string' && meja.trim() ? meja.trim().slice(0, 30) : null;
    const sesudahDiskon = lines.map((l) => {
      const sisa = l.hargaJual * l.qty - l.diskonGrosir;
      return roundRp(sisa - (sisa * diskon) / 100);
    });
    const porsiPromo = bagiProporsi(hemat.potonganPromo, sesudahDiskon);
    const porsiPoin = bagiProporsi(hemat.potonganPoin, sesudahDiskon);
    const nettoBaris = sesudahDiskon.map((n, i) => roundRp(n - porsiPromo[i] - porsiPoin[i]));
    const dapatBaris = bagiBulat(hemat.dapat, nettoBaris);
    const tukarBaris = bagiBulat(hemat.tukar, sesudahDiskon);
    const bagian = [biaya.layanan, biaya.pajak, biaya.pembulatan].map((n) => bagiProporsi(n, nettoBaris));
    const uangMasuk = Math.max(0, Number(uangDiterima) || 0);
    const kembalian = metodePembayaran === 'Tunai' ? Math.max(0, roundRp(uangMasuk - grandTotal)) : 0;

    if (metodePembayaran === 'Tunai' && uangMasuk < grandTotal) {
      return NextResponse.json(
        {
          success: false,
          message: `Uang yang diterima (Rp ${uangMasuk.toLocaleString('id-ID')}) kurang dari total tagihan (Rp ${grandTotal.toLocaleString('id-ID')})`,
        },
        { status: 400 }
      );
    }

    // 3. Nomor transaksi POSBBTTNNN (urut harian, diambil di dalam transaksi)
    let trxId = '';
    const tanggalTrx = new Date();
    const cashierName = user.name || user.username || 'Kasir';

    // 4. Proses Transaksi Database (Atomic Transaction)
    await db.transaction(async (tx) => {
      trxId = await nomorUrut(tx, 'POS');
      const shiftId = fnb ? await shiftUntukJual(tx, user.username, finalCabang) : null;
      if (anggota && hemat.tukar > 0) await pastikanSaldo(tx, anggota.id, hemat.tukar);
      let totalHpp = 0;
      let totalOverhead = 0; // biaya lain resep dari menu 'saat_dipesan'
      for (const [i, item] of lines.entries()) {
        const itemNetTotal = nettoBaris[i];

        // Kurangi stok hanya bila masih cukup (aman dari checkout bersamaan)
        await wajibSkuMode(tx, item.sku, divisi);
        const pakaiBahan = item.saatDipesan ? await potongBahanSaatDipesan(tx, item.sku, item.qty, finalCabang) : null;
        if (!pakaiBahan) await decrementStock(tx, item.sku, item.qty, finalCabang);
        const hpp = pakaiBahan
          ? roundRp(pakaiBahan.biayaBahan + pakaiBahan.biayaLain)
          : roundRp(item.qty * item.hargaBeli);
        totalHpp = roundRp(totalHpp + hpp);
        totalOverhead = roundRp(totalOverhead + (pakaiBahan?.biayaLain ?? 0));

        // Catat ke barang_keluar
        await tx
          .insert(barangKeluar)
          .values({
            trxId,
            tanggal: tanggalTrx,
            sku: item.sku,
            namaBarang: item.namaBarang,
            qty: item.qty,
            satuan: item.satuan,
            hargaJual: String(item.hargaJual),
            total: String(itemNetTotal),
            hpp: String(hpp),
            pakaiBahan,
            tipePesanan: tipe,
            meja: nomorMeja,
            metodeBayar: metodePembayaran,
            shiftId,
            biayaKasir: fnb ? { layanan: bagian[0][i], pajak: bagian[1][i], pembulatan: bagian[2][i] } : null,
            promoKasir:
              hemat.promo || anggota
                ? ({
                    promo: hemat.promo,
                    potonganPromo: porsiPromo[i],
                    kontakId: anggota?.id ?? null,
                    dapat: dapatBaris[i],
                    tukar: tukarBaris[i],
                    potonganPoin: porsiPoin[i],
                  } satisfies PromoKasir)
                : null,
            pelanggan: namaPelanggan,
            salesman: cashierName,
            diskon: String(diskon),
            divisi,
            cabang: finalCabang,
            channel: 'POS',
            keterangan: `POS Checkout (${metodePembayaran}) [${divisi} - ${finalCabang}]${catatan ? ` - ${catatan}` : ''}`,
            createdBy: user.username,
          });
      }

      if (anggota) {
        const mutasi = ([[-hemat.tukar, 'Tukar poin'], [hemat.dapat, 'Poin belanja']] as const)
          .filter(([n]) => n !== 0)
          .map(([poin, keterangan]) => ({ kontakId: anggota.id, trxId, poin, keterangan, createdBy: user.username }));
        if (mutasi.length) await tx.insert(poinMutasi).values(mutasi);
      }

      // Catat arus kas pemasukan ke keuangan
      await tx.insert(keuangan).values({
        tanggal: tanggalTrx,
        jenis: 'masuk',
        kategori: 'Penjualan POS',
        jumlah: String(grandTotal),
        divisi,
        cabang: finalCabang,
        keterangan: `Penjualan POS [${divisi} - ${finalCabang}] #${trxId} (${metodePembayaran}) oleh ${cashierName} (${userRole})`,
        createdBy: user.username,
      });

      // Jurnal: kas + potongan = penjualan; HPP keluar dari persediaan.
      // Tunai yang diterima akun sales masuk Kas di Tangan Sales sampai disetor ke Finance.
      const terima = await penerimaKas(tx, user.username, metodePembayaran, divisi);
      await posting(tx, {
        tanggal: tanggalTrx,
        divisi,
        cabang: finalCabang,
        sumber: 'POS',
        referensi: trxId,
        keterangan: `Penjualan kasir #${trxId} (${metodePembayaran}) ke ${namaPelanggan}`,
        user: user.username,
        baris: [
          { akun: terima.akun, debit: grandTotal, sales: terima.sales },
          { akun: AKUN.POTONGAN_PENJUALAN, debit: roundRp(diskonGrosir + nominalDiskon + hemat.potonganPromo + hemat.potonganPoin) },
          { akun: AKUN.PENJUALAN_POS, kredit: subtotal },
          { akun: AKUN.PENDAPATAN_LAYANAN, kredit: biaya.layanan },
          { akun: AKUN.PAJAK_RESTORAN, kredit: biaya.pajak },
          { akun: AKUN.PENDAPATAN_LAIN, debit: -biaya.pembulatan, kredit: biaya.pembulatan }, // baris negatif diabaikan posting
          { akun: AKUN.HPP, debit: totalHpp },
          { akun: AKUN.PERSEDIAAN, kredit: roundRp(totalHpp - totalOverhead) },
          { akun: AKUN.OVERHEAD_DIBEBANKAN, kredit: totalOverhead },
        ],
      });

      // Catat riwayat log aktivitas
      await tx.insert(logs).values({
        user: cashierName,
        aksi: 'POS_CHECKOUT',
        detail: `Transaksi POS #${trxId} berhasil senilai Rp ${grandTotal.toLocaleString('id-ID')} (${items.length} item) ke ${namaPelanggan}${butuhPin ? ` — diskon ${diskon}% disetujui PIN supervisor` : ''}`,
      });
    });

    // 5. Kembalikan data lengkap untuk cetak nota thermal 58mm
    const receiptData = {
      trxId,
      tanggal: tanggalTrx.toISOString(),
      kasir: cashierName,
      role: userRole,
      pelanggan: namaPelanggan,
      metodePembayaran,
      items: lines.map((i) => ({
        sku: i.sku,
        namaBarang: i.namaBarang,
        qty: i.qty,
        satuan: i.satuan,
        hargaJual: i.hargaJual,
        subtotal: roundRp(i.hargaJual * i.qty),
      })),
      subtotal,
      diskonGrosir,
      diskonPct: diskon,
      nominalDiskon,
      namaPromo: hemat.promo,
      potonganPromo: hemat.potonganPromo,
      potonganPoin: hemat.potonganPoin,
      layanan: biaya.layanan,
      pajak: biaya.pajak,
      pembulatan: biaya.pembulatan,
      tipePesanan: tipe,
      meja: nomorMeja,
      grandTotal,
      uangDiterima: uangMasuk || grandTotal,
      kembalian,
      catatan,
    };

    return NextResponse.json({
      success: true,
      message: 'Checkout POS berhasil diproses',
      data: receiptData,
    });
  } catch (err) {
    return errorResponse(err, 'POS_CHECKOUT');
  }
}

function roundRp(n: number): number {
  return Math.round(n * 100) / 100;
}

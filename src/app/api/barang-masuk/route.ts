import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { barangMasuk, logs, kontak } from '@/shared/lib/db/schema';
import { canViewCostPrice, requireAuthRole, ROLES_WAREHOUSE, tolakMode, denganUmkm } from '@/shared/lib/auth/rbac';
import { eq, desc, and, gte, lte, or, inArray } from 'drizzle-orm';
import { catatBarangMasuk, catatPembayaranPembelian, hargaDariMaster, resolveJatuhTempo, asalPembelian, labelAsal } from '@/shared/lib/barang-masuk';
import { catatReturPelanggan } from '@/shared/lib/retur-pelanggan';
import { BusinessError, errorResponse, normalizeSku, parsePositiveInt, resolveRequestCabang, skuUmkmBaru } from '@/shared/lib/stock';
import { roleUtamaDi } from '@/shared/lib/auth/roles';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { keWebp } from '@/shared/lib/webp';
import { modeDiizinkan, modeModulUmum, modeSaringan } from '@/shared/lib/mode';

/** Harga modal hanya dikirim ke role yang boleh melihatnya. */
const tanpaModal = (baris: typeof barangMasuk.$inferSelect) => ({ ...baris, hargaBeli: null, totalBeli: null, ppn: null });

// ============================================================
// API: /api/barang-masuk
// GET (list dengan filter tanggal/search) + POST (tambah barang masuk)
// ============================================================

export async function GET(req: Request) {
  try {
    // Dibaca segar dari DB: akun nonaktif/dihapus langsung ditolak walau token masih berlaku
    const authResult = await requireAuthRole();
    if (!authResult.authorized) return authResult.response;
    const session = { user: authResult.user };

    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const search = searchParams.get('search');
    const divisi = searchParams.get('divisi');

    const user = session.user as any;
    const userCabang = user?.cabang || 'Pusat';
    const isExecutive = roleUtamaDi(user, ['Administrator', 'Direktur Utama', 'Manager', 'Manager Umum']);

    let conditions: any[] = [];

    const modes = modeSaringan(authResult.user, divisi);
    if (!modes) return tolakMode();
    conditions.push(inArray(barangMasuk.divisi, modes));

    // Filter Cabang: Karyawan cabang HANYA BISA akses data di cabang tempat mereka ditempatkan
    let effectiveCabang: string | null = null;
    if (!isExecutive && userCabang !== 'ALL' && userCabang !== 'Pusat') {
      effectiveCabang = userCabang;
    } else {
      const cabangParam = searchParams.get('cabang');
      if (cabangParam && cabangParam !== 'SEMUA') {
        effectiveCabang = cabangParam;
      }
    }

    if (effectiveCabang) {
      conditions.push(eq(barangMasuk.cabang, effectiveCabang));
    }

    if (startDate) {
      conditions.push(gte(barangMasuk.tanggal, new Date(startDate)));
    }
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      conditions.push(lte(barangMasuk.tanggal, end));
    }

    let query = db
      .select()
      .from(barangMasuk)
      .orderBy(desc(barangMasuk.tanggal));

    if (conditions.length > 0) {
      // @ts-ignore
      query = query.where(and(...conditions));
    }

    const results = await query.limit(100);

    const filtered = search
      ? results.filter(
          (item) =>
            item.namaBarang.toLowerCase().includes(search.toLowerCase()) ||
            item.sku.toLowerCase().includes(search.toLowerCase()) ||
            (item.supplier && item.supplier.toLowerCase().includes(search.toLowerCase()))
        )
      : results;

    return NextResponse.json({ success: true, data: canViewCostPrice(authResult.user) ? filtered : filtered.map(tanpaModal) });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireAuthRole(denganUmkm(ROLES_WAREHOUSE));
    if (!authResult.authorized) return authResult.response;
    const session = { user: authResult.user };

    const body = await req.json();
    // Penjaga awal: berlaku juga untuk cabang Retur Pelanggan di bawah
    const divisiToSave = modeDiizinkan(authResult.user, body.divisi);
    if (!divisiToSave) return tolakMode();

    // Jenis Retur Pelanggan: stok/rusak, piutang, refund & retur tercatat dalam satu transaksi
    if (body?.jenis === 'RETUR_PELANGGAN') {
      if (!modeModulUmum(authResult.user, divisiToSave)) return tolakMode();
      return await postReturPelanggan(divisiToSave === 'SEWA' ? { ...body, divisi: 'SEWA' } : body, authResult.user);
    }
    // Persewaan punya satuan, sertifikat, dan PPN sendiri: pembelian hanya lewat /api/material/terima
    if (divisiToSave === 'SEWA') throw new BusinessError('Muat ulang halaman, lalu catat lewat formulir Barang Masuk yang baru');

    const {
      tanggal,
      sku,
      namaBarang,
      qty,
      satuan,
      hargaBeli,
      supplier,
      noFaktur,
      skemaBayar,
      jatuhTempo,
      keterangan,
    } = body;

    const umkm = divisiToSave === 'UMKM';
    // UMKM: SKU boleh dikosongkan (dibuat otomatis); di Mode lain tetap wajib
    if ((!sku && !umkm) || !namaBarang || !qty) {
      return NextResponse.json(
        {
          success: false,
          message: 'SKU, Nama Barang, dan Qty wajib diisi',
          penyebab: 'Informasi identitas barang dan jumlah kuantitas masuk tidak boleh kosong.',
        },
        { status: 400 }
      );
    }

    if (!umkm && (!supplier || !supplier.trim())) {
      return NextResponse.json(
        {
          success: false,
          message: 'Suplier wajib dipilih',
          penyebab: 'Setiap barang masuk wajib memiliki asal Suplier terdaftar untuk menjaga integritas alur inventaris dan buku kas/neraca.',
        },
        { status: 400 }
      );
    }

    const parsedQty = parseInt(qty, 10);
    const lihatModal = canViewCostPrice(authResult.user);
    const paymentScheme = (skemaBayar || 'lunas').toLowerCase() === 'hutang' ? 'hutang' : 'lunas';
    const asal = asalPembelian(divisiToSave, { sumberBeli: body.sumberBeli, supplier, namaPasar: body.namaPasar, skemaBayar: paymentScheme });
    const metodeBayar = umkm && body.metodeBayar === 'transfer' ? 'transfer' : 'tunai';
    const parsedTanggal = tanggal ? new Date(tanggal) : new Date();
    const parsedJatuhTempo = resolveJatuhTempo(paymentScheme, parsedTanggal, jatuhTempo);

    const sessionUser = session.user as any;
    const user = sessionUser?.name || sessionUser?.username || 'System';
    const isExecutive = roleUtamaDi(sessionUser, ['Administrator', 'Direktur Utama', 'Manager', 'Manager Umum']);
    const userCabang = sessionUser?.cabang || 'Pusat';
    // Usaha rumahan tidak punya cabang
    const cabangToSave = umkm
      ? 'Pusat'
      : (!isExecutive && userCabang !== 'ALL' && userCabang !== 'Pusat')
        ? userCabang
        : (body.cabang || 'Pusat');
    const diterimaOleh = typeof body.diterimaOleh === 'string' && body.diterimaOleh.trim() ? body.diterimaOleh.trim().slice(0, 100) : user;
    let fotoPenerimaan: string | null = null;
    if (typeof body.fotoPenerimaan === 'string' && body.fotoPenerimaan.trim()) {
      const f = body.fotoPenerimaan.trim();
      fotoPenerimaan = f.startsWith('data:application/pdf;')
        ? f
        : await keWebp(f, { lebar: 1400, tinggi: 1400, fit: 'inside', mutu: 78 });
    }

    let insertedRecord: any = null;

    // Transaksi ACID untuk menjamin konsistensi Barang Masuk, Stok Inventory, Arus Kas, dan Neraca Hutang
    await db.transaction(async (tx) => {
      // Semua penerimaan barang selalu memiliki nomor faktur otomatis (BM...) bila kosong
      const noFakturFinal = noFaktur?.trim() || (await nomorUrut(tx, 'BM', parsedTanggal));
      const skuNorm = String(sku ?? '').trim().toUpperCase() || (await skuUmkmBaru(tx));
      const hargaKiriman = parseFloat(hargaBeli) || 0;
      const unitPrice = lihatModal
        ? hargaKiriman
        : await hargaDariMaster(tx, { sku: skuNorm, satuan: satuan || 'pcs', harga: hargaKiriman, isiKarton: body.isiKarton });
      const totalBeli = parsedQty * unitPrice;

      // 1-2. Catat barang masuk, HPP rata-rata, dan stok cabang
      const { row } = await catatBarangMasuk(tx, {
        tanggal: parsedTanggal,
        sku: skuNorm,
        namaBarang: namaBarang.trim(),
        qty: parsedQty,
        satuan: satuan || 'pcs',
        hargaBeli: unitPrice,
        ...asal,
        metodeBayar,
        noFaktur: noFakturFinal,
        skemaBayar: paymentScheme,
        jatuhTempo: parsedJatuhTempo,
        divisi: divisiToSave,
        cabang: cabangToSave,
        keterangan: keterangan || null,
        diterimaOleh,
        fotoPenerimaan,
        user,
        isiKarton: Number(body.isiKarton) || null,
      });
      insertedRecord = row;

      // 3. Alur Kas & Neraca Otomatis
      await catatPembayaranPembelian(tx, {
        tanggal: parsedTanggal,
        total: totalBeli,
        supplier: asal.supplier,
        namaPasar: asal.namaPasar,
        metodeBayar,
        noFaktur: noFakturFinal,
        skemaBayar: paymentScheme,
        jatuhTempo: parsedJatuhTempo,
        divisi: divisiToSave,
        cabang: cabangToSave,
        uraian: `${namaBarang} (${skuNorm}) x${parsedQty} ${satuan || 'pcs'}`,
        user,
      });

      // 4. Audit Log
      await tx.insert(logs).values({
        user,
        aksi: 'TAMBAH_BARANG_MASUK',
        detail: `Menambah barang masuk SKU: ${skuNorm} (${parsedQty} ${satuan || 'pcs'}) dari ${labelAsal(asal.supplier, asal.namaPasar)} [Skema: ${paymentScheme.toUpperCase()}] Total: Rp ${totalBeli.toLocaleString('id-ID')}`,
      });
    });

    return NextResponse.json(
      {
        success: true,
        data: lihatModal ? insertedRecord : tanpaModal(insertedRecord),
        hargaNol: !lihatModal && Number(insertedRecord?.totalBeli) === 0,
        message: `Barang masuk ${insertedRecord?.sku} berhasil dicatat dengan skema bayar ${paymentScheme.toUpperCase()}`,
      },
      { status: 201 }
    );
  } catch (err: any) {
    if (err instanceof BusinessError) return errorResponse(err, 'BARANG_MASUK_POST');
    console.error('Error in POST /api/barang-masuk:', err);
    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mencatat barang masuk',
        penyebab: err.message || 'Terjadi kesalahan sistem database saat memproses transaksi.',
      },
      { status: 500 }
    );
  }
}

type SesiUser = { name?: string | null; username?: string; role?: string; roles?: string[]; cabang?: string } | undefined;

async function postReturPelanggan(body: Record<string, unknown>, sessionUser: SesiUser) {
  try {
    const sku = normalizeSku(body.sku);
    const qty = parsePositiveInt(body.qty);
    if (!sku || !qty) {
      return NextResponse.json(
        { success: false, message: 'SKU dan Qty retur wajib diisi', penyebab: 'Qty harus bilangan bulat lebih dari 0.' },
        { status: 400 }
      );
    }
    const user = sessionUser?.name || sessionUser?.username || 'System';
    const noFaktur = typeof body.noFaktur === 'string' && body.noFaktur.trim() ? body.noFaktur.trim() : null;
    const cabang = await resolveRequestCabang(sessionUser, body.cabang);
    const result = await db.transaction((tx) =>
      catatReturPelanggan(
        tx,
        {
          tanggal: typeof body.tanggal === 'string' && body.tanggal ? new Date(body.tanggal) : new Date(),
          sku,
          qty,
          kondisi: body.kondisi === 'rusak' ? 'rusak' : 'layak',
          alasan: typeof body.alasan === 'string' && body.alasan.trim() ? body.alasan.trim() : null,
          noFaktur,
          pelanggan: typeof body.pelanggan === 'string' ? body.pelanggan : null,
          nilaiRefund: noFaktur ? 0 : Number(body.nilaiRefund) || 0,
          metodeRefund: body.metodeRefund === 'transfer' ? 'transfer' : 'tunai',
          sumberRefund: noFaktur && typeof body.sumberRefund === 'string' && body.sumberRefund ? body.sumberRefund : null,
          cabang,
          divisi: typeof body.divisi === 'string' && body.divisi ? body.divisi : '',
        },
        user
      )
    );
    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'RETUR_PELANGGAN_POST');
  }
}

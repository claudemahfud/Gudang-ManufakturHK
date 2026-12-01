import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { inventory, logs, stokCabang, stokFisik, stokFisikSesi } from '@/shared/lib/db/schema';
import { BusinessError, decrementStock, incrementStock } from '@/shared/lib/stock';
import { AKUN, balikJurnal, posting } from '@/shared/lib/jurnal';
import type { AlasanSelisih } from '@/shared/lib/stock-balancing-aturan';

// ============================================================
// STOCK BALANCING (Mode UMKM): samakan stok aplikasi dengan jumlah aktual.
// Longgar (tanpa persetujuan), tetapi semua hitungan tersimpan, termasuk yang selisihnya nol.
// Riwayat tidak diubah/dihapus; pembatalan = hitungan pembalik. Panggil di dalam db.transaction.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const CABANG = 'Pusat'; // usaha rumahan tidak punya cabang
const rp = (n: number) => Math.round(n * 100) / 100;

export interface ItemBalancing {
  sku: string;
  /** Stok yang dilihat pengelola saat menghitung. Bila sudah berubah, penyimpanan ditolak (409). */
  stokTercatat: number;
  aktualPcs: number;
  alasan: AlasanSelisih;
  keterangan: string | null;
}

/**
 * Kunci barang lalu kembalikan stok saat ini; penjualan bersamaan antre di sini.
 * Urutannya harus sama dengan decrementStock (stok_cabang dulu, lalu inventory) agar tidak saling mengunci.
 */
async function kunciBarang(tx: Tx, sku: string) {
  const [sc] = await tx.select({ stok: stokCabang.stok }).from(stokCabang).where(and(eq(stokCabang.sku, sku), eq(stokCabang.cabang, CABANG))).for('update').limit(1);
  const [inv] = await tx.select().from(inventory).where(eq(inventory.sku, sku)).for('update').limit(1);
  if (!inv || inv.divisi !== 'UMKM') throw new BusinessError(`Barang ${sku} tidak ditemukan di Gudang UMKM`, 404);
  return { inv, stok: sc?.stok ?? 0 };
}

async function terapkan(tx: Tx, sku: string, selisih: number) {
  if (selisih > 0) await incrementStock(tx, sku, selisih, CABANG);
  else if (selisih < 0) await decrementStock(tx, sku, -selisih, CABANG);
}

const urutSku = <T extends { sku: string }>(items: T[]) => [...items].sort((a, b) => a.sku.localeCompare(b.sku));

export async function simpanBalancing(tx: Tx, p: { items: ItemBalancing[]; user: string }) {
  if (!p.items.length) throw new BusinessError('Pilih minimal satu barang');
  if (p.items.length > 200) throw new BusinessError('Maksimal 200 barang per hitungan');
  if (new Set(p.items.map((i) => i.sku)).size !== p.items.length) throw new BusinessError('Satu barang hanya boleh sekali per hitungan');
  for (const i of p.items) {
    if (!Number.isInteger(i.aktualPcs) || i.aktualPcs < 0 || i.aktualPcs > 1e9) throw new BusinessError(`Jumlah aktual ${i.sku} tidak valid`);
  }

  const [sesi] = await tx.insert(stokFisikSesi).values({ tanggal: new Date(), status: 'closed', closedAt: new Date(), divisi: 'UMKM', createdBy: p.user.slice(0, 50) }).returning();
  let kurang = 0;
  let lebih = 0;
  const berubah: string[] = [];
  // urut SKU: dua hitungan bersamaan mengunci barang dengan urutan yang sama
  for (const i of urutSku(p.items)) {
    const { inv, stok } = await kunciBarang(tx, i.sku);
    if (stok !== i.stokTercatat) {
      berubah.push(`${inv.namaBarang} (sekarang ${stok} pcs, tadi ${i.stokTercatat})`);
      continue;
    }
    const selisih = i.aktualPcs - stok;
    const nilai = rp(selisih * (Number(inv.hargaBeli) || 0));
    await terapkan(tx, i.sku, selisih);
    await tx.insert(stokFisik).values({
      sesiId: sesi.id, sku: i.sku, namaBarang: inv.namaBarang, stokSistem: stok, stokFisikAktual: i.aktualPcs,
      selisih, nilai: String(nilai), alasan: i.alasan, keterangan: i.keterangan?.slice(0, 500) || null,
    });
    if (nilai < 0) kurang = rp(kurang - nilai);
    else lebih = rp(lebih + nilai);
  }
  // melempar sesudah semua diperiksa: seluruh transaksi batal, pengguna melihat semua yang berubah
  if (berubah.length) throw new BusinessError(`Stok berubah sejak dihitung: ${berubah.join('; ')}. Muat ulang lalu periksa lagi.`, 409);

  await posting(tx, {
    tanggal: new Date(), divisi: 'UMKM', cabang: CABANG, sumber: 'BALANCING', referensi: sesi.id,
    keterangan: `Stock Balancing ${p.items.length} barang`, user: p.user,
    // dua pasang baris agar kurang dan lebih tetap terlihat di buku besar
    baris: [
      { akun: AKUN.SELISIH_PERSEDIAAN, debit: kurang },
      { akun: AKUN.PERSEDIAAN, kredit: kurang },
      { akun: AKUN.PERSEDIAAN, debit: lebih },
      { akun: AKUN.SELISIH_PERSEDIAAN, kredit: lebih },
    ],
  });
  await tx.insert(logs).values({ user: p.user, aksi: 'STOCK_BALANCING', detail: `Hitung ${p.items.length} barang: kurang Rp ${kurang.toLocaleString('id-ID')}, lebih Rp ${lebih.toLocaleString('id-ID')}` });
  return { sesiId: sesi.id, kurang, lebih };
}

export async function batalBalancing(tx: Tx, sesiId: string, user: string) {
  const [sesi] = await tx.select().from(stokFisikSesi).where(eq(stokFisikSesi.id, sesiId)).for('update').limit(1);
  if (!sesi || sesi.divisi !== 'UMKM') throw new BusinessError('Hitungan tidak ditemukan', 404);
  if (sesi.pembalikDari) throw new BusinessError('Catatan pembalik tidak bisa dibatalkan lagi. Hitung ulang saja.');
  const [sudah] = await tx.select({ id: stokFisikSesi.id }).from(stokFisikSesi).where(eq(stokFisikSesi.pembalikDari, sesiId)).limit(1);
  if (sudah) throw new BusinessError('Hitungan ini sudah dibatalkan', 409);

  const items = await tx.select().from(stokFisik).where(eq(stokFisik.sesiId, sesiId));
  const [balik] = await tx.insert(stokFisikSesi).values({ tanggal: new Date(), status: 'closed', closedAt: new Date(), divisi: 'UMKM', pembalikDari: sesiId, createdBy: user.slice(0, 50) }).returning();
  for (const i of urutSku(items)) {
    const { stok } = await kunciBarang(tx, i.sku);
    const hasil = stok - i.selisih;
    if (hasil < 0) throw new BusinessError(`Tidak bisa dibatalkan: stok ${i.namaBarang} sudah terpakai (sisa ${stok} pcs). Hitung ulang saja.`);
    await terapkan(tx, i.sku, -i.selisih);
    await tx.insert(stokFisik).values({
      sesiId: balik.id, sku: i.sku, namaBarang: i.namaBarang, stokSistem: stok, stokFisikAktual: hasil,
      selisih: -i.selisih, nilai: String(rp(-Number(i.nilai))), alasan: i.alasan, keterangan: 'Pembatalan hitungan',
    });
  }
  // sesi tanpa selisih bernilai tidak punya jurnal
  await balikJurnal(tx, { referensi: sesiId, sumber: ['BALANCING'], keterangan: 'Batal Stock Balancing', user });
  await tx.insert(logs).values({ user, aksi: 'BATAL_STOCK_BALANCING', detail: `Batalkan hitungan ${items.length} barang` });
  return { sesiId: balik.id };
}

export async function riwayatBalancing(dari: Date | null, sampai: Date | null, sku: string | null) {
  return (await db.execute(sql`
    SELECT s.id AS sesi_id, s.tanggal, s.created_by, s.pembalik_dari,
           EXISTS (SELECT 1 FROM stok_fisik_sesi p WHERE p.pembalik_dari = s.id) AS dibatalkan,
           f.sku, f.nama_barang, f.stok_sistem, f.stok_fisik_aktual, f.selisih, f.nilai::float8 AS nilai, f.alasan, f.keterangan
    FROM stok_fisik f JOIN stok_fisik_sesi s ON s.id = f.sesi_id
    WHERE s.divisi = 'UMKM'
      ${dari ? sql`AND s.tanggal >= ${dari.toISOString()}::timestamp` : sql``}
      ${sampai ? sql`AND s.tanggal < ${sampai.toISOString()}::timestamp` : sql``}
      ${sku ? sql`AND f.sku = ${sku}` : sql``}
    ORDER BY s.tanggal DESC, s.id, f.nama_barang
    LIMIT 2000
  `)) as unknown as {
    sesi_id: string; tanggal: string; created_by: string | null; pembalik_dari: string | null; dibatalkan: boolean;
    sku: string; nama_barang: string; stok_sistem: number; stok_fisik_aktual: number; selisih: number; nilai: number; alasan: string; keterangan: string | null;
  }[];
}

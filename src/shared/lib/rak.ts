import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { alat, bangunan, inventory, logs, lokasiRak, masterCabang, stokCabang, stokFisik, stokFisikSesi, stokRak } from '@/shared/lib/db/schema';
import { AKUN, posting } from '@/shared/lib/jurnal';
import { alamatArea, buatAlamat, galatPola, type PolaRak } from '@/shared/lib/rak-aturan';
import { BusinessError, decrementStock, incrementStock } from '@/shared/lib/stock';

// ============================================================
// Rak gudang Mode Persewaan. Stok tetap milik stok_cabang; stok_rak hanya membagi stok itu per alamat.
// "Belum ditempatkan" = stok cabang - isi rak, dihitung, tidak pernah disimpan.
// Fungsi tulis wajib di dalam db.transaction. Urutan kunci: stok_cabang, lalu stok_rak (sama dengan stock.ts).
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

const rupiah = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;
const angka = (n: number) => n.toLocaleString('id-ID');

export async function buatBangunan(tx: Tx, p: { kode: string; nama: string; cabang: string; user: string }) {
  const kode = p.kode.trim().toUpperCase();
  const nama = p.nama.trim().slice(0, 100);
  if (!/^[A-Z0-9]{1,10}$/.test(kode)) throw new BusinessError('Kode bangunan hanya huruf dan angka, paling banyak 10');
  if (!nama) throw new BusinessError('Nama bangunan wajib diisi');
  const [cabang] = await tx.select({ nama: masterCabang.namaCabang, divisi: masterCabang.divisi }).from(masterCabang).where(eq(masterCabang.namaCabang, p.cabang)).limit(1);
  if (!cabang || !['ALL', 'SEWA'].includes(cabang.divisi)) throw new BusinessError('Cabang tidak ditemukan');
  const [row] = await tx.insert(bangunan).values({ kode, nama, cabang: cabang.nama }).onConflictDoNothing().returning();
  if (!row) throw new BusinessError(`Kode bangunan ${kode} sudah dipakai`, 409);
  await tx.insert(logs).values({ user: p.user, aksi: 'BUAT_BANGUNAN', detail: `${kode} ${nama} (${cabang.nama})` });
  return row;
}

async function wajibBangunan(tx: Tx, id: number) {
  const [b] = await tx.select().from(bangunan).where(eq(bangunan.id, id)).limit(1);
  if (!b) throw new BusinessError('Bangunan tidak ditemukan', 404);
  return b;
}

/** Buat alamat sekaligus. Alamat yang sudah ada tidak dibuat ulang; batas beban yang diisi diperbarui. */
export async function buatRak(tx: Tx, p: Omit<PolaRak, 'bangunan'> & { bangunanId: number; bebanMaksKg: number | null; user: string }) {
  const b = await wajibBangunan(tx, p.bangunanId);
  const pola = { ...p, bangunan: b.kode };
  const galat = galatPola(pola);
  if (galat) throw new BusinessError(galat);
  if (p.bebanMaksKg !== null && (!Number.isInteger(p.bebanMaksKg) || p.bebanMaksKg < 1 || p.bebanMaksKg > 1_000_000)) throw new BusinessError('Batas beban harus angka bulat dalam kg');
  const alamat = buatAlamat(pola).map((a) => ({ ...a, bangunanId: b.id, lorong: p.lorong, bebanMaksKg: p.bebanMaksKg }));
  const baru = await tx.insert(lokasiRak).values(alamat).onConflictDoNothing().returning({ kode: lokasiRak.kode });
  if (p.bebanMaksKg !== null) await tx.update(lokasiRak).set({ bebanMaksKg: p.bebanMaksKg }).where(inArray(lokasiRak.kode, alamat.map((a) => a.kode)));
  await tx.insert(logs).values({ user: p.user, aksi: 'BUAT_RAK', detail: `${baru.length} alamat baru di ${b.kode}-${p.lorong}` });
  return { dibuat: baru.length, sudahAda: alamat.length - baru.length };
}

/** Area lantai, mis. lapangan alat berat. */
export async function buatArea(tx: Tx, p: { bangunanId: number; area: string; jumlah: number; user: string }) {
  const b = await wajibBangunan(tx, p.bangunanId);
  if (!/^[A-Z0-9]{1,5}$/.test(p.area)) throw new BusinessError('Nama area hanya huruf dan angka, paling banyak 5');
  if (!Number.isInteger(p.jumlah) || p.jumlah < 1 || p.jumlah > 99) throw new BusinessError('Jumlah tempat harus 1 sampai 99');
  const baru = await tx.insert(lokasiRak)
    .values(Array.from({ length: p.jumlah }, (_, i) => ({ kode: alamatArea(b.kode, p.area, i + 1), bangunanId: b.id, lorong: p.area, rak: String(i + 1).padStart(2, '0') })))
    .onConflictDoNothing().returning({ kode: lokasiRak.kode });
  await tx.insert(logs).values({ user: p.user, aksi: 'BUAT_RAK', detail: `${baru.length} tempat baru di ${b.kode}-${p.area}` });
  return { dibuat: baru.length, sudahAda: p.jumlah - baru.length };
}

/** Hapus satu lorong yang salah buat. Ditolak bila masih ada barang atau alat di sana. */
export async function hapusLorong(tx: Tx, p: { bangunanId: number; lorong: string; user: string }) {
  const b = await wajibBangunan(tx, p.bangunanId);
  const kode = (await tx.select({ kode: lokasiRak.kode }).from(lokasiRak).where(and(eq(lokasiRak.bangunanId, b.id), eq(lokasiRak.lorong, p.lorong))).for('update')).map((r) => r.kode);
  if (!kode.length) throw new BusinessError('Lorong tidak ditemukan', 404);
  const [isi] = await tx.select({ kode: stokRak.lokasiKode }).from(stokRak).where(inArray(stokRak.lokasiKode, kode)).limit(1);
  const [unit] = await tx.select({ kode: alat.kode }).from(alat).where(inArray(alat.lokasiKode, kode)).limit(1);
  if (isi || unit) throw new BusinessError(`Lorong ${p.lorong} masih terisi (${isi?.kode ?? unit.kode}). Pindahkan isinya dulu.`);
  await tx.delete(lokasiRak).where(inArray(lokasiRak.kode, kode));
  await tx.insert(logs).values({ user: p.user, aksi: 'HAPUS_RAK', detail: `${kode.length} alamat di ${b.kode}-${p.lorong}` });
  return { dihapus: kode.length };
}

async function wajibLokasi(tx: Tx, kode: string) {
  const [l] = await tx
    .select({ kode: lokasiRak.kode, bangunanId: lokasiRak.bangunanId, lorong: lokasiRak.lorong, rak: lokasiRak.rak, tingkat: lokasiRak.tingkat, bebanMaksKg: lokasiRak.bebanMaksKg, cabang: bangunan.cabang })
    .from(lokasiRak).innerJoin(bangunan, eq(bangunan.id, lokasiRak.bangunanId)).where(eq(lokasiRak.kode, kode)).limit(1);
  if (!l) throw new BusinessError(`Alamat ${kode} tidak ditemukan`, 404);
  return l;
}
type Lokasi = Awaited<ReturnType<typeof wajibLokasi>>;

async function kunciBarang(tx: Tx, sku: string, cabang: string) {
  const [sc] = await tx.select({ stok: stokCabang.stok }).from(stokCabang).where(and(eq(stokCabang.sku, sku), eq(stokCabang.cabang, cabang))).for('update').limit(1);
  const [inv] = await tx.select().from(inventory).where(eq(inventory.sku, sku)).limit(1);
  if (!inv || inv.divisi !== 'SEWA') throw new BusinessError(`Barang ${sku} tidak ditemukan`, 404);
  return { inv, stok: sc?.stok ?? 0 };
}

async function isiRak(tx: Executor, sku: string, cabang: string) {
  const [r] = await tx.select({ n: sql<number>`COALESCE(SUM(${stokRak.qty}), 0)::int` }).from(stokRak)
    .innerJoin(lokasiRak, eq(lokasiRak.kode, stokRak.lokasiKode)).innerJoin(bangunan, eq(bangunan.id, lokasiRak.bangunanId))
    .where(and(eq(stokRak.sku, sku), eq(bangunan.cabang, cabang)));
  return Number(r.n);
}

async function tambahIsi(tx: Tx, sku: string, kode: string, qty: number, masukPada?: Date) {
  await tx.insert(stokRak).values({ sku, lokasiKode: kode, qty, ...(masukPada ? { masukPada } : {}) })
    .onConflictDoUpdate({ target: [stokRak.sku, stokRak.lokasiKode], set: { qty: sql`${stokRak.qty} + excluded.qty`, masukPada: sql`LEAST(${stokRak.masukPada}, excluded.masuk_pada)` } });
}

/** Beban satu tingkat dibanding batasnya. Hanya memperingatkan: barang di lapangan sudah terlanjur diletakkan. */
async function peringatanBeban(tx: Tx, l: Lokasi): Promise<string | null> {
  if (!l.bebanMaksKg) return null;
  const [r] = await tx.select({ gram: sql<number>`COALESCE(SUM(${stokRak.qty}::bigint * ${inventory.beratGram}), 0)::float8` }).from(stokRak)
    .innerJoin(lokasiRak, eq(lokasiRak.kode, stokRak.lokasiKode)).innerJoin(inventory, eq(inventory.sku, stokRak.sku))
    .where(and(eq(lokasiRak.bangunanId, l.bangunanId), eq(lokasiRak.lorong, l.lorong), eq(lokasiRak.rak, l.rak), eq(lokasiRak.tingkat, l.tingkat)));
  const kg = Math.round(Number(r.gram) / 1000);
  return kg > l.bebanMaksKg ? `Beban tingkat ini ${angka(kg)} kg dari batas ${angka(l.bebanMaksKg)} kg` : null;
}

/** Tumpukan satu barang di satu alamat dibanding batasnya (mis. semen paling banyak 10 sak). */
async function peringatanTaruh(tx: Tx, l: Lokasi, inv: typeof inventory.$inferSelect): Promise<string | null> {
  const [isi] = await tx.select({ qty: stokRak.qty }).from(stokRak).where(and(eq(stokRak.sku, inv.sku), eq(stokRak.lokasiKode, l.kode))).limit(1);
  const tumpukan = inv.tumpukanMaks && isi && isi.qty > inv.tumpukanMaks ? `${inv.namaBarang} di ${l.kode} ${angka(isi.qty)} dari batas ${angka(inv.tumpukanMaks)} ${inv.satuanDasar || 'pcs'}` : null;
  return [await peringatanBeban(tx, l), tumpukan].filter(Boolean).join('. ') || null;
}

function wajibQty(qty: number) {
  if (!Number.isInteger(qty) || qty < 1 || qty > 1e9) throw new BusinessError('Jumlah harus angka bulat lebih dari 0');
}

export async function tempatkan(tx: Tx, p: { sku: string; kode: string; qty: number; user: string }): Promise<{ peringatanBeban: string | null }> {
  wajibQty(p.qty);
  const l = await wajibLokasi(tx, p.kode);
  const { inv, stok } = await kunciBarang(tx, p.sku, l.cabang);
  const belum = stok - (await isiRak(tx, p.sku, l.cabang));
  if (p.qty > belum) throw new BusinessError(`${inv.namaBarang} yang belum ditempatkan hanya ${angka(Math.max(0, belum))}`);
  await tambahIsi(tx, p.sku, l.kode, p.qty);
  await tx.insert(logs).values({ user: p.user, aksi: 'TEMPATKAN_RAK', detail: `${inv.namaBarang} ${angka(p.qty)} ke ${l.kode}` });
  return { peringatanBeban: await peringatanTaruh(tx, l, inv) };
}

export async function pindahRak(tx: Tx, p: { sku: string; dari: string; ke: string; qty: number; user: string }): Promise<{ peringatanBeban: string | null }> {
  wajibQty(p.qty);
  if (p.dari === p.ke) throw new BusinessError('Rak asal dan tujuan harus berbeda');
  const dari = await wajibLokasi(tx, p.dari);
  const ke = await wajibLokasi(tx, p.ke);
  if (dari.cabang !== ke.cabang) throw new BusinessError('Beda cabang: pakai Mutasi Barang');
  const { inv } = await kunciBarang(tx, p.sku, dari.cabang);
  const syarat = and(eq(stokRak.sku, p.sku), eq(stokRak.lokasiKode, p.dari));
  const [isi] = await tx.select().from(stokRak).where(syarat).limit(1);
  if (!isi || isi.qty < p.qty) throw new BusinessError(`${inv.namaBarang} di ${p.dari} hanya ${angka(isi?.qty ?? 0)}`);
  if (isi.qty === p.qty) await tx.delete(stokRak).where(syarat);
  else await tx.update(stokRak).set({ qty: isi.qty - p.qty }).where(syarat);
  await tambahIsi(tx, p.sku, p.ke, p.qty, isi.masukPada);
  await tx.insert(logs).values({ user: p.user, aksi: 'PINDAH_RAK', detail: `${inv.namaBarang} ${angka(p.qty)} dari ${p.dari} ke ${p.ke}` });
  return { peringatanBeban: await peringatanTaruh(tx, ke, inv) };
}

export async function belumDitempatkan(ex: Executor, cabang: string) {
  return (await ex.execute(sql`
    SELECT i.sku, i.nama_barang AS "namaBarang", (sc.stok - COALESCE(r.qty, 0))::int AS qty
    FROM stok_cabang sc JOIN inventory i ON i.sku = sc.sku
    LEFT JOIN (
      SELECT s.sku, SUM(s.qty) AS qty FROM stok_rak s JOIN lokasi_rak l ON l.kode = s.lokasi_kode JOIN bangunan b ON b.id = l.bangunan_id
      WHERE b.cabang = ${cabang} GROUP BY s.sku
    ) r ON r.sku = sc.sku
    WHERE i.divisi = 'SEWA' AND sc.cabang = ${cabang} AND sc.stok > COALESCE(r.qty, 0)
    ORDER BY i.nama_barang
  `)) as unknown as { sku: string; namaBarang: string; qty: number }[];
}

export async function opnameRak(tx: Tx, p: { kode: string; items: { sku: string; tercatat: number; aktual: number }[]; user: string }): Promise<{ kurang: number; lebih: number }> {
  if (p.items.length > 200) throw new BusinessError('Maksimal 200 barang per hitungan');
  if (new Set(p.items.map((i) => i.sku)).size !== p.items.length) throw new BusinessError('Satu barang hanya boleh sekali per hitungan');
  for (const i of p.items) if (!Number.isInteger(i.aktual) || i.aktual < 0 || i.aktual > 1e9) throw new BusinessError(`Jumlah hasil hitung ${i.sku} tidak valid`);
  const l = await wajibLokasi(tx, p.kode);
  const kini = new Date();
  const [sesi] = await tx.insert(stokFisikSesi).values({ tanggal: kini, status: 'closed', closedAt: kini, divisi: 'SEWA', lokasiKode: l.kode, createdBy: p.user.slice(0, 50) }).returning();

  let kurang = 0;
  let lebih = 0;
  const berubah: string[] = [];
  // urut SKU: dua hitungan bersamaan mengunci barang dengan urutan yang sama
  for (const i of [...p.items].sort((a, b) => a.sku.localeCompare(b.sku))) {
    const { inv } = await kunciBarang(tx, i.sku, l.cabang);
    const syarat = and(eq(stokRak.sku, i.sku), eq(stokRak.lokasiKode, l.kode));
    const [isi] = await tx.select().from(stokRak).where(syarat).limit(1);
    const tercatat = isi?.qty ?? 0;
    if (tercatat !== i.tercatat) {
      berubah.push(`${inv.namaBarang} (sekarang ${angka(tercatat)}, tadi ${angka(i.tercatat)})`);
      continue;
    }
    const selisih = i.aktual - tercatat;
    if (selisih < 0) {
      // Isi rak dikurangi dulu: selisihnya menjadi "belum ditempatkan", dan itulah yang diambil decrementStock
      if (i.aktual === 0) await tx.delete(stokRak).where(syarat);
      else await tx.update(stokRak).set({ qty: i.aktual }).where(syarat);
      await decrementStock(tx, i.sku, -selisih, l.cabang);
    } else if (selisih > 0) {
      await incrementStock(tx, i.sku, selisih, l.cabang);
      await tambahIsi(tx, i.sku, l.kode, selisih);
    }
    const nilai = Math.round(selisih * (Number(inv.hargaBeli) || 0) * 100) / 100;
    await tx.insert(stokFisik).values({ sesiId: sesi.id, sku: i.sku, namaBarang: inv.namaBarang, stokSistem: tercatat, stokFisikAktual: i.aktual, selisih, nilai: String(nilai) });
    if (nilai < 0) kurang -= nilai;
    else lebih += nilai;
  }
  // melempar sesudah semua diperiksa: transaksi batal, pengguna melihat semua yang berubah
  if (berubah.length) throw new BusinessError(`Isi rak berubah sejak dihitung: ${berubah.join('; ')}. Muat ulang lalu hitung lagi.`, 409);

  await tx.update(lokasiRak).set({ terakhirOpname: kini }).where(eq(lokasiRak.kode, l.kode));
  await posting(tx, {
    tanggal: kini, divisi: 'SEWA', cabang: l.cabang, sumber: 'OPNAME_RAK', referensi: sesi.id, keterangan: `Opname rak ${l.kode}`, user: p.user,
    baris: [
      { akun: AKUN.SELISIH_PERSEDIAAN, debit: kurang }, { akun: AKUN.PERSEDIAAN, kredit: kurang },
      { akun: AKUN.PERSEDIAAN, debit: lebih }, { akun: AKUN.SELISIH_PERSEDIAAN, kredit: lebih },
    ],
  });
  await tx.insert(logs).values({ user: p.user, aksi: 'OPNAME_RAK', detail: `${l.kode}: ${p.items.length} barang, kurang ${rupiah(kurang)}, lebih ${rupiah(lebih)}` });
  return { kurang, lebih };
}

/** Rak berisi yang paling lama belum dihitung, lalu yang nilainya tertinggi. */
export async function antreanOpname(ex: Executor, cabang: string, batas: number) {
  return (await ex.execute(sql`
    SELECT l.kode, l.terakhir_opname::text AS terakhir, SUM(s.qty * COALESCE(i.harga_beli, 0))::float8 AS nilai, COUNT(*)::int AS barang
    FROM lokasi_rak l JOIN bangunan b ON b.id = l.bangunan_id JOIN stok_rak s ON s.lokasi_kode = l.kode JOIN inventory i ON i.sku = s.sku
    WHERE b.cabang = ${cabang}
    GROUP BY l.kode, l.terakhir_opname
    ORDER BY date_trunc('day', l.terakhir_opname) ASC NULLS FIRST, nilai DESC, l.kode
    LIMIT ${batas}
  `)) as unknown as { kode: string; terakhir: string | null; nilai: number; barang: number }[];
}

/** Denah satu bangunan: tiap alamat dengan isi dan beban tingkatnya. */
export async function denah(ex: Executor, bangunanId: number) {
  return (await ex.execute(sql`
    WITH isi AS (
      SELECT l.kode, l.lorong, l.rak, l.tingkat, l.posisi, l.beban_maks_kg, COUNT(s.sku)::int AS barang,
             COALESCE(SUM(s.qty::bigint * COALESCE(i.berat_gram, 0)), 0) AS gram
      FROM lokasi_rak l LEFT JOIN stok_rak s ON s.lokasi_kode = l.kode LEFT JOIN inventory i ON i.sku = s.sku
      WHERE l.bangunan_id = ${bangunanId} GROUP BY l.kode
    )
    SELECT isi.kode, isi.lorong, isi.rak, isi.tingkat, isi.posisi, isi.beban_maks_kg AS "bebanMaksKg", isi.barang,
           (SELECT COUNT(*)::int FROM alat a WHERE a.lokasi_kode = isi.kode AND a.jumlah > 0) AS alat,
           ROUND(SUM(isi.gram) OVER (PARTITION BY isi.lorong, isi.rak, isi.tingkat) / 1000)::int AS "bebanKg"
    FROM isi ORDER BY isi.lorong, isi.rak, isi.tingkat DESC, isi.posisi
  `)) as unknown as { kode: string; lorong: string; rak: string; tingkat: number; posisi: string; bebanMaksKg: number | null; barang: number; alat: number; bebanKg: number }[];
}

/** Isi satu alamat, atau null bila alamat tidak ada. */
export async function rincianRak(ex: Executor, kode: string) {
  const [l] = await ex.select({ kode: lokasiRak.kode, bangunan: bangunan.nama, cabang: bangunan.cabang, bebanMaksKg: lokasiRak.bebanMaksKg, terakhirOpname: lokasiRak.terakhirOpname })
    .from(lokasiRak).innerJoin(bangunan, eq(bangunan.id, lokasiRak.bangunanId)).where(eq(lokasiRak.kode, kode)).limit(1);
  if (!l) return null;
  const barang = await ex.select({ sku: stokRak.sku, namaBarang: inventory.namaBarang, qty: stokRak.qty, masukPada: stokRak.masukPada })
    .from(stokRak).innerJoin(inventory, eq(inventory.sku, stokRak.sku)).where(eq(stokRak.lokasiKode, kode)).orderBy(inventory.namaBarang);
  const unit = await ex.select({ kode: alat.kode, merek: alat.merek, tipe: alat.tipe, jumlah: alat.jumlah }).from(alat)
    .where(and(eq(alat.lokasiKode, kode), sql`${alat.jumlah} > 0`)).orderBy(alat.kode);
  return { ...l, barang, alat: unit };
}
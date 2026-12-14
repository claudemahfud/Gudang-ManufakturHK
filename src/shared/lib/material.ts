import { and, asc, desc, eq, getTableColumns, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { barangKeluar, diskonRequest, fakturPenjualan, hargaKhusus, hargaTingkat, inventory, kontak, logs, pesananJual, pesananJualBaris, proyek, satuanBarang } from '@/shared/lib/db/schema';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import type { MetodeBeli } from '@/shared/lib/barang-masuk';
import { hitungFaktur, PELANGGAN_UMUM, type MetodeBayar, type MetodeUang } from '@/shared/lib/faktur-hitung';
import { buatFakturPenjualan } from '@/shared/lib/faktur-penjualan';
import { hargaBerlaku, hargaDasar, tulisJumlah, tulisSisa } from '@/shared/lib/material-hitung';
import { rupiah, terimaMaterial, ukur, wajibBarang, type BarangMaterial, type PelakuMaterial, type TerimaInput } from '@/shared/lib/material-beli';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { getPengaturan } from '@/shared/lib/pengaturan';
import { BusinessError } from '@/shared/lib/stock';

// ============================================================
// Penjualan material Mode Persewaan: satuan, harga, kredit pelanggan, pesanan bertahap, kirim langsung.
// Faktur, stok, kas, dan jurnal tetap lewat faktur-penjualan.ts. Fungsi tulis wajib di dalam db.transaction.
// Urutan kunci: pesanan, lalu kontak, lalu stok.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;
const rp = (n: number) => Math.round(n * 100) / 100;

// ---------- Aturan barang ----------

export async function aturanBarang(ex: Executor, sku: string) {
  const b = await wajibBarang(ex, sku);
  const tingkat = await ex.select({ nama: hargaTingkat.nama, minQty: hargaTingkat.minQty, harga: hargaTingkat.harga }).from(hargaTingkat).where(eq(hargaTingkat.sku, sku)).orderBy(asc(hargaTingkat.minQty));
  const khusus = await ex
    .select({ id: hargaKhusus.id, kontakId: hargaKhusus.kontakId, proyekId: hargaKhusus.proyekId, harga: hargaKhusus.harga, mulai: hargaKhusus.mulai, sampai: hargaKhusus.sampai, pelanggan: kontak.nama, proyek: proyek.nama })
    .from(hargaKhusus).innerJoin(kontak, eq(kontak.id, hargaKhusus.kontakId)).leftJoin(proyek, eq(proyek.id, hargaKhusus.proyekId))
    .where(eq(hargaKhusus.sku, sku)).orderBy(asc(kontak.nama), desc(hargaKhusus.mulai));
  return { ...b, tingkat, khusus };
}

export interface AturanInput {
  satuanDasar: string;
  satuanUtama: string;
  satuan: { nama: string; isi: number | null }[];
  ecer: { harga: number; satuan: string };
  tingkat: { nama: string; minQty: number; satuan: string; harga: number }[];
  umurMaksHari: number | null;
  tumpukanMaks: number | null;
  /** undefined = tidak diubah (hanya Direktur Utama yang mengirimnya). */
  wajibSertifikat?: boolean;
}

/** Simpan satuan dan harga satu barang sekaligus. Harga diketik per satuan, disimpan per satuan dasar. */
export async function simpanAturan(tx: Tx, sku: string, p: AturanInput, pelaku: PelakuMaterial) {
  await tx.select({ sku: inventory.sku }).from(inventory).where(eq(inventory.sku, sku)).for('update');
  const lama = await aturanBarang(tx, sku);
  const bersih = (s: string) => s.trim().slice(0, 20);
  const dasar = bersih(p.satuanDasar);
  if (!dasar) throw new BusinessError('Satuan dasar wajib diisi');
  if (dasar !== (lama.satuanDasar || 'pcs')) {
    // Angka stok dan pesanan tersimpan dalam satuan dasar: mengganti labelnya mengubah arti angka itu
    const [pakai] = (await tx.execute(sql`
      SELECT 1 FROM inventory WHERE sku = ${sku} AND stok <> 0
      UNION ALL SELECT 1 FROM barang_masuk WHERE sku = ${sku} UNION ALL SELECT 1 FROM barang_keluar WHERE sku = ${sku}
      UNION ALL SELECT 1 FROM pesanan_jual_baris WHERE sku = ${sku} UNION ALL SELECT 1 FROM po_loading_items WHERE sku = ${sku} LIMIT 1`)) as unknown as unknown[];
    if (pakai && lama.satuanDasar) throw new BusinessError('Satuan dasar tidak bisa diganti karena barang ini sudah dipakai di transaksi');
  }
  if (p.satuan.length > 10 || p.tingkat.length > 10) throw new BusinessError('Paling banyak 10 satuan dan 10 tingkat harga');
  const satuan = p.satuan.map((s) => ({ nama: bersih(s.nama), isi: s.isi }));
  if (satuan.some((s) => !s.nama || s.nama === dasar) || new Set(satuan.map((s) => s.nama.toLowerCase())).size !== satuan.length) throw new BusinessError('Nama satuan kosong atau ganda');
  if (satuan.some((s) => s.isi !== null && !(s.isi > 0 && s.isi <= 1e6 && Math.abs(s.isi * 1e4 - Math.round(s.isi * 1e4)) < 1e-6))) throw new BusinessError('Isi satuan harus lebih dari 0, paling banyak 4 angka di belakang koma');
  const isi = (nama: string) => {
    const s = nama === dasar ? 1 : satuan.find((x) => x.nama === nama)?.isi;
    if (!s) throw new BusinessError(`Harga tidak bisa memakai satuan ${nama || '(kosong)'}. Pilih satuan yang isinya tetap.`);
    return s;
  };
  const perDasar = (harga: number, nama: string) => {
    const h = hargaDasar(harga, isi(nama));
    if (h === null || !(harga > 0) || harga > 1e12) throw new BusinessError(`Harga ${harga > 0 ? rupiah(harga) : 'kosong'} per ${nama} tidak bisa dipakai: hasil baginya per ${dasar} harus lebih dari 0 dan paling banyak 2 angka di belakang koma`);
    return h;
  };
  const ecer = perDasar(p.ecer.harga, p.ecer.satuan);
  const tingkat = p.tingkat.map((t) => {
    const minQty = Math.round(t.minQty * isi(t.satuan));
    if (!t.nama.trim() || !Number.isInteger(minQty) || minQty < 2 || minQty > 2e9) throw new BusinessError('Nama dan jumlah minimum tingkat harga wajib diisi');
    return { sku, nama: t.nama.trim().slice(0, 30), minQty, harga: perDasar(t.harga, t.satuan) };
  }).sort((a, b) => a.minQty - b.minQty);
  if (new Set(tingkat.map((t) => t.minQty)).size !== tingkat.length) throw new BusinessError('Dua tingkat harga memakai jumlah minimum yang sama');
  tingkat.forEach((t, i) => { if (t.harga > (i ? tingkat[i - 1].harga : ecer)) throw new BusinessError(`Harga tingkat ${t.nama} lebih mahal dari tingkat di bawahnya`); });
  const bulat = (n: number | null, nama: string, maks: number) => { if (n !== null && (!Number.isInteger(n) || n < 1 || n > maks)) throw new BusinessError(`${nama} harus angka bulat lebih dari 0`); };
  bulat(p.umurMaksHari, 'Batas umur', 3650);
  bulat(p.tumpukanMaks, 'Batas tumpukan', 2e9);

  await tx.update(inventory).set({
    satuanDasar: dasar, satuanUtama: p.satuanUtama === dasar || satuan.some((s) => s.nama === p.satuanUtama) ? p.satuanUtama : dasar, hargaJual: String(ecer),
    umurMaksHari: p.umurMaksHari, tumpukanMaks: p.tumpukanMaks, pakaiKarton: false, settingPcs: 1, updatedAt: new Date(),
    ...(p.wajibSertifikat === undefined ? {} : { wajibSertifikat: p.wajibSertifikat }),
  }).where(eq(inventory.sku, sku));
  await tx.delete(satuanBarang).where(eq(satuanBarang.sku, sku));
  if (satuan.length) await tx.insert(satuanBarang).values(satuan.map((s) => ({ sku, ...s })));
  await tx.delete(hargaTingkat).where(eq(hargaTingkat.sku, sku));
  if (tingkat.length) await tx.insert(hargaTingkat).values(tingkat);
  const tulis = (e: number, t: { nama: string; minQty: number; harga: number }[]) => [`Ecer ${e}`, ...t.map((x) => `${x.nama} mulai ${x.minQty} = ${x.harga}`)].join(', ');
  const sertifikat = p.wajibSertifikat !== undefined && p.wajibSertifikat !== lama.wajibSertifikat ? `. Wajib sertifikat: ${p.wajibSertifikat ? 'ya' : 'tidak'}` : '';
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'ATUR_HARGA_MATERIAL', detail: `${lama.namaBarang} per ${dasar}: ${tulis(Number(lama.hargaJual) || 0, lama.tingkat)} menjadi ${tulis(ecer, tingkat)}${sertifikat}` });
}

export async function tambahHargaKhusus(tx: Tx, p: { sku: string; kontakId: string; proyekId: string | null; harga: number; satuan: string; mulai: string; sampai: string | null }, pelaku: PelakuMaterial) {
  const b = await wajibBarang(tx, p.sku);
  const k = await wajibPelanggan(tx, p.kontakId);
  const pr = p.proyekId ? await wajibProyek(tx, p.proyekId, p.kontakId) : null;
  const u = ukur(b, { qty: 1e4, satuan: p.satuan });
  const harga = hargaDasar(p.harga, u.isi);
  if (harga === null || !(harga > 0)) throw new BusinessError(`Harga per ${p.satuan} tidak habis dibagi menjadi 2 angka di belakang koma per ${b.satuanDasar || 'pcs'}`);
  if (p.sampai && p.sampai < p.mulai) throw new BusinessError('Tanggal selesai lebih awal dari tanggal mulai');
  await tx.insert(hargaKhusus).values({ sku: p.sku, kontakId: p.kontakId, proyekId: p.proyekId, harga, mulai: p.mulai, sampai: p.sampai, createdBy: pelaku.nama.slice(0, 50) });
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'HARGA_KHUSUS', detail: `${b.namaBarang} untuk ${k.nama}${pr ? `, ${pr.nama}` : ''}: ${rupiah(p.harga)} per ${p.satuan}` });
}

export async function hapusHargaKhusus(tx: Tx, id: string, pelaku: PelakuMaterial) {
  const [h] = await tx.delete(hargaKhusus).where(eq(hargaKhusus.id, id)).returning();
  if (!h) throw new BusinessError('Harga khusus tidak ditemukan', 404);
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'HAPUS_HARGA_KHUSUS', detail: `${h.sku} harga ${h.harga} sejak ${h.mulai}` });
}

/** Semua barang yang bisa dijual beserta harga, untuk formulir. Harga khusus hanya milik pelanggan yang dipilih. */
export async function katalog(ex: Executor, p: { cabang: string; kontakId: string | null }) {
  const barang = (await ex.execute(sql`
    SELECT i.sku, i.nama_barang AS "namaBarang", i.satuan_dasar AS "satuanDasar", i.satuan_utama AS "satuanUtama", i.harga_jual::float8 AS ecer,
           i.harga_beli::float8 AS modal, i.wajib_sertifikat AS "wajibSertifikat", COALESCE(sc.stok, 0)::int AS stok
    FROM inventory i LEFT JOIN stok_cabang sc ON sc.sku = i.sku AND sc.cabang = ${p.cabang}
    WHERE i.divisi = 'SEWA' ORDER BY i.nama_barang`)) as unknown as { sku: string; namaBarang: string; satuanDasar: string | null; satuanUtama: string | null; ecer: number; modal: number; wajibSertifikat: boolean; stok: number }[];
  const satuan = await ex.select().from(satuanBarang).orderBy(asc(satuanBarang.nama));
  const tingkat = await ex.select().from(hargaTingkat).orderBy(asc(hargaTingkat.minQty));
  const khusus = p.kontakId ? await ex.select().from(hargaKhusus).where(eq(hargaKhusus.kontakId, p.kontakId)) : [];
  return barang.map((b) => ({
    ...b,
    satuan: satuan.filter((s) => s.sku === b.sku).map(({ nama, isi }) => ({ nama, isi })),
    tingkat: tingkat.filter((t) => t.sku === b.sku).map(({ nama, minQty, harga }) => ({ nama, minQty, harga })),
    khusus: khusus.filter((k) => k.sku === b.sku).map(({ kontakId, proyekId, harga, mulai, sampai }) => ({ kontakId, proyekId, harga, mulai, sampai })),
  }));
}

// ---------- Pelanggan dan kredit ----------

export async function wajibPelanggan(ex: Executor, id: string) {
  const [k] = await ex.select().from(kontak).where(and(eq(kontak.id, id), eq(kontak.divisi, 'SEWA'), inArray(kontak.tipe, ['pelanggan', 'keduanya']))).limit(1);
  if (!k) throw new BusinessError('Pelanggan tidak ditemukan', 404);
  return k;
}
export async function wajibProyek(ex: Executor, id: string, kontakId: string | null) {
  const [p] = await ex.select().from(proyek).where(eq(proyek.id, id)).limit(1);
  if (!p || p.kontakId !== kontakId) throw new BusinessError('Proyek tidak ditemukan untuk pelanggan ini', 404);
  return p;
}

export async function ringkasanKredit(ex: Executor, kontakId: string) {
  const k = await wajibPelanggan(ex, kontakId);
  // Faktur tanpa tautan kontak (dibuat sebelum tahap ini) dicocokkan lewat nama
  const [r] = (await ex.execute(sql`
    WITH f AS (
      SELECT no_faktur, sisa_piutang, jatuh_tempo FROM faktur_penjualan
      WHERE divisi = 'SEWA' AND (pelanggan_id = ${kontakId} OR (pelanggan_id IS NULL AND lower(trim(pelanggan)) = lower(trim(${k.nama}))))
    )
    SELECT COALESCE(SUM(sisa_piutang), 0)::float8 AS piutang,
           COALESCE(SUM(sisa_piutang) FILTER (WHERE jatuh_tempo < now()), 0)::float8 AS lewat,
           COUNT(*) FILTER (WHERE (sisa_piutang > 0 AND jatuh_tempo < now()) OR EXISTS (
             SELECT 1 FROM piutang_mutasi m WHERE m.no_faktur = f.no_faktur AND m.jenis = 'bayar' AND m.tanggal > f.jatuh_tempo + interval '1 day'
               AND NOT EXISTS (SELECT 1 FROM piutang_mutasi b WHERE b.pembalik_dari = m.id)))::int AS telat
    FROM f`)) as unknown as { piutang: number; lewat: number; telat: number }[];
  return { nama: k.nama, batas: k.batasPiutang, status: k.statusKredit, catatan: k.catatanKredit, bebasPph23: k.bebasPph23, ...r };
}

export async function ubahKredit(tx: Tx, kontakId: string, p: { batas: number | null; status: string; catatan: string | null; /** Kosong = tidak diubah. */ bebasPph23?: boolean }, pelaku: PelakuMaterial) {
  const [k] = await tx.select().from(kontak).where(and(eq(kontak.id, kontakId), eq(kontak.divisi, 'SEWA'))).for('update').limit(1);
  if (!k) throw new BusinessError('Pelanggan tidak ditemukan', 404);
  if (!['normal', 'tahan', 'hitam'].includes(p.status)) throw new BusinessError('Status kredit tidak valid');
  if (p.batas !== null && (!(p.batas >= 0) || p.batas > 1e12)) throw new BusinessError('Batas piutang tidak valid');
  if (p.status !== 'normal' && !p.catatan) throw new BusinessError('Isi alasannya');
  await tx.update(kontak).set({ batasPiutang: p.batas, statusKredit: p.status, catatanKredit: p.catatan, bebasPph23: p.bebasPph23 ?? k.bebasPph23, updatedAt: new Date() }).where(eq(kontak.id, kontakId));
  const tulis = (batas: number | null, status: string) => `${batas === null ? 'tanpa batas' : rupiah(batas)}, ${status}`;
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'UBAH_KREDIT', detail: `${k.nama}: ${tulis(k.batasPiutang, k.statusKredit)} menjadi ${tulis(p.batas, p.status)}${p.catatan ? `. ${p.catatan}` : ''}${p.bebasPph23 !== undefined && p.bebasPph23 !== k.bebasPph23 ? `. ${p.bebasPph23 ? 'Bebas PPh 23' : 'Dipotong PPh 23'}` : ''}` });
}

/**
 * Tolak penjualan yang melanggar batas kredit. Kontak dikunci lebih dulu: dua tagihan bersamaan tidak bisa
 * sama-sama lolos dari batas yang sama. Pimpinan boleh melanjutkan dengan alasan, dan tercatat di log.
 */
export async function cekKredit(tx: Tx, kontakId: string, piutangBaru: number, izin: string | null, pelaku: PelakuMaterial, dokumen: string) {
  await tx.select({ id: kontak.id }).from(kontak).where(eq(kontak.id, kontakId)).for('update');
  const k = await ringkasanKredit(tx, kontakId);
  let masalah = '';
  if (k.status === 'hitam') masalah = `${k.nama} ada di daftar hitam`;
  else if (piutangBaru > 0 && k.status === 'tahan') masalah = `${k.nama} sedang ditahan, tidak boleh tempo`;
  else if (piutangBaru > 0 && k.batas !== null && k.piutang + piutangBaru > k.batas + 0.009) masalah = `Batas piutang ${k.nama} ${rupiah(k.batas)}. Piutang sekarang ${rupiah(k.piutang)}, tagihan baru ${rupiah(piutangBaru)}`;
  if (!masalah) return;
  if (!pelaku.pimpinan || !izin) throw new BusinessError(`${masalah}. ${pelaku.pimpinan ? 'Isi alasan izin untuk melanjutkan.' : 'Perlu izin Direktur atau Manager.'}`, 409);
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'IZIN_KREDIT', detail: `${dokumen}: ${masalah}. Alasan: ${izin}` });
}

// ---------- Harga nego (Pengajuan Diskon) ----------

export async function ajukanHarga(tx: Tx, p: { kontakId: string; sku: string; qty: number; satuan: string; isi?: number | null; harga: number; alasan: string }, pelaku: PelakuMaterial) {
  const k = await wajibPelanggan(tx, p.kontakId);
  const b = await aturanBarang(tx, p.sku);
  const u = ukur(b, p);
  if (!(p.harga > 0)) throw new BusinessError('Harga yang diminta wajib diisi');
  if (!p.alasan) throw new BusinessError('Alasan wajib diisi');
  const normal = hargaBerlaku({ ecer: Number(b.hargaJual) || 0, tingkat: b.tingkat, khusus: b.khusus, qty: u.qtyDasar, kontakId: p.kontakId, proyekId: null, hari: tanggalWib(new Date()) });
  const harga = p.harga / u.isi;
  if (harga >= normal.harga - 1e-6) throw new BusinessError(`Harga itu tidak di bawah harga yang berlaku (${rupiah(normal.harga * u.isi)} per ${u.satuan}). Tidak perlu pengajuan.`);
  const [row] = await tx.insert(diskonRequest).values({
    tanggal: new Date(), salesman: pelaku.nama.slice(0, 100), pelanggan: k.nama, kontakId: k.id, sku: b.sku, namaBarang: b.namaBarang, qty: u.qtyDasar, harga,
    diskonPct: String(Math.min(100, Math.round((1 - harga / normal.harga) * 10000) / 100)), alasan: `${tulisJumlah(u.qty, u.satuan)} @ ${rupiah(p.harga)}. ${p.alasan}`, status: 'pending', divisi: 'SEWA',
  }).returning();
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'AJUKAN_DISKON', detail: `${b.namaBarang} untuk ${k.nama}: ${row.alasan}` });
  return row;
}

export async function putuskanHarga(tx: Tx, id: string, setuju: boolean, pelaku: PelakuMaterial) {
  if (!pelaku.pimpinan) throw new BusinessError('Persetujuan harga hanya oleh Direktur atau Manager', 403);
  const [r] = await tx.update(diskonRequest).set({ status: setuju ? 'approved' : 'rejected', approvedBy: pelaku.nama.slice(0, 50), updatedAt: new Date() })
    .where(and(eq(diskonRequest.id, id), eq(diskonRequest.divisi, 'SEWA'), eq(diskonRequest.status, 'pending'))).returning();
  if (!r) throw new BusinessError('Pengajuan tidak ditemukan atau sudah diputuskan', 409);
  await tx.insert(logs).values({ user: pelaku.nama, aksi: setuju ? 'DISKON_APPROVED' : 'DISKON_REJECTED', detail: `${r.namaBarang} untuk ${r.pelanggan}: ${r.alasan}` });
}

/** Persetujuan hanya untuk pelanggan, barang, dan jumlah yang sama, dan hanya sekali pakai. */
async function pakaiPersetujuan(tx: Tx, p: { kontakId: string | null; sku: string; qty: number; harga: number; dokumen: string }) {
  if (!p.kontakId) return false;
  const [r] = await tx.select({ id: diskonRequest.id }).from(diskonRequest)
    .where(and(eq(diskonRequest.divisi, 'SEWA'), eq(diskonRequest.status, 'approved'), isNull(diskonRequest.dipakai), eq(diskonRequest.kontakId, p.kontakId), eq(diskonRequest.sku, p.sku), eq(diskonRequest.qty, p.qty), sql`${diskonRequest.harga} <= ${p.harga + 1e-6}::numeric`))
    .orderBy(asc(diskonRequest.createdAt)).limit(1).for('update');
  if (!r) return false;
  await tx.update(diskonRequest).set({ dipakai: p.dokumen }).where(eq(diskonRequest.id, r.id));
  return true;
}

// ---------- Baris jual ----------

export interface BarisJual { sku: string; qty: number; satuan: string; isi?: number | null; /** per satuan; null = harga yang berlaku */ harga: number | null }
interface BarisSiap { b: BarangMaterial; u: ReturnType<typeof ukur>; harga: number; tingkat: string; pesananBarisId: string | null }

/** Hitung harga tiap baris. Tingkat dihitung dari jumlah barang yang sama di seluruh dokumen. */
async function siapkanBaris(tx: Tx, baris: BarisJual[], p: { kontakId: string | null; proyekId: string | null; tanggal: Date; dokumen: string }, pelaku: PelakuMaterial): Promise<BarisSiap[]> {
  if (!baris.length || baris.length > 100) throw new BusinessError('Isi 1 sampai 100 barang');
  const ukuran = [];
  for (const r of [...baris].sort((a, b) => a.sku.localeCompare(b.sku))) {
    const b = await aturanBarang(tx, r.sku);
    ukuran.push({ b, u: ukur(b, r), r });
  }
  const jumlah = new Map<string, number>();
  for (const x of ukuran) jumlah.set(x.b.sku, (jumlah.get(x.b.sku) ?? 0) + x.u.qtyDasar);
  const hasil: BarisSiap[] = [];
  for (const { b, u, r } of ukuran) {
    // Selain pimpinan selalu memakai harga hari ini: tanggal mundur tidak menghidupkan harga khusus yang sudah lewat
    const hari = tanggalWib(pelaku.pimpinan ? p.tanggal : new Date());
    const normal = hargaBerlaku({ ecer: Number(b.hargaJual) || 0, tingkat: b.tingkat, khusus: b.khusus, qty: jumlah.get(b.sku)!, kontakId: p.kontakId, proyekId: p.proyekId, hari });
    if (r.harga === null && normal.harga <= 0) throw new BusinessError(`Harga jual ${b.namaBarang} belum diatur di Master Barang`);
    const harga = r.harga ?? rp(normal.harga * u.isi);
    if (!(harga >= 0) || harga > 1e12) throw new BusinessError(`Harga ${b.namaBarang} tidak valid`);
    let tingkat = normal.nama;
    if (harga / u.isi < normal.harga - 0.005 / u.isi - 1e-9) {
      if (await pakaiPersetujuan(tx, { kontakId: p.kontakId, sku: b.sku, qty: u.qtyDasar, harga: harga / u.isi, dokumen: p.dokumen })) tingkat = 'Harga nego';
      else if (pelaku.pimpinan) {
        tingkat = 'Harga pimpinan';
        await tx.insert(logs).values({ user: pelaku.nama, aksi: 'HARGA_DI_BAWAH_TINGKAT', detail: `${p.dokumen}: ${b.namaBarang} ${tulisJumlah(u.qty, u.satuan)} @ ${rupiah(harga)}, harga berlaku ${rupiah(normal.harga * u.isi)}` });
      } else throw new BusinessError(`Harga ${b.namaBarang} di bawah harga ${normal.nama} (${rupiah(normal.harga * u.isi)} per ${u.satuan}). Ajukan dulu di Pengajuan Harga.`, 409);
    }
    hasil.push({ b, u, harga, tingkat, pesananBarisId: null });
  }
  return hasil;
}

// ---------- Pesanan ----------

export interface PesananInput { tanggal: Date; kontakId: string; proyekId: string | null; alamat: string; salesman: string | null; cabang: string; catatan: string | null; baris: BarisJual[] }

/** Pesanan mengunci harga, belum menyentuh stok dan uang. Kredit diperiksa saat barang dikirim. */
export async function buatPesanan(tx: Tx, p: PesananInput, pelaku: PelakuMaterial) {
  const k = await wajibPelanggan(tx, p.kontakId);
  if (k.statusKredit === 'hitam') throw new BusinessError(`${k.nama} ada di daftar hitam`, 409);
  const pr = p.proyekId ? await wajibProyek(tx, p.proyekId, p.kontakId) : null;
  const noPesanan = await nomorUrut(tx, 'PSN', p.tanggal);
  const siap = await siapkanBaris(tx, p.baris, { kontakId: p.kontakId, proyekId: p.proyekId, tanggal: p.tanggal, dokumen: noPesanan }, pelaku);
  const [h] = await tx.insert(pesananJual).values({
    noPesanan, tanggal: p.tanggal, kontakId: k.id, pelanggan: k.nama, proyekId: p.proyekId, alamat: p.alamat || pr?.alamat || k.alamat || '', salesman: p.salesman, cabang: p.cabang, catatan: p.catatan, createdBy: pelaku.nama.slice(0, 50),
  }).returning();
  await tx.insert(pesananJualBaris).values(siap.map((x) => ({ pesananId: h.id, sku: x.b.sku, namaBarang: x.b.namaBarang, qty: x.u.qtyDasar, satuan: x.u.satuan, isi: x.u.isi, harga: x.harga / x.u.isi, tingkat: x.tingkat })));
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'BUAT_PESANAN', detail: `${noPesanan} ${k.nama}: ${siap.map((x) => `${x.b.namaBarang} ${tulisJumlah(x.u.qty, x.u.satuan)}`).join(', ')}` });
  return { id: h.id, noPesanan };
}

/** Yang terkirim selalu dihitung dari barang_keluar, jadi faktur yang dibatalkan mengembalikan sisanya sendiri. */
async function barisPesanan(ex: Executor, pesananId: string[]) {
  if (!pesananId.length) return [];
  const baris = await ex.select({ ...getTableColumns(pesananJualBaris), dasar: inventory.satuanDasar }).from(pesananJualBaris).leftJoin(inventory, eq(inventory.sku, pesananJualBaris.sku)).where(inArray(pesananJualBaris.pesananId, pesananId)).orderBy(asc(pesananJualBaris.namaBarang));
  const kirim = baris.length
    ? await ex.select({ id: barangKeluar.pesananBarisId, qty: sql<number>`SUM(${barangKeluar.qty})::int` }).from(barangKeluar).where(inArray(barangKeluar.pesananBarisId, baris.map((b) => b.id))).groupBy(barangKeluar.pesananBarisId)
    : [];
  return baris.map((b) => {
    const terkirim = Number(kirim.find((k) => k.id === b.id)?.qty ?? 0);
    return { ...b, terkirim, sisa: b.qty - terkirim };
  });
}

export async function daftarPesanan(ex: Executor, p: { cabang: string | null; id?: string }) {
  const h = await ex
    .select({ id: pesananJual.id, noPesanan: pesananJual.noPesanan, tanggal: pesananJual.tanggal, kontakId: pesananJual.kontakId, pelanggan: pesananJual.pelanggan, proyekId: pesananJual.proyekId, proyek: proyek.nama, alamat: pesananJual.alamat, salesman: pesananJual.salesman, cabang: pesananJual.cabang, catatan: pesananJual.catatan, batalPada: pesananJual.batalPada })
    .from(pesananJual).leftJoin(proyek, eq(proyek.id, pesananJual.proyekId))
    .where(and(p.cabang ? eq(pesananJual.cabang, p.cabang) : undefined, p.id ? eq(pesananJual.id, p.id) : undefined))
    .orderBy(desc(pesananJual.createdAt)).limit(100);
  const baris = await barisPesanan(ex, h.map((x) => x.id));
  const faktur = h.length ? await ex.select({ pesananId: fakturPenjualan.pesananId, noFaktur: fakturPenjualan.noFaktur, noSj: fakturPenjualan.noSj, tanggal: fakturPenjualan.tanggal }).from(fakturPenjualan).where(inArray(fakturPenjualan.pesananId, h.map((x) => x.id))).orderBy(asc(fakturPenjualan.createdAt)) : [];
  return h.map((x) => {
    const milik = baris.filter((b) => b.pesananId === x.id);
    const status = milik.every((b) => b.sisa <= 0) ? 'selesai' : x.batalPada ? 'batal' : milik.some((b) => b.terkirim > 0) ? 'sebagian' : 'menunggu';
    return { ...x, status, baris: milik, kiriman: faktur.filter((f) => f.pesananId === x.id) };
  });
}

export async function batalkanPesanan(tx: Tx, id: string, pelaku: PelakuMaterial) {
  const [h] = await tx.select().from(pesananJual).where(eq(pesananJual.id, id)).for('update').limit(1);
  if (!h) throw new BusinessError('Pesanan tidak ditemukan', 404);
  if (h.batalPada) throw new BusinessError('Pesanan ini sudah dibatalkan');
  const baris = await barisPesanan(tx, [id]);
  if (baris.every((b) => b.sisa <= 0)) throw new BusinessError('Semua barang pesanan ini sudah dikirim');
  await tx.update(pesananJual).set({ batalPada: new Date() }).where(eq(pesananJual.id, id));
  // Belum ada yang dikirim: persetujuan harga nego bisa dipakai untuk pesanan lain
  if (baris.every((b) => b.terkirim === 0)) await tx.update(diskonRequest).set({ dipakai: null }).where(eq(diskonRequest.dipakai, h.noPesanan));
  await tx.insert(logs).values({ user: pelaku.nama, aksi: 'BATAL_PESANAN', detail: `${h.noPesanan} ${h.pelanggan}: sisa ${baris.filter((b) => b.sisa > 0).map((b) => `${b.namaBarang} ${tulisSisa(b.sisa, b.satuan, b.isi, b.dasar)}`).join(', ')} tidak dikirim` });
}

// ---------- Jual dan kirim ----------

/** Pembelian dari pabrik untuk kiriman langsung. */
export interface LangsungInput {
  supplier: string; noFaktur: string | null; ppn: number; skemaBayar: 'lunas' | 'hutang'; metodeBayar: MetodeBeli; jatuhTempo: Date | null;
  /** Harga beli per satuan jual, per SKU. */
  harga: Record<string, number>;
  sertifikat: Record<string, { nama: string; data: string }[]>;
}

export interface JualInput {
  tanggal: Date;
  kontakId: string | null;
  /** Nama pembeli tunai yang tidak terdaftar di Kontak. */
  pelanggan: string;
  proyekId: string | null;
  alamat: string;
  salesman: string | null;
  cabang: string;
  catatan: string | null;
  baris: BarisJual[];
  ongkir: number;
  metodeBayar: MetodeBayar;
  metodeUangMuka: MetodeUang;
  dibayar?: number;
  jatuhTempo: Date | null;
  /** Alasan izin pimpinan bila melewati batas kredit. */
  izin: string | null;
  langsung: LangsungInput | null;
}

export async function jualMaterial(tx: Tx, p: JualInput, pelaku: PelakuMaterial) {
  const noFaktur = await nomorUrut(tx, 'FKTR', p.tanggal);
  const siap = await siapkanBaris(tx, p.baris, { kontakId: p.kontakId, proyekId: p.proyekId, tanggal: p.tanggal, dokumen: noFaktur }, pelaku);
  return terbitkan(tx, noFaktur, siap, p, null, pelaku);
}

/** Kirim sebagian atau seluruh sisa pesanan: satu kiriman = satu surat jalan dan satu faktur, harga dari pesanan. */
export async function kirimPesanan(tx: Tx, pesananId: string, p: Omit<JualInput, 'kontakId' | 'pelanggan' | 'proyekId' | 'cabang' | 'baris'> & { baris: { barisId: string; qty: number; satuan: string; isi?: number | null }[] }, pelaku: PelakuMaterial) {
  const [h] = await tx.select().from(pesananJual).where(eq(pesananJual.id, pesananId)).for('update').limit(1);
  if (!h) throw new BusinessError('Pesanan tidak ditemukan', 404);
  if (h.batalPada) throw new BusinessError('Pesanan ini sudah dibatalkan');
  const sisa = await barisPesanan(tx, [pesananId]);
  if (!p.baris.length || new Set(p.baris.map((b) => b.barisId)).size !== p.baris.length) throw new BusinessError('Pilih barang yang dikirim');
  const noFaktur = await nomorUrut(tx, 'FKTR', p.tanggal);
  const siap: BarisSiap[] = [];
  for (const r of p.baris) {
    const d = sisa.find((x) => x.id === r.barisId);
    if (!d) throw new BusinessError('Barang tidak ada di pesanan ini');
    const b = await wajibBarang(tx, d.sku);
    const u = ukur(b, r);
    if (u.qtyDasar > d.sisa) throw new BusinessError(`${d.namaBarang}: sisa pesanan ${tulisJumlah(Math.max(0, d.sisa) / d.isi, d.satuan)}, tidak bisa kirim ${tulisJumlah(u.qty, u.satuan)}`);
    siap.push({ b, u, harga: rp(d.harga * u.isi), tingkat: d.tingkat, pesananBarisId: d.id });
  }
  siap.sort((a, b) => a.b.sku.localeCompare(b.b.sku));
  return terbitkan(tx, noFaktur, siap, { ...p, kontakId: h.kontakId, pelanggan: h.pelanggan, proyekId: h.proyekId, alamat: p.alamat || h.alamat, salesman: h.salesman, cabang: h.cabang }, h.id, pelaku);
}

async function terbitkan(tx: Tx, noFaktur: string, siap: BarisSiap[], p: Omit<JualInput, 'baris'>, pesananId: string | null, pelaku: PelakuMaterial) {
  const k = p.kontakId ? await wajibPelanggan(tx, p.kontakId) : null;
  const pr = p.proyekId ? await wajibProyek(tx, p.proyekId, p.kontakId) : null;
  if (!(p.ongkir >= 0) || p.ongkir > 1e12) throw new BusinessError('Ongkos kirim tidak valid');
  if (p.dibayar !== undefined && !(p.dibayar >= 0)) throw new BusinessError('Jumlah dibayar tidak valid');
  const ppnPersen = (await getPengaturan(tx)).sewaPpn ? 11 : 0;
  const barisFaktur = siap.map((x) => ({ qty: x.u.qty, hargaJual: x.harga, diskon: 0 }));
  const h = hitungFaktur(barisFaktur, { diskonFaktur: 0, ppnPersen, ongkir: p.ongkir, metodeBayar: p.metodeBayar, dibayar: p.dibayar });
  if (!k && h.sisaPiutang > 0) throw new BusinessError('Penjualan tempo atau belum lunas wajib memakai pelanggan dari Kontak');
  if (k) await cekKredit(tx, k.id, h.sisaPiutang, p.izin, pelaku, noFaktur);

  let hpp: Map<BarisSiap, number> | null = null;
  if (p.langsung) {
    if (!pelaku.lihatModal) throw new BusinessError('Kirim langsung dari pabrik dicatat oleh Finance atau pimpinan', 403);
    const l = p.langsung;
    if (new Set(siap.map((x) => x.b.sku)).size !== siap.length) throw new BusinessError('Kirim langsung: satu barang hanya boleh satu baris');
    const baris: TerimaInput['baris'] = [];
    for (const x of siap) {
      if (!(l.harga[x.b.sku] > 0)) throw new BusinessError(`Harga pabrik ${x.b.namaBarang} wajib diisi`);
      baris.push({ sku: x.b.sku, qty: x.u.qty, satuan: x.u.satuan, isi: x.u.isi, harga: l.harga[x.b.sku], sertifikat: l.sertifikat[x.b.sku] });
    }
    const beli = await terimaMaterial(tx, { tanggal: p.tanggal, supplier: l.supplier, noFaktur: l.noFaktur, poId: null, baris, ppn: l.ppn, skemaBayar: l.skemaBayar, metodeBayar: l.metodeBayar, jatuhTempo: l.jatuhTempo, cabang: p.cabang, keterangan: `Langsung ke ${k?.nama ?? p.pelanggan}${pr ? `, ${pr.nama}` : ''}`, fakturJual: noFaktur }, pelaku);
    hpp = new Map(siap.map((x) => [x, beli.baris.find((b) => b.sku === x.b.sku)!.nilai]));
  }

  const noSj = await nomorUrut(tx, 'SJ', p.tanggal);
  const hasil = await buatFakturPenjualan(tx, {
    noFaktur, tanggal: p.tanggal, jatuhTempo: p.jatuhTempo, pelanggan: k?.nama ?? (p.pelanggan.trim().slice(0, 150) || PELANGGAN_UMUM), pelangganId: k?.id ?? null, telepon: k?.telepon ?? null,
    alamat: p.alamat || pr?.alamat || k?.alamat || null, salesman: p.salesman,
    baris: siap.map((x, i) => ({
      sku: x.b.sku, ...barisFaktur[i], satuan: 'pcs' as const, qtyDasar: x.u.qtyDasar, hppLangsung: hpp?.get(x),
      ekstra: { satuan: x.b.satuanDasar || 'pcs', satuanInput: x.u.satuan, qtyInput: x.u.qty, tingkatHarga: x.tingkat, pesananBarisId: x.pesananBarisId },
    })),
    diskonFaktur: 0, ppnPersen, ongkir: p.ongkir, metodeBayar: p.metodeBayar, metodeUangMuka: p.metodeUangMuka, dibayar: p.dibayar,
    divisi: 'SEWA', cabang: p.cabang, catatan: p.catatan, user: pelaku.nama.slice(0, 50), username: pelaku.username,
    ekstra: { pesananId, proyekId: p.proyekId, noSj },
  });
  const rugi = pelaku.lihatModal ? hasil.rows.filter((r) => Number(r.total) < Number(r.hpp)).map((r) => r.namaBarang) : [];
  return { noFaktur, noSj, ambil: hasil.ambil, rugi };
}

// ---------- Umur stok ----------

/**
 * Barang yang punya batas umur dan stoknya lebih lama dari batas itu. Barang tertua selalu keluar dulu, jadi
 * stok yang tersisa dianggap berasal dari penerimaan terakhir. Stok awal tanpa catatan masuk dihitung sejak barangnya dibuat.
 * shortcut: dihitung untuk semua cabang sekaligus; pisahkan bila satu cabang mulai menyimpan stok lama sendiri.
 */
export async function stokTua(ex: Executor) {
  return (await ex.execute(sql`
    SELECT i.sku, i.nama_barang AS "namaBarang", COALESCE(i.satuan_dasar, 'pcs') AS satuan, i.umur_maks_hari AS batas, i.stok,
           GREATEST(0, i.stok - m.dalam_batas)::int AS lewat,
           GREATEST(0, i.stok - m.dalam_waspada)::int AS waspada,
           r.rak
    FROM inventory i
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(qty) FILTER (WHERE tanggal >= now() - make_interval(days => i.umur_maks_hari)), 0)
               + CASE WHEN i.created_at >= now() - make_interval(days => i.umur_maks_hari) THEN GREATEST(0, i.stok - COALESCE(SUM(qty), 0)) ELSE 0 END AS dalam_batas,
             COALESCE(SUM(qty) FILTER (WHERE tanggal >= now() - make_interval(days => i.umur_maks_hari * 8 / 10)), 0)
               + CASE WHEN i.created_at >= now() - make_interval(days => i.umur_maks_hari * 8 / 10) THEN GREATEST(0, i.stok - COALESCE(SUM(qty), 0)) ELSE 0 END AS dalam_waspada
      FROM barang_masuk b WHERE b.sku = i.sku AND b.jenis = 'PEMBELIAN' AND NOT b.langsung
    ) m ON true
    LEFT JOIN LATERAL (
      SELECT string_agg(s.lokasi_kode, ', ' ORDER BY s.masuk_pada) AS rak FROM stok_rak s
      WHERE s.sku = i.sku AND s.masuk_pada < now() - make_interval(days => i.umur_maks_hari * 8 / 10)
    ) r ON true
    WHERE i.divisi = 'SEWA' AND i.umur_maks_hari IS NOT NULL AND i.stok > m.dalam_waspada
    ORDER BY lewat DESC, i.nama_barang`)) as unknown as { sku: string; namaBarang: string; satuan: string; batas: number; stok: number; lewat: number; waspada: number; rak: string | null }[];
}

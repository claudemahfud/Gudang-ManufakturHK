import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { alat, dokumenAlat, jenisAlat, jurnal, pembelianAlat, pembelianAlatBaris, pinjamanAlat, rencanaBeli } from '@/shared/lib/db/schema';
import type { Executor } from '@/shared/lib/alat';
import { riwayatPindai } from '@/shared/lib/pindai';
import { riwayatAlat } from '@/shared/lib/servis-lihat';
import { modalKembaliAlat } from '@/shared/lib/laporan-alat';
import { SURAT_TERBARU } from '@/shared/lib/surat-alat';

// Bacaan Alat. Harga beli, nilai buku, dan hutang hanya dikirim bila `lihatHarga`; disaring di server, bukan di layar.

const kolomUnit = {
  id: alat.id, kode: alat.kode, jenis: jenisAlat.nama, pola: jenisAlat.pola, wajibK3: jenisAlat.wajibK3, merek: alat.merek, tipe: alat.tipe,
  noSeri: alat.noSeri, noMesin: alat.noMesin, tahun: alat.tahun, kondisi: alat.kondisi, jumlah: alat.jumlah, siapPakaiPada: alat.siapPakaiPada,
  hourMeter: alat.hourMeter, kilometer: alat.kilometer, lokasiKode: alat.lokasiKode, status: alat.status,
};
const kolomHarga = { perolehan: alat.perolehan, nilaiSisa: alat.nilaiSisa, akumulasi: alat.akumulasi, umurBulan: alat.umurBulan, sisaBulan: alat.sisaBulan };

export async function daftarUnit(ex: Executor, lihatHarga: boolean) {
  const q = (kolom: typeof kolomUnit) => ex.select(kolom).from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId)).orderBy(asc(alat.kode));
  if (!lihatHarga) return q(kolomUnit);
  return ex.select({ ...kolomUnit, ...kolomHarga }).from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId)).orderBy(asc(alat.kode));
}

/** Surat yang masih dipakai; yang sudah diperpanjang hanya tampil di kartu alatnya. */
export const daftarDokumen = (ex: Executor) =>
  ex.select({ id: dokumenAlat.id, kode: alat.kode, jenisAlat: jenisAlat.nama, jenis: dokumenAlat.jenis, nomor: dokumenAlat.nomor, berlakuSampai: dokumenAlat.berlakuSampai })
    .from(dokumenAlat).innerJoin(alat, eq(alat.id, dokumenAlat.alatId)).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId))
    .where(and(sql`${alat.jumlah} > 0`, SURAT_TERBARU)).orderBy(sql`${dokumenAlat.berlakuSampai} ASC NULLS LAST`, asc(alat.kode));

export async function rincianUnit(ex: Executor, kode: string, lihatHarga: boolean) {
  const [u] = await ex.select({ ...kolomUnit, ...kolomHarga, barisId: alat.barisId }).from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId)).where(eq(alat.kode, kode)).limit(1);
  if (!u) return null;
  const { perolehan, nilaiSisa, akumulasi, umurBulan, sisaBulan, barisId, ...umum } = u;
  const dasar = { ...umum, ...(await riwayatAlat(ex, u.id, lihatHarga)), riwayat: await riwayatPindai(ex, u.id) };
  if (!lihatHarga) return dasar;
  const [beli] = await ex.select({ nomor: pembelianAlat.nomor, penjual: pembelianAlat.penjual, tanggal: pembelianAlat.tanggal, id: pembelianAlat.id })
    .from(pembelianAlatBaris).innerJoin(pembelianAlat, eq(pembelianAlat.id, pembelianAlatBaris.pembelianId)).where(eq(pembelianAlatBaris.id, barisId)).limit(1);
  // Nama tabel ditulis utuh: pada select satu tabel Drizzle menulis kolom tanpa nama tabel, sehingga "id" terbaca sebagai a.id
  const [pinjaman] = await ex
    .select({ pemberi: pinjamanAlat.pemberi, jaminan: pinjamanAlat.jaminan, status: pinjamanAlat.status, sisaPokok: sql<number>`(SELECT COALESCE(SUM(a.pokok), 0)::float8 FROM angsuran_alat a WHERE a.pinjaman_id = pinjaman_alat.id AND a.dibayar_pada IS NULL)` })
    .from(pinjamanAlat).where(eq(pinjamanAlat.pembelianId, beli.id)).limit(1);
  const catatan = await ex.select({ tanggal: jurnal.tanggal, keterangan: jurnal.keterangan }).from(jurnal)
    .where(and(eq(jurnal.entitas, 'SEWA'), eq(jurnal.referensi, kode))).orderBy(desc(jurnal.tanggal)).limit(24);
  return {
    ...dasar, perolehan, nilaiSisa, akumulasi, umurBulan, sisaBulan, pembelian: { nomor: beli.nomor, penjual: beli.penjual, tanggal: beli.tanggal },
    pinjaman: pinjaman ?? null, catatan,
    modalKembali: await modalKembaliAlat(ex, u.id),
  };
}

export async function daftarPembelian(ex: Executor) {
  const beli = await ex.select().from(pembelianAlat).orderBy(desc(pembelianAlat.createdAt)).limit(200);
  const baris = await ex.select({
    id: pembelianAlatBaris.id, pembelianId: pembelianAlatBaris.pembelianId, jenis: jenisAlat.nama, pola: jenisAlat.pola, umurBulan: jenisAlat.umurBulan,
    merek: pembelianAlatBaris.merek, tipe: pembelianAlatBaris.tipe, harga: pembelianAlatBaris.harga, jumlah: pembelianAlatBaris.jumlah, perolehan: pembelianAlatBaris.perolehan,
  }).from(pembelianAlatBaris).innerJoin(jenisAlat, eq(jenisAlat.id, pembelianAlatBaris.jenisId)).orderBy(asc(pembelianAlatBaris.urut));
  const unit = await ex.select({ barisId: alat.barisId, urutan: alat.urutan, kode: alat.kode }).from(alat).orderBy(asc(alat.urutan));
  return beli.map((b) => ({
    ...b,
    baris: baris.filter((r) => r.pembelianId === b.id).map((r) => ({ ...r, unit: unit.filter((u) => u.barisId === r.id).map((u) => ({ urutan: u.urutan, kode: u.kode })) })),
  }));
}

export const daftarRencana = (ex: Executor) =>
  ex.select({
    id: rencanaBeli.id, jenisId: rencanaBeli.jenisId, jenis: jenisAlat.nama, spesifikasi: rencanaBeli.spesifikasi, kondisi: rencanaBeli.kondisi, prioritas: rencanaBeli.prioritas,
    alasan: rencanaBeli.alasan, permintaanDitolak: rencanaBeli.permintaanDitolak, simulasi: rencanaBeli.simulasi, dibuatOleh: rencanaBeli.dibuatOleh,
    diajukan: sql<string | null>`(SELECT nomor FROM pembelian_alat p WHERE p.rencana_id = ${rencanaBeli.id})`,
  }).from(rencanaBeli).innerJoin(jenisAlat, eq(jenisAlat.id, rencanaBeli.jenisId)).where(eq(rencanaBeli.status, 'rencana')).orderBy(asc(rencanaBeli.prioritas), desc(rencanaBeli.permintaanDitolak));

import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { alat, bbmAlat, dimukaAlat, dokumenAlat, gantiMeter, inventory, jadwalServis, jenisAlat, klaimAlat, kontrakSewa, kontrakUnit, perintahKerja, satuanBarang, stokCabang, woJadwal, woJasa, woSuku } from '@/shared/lib/db/schema';
import type { Executor } from '@/shared/lib/alat';
import { daftarFoto } from '@/shared/lib/foto-sewa';
import { keadaanServis } from '@/shared/lib/servis';
import { pemakaianBbm } from '@/shared/lib/servis-hitung';

// Bacaan servis. Nilai suku cadang, jasa, dan tagihan hanya dikirim bila `lihatHarga`; disaring di server, bukan di layar.

const kolomWo = {
  id: perintahKerja.id, nomor: perintahKerja.nomor, jenis: perintahKerja.jenis, status: perintahKerja.status, keluhan: perintahKerja.keluhan, tindakan: perintahKerja.tindakan, mekanik: perintahKerja.mekanik,
  mulai: perintahKerja.mulai, selesai: perintahKerja.selesai, hourMeter: perintahKerja.hourMeter, kilometer: perintahKerja.kilometer, penanggung: perintahKerja.penanggung, kode: alat.kode, jenisAlat: jenisAlat.nama, pelanggan: kontrakSewa.pelanggan,
};
const pilihWo = (ex: Executor) => ex.select(kolomWo).from(perintahKerja).innerJoin(alat, eq(alat.id, perintahKerja.alatId)).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId))
  .leftJoin(kontrakUnit, eq(kontrakUnit.id, perintahKerja.kontrakUnitId)).leftJoin(kontrakSewa, eq(kontrakSewa.id, kontrakUnit.kontrakId));

/** Jatuh tempo semua alat dan perintah kerja terakhir. */
export async function daftarServis(ex: Executor) {
  const [unit, wo] = await Promise.all([
    keadaanServis(ex),
    pilihWo(ex).orderBy(sql`CASE ${perintahKerja.status} WHEN 'buka' THEN 0 ELSE 1 END`, desc(perintahKerja.createdAt)).limit(200),
  ]);
  return { unit, wo };
}

/** Barang gudang untuk suku cadang dan BBM, tanpa harga. */
export async function pilihanSuku(ex: Executor, cabang: string) {
  const barang = await ex.select({ sku: inventory.sku, namaBarang: inventory.namaBarang, satuanDasar: inventory.satuanDasar, satuanUtama: inventory.satuanUtama, stok: stokCabang.stok })
    .from(inventory).innerJoin(stokCabang, and(eq(stokCabang.sku, inventory.sku), eq(stokCabang.cabang, cabang))).where(and(eq(inventory.divisi, 'SEWA'), sql`${stokCabang.stok} > 0`)).orderBy(asc(inventory.namaBarang));
  const satuan = await ex.select({ sku: satuanBarang.sku, nama: satuanBarang.nama, isi: satuanBarang.isi }).from(satuanBarang).innerJoin(inventory, eq(inventory.sku, satuanBarang.sku)).where(eq(inventory.divisi, 'SEWA')).orderBy(asc(satuanBarang.nama));
  return { cabang, barang: barang.map((b) => ({ ...b, satuan: satuan.filter((s) => s.sku === b.sku).map(({ nama, isi }) => ({ nama, isi })) })) };
}
export type BarangSuku = Awaited<ReturnType<typeof pilihanSuku>>['barang'][number];

export async function rincianWo(ex: Executor, id: string, lihatHarga: boolean) {
  const [r] = await ex.select({ w: perintahKerja, kontrakId: kontrakSewa.id, kontrakStatus: kontrakSewa.status, noKontrak: kontrakSewa.noKontrak, pelanggan: kontrakSewa.pelanggan }).from(perintahKerja)
    .leftJoin(kontrakUnit, eq(kontrakUnit.id, perintahKerja.kontrakUnitId)).leftJoin(kontrakSewa, eq(kontrakSewa.id, kontrakUnit.kontrakId)).where(eq(perintahKerja.id, id)).limit(1);
  if (!r) return null;
  const { ditagih, kontrakUnitId: _k, ...w } = r.w;
  const [[a], dikerjakan, jadwal, suku, jasa, foto, [kini]] = await Promise.all([
    ex.select({ kode: alat.kode, jenis: jenisAlat.nama, jenisId: alat.jenisId, pola: jenisAlat.pola, merek: alat.merek, tipe: alat.tipe, noSeri: alat.noSeri, status: alat.status, hourMeter: alat.hourMeter, kilometer: alat.kilometer }).from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId)).where(eq(alat.id, w.alatId)),
    ex.select({ id: jadwalServis.id, nama: jadwalServis.nama }).from(woJadwal).innerJoin(jadwalServis, eq(jadwalServis.id, woJadwal.jadwalId)).where(eq(woJadwal.woId, id)).orderBy(asc(jadwalServis.nama)),
    ex.select({ id: jadwalServis.id, nama: jadwalServis.nama, tiapJam: jadwalServis.tiapJam, tiapKm: jadwalServis.tiapKm }).from(jadwalServis).innerJoin(alat, eq(alat.jenisId, jadwalServis.jenisId)).where(eq(alat.id, w.alatId)).orderBy(sql`${jadwalServis.tiapJam} NULLS LAST`, asc(jadwalServis.nama)),
    ex.select().from(woSuku).where(eq(woSuku.woId, id)).orderBy(asc(woSuku.createdAt)),
    ex.select().from(woJasa).where(eq(woJasa.woId, id)).orderBy(asc(woJasa.createdAt)),
    daftarFoto(ex, [id]),
    keadaanServis(ex, { alatId: [w.alatId] }),
  ]);
  const aktif = <T extends { batalPada: Date | null }>(x: T[]) => x.filter((y) => !y.batalPada);
  return {
    ...w, unit: { ...a, meter: kini?.meter ?? a.hourMeter }, dikerjakan, jadwal, foto: foto.map((f) => ({ id: f.id, jenis: f.jenis })),
    kontrak: r.kontrakId ? { id: r.kontrakId, nomor: r.noKontrak, pelanggan: r.pelanggan, berjalan: r.kontrakStatus === 'berjalan' } : null,
    suku: suku.map((s) => ({ id: s.id, nama: s.nama, qty: s.qty, satuan: s.satuan, oleh: s.oleh, batal: Boolean(s.batalPada), ...(lihatHarga ? { nilai: s.nilai } : {}) })),
    jasa: jasa.map((j) => ({ id: j.id, bengkel: j.bengkel, uraian: j.uraian, tanggal: j.tanggal, batal: Boolean(j.batalPada), ...(lihatHarga ? { jumlah: j.jumlah, metode: j.metode } : {}) })),
    ...(lihatHarga ? { uang: { ditagih, total: aktif(suku).reduce((s, x) => s + x.nilai, 0) + aktif(jasa).reduce((s, x) => s + x.jumlah, 0) } } : {}),
  };
}
export type RincianWo = NonNullable<Awaited<ReturnType<typeof rincianWo>>>;

/** Riwayat hidup satu alat untuk kartunya: jatuh tempo, servis, surat, BBM, klaim, meter, dan biayanya. */
export async function riwayatAlat(ex: Executor, alatId: string, lihatHarga: boolean) {
  const [[keadaan], wo, dikerjakan, biayaWo, dokumen, bbm, ganti, klaim] = await Promise.all([
    keadaanServis(ex, { alatId: [alatId] }),
    pilihWo(ex).where(eq(perintahKerja.alatId, alatId)).orderBy(desc(perintahKerja.mulai), desc(perintahKerja.createdAt)),
    ex.select({ woId: woJadwal.woId, nama: jadwalServis.nama }).from(woJadwal).innerJoin(jadwalServis, eq(jadwalServis.id, woJadwal.jadwalId)).innerJoin(perintahKerja, eq(perintahKerja.id, woJadwal.woId)).where(eq(perintahKerja.alatId, alatId)).orderBy(asc(jadwalServis.nama)),
    lihatHarga ? ex.execute(sql`SELECT x.wo_id AS id, SUM(x.nilai)::float8 AS n FROM (SELECT wo_id, nilai FROM wo_suku WHERE batal_pada IS NULL UNION ALL SELECT wo_id, jumlah FROM wo_jasa WHERE batal_pada IS NULL) x
      JOIN perintah_kerja w ON w.id = x.wo_id WHERE w.alat_id = ${alatId} GROUP BY 1`) : Promise.resolve([]),
    ex.select({ d: dokumenAlat, terbeban: sql<number>`(SELECT COUNT(*)::int FROM ${dimukaAlat} m WHERE m.dokumen_id = dokumen_alat.id)` }).from(dokumenAlat).where(eq(dokumenAlat.alatId, alatId)).orderBy(sql`${dokumenAlat.berlakuSampai} DESC NULLS LAST`, asc(dokumenAlat.jenis)),
    ex.select().from(bbmAlat).where(and(eq(bbmAlat.alatId, alatId), isNull(bbmAlat.batalPada))).orderBy(asc(bbmAlat.tanggal), asc(bbmAlat.createdAt)),
    ex.select().from(gantiMeter).where(eq(gantiMeter.alatId, alatId)).orderBy(desc(gantiMeter.pada)),
    ex.select().from(klaimAlat).where(eq(klaimAlat.alatId, alatId)).orderBy(desc(klaimAlat.tanggal)),
  ]);
  const foto = await daftarFoto(ex, klaim.map((k) => k.id));
  const pakai = pemakaianBbm(bbm.map((b) => ({ id: b.id, liter: b.liter, jam: b.jamTotal })));
  const biaya = new Map((biayaWo as unknown as { id: string; n: number }[]).map((b) => [b.id, Number(b.n)]));
  const jumlah = (x: number[]) => x.reduce((s, n) => s + n, 0);
  return {
    servis: {
      keadaan: keadaan ?? null,
      wo: wo.map((w) => ({ ...w, dikerjakan: dikerjakan.filter((d) => d.woId === w.id).map((d) => d.nama), ...(lihatHarga ? { biaya: biaya.get(w.id) ?? 0 } : {}) })),
      bbm: bbm.map((b) => ({ id: b.id, tanggal: b.tanggal, liter: b.liter, asal: b.asal, ...(pakai.get(b.id) ?? { perJam: null, boros: false }), ...(lihatHarga ? { nilai: b.nilai } : {}) })).reverse(),
      ganti: ganti.map((g) => ({ id: g.id, jenis: g.jenis, lama: g.lama, baru: g.baru, alasan: g.alasan, pada: g.pada, oleh: g.oleh })),
      klaim: klaim.map((k) => ({
        id: k.id, nomor: k.nomor, dokumenId: k.dokumenId, tanggal: k.tanggal, kronologi: k.kronologi, status: k.status, catatan: k.catatan, foto: foto.filter((f) => f.refId === k.id).map((f) => ({ id: f.id, jenis: f.jenis })), ...(lihatHarga ? { jumlah: k.jumlah } : {}),
      })),
      ...(lihatHarga ? { biaya: { servis: jumlah([...biaya.values()]), bbm: jumlah(bbm.map((b) => b.nilai)), surat: jumlah(dokumen.map((x) => x.d.biaya)) } } : {}),
    },
    dokumen: dokumen.map(({ d, terbeban }) => ({
      id: d.id, jenis: d.jenis, nomor: d.nomor, berlakuSampai: d.berlakuSampai, penerbit: d.penerbit, cakupan: d.cakupan, mulai: d.mulai, berbiaya: d.biaya > 0, ...(lihatHarga ? { biaya: d.biaya, bulan: d.bulan, terbeban } : {}),
    })),
  };
}
export type RiwayatAlat = Awaited<ReturnType<typeof riwayatAlat>>;

import { and, eq, gt, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';
import { alat, bbmAlat, gantiMeter, hutangSupplier, inventory, jadwalServis, jenisAlat, kontrakUnit, perintahKerja, serahUnit, tagihanSewa, tagihanSewaBaris, temuanSewa, timesheetSewa, woJadwal, woJasa, woSuku } from '@/shared/lib/db/schema';
import { bulatJam, rupiah, setMeter, tanggalSah, wajibAngkaMeter, wajibRupiah, wajibTanggal, type Executor, type Tx } from '@/shared/lib/alat';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import { simpanFoto, type FotoSiap } from '@/shared/lib/foto-sewa';
import { hapusHutang } from '@/shared/lib/hutang';
import { AKUN, akunKas, balikSatuJurnal, posting } from '@/shared/lib/jurnal';
import { ukur, wajibBarang } from '@/shared/lib/material-beli';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { ASAL_BBM, hitungServis, JENIS_WO, terparah, tulisAturan, type AsalBbm, type AturanServis, type HasilServis, type JenisWo, type KeadaanServis } from '@/shared/lib/servis-hitung';
import { geserHari } from '@/shared/lib/sewa-hitung';
import { catat, hariIni, kunciAlat, kunciKontrak } from '@/shared/lib/sewa-kontrak';
import { siapkanAkhir } from '@/shared/lib/sewa-tagihan';
import { BusinessError, decrementStock, incrementStock } from '@/shared/lib/stock';
import { formatTanggal } from '@/shared/lib/utils';

// ============================================================
// Servis alat: jatuh tempo, perintah kerja, suku cadang, jasa luar, meter, dan BBM.
// Status Servis hanya berubah lewat perintah kerja. Fungsi tulis wajib di dalam db.transaction.
// Urutan kunci: kontrak, alat, perintah kerja, stok.
// ============================================================

interface Pelaku { nama: string }
interface Meter { hourMeter: number | null; kilometer: number | null }
type AlatTerkunci = NonNullable<ReturnType<Awaited<ReturnType<typeof kunciAlat>>['get']>>;
const rp = (n: number) => Math.round(n * 100) / 100;
const oleh = (p: Pelaku) => p.nama.slice(0, 100);

// ---------- Keadaan ----------

interface BarisKeadaan {
  id: string; kode: string; status: string; jenisId: number; jenis: string; merek: string; tipe: string; pola: 'unit' | 'jumlah';
  meter: number | null; kilometer: number | null; hmTambah: number; kmTambah: number; hmAwal: number | null; kmAwal: number | null; sejak: string; meterPada: string | null;
  kontrakId: string | null; pelanggan: string | null; tempat: string | null; woId: string | null; woNomor: string | null;
}
export type JadwalAlat = AturanServis & HasilServis & { id: string; aturan: string; terakhir: { tanggal: string; nomor: string } | null };
/** `jam` dan `km` adalah umur total; `meter` dan `kilometer` angka di alatnya sekarang. */
export type KeadaanAlat = BarisKeadaan & { jam: number | null; km: number | null; keadaan: KeadaanServis; meterLama: boolean; jadwal: JadwalAlat[] };
const BATAS_METER_LAMA = 30; // hari

/**
 * Jatuh tempo servis tiap alat yang dimiliki. Alat yang sedang disewa memakai angka terbesar dari meter kartu, timesheet,
 * dan meter saat keluar ditambah jam kerja, jadi tetap terhitung walau belum kembali. `baca` = meter yang baru saja dibaca.
 */
export async function keadaanServis(ex: Executor, p: { alatId?: string[]; tanggal?: string; baca?: Meter } = {}): Promise<KeadaanAlat[]> {
  if (p.alatId && !p.alatId.length) return [];
  const tanggal = p.tanggal ?? hariIni();
  const saring = p.alatId ? sql`AND a.id IN (${sql.join(p.alatId.map((x) => sql`${x}::uuid`), sql`, `)})` : sql``;
  const unit = (await ex.execute(sql`
    SELECT a.id, a.kode, a.status, a.jenis_id AS "jenisId", j.nama AS jenis, j.pola, a.merek, a.tipe,
      GREATEST(a.hour_meter, p.hm, LEAST(p.hm_keluar, a.hour_meter) + p.jam, ${p.baca?.hourMeter ?? null}::numeric)::float8 AS meter, GREATEST(a.kilometer, ${p.baca?.kilometer ?? null}::int) AS kilometer,
      a.hm_tambah::float8 AS "hmTambah", a.km_tambah AS "kmTambah", a.hm_awal::float8 AS "hmAwal", a.km_awal AS "kmAwal",
      (COALESCE(a.siap_pakai_pada, a.created_at) + interval '7 hours')::date::text AS sejak, GREATEST(a.meter_pada, p.tanggal)::text AS "meterPada",
      p.kontrak_id AS "kontrakId", p.pelanggan, p.tempat, w.id AS "woId", w.nomor AS "woNomor"
    FROM alat a JOIN jenis_alat j ON j.id = a.jenis_id
    LEFT JOIN perintah_kerja w ON w.alat_id = a.id AND w.status = 'buka'
    LEFT JOIN LATERAL (
      SELECT k.id AS kontrak_id, k.pelanggan, COALESCE((SELECT pr.nama FROM proyek pr WHERE pr.id = k.proyek_id), NULLIF(k.alamat, '')) AS tempat,
        (SELECT s.hour_meter FROM serah_unit s JOIN serah_terima b ON b.id = s.serah_id WHERE s.kontrak_unit_id = u.id AND b.arah = 'keluar' LIMIT 1) AS hm_keluar,
        (SELECT MAX(t.hm_akhir) FROM timesheet_sewa t WHERE t.kontrak_unit_id = u.id) AS hm,
        (SELECT SUM(t.jam_kerja) FROM timesheet_sewa t WHERE t.kontrak_unit_id = u.id) AS jam,
        (SELECT MAX(t.tanggal) FROM timesheet_sewa t WHERE t.kontrak_unit_id = u.id AND t.jam_kerja > 0) AS tanggal
      FROM kontrak_unit u JOIN kontrak_sewa k ON k.id = u.kontrak_id WHERE u.alat_id = a.id AND u.status = 'keluar' AND u.tunggal LIMIT 1) p ON true
    WHERE a.jumlah > 0 ${saring} ORDER BY a.kode`)) as unknown as BarisKeadaan[];
  if (!unit.length) return [];
  const jadwal = await ex.select().from(jadwalServis).where(inArray(jadwalServis.jenisId, [...new Set(unit.map((u) => u.jenisId))]))
    .orderBy(sql`${jadwalServis.tiapJam} NULLS LAST`, sql`${jadwalServis.tiapKm} NULLS LAST`, jadwalServis.tiapHari, jadwalServis.nama);
  const terakhir = jadwal.length ? await ex.selectDistinctOn([perintahKerja.alatId, woJadwal.jadwalId], {
    alatId: perintahKerja.alatId, jadwalId: woJadwal.jadwalId, jam: perintahKerja.jamTotal, km: perintahKerja.kmTotal, tanggal: perintahKerja.selesai, nomor: perintahKerja.nomor,
  }).from(woJadwal).innerJoin(perintahKerja, eq(perintahKerja.id, woJadwal.woId))
    .where(and(eq(perintahKerja.status, 'selesai'), p.alatId ? inArray(perintahKerja.alatId, p.alatId) : undefined))
    .orderBy(perintahKerja.alatId, woJadwal.jadwalId, sql`${perintahKerja.selesai} DESC`, sql`${perintahKerja.createdAt} DESC`) : [];
  const batasMeter = geserHari(tanggal, -BATAS_METER_LAMA);
  return unit.map((u) => {
    const jam = u.meter === null ? null : bulatJam(u.meter + u.hmTambah);
    const km = u.kilometer === null ? null : u.kilometer + u.kmTambah;
    const milik = jadwal.filter((j) => j.jenisId === u.jenisId).map(({ id, nama, tiapJam, tiapKm, tiapHari }): JadwalAlat => {
      const aturan = { nama, tiapJam, tiapKm, tiapHari };
      const t = terakhir.find((x) => x.alatId === u.id && x.jadwalId === id);
      return {
        id, ...aturan, aturan: tulisAturan(aturan), terakhir: t ? { tanggal: t.tanggal!, nomor: t.nomor } : null,
        ...hitungServis(aturan, { jam: t?.jam ?? u.hmAwal, km: t?.km ?? u.kmAwal, tanggal: t?.tanggal ?? u.sejak }, { jam, km, tanggal }),
      };
    });
    // Meter hanya bergerak bila alat dipakai, jadi yang menganggur di gudang tidak diingatkan
    const bermeter = u.status === 'disewa' && milik.some((j) => j.tiapJam !== null || j.tiapKm !== null);
    return { ...u, jam, km, jadwal: milik, keadaan: terparah(milik.map((j) => j.status)), meterLama: bermeter && (u.meterPada === null || u.meterPada < batasMeter) };
  });
}

/** Servis yang sudah lewat saat alat akan keluar, dihitung dengan meter yang baru dibaca. Kosong = tidak ada. */
export async function servisLewat(ex: Executor, alatId: string, tanggal: string, baca: Meter): Promise<string> {
  const [a] = await keadaanServis(ex, { alatId: [alatId], tanggal, baca });
  return (a?.jadwal ?? []).filter((j) => j.status === 'lewat').map((j) => `${j.nama} ${j.teks}`).join(', ');
}

// ---------- Meter ----------

/**
 * Meter tidak boleh mundur dari kartu alat maupun timesheet yang sedang berjalan. Alat wajib sudah dikunci.
 * Catatan yang menyusul untuk tanggal lalu boleh lebih kecil dari angka yang dibaca sesudahnya.
 */
async function bacaMeter(tx: Tx, a: AlatTerkunci, b: Meter, tanggal = hariIni()): Promise<Meter> {
  const menyusul = a.meterPada !== null && a.meterPada > tanggal;
  wajibAngkaMeter(b);
  if (a.jenis.pola !== 'unit' && (b.hourMeter !== null || b.kilometer !== null)) throw new BusinessError(`${a.kode} dicatat per jumlah dan tidak punya meter`);
  const hourMeter = b.hourMeter === null ? null : bulatJam(b.hourMeter);
  if (hourMeter !== null) {
    const [t] = await tx.select({ hm: sql<number | null>`MAX(${timesheetSewa.hmAkhir})::float8` }).from(timesheetSewa).innerJoin(kontrakUnit, eq(kontrakUnit.id, timesheetSewa.kontrakUnitId))
      .where(and(eq(kontrakUnit.alatId, a.id), eq(kontrakUnit.status, 'keluar'), lte(timesheetSewa.tanggal, tanggal)));
    const batas = Math.max((!menyusul && a.hourMeter) || 0, t.hm ?? 0);
    if (hourMeter < batas) throw new BusinessError(`Hour meter ${a.kode} tidak boleh lebih kecil dari ${batas.toLocaleString('id-ID')}. Bila meternya diganti, catat di Ganti meter.`);
  }
  if (!menyusul && b.kilometer !== null && b.kilometer < (a.kilometer ?? 0)) throw new BusinessError(`Kilometer ${a.kode} tidak boleh lebih kecil dari ${a.kilometer!.toLocaleString('id-ID')}. Bila meternya diganti, catat di Ganti meter.`);
  return { hourMeter, kilometer: b.kilometer };
}
/** Tulis hasil `bacaMeter` ke kartu bila memang yang terbaru, dan kembalikan umur totalnya pada tanggal itu. */
async function simpanMeter(tx: Tx, a: AlatTerkunci, m: Meter, tanggal: string) {
  const ganti = tanggal < hariIni() ? await tx.select({ jenis: gantiMeter.jenis, n: sql<number>`SUM(${gantiMeter.lama} - ${gantiMeter.baru})::float8` }).from(gantiMeter)
    .where(and(eq(gantiMeter.alatId, a.id), sql`(${gantiMeter.pada} + interval '7 hours')::date > ${tanggal}::date`)).groupBy(gantiMeter.jenis) : [];
  const sesudah = (jenis: string) => ganti.find((g) => g.jenis === jenis)?.n;
  const terbaru = (n: number | null, kartu: number | null, jenis: string) => (n !== null && sesudah(jenis) === undefined && n >= (kartu ?? 0) ? n : null);
  const kartu = { hourMeter: terbaru(m.hourMeter, a.hourMeter, 'jam'), kilometer: terbaru(m.kilometer, a.kilometer, 'km') };
  if (kartu.hourMeter !== null || kartu.kilometer !== null) await tx.update(alat).set(setMeter(kartu, tanggal)).where(eq(alat.id, a.id));
  return { jam: m.hourMeter === null ? null : bulatJam(m.hourMeter + a.hmTambah - (sesudah('jam') ?? 0)), km: m.kilometer === null ? null : m.kilometer + a.kmTambah - (sesudah('km') ?? 0) };
}
async function wajibAlat(tx: Tx, id: string, dimiliki = true) {
  const a = (await kunciAlat(tx, [id])).get(id);
  if (!a) throw new BusinessError('Unit tidak ditemukan', 404);
  if (dimiliki && a.jumlah === 0) throw new BusinessError(`${a.kode} sudah ${a.status}`, 409);
  return a;
}

export async function catatMeter(tx: Tx, alatId: string, p: Meter, pelaku: Pelaku) {
  const a = await wajibAlat(tx, alatId);
  if (p.hourMeter === null && p.kilometer === null) throw new BusinessError('Isi hour meter atau kilometer');
  const m = await bacaMeter(tx, a, p);
  await tx.update(alat).set(setMeter(m, hariIni())).where(eq(alat.id, a.id));
  await catat(tx, pelaku, 'METER_ALAT', `${a.kode}: ${[m.hourMeter !== null && `${m.hourMeter.toLocaleString('id-ID')} jam`, m.kilometer !== null && `${m.kilometer.toLocaleString('id-ID')} km`].filter(Boolean).join(', ')}`);
}

/** Meter diganti: umur total alat tidak berubah, jadi jadwal servis tetap benar. */
export async function catatGantiMeter(tx: Tx, alatId: string, p: { jenis: string; lama: number; baru: number; alasan: string }, pelaku: Pelaku) {
  const a = await wajibAlat(tx, alatId);
  if (p.jenis !== 'jam' && p.jenis !== 'km') throw new BusinessError('Pilih hour meter atau kilometer');
  if (a.status === 'disewa') throw new BusinessError(`${a.kode} sedang disewa. Ganti meter dicatat setelah alat kembali, agar jam sewanya tidak kacau.`, 409);
  if (!p.alasan) throw new BusinessError('Alasan wajib diisi');
  const jam = p.jenis === 'jam';
  const baca = (n: number): Meter => ({ hourMeter: jam ? n : null, kilometer: jam ? null : n });
  wajibAngkaMeter(baca(p.baru));
  const m = await bacaMeter(tx, a, baca(p.lama));
  const lama = (jam ? m.hourMeter : m.kilometer)!;
  const baru = jam ? bulatJam(p.baru) : p.baru;
  await tx.update(alat).set({
    ...setMeter(m, hariIni()),
    ...(jam ? { hourMeter: baru, hmTambah: bulatJam(a.hmTambah + lama - baru) } : { kilometer: baru, kmTambah: a.kmTambah + lama - baru }),
  }).where(eq(alat.id, a.id));
  await tx.insert(gantiMeter).values({ alatId: a.id, jenis: p.jenis, lama, baru, alasan: p.alasan.slice(0, 250), oleh: oleh(pelaku) });
  await catat(tx, pelaku, 'GANTI_METER_ALAT', `${a.kode}: ${jam ? 'hour meter' : 'kilometer'} ${lama.toLocaleString('id-ID')} diganti mulai ${baru.toLocaleString('id-ID')}. ${p.alasan}`);
}

/** Angka yang terlanjur salah ketik terlalu besar. Riwayat yang ikut memakai angka itu turut dibetulkan. */
export async function koreksiMeter(tx: Tx, alatId: string, p: { jenis: string; angka: number; alasan: string }, pelaku: Pelaku) {
  const a = await wajibAlat(tx, alatId);
  if (p.jenis !== 'jam' && p.jenis !== 'km') throw new BusinessError('Pilih hour meter atau kilometer');
  if (!p.alasan) throw new BusinessError('Alasan wajib diisi');
  const jam = p.jenis === 'jam';
  wajibAngkaMeter({ hourMeter: jam ? p.angka : null, kilometer: jam ? null : p.angka });
  const angka = jam ? bulatJam(p.angka) : p.angka;
  const lama = jam ? a.hourMeter : a.kilometer;
  if (lama === null || angka >= lama) throw new BusinessError(`Angka yang benar harus lebih kecil dari ${(lama ?? 0).toLocaleString('id-ID')}. Angka yang lebih besar dicatat di Isi meter.`);
  if (jam) {
    const [t] = await tx.select({ hm: sql<number | null>`MAX(${timesheetSewa.hmAkhir})::float8` }).from(timesheetSewa).innerJoin(kontrakUnit, eq(kontrakUnit.id, timesheetSewa.kontrakUnitId)).where(and(eq(kontrakUnit.alatId, a.id), eq(kontrakUnit.status, 'keluar')));
    if (t.hm !== null && angka < t.hm) throw new BusinessError(`Timesheet ${a.kode} sudah mencatat ${t.hm.toLocaleString('id-ID')}. Perbaiki timesheetnya dulu.`, 409);
    const total = bulatJam(angka + a.hmTambah);
    await tx.update(alat).set({ hourMeter: angka, hmAwal: sql`LEAST(${alat.hmAwal}, ${total}::numeric)` }).where(eq(alat.id, a.id));
    await tx.update(perintahKerja).set({ jamTotal: total, hourMeter: sql`CASE WHEN ${perintahKerja.hourMeter} IS NULL THEN NULL ELSE ${angka}::numeric END` }).where(and(eq(perintahKerja.alatId, a.id), gt(perintahKerja.jamTotal, total)));
    await tx.update(bbmAlat).set({ jamTotal: total }).where(and(eq(bbmAlat.alatId, a.id), gt(bbmAlat.jamTotal, total)));
  } else {
    const total = angka + a.kmTambah;
    await tx.update(alat).set({ kilometer: angka, kmAwal: sql`LEAST(${alat.kmAwal}, ${total}::int)` }).where(eq(alat.id, a.id));
    await tx.update(perintahKerja).set({ kmTotal: total, kilometer: sql`CASE WHEN ${perintahKerja.kilometer} IS NULL THEN NULL ELSE ${angka}::int END` }).where(and(eq(perintahKerja.alatId, a.id), gt(perintahKerja.kmTotal, total)));
  }
  await catat(tx, pelaku, 'KOREKSI_METER_ALAT', `${a.kode}: ${jam ? 'hour meter' : 'kilometer'} ${lama.toLocaleString('id-ID')} dibetulkan menjadi ${angka.toLocaleString('id-ID')}. ${p.alasan}`);
}

// ---------- Perintah kerja ----------

export interface BukaWo { alatId: string; jenis: string; keluhan: string; mekanik: string; mulai: string; jadwalId: string[]; penanggung: string; foto: FotoSiap[] }

async function wajibJadwal(tx: Tx, jenisId: number, id: string[]) {
  const semua = await tx.select().from(jadwalServis).where(eq(jadwalServis.jenisId, jenisId));
  const dipilih = semua.filter((j) => id.includes(j.id));
  if (dipilih.length !== new Set(id).size) throw new BusinessError('Jadwal servis tidak ditemukan. Muat ulang halaman.', 404);
  return { dipilih, ada: semua.length > 0 };
}

/** Alat di gudang menjadi Servis dan tidak bisa keluar; alat yang sedang disewa tetap Disewa karena dikerjakan di tempat penyewa. */
export async function bukaWo(tx: Tx, p: BukaWo, pelaku: Pelaku, inspeksi?: { kontrakUnitId: string }): Promise<{ id: string; nomor: string }> {
  const a = await wajibAlat(tx, p.alatId);
  if (!Object.hasOwn(JENIS_WO, p.jenis)) throw new BusinessError('Pilih jenis pekerjaan');
  if (!tanggalSah(p.mulai) || p.mulai > hariIni()) throw new BusinessError('Tanggal mulai tidak valid atau di masa depan');
  if (p.penanggung !== 'pemilik' && p.penanggung !== 'penyewa') throw new BusinessError('Pilih penanggung biaya');
  if (p.jenis !== 'rutin' && !p.keluhan) throw new BusinessError('Isi keluhan atau masalahnya');
  const [ada] = await tx.select({ nomor: perintahKerja.nomor }).from(perintahKerja).where(and(eq(perintahKerja.alatId, a.id), eq(perintahKerja.status, 'buka'))).limit(1);
  if (ada) throw new BusinessError(`${a.kode} masih dikerjakan di ${ada.nomor}`, 409);
  const { dipilih } = await wajibJadwal(tx, a.jenisId, p.jadwalId);
  const [sewa] = inspeksi ? [{ id: inspeksi.kontrakUnitId }]
    : await tx.select({ id: kontrakUnit.id }).from(kontrakUnit).where(and(eq(kontrakUnit.alatId, a.id), eq(kontrakUnit.status, 'keluar'), eq(kontrakUnit.tunggal, true))).limit(1);
  if (p.penanggung === 'penyewa' && !sewa) throw new BusinessError(`${a.kode} tidak sedang disewa, jadi biayanya ditanggung sendiri`);
  const nomor = await nomorUrut(tx, 'WO');
  const [w] = await tx.insert(perintahKerja).values({
    nomor, alatId: a.id, jenis: p.jenis as JenisWo, keluhan: p.keluhan.slice(0, 500), mekanik: p.mekanik.slice(0, 100), mulai: p.mulai, penanggung: p.penanggung,
    kontrakUnitId: sewa?.id ?? null, dariInspeksi: Boolean(inspeksi), oleh: oleh(pelaku),
  }).returning({ id: perintahKerja.id });
  if (dipilih.length) await tx.insert(woJadwal).values(dipilih.map((j) => ({ woId: w.id, jadwalId: j.id })));
  await simpanFoto(tx, w.id, p.foto);
  if (a.jenis.pola === 'unit' && (a.status === 'tersedia' || a.status === 'disiapkan')) await tx.update(alat).set({ status: 'servis' }).where(eq(alat.id, a.id));
  await catat(tx, pelaku, 'BUKA_WO', `${nomor} ${a.kode}: ${JENIS_WO[p.jenis as JenisWo]}${p.keluhan ? `, ${p.keluhan}` : ''}`);
  return { id: w.id, nomor };
}

/** Kunci alat lebih dulu, lalu perintah kerjanya. */
async function kunciWo(tx: Tx, id: string) {
  const [cari] = await tx.select({ alatId: perintahKerja.alatId }).from(perintahKerja).where(eq(perintahKerja.id, id)).limit(1);
  if (!cari) throw new BusinessError('Perintah kerja tidak ditemukan', 404);
  const a = await wajibAlat(tx, cari.alatId, false);
  const [w] = await tx.select().from(perintahKerja).where(eq(perintahKerja.id, id)).for('update').limit(1);
  return { a, w };
}
const wajibBuka = (w: { nomor: string; status: string }) => {
  if (w.status !== 'buka') throw new BusinessError(`${w.nomor} sudah ${w.status}`, 409);
};
/** Unit yang belum pernah ditandai siap pakai kembali ke persiapan, agar penyusutannya tetap dimulai dengan benar. */
const keluarDariServis = async (tx: Tx, a: AlatTerkunci) => {
  if (a.status === 'servis') await tx.update(alat).set({ status: a.siapPakaiPada ? 'tersedia' : 'disiapkan' }).where(eq(alat.id, a.id));
};

export interface SelesaiWo extends Meter { selesai: string; tindakan: string; mekanik: string; jadwalId: string[]; foto: FotoSiap[] }
export async function selesaikanWo(tx: Tx, id: string, p: SelesaiWo, pelaku: Pelaku) {
  const { a, w } = await kunciWo(tx, id);
  wajibBuka(w);
  if (!tanggalSah(p.selesai) || p.selesai < w.mulai || p.selesai > hariIni()) throw new BusinessError(`Tanggal selesai harus antara ${formatTanggal(w.mulai)} dan hari ini`);
  if (!p.tindakan) throw new BusinessError('Isi pekerjaan yang dilakukan');
  const { dipilih, ada } = await wajibJadwal(tx, a.jenisId, p.jadwalId);
  if (w.jenis === 'rutin' && ada && !dipilih.length) throw new BusinessError('Centang servis yang sudah dikerjakan');
  const m = await bacaMeter(tx, a, p, p.selesai);
  if (a.jenis.pola === 'unit') { // tanpa angka ini servis berikutnya tidak bisa dihitung
    if (m.hourMeter === null && dipilih.some((j) => j.tiapJam !== null)) throw new BusinessError('Hour meter saat servis wajib diisi');
    if (m.kilometer === null && dipilih.some((j) => j.tiapKm !== null)) throw new BusinessError('Kilometer saat servis wajib diisi');
  }
  await tx.delete(woJadwal).where(eq(woJadwal.woId, id));
  if (dipilih.length) await tx.insert(woJadwal).values(dipilih.map((j) => ({ woId: id, jadwalId: j.id })));
  const total = await simpanMeter(tx, a, m, p.selesai);
  await tx.update(perintahKerja).set({
    status: 'selesai', selesai: p.selesai, tindakan: p.tindakan.slice(0, 1000), mekanik: (p.mekanik || w.mekanik).slice(0, 100), hourMeter: m.hourMeter, kilometer: m.kilometer,
    // Tanpa angka baru dipakai angka kartu, agar jarak jam yang ditambahkan ke jadwal nanti tidak dihitung dari awal
    jamTotal: total.jam ?? (a.hourMeter === null ? null : bulatJam(a.hourMeter + a.hmTambah)), kmTotal: total.km ?? (a.kilometer === null ? null : a.kilometer + a.kmTambah), ditutupOleh: oleh(pelaku),
  }).where(eq(perintahKerja.id, id));
  await simpanFoto(tx, id, p.foto);
  await keluarDariServis(tx, a);
  await catat(tx, pelaku, 'SELESAI_WO', `${w.nomor} ${a.kode}: ${dipilih.map((j) => j.nama).join(', ') || JENIS_WO[w.jenis]}. ${p.tindakan}`);
}

export async function batalkanWo(tx: Tx, id: string, alasan: string, pelaku: Pelaku) {
  const { a, w } = await kunciWo(tx, id);
  wajibBuka(w);
  if (!alasan) throw new BusinessError('Alasan wajib diisi');
  const [suku] = await tx.select({ id: woSuku.id }).from(woSuku).where(and(eq(woSuku.woId, id), isNull(woSuku.batalPada))).limit(1);
  const [jasa] = await tx.select({ id: woJasa.id }).from(woJasa).where(and(eq(woJasa.woId, id), isNull(woJasa.batalPada))).limit(1);
  if (suku || jasa) throw new BusinessError('Batalkan dulu suku cadang dan jasa yang sudah dicatat');
  if (w.ditagih > 0) throw new BusinessError('Hapus dulu tagihan ke penyewa');
  await tx.update(perintahKerja).set({ status: 'batal', tindakan: alasan.slice(0, 1000), ditutupOleh: oleh(pelaku) }).where(eq(perintahKerja.id, id));
  await keluarDariServis(tx, a);
  await catat(tx, pelaku, 'BATAL_WO', `${w.nomor} ${a.kode}: ${alasan}`);
}

// ---------- Suku cadang dan jasa ----------

/** Keluarkan barang dari stok dan kembalikan nilai modalnya. Harga dibaca setelah barisnya terkunci. */
async function ambilStok(tx: Tx, sku: string, qtyDasar: number, cabang: string) {
  await decrementStock(tx, sku, qtyDasar, cabang);
  const [b] = await tx.select({ harga: inventory.hargaBeli }).from(inventory).where(eq(inventory.sku, sku)).limit(1);
  return rp((Number(b.harga) || 0) * qtyDasar);
}

export async function tambahSuku(tx: Tx, woId: string, p: { sku: string; qty: number; satuan: string; isi: number | null; cabang: string }, pelaku: Pelaku) {
  const { a, w } = await kunciWo(tx, woId);
  wajibBuka(w);
  const b = await wajibBarang(tx, p.sku);
  const u = ukur(b, p);
  const nilai = await ambilStok(tx, b.sku, u.qtyDasar, p.cabang);
  const jurnalId = await posting(tx, {
    tanggal: new Date(), divisi: 'SEWA', cabang: p.cabang, sumber: 'SERVIS_ALAT', referensi: w.nomor, user: pelaku.nama,
    keterangan: `Suku cadang ${w.nomor} ${a.kode}: ${b.namaBarang} ${u.qty.toLocaleString('id-ID')} ${u.satuan}`,
    baris: [{ akun: AKUN.BEBAN_PEMELIHARAAN, debit: nilai }, { akun: AKUN.PERSEDIAAN, kredit: nilai }],
  });
  await tx.insert(woSuku).values({ woId, sku: b.sku, nama: b.namaBarang, qty: u.qty, satuan: u.satuan, qtyDasar: u.qtyDasar, nilai, cabang: p.cabang, jurnalId, oleh: oleh(pelaku) });
  await catat(tx, pelaku, 'SUKU_CADANG_WO', `${w.nomor} ${a.kode}: ${b.namaBarang} ${u.qty} ${u.satuan}`);
}

export async function batalkanSuku(tx: Tx, woId: string, id: string, pelaku: Pelaku) {
  const { a, w } = await kunciWo(tx, woId);
  wajibBuka(w);
  const [r] = await tx.update(woSuku).set({ batalPada: new Date() }).where(and(eq(woSuku.id, id), eq(woSuku.woId, woId), isNull(woSuku.batalPada))).returning();
  if (!r) throw new BusinessError('Suku cadang tidak ditemukan atau sudah dibatalkan', 409);
  await incrementStock(tx, r.sku, r.qtyDasar, r.cabang);
  if (r.jurnalId) await balikSatuJurnal(tx, r.jurnalId, `Batal suku cadang ${w.nomor}`, pelaku.nama);
  await catat(tx, pelaku, 'BATAL_SUKU_WO', `${w.nomor} ${a.kode}: ${r.nama} ${r.qty} ${r.satuan} kembali ke stok`);
}

/** Nota bengkel sering datang belakangan, jadi jasa boleh dicatat setelah perintah kerja selesai. */
export async function tambahJasa(tx: Tx, woId: string, p: { bengkel: string; uraian: string; jumlah: number; tanggal: Date; metode: string; jatuhTempo: Date | null }, pelaku: Pelaku) {
  const { a, w } = await kunciWo(tx, woId);
  if (w.status === 'batal') throw new BusinessError(`${w.nomor} sudah batal`, 409);
  const bengkel = p.bengkel.trim().slice(0, 150);
  if (!bengkel) throw new BusinessError('Nama bengkel wajib diisi');
  const jumlah = wajibRupiah(p.jumlah, 'Biaya jasa', 1);
  wajibTanggal(p.tanggal);
  if (p.metode !== 'tunai' && p.metode !== 'transfer' && p.metode !== 'hutang') throw new BusinessError('Pilih tunai, transfer, atau hutang');
  let hutangId: string | null = null;
  if (p.metode === 'hutang') {
    const jatuhTempo = p.jatuhTempo ?? new Date(p.tanggal.getTime() + 30 * 86_400_000);
    if (Number.isNaN(jatuhTempo.getTime()) || tanggalWib(jatuhTempo) < tanggalWib(p.tanggal)) throw new BusinessError('Jatuh tempo tidak boleh sebelum tanggal jasa');
    const [h] = await tx.insert(hutangSupplier).values({
      supplier: bengkel, noFaktur: w.nomor, tanggal: p.tanggal, jatuhTempo, totalHutang: String(jumlah), sisaHutang: String(jumlah), status: 'belum_lunas', divisi: 'SEWA',
      catatan: `Jasa servis ${a.kode}${p.uraian ? `: ${p.uraian}` : ''}`,
    }).returning({ id: hutangSupplier.id });
    hutangId = h.id;
  }
  const jurnalId = await posting(tx, {
    tanggal: p.tanggal, divisi: 'SEWA', cabang: a.cabang, sumber: 'SERVIS_ALAT', referensi: w.nomor, keterangan: `Jasa ${bengkel} ${w.nomor} ${a.kode}`, user: pelaku.nama,
    baris: [{ akun: AKUN.BEBAN_PEMELIHARAAN, debit: jumlah }, { akun: p.metode === 'hutang' ? AKUN.HUTANG_USAHA : akunKas(p.metode), kredit: jumlah }],
  });
  await tx.insert(woJasa).values({ woId, bengkel, uraian: p.uraian.slice(0, 250), jumlah, tanggal: p.tanggal, metode: p.metode, hutangId, jurnalId, oleh: oleh(pelaku) });
  await catat(tx, pelaku, 'JASA_WO', `${w.nomor} ${a.kode}: ${bengkel} ${rupiah(jumlah)} (${p.metode})`);
}

export async function batalkanJasa(tx: Tx, woId: string, id: string, pelaku: Pelaku) {
  const { a, w } = await kunciWo(tx, woId);
  const [r] = await tx.update(woJasa).set({ batalPada: new Date() }).where(and(eq(woJasa.id, id), eq(woJasa.woId, woId), isNull(woJasa.batalPada))).returning();
  if (!r) throw new BusinessError('Jasa tidak ditemukan atau sudah dibatalkan', 409);
  if (r.hutangId) {
    const bisa = await hapusHutang(tx, r.hutangId, `Jasa ${w.nomor} dibatalkan`);
    if (!bisa) throw new BusinessError(`Hutang ke ${r.bengkel} sudah dibayar. Batalkan pembayarannya dulu di menu Hutang.`, 409);
  }
  if (r.jurnalId) await balikSatuJurnal(tx, r.jurnalId, `Batal jasa ${w.nomor}`, pelaku.nama);
  await catat(tx, pelaku, 'BATAL_JASA_WO', `${w.nomor} ${a.kode}: ${r.bengkel} ${rupiah(r.jumlah)}`);
}

/**
 * Biaya yang ditanggung penyewa ikut tagihan kontrak sebagai ganti rugi. Servis hasil pemeriksaan kembali tidak lewat sini
 * karena kerusakannya sudah ditagih dari berita acara.
 */
export async function tagihPenyewa(tx: Tx, woId: string, jumlah: number, pelaku: Pelaku) {
  wajibRupiah(jumlah, 'Tagihan ke penyewa');
  const [cari] = await tx.select({ kontrakId: kontrakUnit.kontrakId }).from(perintahKerja).innerJoin(kontrakUnit, eq(kontrakUnit.id, perintahKerja.kontrakUnitId)).where(eq(perintahKerja.id, woId)).limit(1);
  if (!cari) throw new BusinessError('Alat ini tidak sedang disewa saat dikerjakan', 409);
  const k = await kunciKontrak(tx, cari.kontrakId);
  const { a, w } = await kunciWo(tx, woId);
  if (w.status === 'batal') throw new BusinessError(`${w.nomor} sudah batal`, 409);
  if (w.dariInspeksi) throw new BusinessError('Kerusakan dari pemeriksaan kembali ditagih lewat berita acaranya', 409);
  if (k.status !== 'berjalan') throw new BusinessError('Kontraknya sudah selesai, tagihan tidak bisa diubah', 409);
  const unitId = w.kontrakUnitId!;
  const hitung = async (q: SQL) => Number(((await tx.execute(q)) as unknown as { n: number }[])[0].n);
  const terbit = await hitung(sql`SELECT COALESCE(SUM(${tagihanSewaBaris.total}), 0)::float8 AS n FROM ${tagihanSewaBaris} JOIN ${tagihanSewa} ON ${tagihanSewa.id} = ${tagihanSewaBaris.tagihanId}
    WHERE ${tagihanSewaBaris.kontrakUnitId} = ${unitId} AND ${tagihanSewaBaris.jenis} = 'ganti' AND NOT ${tagihanSewaBaris.manual} AND ${tagihanSewa.status} = 'terbit'`);
  const temuan = await hitung(sql`SELECT COALESCE(SUM(${temuanSewa.biaya}), 0)::float8 AS n FROM ${temuanSewa} JOIN ${serahUnit} ON ${serahUnit.id} = ${temuanSewa.serahUnitId} WHERE ${serahUnit.kontrakUnitId} = ${unitId} AND ${temuanSewa.golongan} = 'baru'`);
  const woLain = await hitung(sql`SELECT COALESCE(SUM(${perintahKerja.ditagih}), 0)::float8 AS n FROM ${perintahKerja} WHERE ${perintahKerja.kontrakUnitId} = ${unitId} AND ${perintahKerja.id} <> ${woId}`);
  if (temuan + woLain + jumlah < terbit) throw new BusinessError(`Sudah terbit di tagihan ${rupiah(terbit)}. Batalkan tagihannya dulu bila ingin menurunkan.`, 409);
  await tx.update(perintahKerja).set({ ditagih: jumlah, penanggung: jumlah > 0 ? 'penyewa' : 'pemilik' }).where(eq(perintahKerja.id, woId));
  await catat(tx, pelaku, 'TAGIH_WO', `${w.nomor} ${a.kode}: ditagih ke ${k.pelanggan} ${rupiah(jumlah)}`);
  await siapkanAkhir(tx, k.id, pelaku.nama);
}

// ---------- BBM ----------

export interface BbmInput { tanggal: string; liter: number; hourMeter: number | null; asal: string; sku: string | null; cabang: string; jumlah: number; metode: string }

export async function catatBbm(tx: Tx, alatId: string, p: BbmInput, pelaku: Pelaku) {
  const a = await wajibAlat(tx, alatId);
  if (a.jenis.pola !== 'unit') throw new BusinessError('BBM dicatat untuk alat per unit');
  if (!tanggalSah(p.tanggal) || p.tanggal > hariIni()) throw new BusinessError('Tanggal tidak valid atau di masa depan');
  if (!Object.hasOwn(ASAL_BBM, p.asal)) throw new BusinessError('Pilih asal BBM');
  const liter = rp(p.liter);
  if (!(liter > 0) || liter > 100_000) throw new BusinessError('Isi jumlah liter');
  const asal = p.asal as AsalBbm;
  const m = await bacaMeter(tx, a, { hourMeter: p.hourMeter, kilometer: null }, p.tanggal);
  const tanggal = wajibTanggal(new Date(`${p.tanggal}T00:00:00+07:00`));
  let nilai = 0;
  let lawan: string = AKUN.PERSEDIAAN;
  let stok: { sku: string; qtyDasar: number; cabang: string } | null = null;
  if (asal === 'stok') {
    const b = await wajibBarang(tx, p.sku ?? '');
    if ((b.satuanDasar || '').toLowerCase() !== 'liter') throw new BusinessError(`${b.namaBarang} tidak dihitung per liter. Pilih barang BBM dengan satuan dasar liter.`);
    if (!Number.isInteger(liter)) throw new BusinessError('BBM dari stok diambil dalam liter bulat');
    stok = { sku: b.sku, qtyDasar: liter, cabang: p.cabang };
    nilai = await ambilStok(tx, b.sku, liter, p.cabang);
  } else if (asal === 'beli') {
    nilai = wajibRupiah(p.jumlah, 'Harga BBM', 1);
    if (p.metode !== 'tunai' && p.metode !== 'transfer') throw new BusinessError('Pilih tunai atau transfer');
    lawan = akunKas(p.metode);
  }
  const jurnalId = await posting(tx, {
    tanggal: asal === 'stok' ? new Date() : tanggal, divisi: 'SEWA', cabang: stok?.cabang ?? a.cabang, sumber: 'BBM_ALAT', referensi: a.kode, keterangan: `BBM ${a.kode} ${liter.toLocaleString('id-ID')} liter`, user: pelaku.nama,
    baris: [{ akun: AKUN.BEBAN_TRANSPORT, debit: nilai }, { akun: lawan, kredit: nilai }],
  });
  const { jam } = await simpanMeter(tx, a, m, p.tanggal);
  await tx.insert(bbmAlat).values({ alatId, tanggal: p.tanggal, liter, jamTotal: jam, asal, ...stok, nilai, metode: asal === 'beli' ? p.metode : null, jurnalId, oleh: oleh(pelaku) });
  await catat(tx, pelaku, 'BBM_ALAT', `${a.kode}: ${liter} liter, ${ASAL_BBM[asal]}`);
}

export async function batalkanBbm(tx: Tx, alatId: string, id: string, pelaku: Pelaku, bolehUang: boolean) {
  const [r] = await tx.select({ b: bbmAlat, kode: alat.kode }).from(bbmAlat).innerJoin(alat, eq(alat.id, bbmAlat.alatId))
    .where(and(eq(bbmAlat.id, id), eq(bbmAlat.alatId, alatId), isNull(bbmAlat.batalPada))).for('update', { of: bbmAlat }).limit(1);
  if (!r) throw new BusinessError('Catatan BBM tidak ditemukan atau sudah dibatalkan', 409);
  if (r.b.asal === 'beli' && !bolehUang) throw new BusinessError('BBM yang dibeli hanya bisa dibatalkan Finance atau pimpinan', 403);
  await tx.update(bbmAlat).set({ batalPada: new Date() }).where(eq(bbmAlat.id, id));
  if (r.b.sku) await incrementStock(tx, r.b.sku, r.b.qtyDasar!, r.b.cabang!);
  if (r.b.jurnalId) await balikSatuJurnal(tx, r.b.jurnalId, `Batal BBM ${r.kode}`, pelaku.nama);
  await catat(tx, pelaku, 'BATAL_BBM_ALAT', `${r.kode}: ${r.b.liter} liter ${formatTanggal(r.b.tanggal)}`);
}

// ---------- Jadwal di Templat ----------

export interface JadwalInput { id: string | null; nama: string; tiapJam: number | null; tiapKm: number | null; tiapHari: number | null }
/** Baris lama diperbarui, bukan dibuat ulang, agar riwayat servisnya tetap terhubung. */
export async function simpanJadwal(tx: Tx, jenisId: number, baris: JadwalInput[]) {
  if (baris.length > 20) throw new BusinessError('Paling banyak 20 jadwal servis');
  const bersih = baris.map((b) => {
    const nama = b.nama.trim().slice(0, 100);
    if (!nama) throw new BusinessError('Nama servis wajib diisi');
    for (const n of [b.tiapJam, b.tiapKm, b.tiapHari]) if (n !== null && (!Number.isInteger(n) || n < 1 || n > 1_000_000)) throw new BusinessError(`${nama}: jarak servis harus bilangan bulat lebih dari 0`);
    if (b.tiapJam === null && b.tiapKm === null && b.tiapHari === null) throw new BusinessError(`${nama}: isi jarak jam, km, atau hari`);
    return { id: b.id, nama, tiapJam: b.tiapJam, tiapKm: b.tiapKm, tiapHari: b.tiapHari };
  });
  if (new Set(bersih.map((b) => b.nama.toLowerCase())).size !== bersih.length) throw new BusinessError('Ada nama servis yang sama');
  const [j] = await tx.select({ id: jenisAlat.id }).from(jenisAlat).where(eq(jenisAlat.id, jenisId)).for('update').limit(1);
  if (!j) throw new BusinessError('Jenis alat tidak ditemukan', 404);
  const lama = await tx.select().from(jadwalServis).where(eq(jadwalServis.jenisId, jenisId));
  if (bersih.some((b) => b.id && !lama.some((x) => x.id === b.id))) throw new BusinessError('Jadwal servis sudah berubah. Muat ulang halaman.', 409);
  const buang = lama.filter((x) => !bersih.some((b) => b.id === x.id)).map((x) => x.id);
  if (buang.length) await tx.delete(jadwalServis).where(inArray(jadwalServis.id, buang));
  // Dua nama yang bertukar tidak boleh bentrok di tengah jalan
  for (const b of bersih) if (b.id && lama.find((x) => x.id === b.id)!.nama !== b.nama) await tx.update(jadwalServis).set({ nama: b.id }).where(eq(jadwalServis.id, b.id));
  for (const { id, ...isi } of bersih) {
    if (id) await tx.update(jadwalServis).set(isi).where(eq(jadwalServis.id, id));
    else await tx.insert(jadwalServis).values({ jenisId, ...isi });
  }
}

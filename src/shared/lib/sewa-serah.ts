import { and, asc, desc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import { alat, dokumenAlat, fotoSewa, jadwalKirim, kontrakSewa, kontrakUnit, operatorAlat, serahTerima, serahUnit, temuanSewa, timesheetSewa } from '@/shared/lib/db/schema';
import { lepasAlat, tanggalSah, wajibRupiah, type Executor, type Tx } from '@/shared/lib/alat';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { catatPindai } from '@/shared/lib/pindai';
import { geserHari, GOLONGAN, SEBAB_HENTI, type Golongan, type SebabHenti } from '@/shared/lib/sewa-hitung';
import { catat, hariIni, kunciAlat, kunciKontrak, mintaIzin, nomorKontrak, tulisAdendum, unitKontrak, wajibBelumDitagih, wajibBerjalan, wajibOperator, wajibTersedia, type PelakuSewa } from '@/shared/lib/sewa-kontrak';
import { saldoTitipan, siapkanAkhir } from '@/shared/lib/sewa-tagihan';
import { BusinessError } from '@/shared/lib/stock';
import { formatTanggal } from '@/shared/lib/utils';
import { keWebp } from '@/shared/lib/webp';

// ============================================================
// Serah terima keluar dan masuk, inspeksi, timesheet, serta jadwal kirim dan jemput.
// Fungsi tulis wajib di dalam db.transaction. Foto dikonversi lebih dulu dengan siapkanFoto, di luar transaksi.
// ============================================================

export interface FotoSiap { jenis: 'foto' | 'ttd_petugas' | 'ttd_penyewa'; data: Buffer }
const MAKS_FOTO_UNIT = 4;
export const MAKS_FOTO_SERAH = 20;

/** Foto kondisi dan tanda tangan kiriman browser menjadi WebP kecil. Berurutan agar memori server tetap rendah. */
export async function siapkanFoto(mentah: unknown, jenis: FotoSiap['jenis'], maks = MAKS_FOTO_UNIT): Promise<FotoSiap[]> {
  const daftar = mentah === undefined || mentah === null ? [] : mentah;
  if (!Array.isArray(daftar) || daftar.length > maks) throw new BusinessError(`Paling banyak ${maks} foto`);
  const hasil: FotoSiap[] = [];
  for (const f of daftar) {
    if (typeof f !== 'string' || f.length > 1_500_000) throw new BusinessError('Foto tidak valid atau terlalu besar');
    const w = await keWebp(f, jenis === 'foto' ? { lebar: 1000, tinggi: 1000, fit: 'inside', mutu: 70 } : { lebar: 500, tinggi: 250, fit: 'inside', mutu: 80 });
    hasil.push({ jenis, data: Buffer.from(w.slice(w.indexOf(',') + 1), 'base64') });
  }
  return hasil;
}
const simpanFoto = async (tx: Tx, refId: string, foto: FotoSiap[]) => {
  if (foto.length) await tx.insert(fotoSewa).values(foto.map((f) => ({ refId, ...f })));
};

// ---------- Serah terima ----------

export interface BarisSerah {
  kontrakUnitId: string; jumlah: number;
  /** Hanya saat masuk: yang dilaporkan hilang dan tidak ikut kembali. */
  hilang: number;
  hourMeter: number | null; kilometer: number | null; bbm: number | null; periksa: { nama: string; baik: boolean }[]; perlengkapan: { nama: string; ada: number }[]; catatan: string; foto: FotoSiap[];
}
export interface SerahInput { tanggal: string; penerima: string; catatan: string; ttd: FotoSiap[]; baris: BarisSerah[]; izin: string | null }

function wajibMeter(b: BarisSerah) {
  if (b.hourMeter !== null && !(b.hourMeter >= 0 && b.hourMeter <= 10_000_000)) throw new BusinessError('Hour meter tidak valid');
  if (b.kilometer !== null && !(Number.isInteger(b.kilometer) && b.kilometer >= 0 && b.kilometer <= 10_000_000)) throw new BusinessError('Kilometer tidak valid');
  if (b.bbm !== null && !(Number.isInteger(b.bbm) && b.bbm >= 0 && b.bbm <= 100)) throw new BusinessError('Isi BBM harus 0 sampai 100 persen');
}
function wajibIsi(p: SerahInput) {
  if (!tanggalSah(p.tanggal) || p.tanggal > hariIni()) throw new BusinessError('Tanggal serah terima tidak valid atau di masa depan');
  if (!p.penerima) throw new BusinessError('Nama wakil penyewa wajib diisi');
  if (!p.ttd.some((t) => t.jenis === 'ttd_petugas') || !p.ttd.some((t) => t.jenis === 'ttd_penyewa')) throw new BusinessError('Tanda tangan petugas dan penyewa wajib diisi');
  if (!p.baris.length) throw new BusinessError('Pilih alat yang diserahterimakan');
  if (new Set(p.baris.map((b) => b.kontrakUnitId)).size !== p.baris.length) throw new BusinessError('Alat yang sama dipilih dua kali');
  if (p.baris.reduce((s, b) => s + b.foto.length, 0) > MAKS_FOTO_SERAH) throw new BusinessError(`Paling banyak ${MAKS_FOTO_SERAH} foto sekali serah terima`);
  p.baris.forEach(wajibMeter);
}
const bersihPeriksa = (b: BarisSerah) => b.periksa.slice(0, 40).map((x) => ({ nama: x.nama.slice(0, 100), baik: x.baik }));

async function tulisSerah(tx: Tx, kontrakId: string, arah: 'keluar' | 'masuk', p: SerahInput, pelaku: PelakuSewa) {
  const nomor = await nomorUrut(tx, arah === 'keluar' ? 'BAK' : 'BAM');
  const [s] = await tx.insert(serahTerima).values({ nomor, kontrakId, arah, tanggal: p.tanggal, petugas: pelaku.nama.slice(0, 100), penerima: p.penerima.slice(0, 100), catatan: p.catatan.slice(0, 500) }).returning({ id: serahTerima.id });
  await simpanFoto(tx, s.id, p.ttd);
  return { id: s.id, nomor };
}

/** Alat meninggalkan gudang: mulai dihitung sewanya dari tanggal ini. Tiap baris keluar seluruh jumlahnya. */
export async function serahKeluar(tx: Tx, kontrakId: string, p: SerahInput, pelaku: PelakuSewa): Promise<{ nomor: string }> {
  wajibIsi(p);
  const k = await kunciKontrak(tx, kontrakId);
  if (k.status !== 'dipesan' && k.status !== 'berjalan') throw new BusinessError('Kontrak belum disetujui atau sudah selesai', 409);
  const unit = await unitKontrak(tx, kontrakId);
  const semua = await kunciAlat(tx, unit.map((u) => u.alatId));
  const dokumen = `Serah terima ${nomorKontrak(k)}`;
  const { deposit } = await saldoTitipan(tx, kontrakId);
  // Hanya sebelum alat pertama keluar; sesudahnya titipan bisa saja sudah dipakai membayar tagihan
  if (k.status === 'dipesan' && deposit < k.deposit) await mintaIzin(tx, 'Uang titipan belum diterima penuh', p.izin, pelaku, dokumen);
  const s = await tulisSerah(tx, kontrakId, 'keluar', p, pelaku);
  for (const b of p.baris) {
    const u = unit.find((x) => x.id === b.kontrakUnitId);
    if (!u || u.status !== 'dipesan') throw new BusinessError('Ada alat yang sudah keluar atau bukan bagian kontrak ini', 409);
    const a = semua.get(u.alatId)!;
    if (a.status !== 'tersedia') throw new BusinessError(`${a.kode} belum bisa keluar: ${a.status === 'inspeksi' ? 'baru kembali dan belum diperiksa' : a.status === 'servis' ? 'sedang servis' : a.status}`, 409);
    const selesai = u.selesai < p.tanggal ? p.tanggal : u.selesai;
    await wajibTersedia(tx, a, u.jumlah, p.tanggal, selesai, [u.id]);
    if (u.operatorId) await wajibOperator(tx, u.operatorId, p.tanggal, selesai, [u.id]);
    // Hari penggantian sudah dihitung di alat lama; tarif per jam memakai jam kerja nyata, jadi tidak perlu digeser
    const henti = unit.find((x) => x.id === u.penggantiDari)?.hentiPada;
    const tagihDari = henti && henti >= p.tanggal && u.satuan !== 'jam' ? geserHari(henti, 1) : p.tanggal;
    if (a.jenis.wajibK3) {
      const [k3] = await tx.select({ t: sql<string | null>`MAX(${dokumenAlat.berlakuSampai})::text` }).from(dokumenAlat).where(and(eq(dokumenAlat.alatId, a.id), sql`${dokumenAlat.jenis} ILIKE '%K3%'`));
      if (!k3.t || k3.t < p.tanggal) await mintaIzin(tx, `${a.kode}: surat K3 ${k3.t ? `habis ${formatTanggal(k3.t)}` : 'belum dicatat'}`, p.izin, pelaku, dokumen);
    }
    if (u.denganOperator && a.jenis.wajibLisensi) {
      const [o] = u.operatorId ? await tx.select().from(operatorAlat).where(eq(operatorAlat.id, u.operatorId)).limit(1) : [];
      const masalah = !o ? 'operator belum ditentukan' : !o.lisensiSampai ? `lisensi ${o.nama} belum dicatat` : o.lisensiSampai < p.tanggal ? `lisensi ${o.nama} habis ${formatTanggal(o.lisensiSampai)}` : '';
      if (masalah) await mintaIzin(tx, `${a.kode}: ${masalah}`, p.izin, pelaku, dokumen);
    }
    if (u.satuan === 'jam' && b.hourMeter === null) throw new BusinessError(`Hour meter ${a.kode} wajib diisi`);
    if (u.tunggal && b.hourMeter !== null && a.hourMeter !== null && b.hourMeter < a.hourMeter) throw new BusinessError(`Hour meter ${a.kode} tidak boleh mundur. Terakhir ${a.hourMeter.toLocaleString('id-ID')}.`);
    if (u.tunggal && b.kilometer !== null && a.kilometer !== null && b.kilometer < a.kilometer) throw new BusinessError(`Kilometer ${a.kode} tidak boleh mundur. Terakhir ${a.kilometer.toLocaleString('id-ID')}.`);
    const [su] = await tx.insert(serahUnit).values({
      serahId: s.id, kontrakUnitId: u.id, jumlah: u.jumlah, hourMeter: b.hourMeter, kilometer: b.kilometer, bbm: b.bbm, periksa: bersihPeriksa(b), catatan: b.catatan.slice(0, 500),
      perlengkapan: u.perlengkapan.filter((x) => !x.sku).map((x) => ({ nama: x.nama, jumlah: x.jumlah, ada: x.jumlah })),
    }).returning({ id: serahUnit.id });
    await simpanFoto(tx, su.id, b.foto);
    await tx.update(kontrakUnit).set({ status: 'keluar', keluarPada: p.tanggal, tagihDari, selesai, ...(p.tanggal < u.mulai ? { mulai: p.tanggal } : {}) }).where(eq(kontrakUnit.id, u.id));
    if (u.tunggal) {
      await catatPindai(tx, { kode: a.kode, kejadian: 'keluar', lokasiKode: null, proyekId: k.proyekId, tempat: k.alamat || k.pelanggan, titik: null }, pelaku);
      await tx.update(alat).set({ status: 'disewa', ...(b.hourMeter !== null ? { hourMeter: b.hourMeter } : {}), ...(b.kilometer !== null ? { kilometer: b.kilometer } : {}) }).where(eq(alat.id, a.id));
    }
  }
  await tx.update(kontrakSewa).set({ status: 'berjalan' }).where(eq(kontrakSewa.id, kontrakId));
  await catat(tx, pelaku, 'SERAH_KELUAR_SEWA', `${s.nomor} ${nomorKontrak(k)} ${k.pelanggan}: ${p.baris.map((b) => semua.get(unit.find((u) => u.id === b.kontrakUnitId)!.alatId)!.kode).join(', ')}`);
  return { nomor: s.nomor };
}

/** Alat yang dipesan tetapi tidak jadi diambil. Alat lain di kontrak ini tetap jalan. */
export async function batalkanAlat(tx: Tx, kontrakId: string, p: { kontrakUnitId: string; alasan: string }, pelaku: PelakuSewa) {
  const k = await kunciKontrak(tx, kontrakId);
  wajibBerjalan(k);
  if (!p.alasan) throw new BusinessError('Alasan wajib diisi');
  const unit = await unitKontrak(tx, kontrakId);
  const u = unit.find((x) => x.id === p.kontrakUnitId);
  if (!u || u.status !== 'dipesan') throw new BusinessError('Hanya alat yang belum keluar yang bisa dibatalkan', 409);
  if (!unit.some((x) => x.id !== u.id && x.status !== 'batal')) throw new BusinessError('Ini alat terakhir. Batalkan kontraknya.', 409);
  const a = (await kunciAlat(tx, [u.alatId])).get(u.alatId)!;
  await tx.update(kontrakUnit).set({ status: 'batal' }).where(eq(kontrakUnit.id, u.id));
  await tulisAdendum(tx, k, 'batal', `${a.kode} tidak jadi disewa. ${p.alasan}`, pelaku);
  await siapkanAkhir(tx, kontrakId, pelaku.nama);
}

/** Yang sudah ditutup (kembali atau hilang) per baris kontrak. */
async function sudahKembali(ex: Executor, id: string[]) {
  const rows = await ex.select({ unit: serahUnit.kontrakUnitId, n: sql<number>`SUM(${serahUnit.jumlah})::int` }).from(serahUnit).innerJoin(serahTerima, eq(serahTerima.id, serahUnit.serahId))
    .where(and(inArray(serahUnit.kontrakUnitId, id), eq(serahTerima.arah, 'masuk'))).groupBy(serahUnit.kontrakUnitId);
  return new Map(rows.map((r) => [r.unit, r.n]));
}

/** Alat tiba kembali, boleh sebagian untuk alat yang dihitung jumlahnya. Belum bisa disewakan sampai diperiksa. */
export async function serahMasuk(tx: Tx, kontrakId: string, p: SerahInput, pelaku: PelakuSewa): Promise<{ nomor: string }> {
  wajibIsi(p);
  const k = await kunciKontrak(tx, kontrakId);
  if (k.status !== 'berjalan') throw new BusinessError('Kontrak ini tidak sedang berjalan', 409);
  await wajibBelumDitagih(tx, kontrakId, p.tanggal);
  const unit = await unitKontrak(tx, kontrakId);
  const semua = await kunciAlat(tx, unit.map((u) => u.alatId));
  const kembali = await sudahKembali(tx, unit.map((u) => u.id));
  const s = await tulisSerah(tx, kontrakId, 'masuk', p, pelaku);
  for (const b of p.baris) {
    const u = unit.find((x) => x.id === b.kontrakUnitId);
    if (!u || u.status !== 'keluar') throw new BusinessError('Ada alat yang belum keluar atau sudah kembali', 409);
    const a = semua.get(u.alatId)!;
    const sisa = u.jumlah - (kembali.get(u.id) ?? 0);
    const ditutup = b.jumlah + b.hilang;
    if (!Number.isInteger(b.jumlah) || !Number.isInteger(b.hilang) || b.jumlah < 0 || b.hilang < 0 || ditutup < 1 || ditutup > sisa) throw new BusinessError(`${a.kode}: yang masih di penyewa ${sisa}`);
    if (p.tanggal < u.keluarPada!) throw new BusinessError(`${a.kode} keluar ${formatTanggal(u.keluarPada!)}. Tanggal kembali tidak boleh sebelumnya.`);
    const [akhir] = await tx.select({ tanggal: timesheetSewa.tanggal, hm: timesheetSewa.hmAkhir }).from(timesheetSewa).where(eq(timesheetSewa.kontrakUnitId, u.id)).orderBy(desc(timesheetSewa.tanggal)).limit(1);
    if (akhir && akhir.tanggal > p.tanggal) throw new BusinessError(`Timesheet ${a.kode} sudah diisi sampai ${formatTanggal(akhir.tanggal)}`);
    if (u.tunggal && b.jumlah > 0) {
      if (u.satuan === 'jam' && b.hourMeter === null) throw new BusinessError(`Hour meter ${a.kode} wajib diisi`);
      const awal = Math.max(a.hourMeter ?? 0, akhir?.hm ?? 0);
      if (b.hourMeter !== null && b.hourMeter < awal) throw new BusinessError(`Hour meter ${a.kode} tidak boleh lebih kecil dari ${awal.toLocaleString('id-ID')}`);
      if (b.kilometer !== null && a.kilometer !== null && b.kilometer < a.kilometer) throw new BusinessError(`Kilometer ${a.kode} tidak boleh lebih kecil dari ${a.kilometer.toLocaleString('id-ID')}`);
    }
    const [su] = await tx.insert(serahUnit).values({
      serahId: s.id, kontrakUnitId: u.id, jumlah: ditutup, jumlahHilang: b.hilang, hourMeter: b.hourMeter, kilometer: b.kilometer, bbm: b.bbm, periksa: bersihPeriksa(b), catatan: b.catatan.slice(0, 500),
      perlengkapan: u.perlengkapan.filter((x) => !x.sku).map((x) => ({ nama: x.nama, jumlah: x.jumlah, ada: Math.min(x.jumlah, Math.max(0, Math.trunc(b.perlengkapan.find((y) => y.nama === x.nama)?.ada ?? 0))) })),
    }).returning({ id: serahUnit.id });
    await simpanFoto(tx, su.id, b.foto);
    if (ditutup === sisa) {
      // Kembali lebih awal membebaskan sisa tanggalnya
      await tx.update(kontrakUnit).set({ status: 'kembali', ...(p.tanggal < u.selesai ? { selesai: p.tanggal < u.mulai ? u.mulai : p.tanggal } : {}) }).where(eq(kontrakUnit.id, u.id));
    }
    if (u.tunggal) {
      if (b.jumlah > 0) await catatPindai(tx, { kode: a.kode, kejadian: 'kembali', lokasiKode: null, proyekId: null, tempat: 'Gudang', titik: null }, pelaku);
      await tx.update(alat).set({ status: 'inspeksi', ...(b.hourMeter !== null ? { hourMeter: b.hourMeter } : {}), ...(b.kilometer !== null ? { kilometer: b.kilometer } : {}) }).where(eq(alat.id, a.id));
    }
  }
  await catat(tx, pelaku, 'SERAH_MASUK_SEWA', `${s.nomor} ${nomorKontrak(k)} ${k.pelanggan}: ${p.baris.map((b) => `${semua.get(unit.find((u) => u.id === b.kontrakUnitId)!.alatId)!.kode} ${b.jumlah}${b.hilang ? `, hilang ${b.hilang}` : ''}`).join(', ')}`);
  return { nomor: s.nomor };
}

// ---------- Inspeksi ----------

export interface InspeksiInput { temuan: { uraian: string; golongan: string; biaya: number; foto: FotoSiap[] }[]; jumlahHilang: number; perluServis: boolean }

/** Hasil pemeriksaan menentukan alat kembali tersedia atau masuk servis. Hanya kerusakan baru dan kehilangan yang ditagih. */
export async function periksaKembali(tx: Tx, serahUnitId: string, p: InspeksiInput, pelaku: PelakuSewa): Promise<{ noBar: string | null }> {
  const [cari] = await tx.select({ kontrakId: kontrakUnit.kontrakId }).from(serahUnit).innerJoin(kontrakUnit, eq(kontrakUnit.id, serahUnit.kontrakUnitId)).innerJoin(serahTerima, eq(serahTerima.id, serahUnit.serahId))
    .where(and(eq(serahUnit.id, serahUnitId), eq(serahTerima.arah, 'masuk'))).limit(1);
  if (!cari) throw new BusinessError('Alat yang akan diperiksa tidak ditemukan', 404);
  const k = await kunciKontrak(tx, cari.kontrakId);
  const [r] = await tx.select({ su: serahUnit, u: kontrakUnit, kode: alat.kode }).from(serahUnit).innerJoin(kontrakUnit, eq(kontrakUnit.id, serahUnit.kontrakUnitId)).innerJoin(alat, eq(alat.id, kontrakUnit.alatId)).where(eq(serahUnit.id, serahUnitId)).limit(1);
  if (r.su.inspeksiPada) throw new BusinessError(`${r.kode} sudah diperiksa`, 409);
  if (!Number.isInteger(p.jumlahHilang) || p.jumlahHilang < 0 || p.jumlahHilang > r.su.jumlah) throw new BusinessError(`Jumlah hilang harus 0 sampai ${r.su.jumlah}`);
  if (p.temuan.length > 30) throw new BusinessError('Paling banyak 30 temuan');
  const temuan = p.temuan.map((t) => {
    if (!t.uraian) throw new BusinessError('Isi keterangan temuan');
    if (!Object.hasOwn(GOLONGAN, t.golongan)) throw new BusinessError('Pilih golongan temuan');
    const golongan = t.golongan as Golongan;
    const ditagih = golongan === 'baru' || golongan === 'hilang';
    return { uraian: t.uraian.slice(0, 250), golongan, biaya: ditagih ? wajibRupiah(t.biaya, 'Biaya ganti rugi') : 0, foto: t.foto };
  });
  if (p.jumlahHilang > 0 && !temuan.some((t) => t.golongan === 'hilang')) temuan.push({ uraian: `${r.kode} hilang ${p.jumlahHilang}`, golongan: 'hilang', biaya: 0, foto: [] });
  const noBar = temuan.some((t) => t.golongan === 'baru' || t.golongan === 'hilang') ? await nomorUrut(tx, 'BAR') : null;
  if (p.jumlahHilang > 0) await lepasAlat(tx, { alatId: r.u.alatId, cara: 'hilang', jumlah: p.jumlahHilang, hargaJual: 0, metode: 'tunai', tanggal: new Date(), izin: null, dariSewa: true }, pelaku);
  for (const { foto, ...t } of temuan) {
    const [baru] = await tx.insert(temuanSewa).values({ serahUnitId, ...t }).returning({ id: temuanSewa.id });
    await simpanFoto(tx, baru.id, foto);
  }
  await tx.update(serahUnit).set({ inspeksiPada: new Date(), inspeksiOleh: pelaku.nama.slice(0, 100), jumlahHilang: p.jumlahHilang, noBar }).where(eq(serahUnit.id, serahUnitId));
  if (r.u.tunggal && p.jumlahHilang === 0) await tx.update(alat).set({ status: p.perluServis ? 'servis' : 'tersedia' }).where(eq(alat.id, r.u.alatId));
  await catat(tx, pelaku, 'INSPEKSI_SEWA', `${nomorKontrak(k)} ${r.kode}: ${temuan.length ? temuan.map((t) => `${t.uraian} (${GOLONGAN[t.golongan]}${t.biaya ? `, Rp ${t.biaya.toLocaleString('id-ID')}` : ''})`).join('; ') : 'tanpa temuan'}${p.perluServis ? ', perlu servis' : ''}`);
  await siapkanAkhir(tx, k.id, pelaku.nama);
  return { noBar };
}

// ---------- Timesheet ----------

export interface TimesheetInput { kontrakUnitId: string; tanggal: string; hmAwal: number | null; hmAkhir: number | null; jamKerja: number; jamHenti: number; sebab: string | null; operator: string; paraf: string; catatan: string }

/** Satu baris per alat per hari; mengisi tanggal yang sama berarti memperbaikinya. */
export async function catatTimesheet(tx: Tx, p: TimesheetInput, pelaku: PelakuSewa) {
  const [cari] = await tx.select({ kontrakId: kontrakUnit.kontrakId }).from(kontrakUnit).where(eq(kontrakUnit.id, p.kontrakUnitId)).limit(1);
  if (!cari) throw new BusinessError('Alat tidak ditemukan di kontrak ini', 404);
  const k = await kunciKontrak(tx, cari.kontrakId);
  const u = (await unitKontrak(tx, k.id)).find((x) => x.id === p.kontrakUnitId)!;
  if (k.status !== 'berjalan' || !u.keluarPada) throw new BusinessError('Alat belum keluar atau kontraknya sudah selesai', 409);
  const [tiba] = await tx.select({ t: sql<string | null>`MAX(${serahTerima.tanggal})::text` }).from(serahUnit).innerJoin(serahTerima, eq(serahTerima.id, serahUnit.serahId)).where(and(eq(serahUnit.kontrakUnitId, u.id), eq(serahTerima.arah, 'masuk')));
  const batas = u.hentiPada ?? (u.status === 'kembali' ? tiba.t! : hariIni());
  if (!tanggalSah(p.tanggal) || p.tanggal < u.keluarPada || p.tanggal > batas) throw new BusinessError(`Tanggal timesheet harus antara ${formatTanggal(u.keluarPada)} dan ${formatTanggal(batas)}`);
  const [terbit] = (await tx.execute(sql`SELECT MAX(sampai)::text AS t FROM tagihan_sewa WHERE kontrak_id = ${k.id} AND status = 'terbit'`)) as unknown as { t: string | null }[];
  if (terbit.t && p.tanggal <= terbit.t) throw new BusinessError(`Tagihan sampai ${formatTanggal(terbit.t)} sudah terbit, timesheet tanggal itu terkunci`, 409);
  if ((p.hmAwal === null) !== (p.hmAkhir === null)) throw new BusinessError('Isi hour meter awal dan akhir');
  let jamKerja = p.jamKerja;
  if (p.hmAwal !== null && p.hmAkhir !== null) {
    if (!(p.hmAwal >= 0) || p.hmAkhir < p.hmAwal) throw new BusinessError('Hour meter akhir tidak boleh lebih kecil dari awal');
    jamKerja = Math.round((p.hmAkhir - p.hmAwal) * 100) / 100; // meter adalah buktinya, bukan angka yang diketik
    const keluar = (await tx.select({ hm: serahUnit.hourMeter }).from(serahUnit).innerJoin(serahTerima, eq(serahTerima.id, serahUnit.serahId)).where(and(eq(serahUnit.kontrakUnitId, u.id), eq(serahTerima.arah, 'keluar'))).limit(1))[0]?.hm;
    const [sebelum] = await tx.select({ hm: sql<number | null>`MAX(${timesheetSewa.hmAkhir})::float8` }).from(timesheetSewa).where(and(eq(timesheetSewa.kontrakUnitId, u.id), lt(timesheetSewa.tanggal, p.tanggal)));
    const [sesudah] = await tx.select({ hm: sql<number | null>`MIN(${timesheetSewa.hmAwal})::float8` }).from(timesheetSewa).where(and(eq(timesheetSewa.kontrakUnitId, u.id), gt(timesheetSewa.tanggal, p.tanggal)));
    const awal = Math.max(keluar ?? 0, sebelum.hm ?? 0);
    if (p.hmAwal < awal) throw new BusinessError(`Hour meter awal tidak boleh lebih kecil dari ${awal.toLocaleString('id-ID')}`);
    if (sesudah.hm !== null && p.hmAkhir > sesudah.hm) throw new BusinessError(`Hour meter akhir melewati catatan hari berikutnya (${sesudah.hm.toLocaleString('id-ID')})`);
  }
  if (!(jamKerja >= 0) || !(p.jamHenti >= 0) || jamKerja + p.jamHenti > 24) throw new BusinessError('Jam kerja dan jam berhenti paling banyak 24 jam sehari');
  if (p.jamHenti > 0 && !Object.hasOwn(SEBAB_HENTI, p.sebab ?? '')) throw new BusinessError('Pilih sebab alat berhenti');
  if (jamKerja + p.jamHenti === 0) throw new BusinessError('Isi jam kerja atau jam berhenti');
  const isi = {
    hmAwal: p.hmAwal, hmAkhir: p.hmAkhir, jamKerja, jamHenti: p.jamHenti, sebab: p.jamHenti > 0 ? (p.sebab as SebabHenti) : null, operator: p.operator.slice(0, 100), paraf: p.paraf.slice(0, 100), catatan: p.catatan.slice(0, 250),
    oleh: pelaku.nama.slice(0, 100), pada: new Date(),
  };
  await tx.insert(timesheetSewa).values({ kontrakUnitId: u.id, tanggal: p.tanggal, ...isi }).onConflictDoUpdate({ target: [timesheetSewa.kontrakUnitId, timesheetSewa.tanggal], set: isi });
  if (!k.noTimesheet) await tx.update(kontrakSewa).set({ noTimesheet: await nomorUrut(tx, 'TSH') }).where(eq(kontrakSewa.id, k.id));
  await catat(tx, pelaku, 'TIMESHEET_SEWA', `${nomorKontrak(k)} ${p.tanggal}: kerja ${jamKerja} jam${p.jamHenti ? `, berhenti ${p.jamHenti} jam (${SEBAB_HENTI[p.sebab as SebabHenti]})` : ''}`);
  await siapkanAkhir(tx, k.id, pelaku.nama); // timesheet susulan setelah alat kembali ikut tagihan akhir
  return { jamKerja };
}

// ---------- Jadwal kirim dan jemput ----------

export interface JadwalInput { jenis: string; mulai: Date; selesai: Date; kontrakId: string | null; tujuan: string; muatan: string; truk: string; sopir: string }

export async function buatJadwal(tx: Tx, p: JadwalInput, pelaku: { nama: string }): Promise<{ noSj: string }> {
  if (p.jenis !== 'kirim' && p.jenis !== 'jemput') throw new BusinessError('Pilih kirim atau jemput');
  if (Number.isNaN(p.mulai.getTime()) || Number.isNaN(p.selesai.getTime()) || p.selesai <= p.mulai) throw new BusinessError('Jam selesai harus sesudah jam berangkat');
  if (p.selesai.getTime() - p.mulai.getTime() > 7 * 86_400_000) throw new BusinessError('Satu perjalanan paling lama 7 hari');
  const truk = p.truk.toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 30);
  if (!truk || !p.sopir || !p.tujuan || !p.muatan) throw new BusinessError('Truk, sopir, tujuan, dan muatan wajib diisi');
  if (p.kontrakId) {
    const [k] = await tx.select({ status: kontrakSewa.status }).from(kontrakSewa).where(eq(kontrakSewa.id, p.kontrakId)).limit(1);
    if (!k) throw new BusinessError('Kontrak tidak ditemukan', 404);
  }
  // Kunci per truk: yang kedua menunggu lalu mendapat pesan yang jelas; aturan database tetap penjaga terakhir
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`truk:${truk}`}))`);
  const [bentrok] = await tx.select({ noSj: jadwalKirim.noSj, tujuan: jadwalKirim.tujuan }).from(jadwalKirim)
    .where(and(eq(jadwalKirim.truk, truk), sql`${jadwalKirim.status} <> 'batal'`, lt(jadwalKirim.mulai, p.selesai), gt(jadwalKirim.selesai, p.mulai))).limit(1);
  if (bentrok) throw new BusinessError(`Truk ${truk} sudah dijadwalkan pada jam itu (${bentrok.noSj}, ${bentrok.tujuan})`, 409);
  const noSj = await nomorUrut(tx, 'SJ', p.mulai);
  await tx.insert(jadwalKirim).values({ noSj, jenis: p.jenis, mulai: p.mulai, selesai: p.selesai, kontrakId: p.kontrakId, tujuan: p.tujuan.slice(0, 250), muatan: p.muatan.slice(0, 500), truk, sopir: p.sopir.slice(0, 100), oleh: pelaku.nama.slice(0, 100) });
  await catat(tx, pelaku, 'JADWAL_KIRIM', `${noSj} ${p.jenis} ${p.muatan} ke ${p.tujuan}, ${truk} (${p.sopir})`);
  return { noSj };
}

export async function tutupJadwal(tx: Tx, id: string, p: { batal: boolean; penerima: string; foto: FotoSiap[] }, pelaku: { nama: string }) {
  const [j] = await tx.select().from(jadwalKirim).where(eq(jadwalKirim.id, id)).for('update').limit(1);
  if (!j) throw new BusinessError('Jadwal tidak ditemukan', 404);
  if (j.status !== 'terjadwal') throw new BusinessError(`Jadwal ini sudah ${j.status}`, 409);
  if (!p.batal) {
    if (!p.penerima) throw new BusinessError('Nama penerima wajib diisi');
    if (!p.foto.some((f) => f.jenis === 'foto')) throw new BusinessError('Foto bukti terima wajib diisi');
    await simpanFoto(tx, id, p.foto);
  }
  await tx.update(jadwalKirim).set(p.batal ? { status: 'batal' } : { status: 'selesai', penerima: p.penerima.slice(0, 100), selesaiPada: new Date() }).where(eq(jadwalKirim.id, id));
  await catat(tx, pelaku, p.batal ? 'BATAL_JADWAL_KIRIM' : 'SELESAI_JADWAL_KIRIM', `${j.noSj} ${j.tujuan}${p.batal ? '' : `, diterima ${p.penerima}`}`);
}

export const daftarFoto = (ex: Executor, refId: string[]) =>
  refId.length ? ex.select({ id: fotoSewa.id, refId: fotoSewa.refId, jenis: fotoSewa.jenis }).from(fotoSewa).where(inArray(fotoSewa.refId, refId)).orderBy(asc(fotoSewa.createdAt), asc(fotoSewa.id)) : Promise.resolve([]);

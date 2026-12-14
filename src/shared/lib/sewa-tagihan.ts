import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { alat, fakturPenjualan, jurnalBaris, kontak, kontrakSewa, kontrakUnit, perintahKerja, serahTerima, serahUnit, tagihanSewa, tagihanSewaBaris, temuanSewa, timesheetSewa, titipanSewa } from '@/shared/lib/db/schema';
import { rupiah, tanggalSah, wajibMetode, wajibRupiah, wajibTanggal, type Executor, type Tx } from '@/shared/lib/alat';
import { jatuhTempoKe, tanggalWib } from '@/shared/lib/alat-hitung';
import { AKUN, akunKas, balikJurnal, balikSatuJurnal, penerimaKas, posting } from '@/shared/lib/jurnal';
import { cekKredit } from '@/shared/lib/material';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { getPengaturan } from '@/shared/lib/pengaturan';
import { bayarPiutang } from '@/shared/lib/piutang';
import { PPN_PERSEN, geserHari, hariAntara, jamBelumDicatat, kurangMinimum, lebihAwal, nilaiSewa, pajakSewa, pemakaian, type UnitHitung } from '@/shared/lib/sewa-hitung';
import { catat, hariIni, kunciKontrak, mintaIzin, nomorKontrak, sudahDitagihSampai, type PelakuSewa } from '@/shared/lib/sewa-kontrak';
import { BusinessError } from '@/shared/lib/stock';
import { formatTanggal } from '@/shared/lib/utils';

// ============================================================
// Tagihan sewa dan uang titipan. Tagihan yang terbit adalah faktur_penjualan bernomor SWA, sehingga Piutang,
// batas kredit, dan pengingat memakai mesin yang ada. Nilai selalu dihitung kumulatif lalu dikurangi yang
// sudah ditagih: tagihan bulanan, kembali sebagian, dan pembulatan tidak bisa menagih dua kali.
// Fungsi tulis wajib di dalam db.transaction.
// ============================================================

export type JenisBaris = 'sewa' | 'minimum' | 'mobilisasi' | 'demobilisasi' | 'denda' | 'ganti' | 'hilang' | 'lain';
export interface BarisTagihan { kontrakUnitId: string | null; jenis: JenisBaris; uraian: string; qty: number; satuan: string; harga: number; total: number; manual: boolean }

/** Akun pendapatan tiap baris. Denda dan ganti rugi tidak ikut dasar PPN dan PPh 23 [cek konsultan pajak]. */
const AKUN_BARIS: Record<JenisBaris, string> = {
  sewa: AKUN.PENDAPATAN_SEWA, minimum: AKUN.PENDAPATAN_SEWA, lain: AKUN.PENDAPATAN_SEWA, mobilisasi: AKUN.PENDAPATAN_MOBILISASI, demobilisasi: AKUN.PENDAPATAN_MOBILISASI,
  denda: AKUN.PENDAPATAN_DENDA, ganti: AKUN.PENDAPATAN_DENDA, hilang: AKUN.LABA_LEPAS_ALAT,
};
const TANPA_PAJAK: readonly JenisBaris[] = ['denda', 'ganti', 'hilang'];

// ---------- Hitungan ----------

async function muatHitung(ex: Executor, kontrakId: string) {
  const [k] = await ex.select().from(kontrakSewa).where(eq(kontrakSewa.id, kontrakId)).limit(1);
  const unit = await ex.select({ u: kontrakUnit, kode: alat.kode, merek: alat.merek, tipe: alat.tipe }).from(kontrakUnit).innerJoin(alat, eq(alat.id, kontrakUnit.alatId))
    .where(eq(kontrakUnit.kontrakId, kontrakId)).orderBy(asc(kontrakUnit.mulai), asc(alat.kode));
  const id = unit.map((x) => x.u.id);
  const serah = id.length ? await ex.select({ id: serahUnit.id, unit: serahUnit.kontrakUnitId, jumlah: serahUnit.jumlah, tanggal: serahTerima.tanggal, inspeksi: serahUnit.inspeksiPada, arah: serahTerima.arah, hm: serahUnit.hourMeter })
    .from(serahUnit).innerJoin(serahTerima, eq(serahTerima.id, serahUnit.serahId)).where(inArray(serahUnit.kontrakUnitId, id)) : [];
  const kembali = serah.filter((x) => x.arah === 'masuk');
  const jam = id.length ? await ex.select({ unit: timesheetSewa.kontrakUnitId, tanggal: timesheetSewa.tanggal, kerja: timesheetSewa.jamKerja, henti: timesheetSewa.jamHenti, sebab: timesheetSewa.sebab })
    .from(timesheetSewa).where(inArray(timesheetSewa.kontrakUnitId, id)) : [];
  const temuan = kembali.length ? await ex.select({ serah: temuanSewa.serahUnitId, uraian: temuanSewa.uraian, golongan: temuanSewa.golongan, biaya: temuanSewa.biaya })
    .from(temuanSewa).where(and(inArray(temuanSewa.serahUnitId, kembali.map((x) => x.id)), sql`${temuanSewa.biaya} > 0`)) : [];
  const servis = id.length ? await ex.select({ unit: perintahKerja.kontrakUnitId, nomor: perintahKerja.nomor, keluhan: perintahKerja.keluhan, biaya: perintahKerja.ditagih }).from(perintahKerja)
    .where(and(inArray(perintahKerja.kontrakUnitId, id), sql`${perintahKerja.ditagih} > 0`)).orderBy(asc(perintahKerja.createdAt)) : [];
  const ditagih = await ex.select({ unit: tagihanSewaBaris.kontrakUnitId, jenis: tagihanSewaBaris.jenis, total: sql<number>`SUM(${tagihanSewaBaris.total})::float8`, qty: sql<number>`SUM(${tagihanSewaBaris.qty})::float8`, sampai: sql<string>`MAX(${tagihanSewa.sampai})::text` })
    .from(tagihanSewaBaris).innerJoin(tagihanSewa, eq(tagihanSewa.id, tagihanSewaBaris.tagihanId))
    .where(and(eq(tagihanSewa.kontrakId, kontrakId), eq(tagihanSewa.status, 'terbit'), eq(tagihanSewaBaris.manual, false))).groupBy(tagihanSewaBaris.kontrakUnitId, tagihanSewaBaris.jenis);
  return { k, unit, serah, kembali, jam, temuan, servis, ditagih };
}
type DataHitung = Awaited<ReturnType<typeof muatHitung>>;

/** Baris otomatis: seluruh nilai sampai tanggal itu dikurangi yang sudah terbit. */
function barisOtomatis(d: DataHitung, sampai: string, akhir: boolean): BarisTagihan[] {
  const { k } = d;
  const berhenti = k.hentiTagih === 'lapor' ? k.laporSelesai : null;
  const hasil: BarisTagihan[] = [];
  const lalu = (unit: string | null, jenis: JenisBaris) => d.ditagih.find((x) => x.unit === unit && x.jenis === jenis) ?? { total: 0, qty: 0, sampai: null };
  const tambah = (unit: string | null, jenis: JenisBaris, uraian: string, total: number, qty = 1, satuan = '', harga = total) => {
    if (total > 0) hasil.push({ kontrakUnitId: unit, jenis, uraian: uraian.slice(0, 250), qty: Math.round(qty * 100) / 100, satuan, harga, total, manual: false });
  };
  const hitung = new Map<string, UnitHitung>();
  for (const { u } of d.unit) {
    hitung.set(u.id, {
      jumlah: u.jumlah, tarif: u.tarif, satuan: u.satuan, minimum: u.minimum, tagihDari: u.tagihDari, hentiPada: lebihAwal(u.hentiPada, berhenti) ?? null, hujanDitagih: k.hujanDitagih,
      kembali: d.kembali.filter((x) => x.unit === u.id), jam: d.jam.filter((x) => x.unit === u.id),
    });
  }
  let telat = 0;
  for (const { u, kode, merek, tipe } of d.unit) {
    if (!u.tagihDari || !u.keluarPada || u.keluarPada > sampai) continue;
    const h = hitung.get(u.id)!;
    const nama = [kode, merek, tipe].filter(Boolean).join(' ');
    const tiba = d.kembali.filter((x) => x.unit === u.id).map((x) => x.tanggal).sort().at(-1);
    const batas = lebihAwal(sampai, h.hentiPada, u.status === 'kembali' ? tiba : null);
    const sewa = lalu(u.id, 'sewa');
    const dari = sewa.sampai && sewa.sampai >= u.tagihDari ? geserHari(sewa.sampai, 1) : u.tagihDari;
    const rentang = dari < batas ? `${formatTanggal(dari)} sampai ${formatTanggal(batas)}` : formatTanggal(batas);
    // Tarif paket berlaku sekali untuk alat beserta penggantinya
    if (!(u.satuan === 'paket' && u.penggantiDari)) tambah(u.id, 'sewa', `Sewa ${nama}, ${rentang}`, nilaiSewa(h, sampai) - sewa.total, pemakaian(h, sampai) - sewa.qty, u.satuan === 'paket' ? 'paket' : u.jumlah > 1 && u.satuan !== 'jam' ? `unit ${u.satuan}` : u.satuan, u.tarif);

    // Pemakaian minimum berlaku untuk alat beserta alat yang digantikannya, dan hanya sekali di tagihan akhir
    if (akhir && !d.unit.some((x) => x.u.penggantiDari === u.id && x.u.status !== 'batal')) {
      const sebelum = { qty: 0, nilai: 0 };
      for (let p = u.penggantiDari; p; p = d.unit.find((x) => x.u.id === p)?.u.penggantiDari ?? null) {
        sebelum.qty += pemakaian(hitung.get(p)!, sampai);
        sebelum.nilai += nilaiSewa(hitung.get(p)!, sampai);
      }
      const kurang = kurangMinimum(h, sampai, sebelum);
      tambah(u.id, 'minimum', `Kekurangan pemakaian minimum ${u.minimum.toLocaleString('id-ID')} ${u.satuan} ${kode}`, kurang.nilai - lalu(u.id, 'minimum').total, kurang.qty, u.satuan, u.tarif);
    }
    if (!lalu(u.id, 'mobilisasi').total) tambah(u.id, 'mobilisasi', `Mobilisasi ${kode}`, u.mobilisasi);
    if (u.status === 'kembali' && !lalu(u.id, 'demobilisasi').total) tambah(u.id, 'demobilisasi', `Demobilisasi ${kode}`, u.demobilisasi);
    const milik = d.temuan.filter((t) => d.kembali.some((x) => x.id === t.serah && x.unit === u.id));
    for (const [golongan, jenis, judul] of [['baru', 'ganti', 'Ganti rugi kerusakan'], ['hilang', 'hilang', 'Ganti rugi kehilangan']] as const) {
      const servis = golongan === 'baru' ? d.servis.filter((x) => x.unit === u.id).map((x) => ({ uraian: x.keluhan ? `${x.keluhan} (${x.nomor})` : x.nomor, biaya: x.biaya })) : [];
      const t = [...milik.filter((x) => x.golongan === golongan), ...servis];
      // Yang sudah terbit disebut lagi di uraian, jadi jelaskan bahwa nilainya hanya tambahannya
      tambah(u.id, jenis, `${lalu(u.id, jenis).total > 0 ? `Tambahan ${judul.toLowerCase()}` : judul} ${kode}: ${t.map((x) => x.uraian).join(', ')}`, t.reduce((s, x) => s + x.biaya, 0) - lalu(u.id, jenis).total);
    }
    // Alat yang baru kita antar sesudah tanggal selesai tidak dihitung terlambat sejak tanggal itu
    telat = Math.max(telat, hariAntara(u.keluarPada > k.selesai ? u.keluarPada : k.selesai, batas) - 1);
  }
  if (telat > 0) tambah(null, 'denda', `Denda terlambat kembali ${telat} hari`, telat * k.dendaPerHari - lalu(null, 'denda').total, telat, 'hari', k.dendaPerHari);
  return hasil;
}

async function jumlahkan(ex: Executor, kontakId: string, baris: BarisTagihan[]) {
  const p = await getPengaturan(ex);
  const [kt] = await ex.select({ bebas: kontak.bebasPph23 }).from(kontak).where(eq(kontak.id, kontakId)).limit(1);
  const subtotal = baris.reduce((s, b) => s + b.total, 0);
  const dasar = baris.filter((b) => !TANPA_PAJAK.includes(b.jenis)).reduce((s, b) => s + b.total, 0);
  const pajak = pajakSewa(dasar, { ppn: p.sewaPpn, pph23: p.sewaPph23 && !kt?.bebas });
  return { baris, subtotal, ...pajak, total: subtotal + pajak.ppn, diterima: subtotal + pajak.ppn - pajak.pph23 };
}

const barisSimpan = (ex: Executor, tagihanId: string) => ex.select().from(tagihanSewaBaris).where(eq(tagihanSewaBaris.tagihanId, tagihanId)).orderBy(asc(tagihanSewaBaris.urut), asc(tagihanSewaBaris.id));

/** Isi rancangan saat ini: baris otomatis yang dihitung ulang, ditambah baris yang diketik Finance. */
export async function isiRancangan(ex: Executor, t: { id: string; kontrakId: string; sampai: string; akhir: boolean }) {
  const d = await muatHitung(ex, t.kontrakId);
  const manual = (await barisSimpan(ex, t.id)).filter((b) => b.manual).map((b): BarisTagihan => ({ kontrakUnitId: null, jenis: b.jenis as JenisBaris, uraian: b.uraian, qty: b.qty, satuan: b.satuan, harga: b.harga, total: b.total, manual: true }));
  return jumlahkan(ex, d.k.kontakId, [...barisOtomatis(d, t.sampai, t.akhir), ...manual]);
}

// ---------- Rancangan ----------

/** Servis yang ditanggung penyewa tetapi nilainya belum diputuskan Finance. Kerusakan dari pemeriksaan sudah ditagih lewat berita acaranya. */
export const belumDitagih = and(eq(perintahKerja.penanggung, 'penyewa'), eq(perintahKerja.dariInspeksi, false), ne(perintahKerja.status, 'batal'), eq(perintahKerja.ditagih, 0));

/** Semua alat sudah kembali dan diperiksa. */
const tuntas = (d: DataHitung) => d.unit.some((x) => x.u.status === 'kembali') && d.unit.every((x) => ['kembali', 'batal'].includes(x.u.status)) && d.kembali.every((x) => x.inspeksi);

/** Alat per jam yang meternya bergerak lebih banyak dari timesheet, selama tanggal kembalinya belum ditagih. */
function jamKurang(d: DataHitung, terbit: string | null): string[] {
  return d.unit.flatMap(({ u, kode }) => {
    if (u.satuan !== 'jam' || u.status !== 'kembali') return [];
    const milik = d.serah.filter((x) => x.unit === u.id);
    const masuk = milik.find((x) => x.arah === 'masuk');
    if (!masuk || (terbit && masuk.tanggal <= terbit)) return [];
    const sisa = jamBelumDicatat(milik.find((x) => x.arah === 'keluar')?.hm ?? null, masuk.hm, d.jam.filter((x) => x.unit === u.id));
    return sisa ? [`${kode} ${sisa.toLocaleString('id-ID')} jam`] : [];
  });
}
/** Untuk halaman kontrak: alat sudah kembali semua tetapi timesheetnya belum lengkap. */
export async function timesheetKurang(ex: Executor, kontrakId: string): Promise<boolean> {
  return jamKurang(await muatHitung(ex, kontrakId), await sudahDitagihSampai(ex, kontrakId)).length > 0;
}

/**
 * Setelah alat kembali dan diperiksa: siapkan tagihan akhir bila masih ada nilainya, atau tutup kontraknya
 * bila tidak ada lagi yang ditagih dan uang titipannya sudah habis. Kontrak wajib sudah dikunci.
 */
export async function siapkanAkhir(tx: Tx, kontrakId: string, oleh: string) {
  const d = await muatHitung(tx, kontrakId);
  if (d.k.status !== 'berjalan' || !tuntas(d)) return;
  const terakhir = d.kembali.map((x) => x.tanggal).sort().at(-1)!;
  const terbit = await sudahDitagihSampai(tx, kontrakId);
  const sampai = terbit && terbit > terakhir ? terbit : terakhir;
  const [ada] = await tx.select().from(tagihanSewa).where(and(eq(tagihanSewa.kontrakId, kontrakId), eq(tagihanSewa.status, 'rancangan'))).limit(1);
  const manual = ada ? (await barisSimpan(tx, ada.id)).some((b) => b.manual) : false;
  if (manual || barisOtomatis(d, sampai, true).length) {
    if (ada) await tx.update(tagihanSewa).set({ sampai, akhir: true }).where(eq(tagihanSewa.id, ada.id));
    else await tx.insert(tagihanSewa).values({ kontrakId, sampai, akhir: true, createdBy: oleh.slice(0, 100) });
    return;
  }
  if (ada) await tx.delete(tagihanSewa).where(eq(tagihanSewa.id, ada.id));
  if (jamKurang(d, terbit).length) return; // menunggu timesheet; tanpa ini jamnya tidak pernah tertagih
  const [servis] = await tx.select({ id: perintahKerja.id }).from(perintahKerja).innerJoin(kontrakUnit, eq(kontrakUnit.id, perintahKerja.kontrakUnitId)).where(and(eq(kontrakUnit.kontrakId, kontrakId), belumDitagih)).limit(1);
  if (servis) return; // nota bengkel sering menyusul
  const s = await saldoTitipan(tx, kontrakId);
  if (s.deposit + s.dimuka === 0) await tx.update(kontrakSewa).set({ status: 'selesai' }).where(eq(kontrakSewa.id, kontrakId));
}

/** Finance membuat tagihan sekarang, atau mengubah tanggal batas dan baris tambahan rancangan yang ada. */
export async function simpanRancangan(tx: Tx, kontrakId: string, p: { sampai: string; tambahan: { jenis: string; uraian: string; jumlah: number }[] }, pelaku: PelakuSewa) {
  const k = await kunciKontrak(tx, kontrakId);
  if (k.status !== 'berjalan') throw new BusinessError('Tagihan dibuat setelah alat keluar', 409);
  let [t] = await tx.select().from(tagihanSewa).where(and(eq(tagihanSewa.kontrakId, kontrakId), eq(tagihanSewa.status, 'rancangan'))).limit(1);
  const terbit = await sudahDitagihSampai(tx, kontrakId);
  if (!t?.akhir) {
    if (!tanggalSah(p.sampai) || p.sampai > hariIni()) throw new BusinessError('Tanggal batas tagihan tidak boleh di masa depan');
    if (terbit && p.sampai < terbit) throw new BusinessError(`Sudah ditagih sampai ${formatTanggal(terbit)}`);
  }
  if (p.tambahan.length > 30) throw new BusinessError('Paling banyak 30 baris tambahan');
  if (!t) [t] = await tx.insert(tagihanSewa).values({ kontrakId, sampai: p.sampai, createdBy: pelaku.nama.slice(0, 100) }).returning();
  else if (!t.akhir) await tx.update(tagihanSewa).set({ sampai: p.sampai }).where(eq(tagihanSewa.id, t.id));
  await tx.delete(tagihanSewaBaris).where(and(eq(tagihanSewaBaris.tagihanId, t.id), eq(tagihanSewaBaris.manual, true)));
  if (p.tambahan.length) {
    await tx.insert(tagihanSewaBaris).values(p.tambahan.map((b, i) => {
      if (b.jenis !== 'lain' && b.jenis !== 'denda' && b.jenis !== 'mobilisasi') throw new BusinessError('Pilih jenis biaya tambahan');
      if (!b.uraian) throw new BusinessError('Isi keterangan biaya tambahan');
      const jumlah = wajibRupiah(b.jumlah, 'Biaya tambahan', 1);
      return { tagihanId: t.id, urut: 100 + i, jenis: b.jenis, uraian: b.uraian.slice(0, 250), qty: 1, harga: jumlah, total: jumlah, manual: true };
    }));
  }
  return { id: t.id };
}

const akhirBulan = (t: string) => jatuhTempoKe(`${t.slice(0, 7)}-31`, 1);

/** Kontrak yang masih berjalan ditagih tiap akhir bulan; rancangannya dibuat saat aplikasi dibuka. Aman dipanggil bersamaan. */
export async function kejarTagihan(tx: Tx, kini = new Date()): Promise<number> {
  const bulanLalu = geserHari(`${tanggalWib(kini).slice(0, 7)}-01`, -1);
  const calon = (await tx.execute(sql`
    SELECT k.id, MIN(u.tagih_dari)::text AS dari, (SELECT MAX(sampai)::text FROM tagihan_sewa t WHERE t.kontrak_id = k.id AND t.status = 'terbit') AS terbit
    FROM kontrak_sewa k JOIN kontrak_unit u ON u.kontrak_id = k.id AND u.tagih_dari IS NOT NULL
    WHERE k.status = 'berjalan' AND NOT EXISTS (SELECT 1 FROM tagihan_sewa t WHERE t.kontrak_id = k.id AND t.status = 'rancangan')
    GROUP BY k.id HAVING MIN(u.tagih_dari) <= ${bulanLalu}::date ORDER BY k.id`)) as unknown as { id: string; dari: string; terbit: string | null }[];
  let n = 0;
  for (const c of calon) {
    let sampai = akhirBulan(c.terbit ? geserHari(c.terbit, 1) : c.dari);
    if (sampai > bulanLalu) continue;
    const d = await muatHitung(tx, c.id);
    while (sampai < bulanLalu && !barisOtomatis(d, sampai, false).length) sampai = akhirBulan(geserHari(sampai, 1));
    if (!barisOtomatis(d, sampai, false).length) continue;
    n += (await tx.insert(tagihanSewa).values({ kontrakId: c.id, sampai, createdBy: 'Otomatis' }).onConflictDoNothing().returning({ id: tagihanSewa.id })).length;
  }
  return n;
}
/** Dipanggil Beranda dan halaman Sewa. Gagal menyiapkan tagihan tidak boleh menutup halaman. */
export async function siapkanTagihanBilaPerlu() {
  try {
    await db.transaction((tx) => kejarTagihan(tx));
  } catch (err) {
    console.error('[TAGIHAN_SEWA]', err);
  }
}

// ---------- Terbit dan batal ----------

export async function terbitkanTagihan(tx: Tx, tagihanId: string, p: { tanggal: Date; izin: string | null }, pelaku: PelakuSewa): Promise<{ noFaktur: string }> {
  const [cari] = await tx.select({ kontrakId: tagihanSewa.kontrakId }).from(tagihanSewa).where(eq(tagihanSewa.id, tagihanId)).limit(1);
  if (!cari) throw new BusinessError('Tagihan tidak ditemukan', 404);
  const k = await kunciKontrak(tx, cari.kontrakId);
  const [t] = await tx.select().from(tagihanSewa).where(eq(tagihanSewa.id, tagihanId)).for('update').limit(1);
  if (!t || t.status !== 'rancangan') throw new BusinessError(`Tagihan ini sudah terbit${t?.noFaktur ? ` (${t.noFaktur})` : ''}`, 409);
  wajibTanggal(p.tanggal);
  if (tanggalWib(p.tanggal) < t.sampai) throw new BusinessError(`Tanggal tagihan tidak boleh sebelum ${formatTanggal(t.sampai)}`);
  const h = await isiRancangan(tx, t);
  if (h.total <= 0) throw new BusinessError('Belum ada yang bisa ditagih. Periksa timesheet atau tanggal batasnya.');
  const noFaktur = await nomorUrut(tx, 'SWA', p.tanggal);
  if (t.akhir) {
    const kurang = jamKurang(await muatHitung(tx, k.id), await sudahDitagihSampai(tx, k.id));
    if (kurang.length) await mintaIzin(tx, `Timesheet kurang dari hour meter: ${kurang.join(', ')}`, p.izin, pelaku, noFaktur);
  }
  const { dimuka } = await saldoTitipan(tx, k.id);
  await cekKredit(tx, k.kontakId, Math.max(0, h.total - dimuka), p.izin, pelaku, noFaktur);
  // Nomor DEP selalu diambil sebelum nomor jurnal, supaya dua Finance tidak saling mengunci
  const nomorPakai = dimuka > 0 ? await nomorUrut(tx, 'DEP') : undefined;
  const [kt] = await tx.select({ telepon: kontak.telepon }).from(kontak).where(eq(kontak.id, k.kontakId)).limit(1);

  await tx.delete(tagihanSewaBaris).where(eq(tagihanSewaBaris.tagihanId, t.id));
  await tx.insert(tagihanSewaBaris).values(h.baris.map((b, i) => ({ ...b, tagihanId: t.id, urut: i })));
  await tx.update(tagihanSewa).set({ status: 'terbit', noFaktur, terbitPada: new Date() }).where(eq(tagihanSewa.id, t.id));
  await tx.insert(fakturPenjualan).values({
    noFaktur, tanggal: p.tanggal, jatuhTempo: new Date(`${geserHari(hariIni(), k.tempoHari)}T12:00:00+07:00`), pelanggan: k.pelanggan, pelangganId: k.kontakId, telepon: kt?.telepon, alamat: k.alamat,
    salesman: k.createdBy.slice(0, 100), subtotal: String(h.subtotal), ppnPersen: String(h.ppn ? PPN_PERSEN : 0), ppn: String(h.ppn), grandTotal: String(h.total), metodeBayar: 'tempo', sisaPiutang: String(h.total),
    status: 'belum_lunas', divisi: 'SEWA', cabang: 'Pusat', catatan: `Sewa ${nomorKontrak(k)}`, proyekId: k.proyekId, pph23: h.pph23, createdBy: pelaku.nama.slice(0, 50),
  });
  await posting(tx, {
    tanggal: p.tanggal, divisi: 'SEWA', cabang: 'Pusat', sumber: 'TAGIHAN_SEWA', referensi: noFaktur, keterangan: `Tagihan sewa ${noFaktur} (${nomorKontrak(k)}) ke ${k.pelanggan}`, user: pelaku.nama,
    baris: [{ akun: AKUN.PIUTANG, debit: h.total }, ...h.baris.map((b) => ({ akun: AKUN_BARIS[b.jenis], kredit: b.total })), { akun: AKUN.PPN_KELUARAN, kredit: h.ppn }],
  });
  await catat(tx, pelaku, 'TERBIT_TAGIHAN_SEWA', `${noFaktur} ${nomorKontrak(k)} ${k.pelanggan}: ${rupiah(h.total)}`);
  // Sewa yang dibayar di muka otomatis mengurangi tagihan
  if (dimuka > 0) await pakaiTitipan(tx, k.id, { jenis: 'dimuka', noFaktur, jumlah: Math.min(dimuka, h.total), nomor: nomorPakai }, pelaku);
  await siapkanAkhir(tx, k.id, pelaku.nama);
  return { noFaktur };
}

/** Tagihan salah: jurnalnya dibalik dan isinya kembali menjadi rancangan. Hanya tagihan terakhir dan belum dibayar. */
export async function batalkanTagihan(tx: Tx, noFaktur: string, alasan: string, pelaku: PelakuSewa) {
  const [cari] = await tx.select({ kontrakId: tagihanSewa.kontrakId }).from(tagihanSewa).where(eq(tagihanSewa.noFaktur, noFaktur)).limit(1);
  if (!cari) throw new BusinessError('Tagihan tidak ditemukan', 404);
  if (!alasan) throw new BusinessError('Alasan wajib diisi');
  const k = await kunciKontrak(tx, cari.kontrakId);
  const terbit = await tx.select().from(tagihanSewa).where(and(eq(tagihanSewa.kontrakId, k.id), eq(tagihanSewa.status, 'terbit'))).orderBy(desc(tagihanSewa.terbitPada));
  const t = terbit.find((x) => x.noFaktur === noFaktur);
  if (!t) throw new BusinessError('Tagihan ini sudah dibatalkan', 409);
  if (terbit[0].id !== t.id) throw new BusinessError(`Batalkan dulu tagihan yang lebih baru (${terbit[0].noFaktur})`, 409);
  const [f] = await tx.select().from(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, noFaktur)).for('update').limit(1);
  if (Number(f.dibayar) > 0) throw new BusinessError('Tagihan ini sudah dibayar. Batalkan pembayarannya dulu di halaman Piutang.', 409);
  await tx.delete(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, noFaktur));
  await balikJurnal(tx, { referensi: noFaktur, sumber: ['TAGIHAN_SEWA'], keterangan: `Tagihan sewa ${noFaktur} dibatalkan: ${alasan}`, user: pelaku.nama });
  await tx.delete(tagihanSewaBaris).where(and(eq(tagihanSewaBaris.tagihanId, t.id), eq(tagihanSewaBaris.manual, false)));
  const [rancangan] = await tx.select({ id: tagihanSewa.id }).from(tagihanSewa).where(and(eq(tagihanSewa.kontrakId, k.id), eq(tagihanSewa.status, 'rancangan'))).limit(1);
  if (rancangan) { // rancangan berikutnya menghitung kumulatif, jadi cukup menerima baris tambahannya
    await tx.update(tagihanSewaBaris).set({ tagihanId: rancangan.id }).where(eq(tagihanSewaBaris.tagihanId, t.id));
    await tx.delete(tagihanSewa).where(eq(tagihanSewa.id, t.id));
  } else {
    await tx.update(tagihanSewa).set({ status: 'rancangan', noFaktur: null, terbitPada: null }).where(eq(tagihanSewa.id, t.id));
  }
  if (k.status === 'selesai') await tx.update(kontrakSewa).set({ status: 'berjalan' }).where(eq(kontrakSewa.id, k.id));
  await catat(tx, pelaku, 'BATAL_TAGIHAN_SEWA', `${noFaktur} ${k.pelanggan} ${rupiah(Number(f.grandTotal))}: ${alasan}`);
}

// ---------- Uang titipan dan bayar di muka ----------

export type JenisTitipan = 'deposit' | 'dimuka';
const AKUN_TITIPAN: Record<JenisTitipan, string> = { deposit: AKUN.TITIPAN_PENYEWA, dimuka: AKUN.SEWA_DIMUKA };
export const NAMA_TITIPAN: Record<JenisTitipan, string> = { deposit: 'uang titipan', dimuka: 'sewa dibayar di muka' };
function wajibJenis(j: unknown): JenisTitipan {
  if (j !== 'deposit' && j !== 'dimuka') throw new BusinessError('Pilih uang titipan atau sewa di muka');
  return j;
}

export async function saldoTitipan(ex: Executor, kontrakId: string): Promise<Record<JenisTitipan, number>> {
  const rows = await ex.select({ jenis: titipanSewa.jenis, n: sql<number>`SUM(CASE WHEN ${titipanSewa.arah} = 'masuk' THEN ${titipanSewa.jumlah} ELSE -${titipanSewa.jumlah} END)::float8` })
    .from(titipanSewa).where(and(eq(titipanSewa.kontrakId, kontrakId), isNull(titipanSewa.batalPada))).groupBy(titipanSewa.jenis);
  const ambil = (j: JenisTitipan) => Number(rows.find((r) => r.jenis === j)?.n ?? 0);
  return { deposit: ambil('deposit'), dimuka: ambil('dimuka') };
}

export async function terimaTitipan(tx: Tx, kontrakId: string, p: { jenis: unknown; jumlah: number; metode: unknown; tanggal: Date }, pelaku: PelakuSewa): Promise<{ nomor: string }> {
  const k = await kunciKontrak(tx, kontrakId);
  const jenis = wajibJenis(p.jenis);
  if (k.status !== 'dipesan' && k.status !== 'berjalan') throw new BusinessError('Uang hanya diterima untuk kontrak yang sudah disetujui dan belum selesai', 409);
  const jumlah = wajibRupiah(p.jumlah, 'Jumlah', 1);
  if (jenis === 'deposit') {
    // Melebihi kesepakatan hampir selalu tercatat dua kali
    const kurang = Math.max(0, k.deposit - (await saldoTitipan(tx, kontrakId)).deposit);
    if (jumlah > kurang) throw new BusinessError(`Uang titipan yang belum diterima ${rupiah(kurang)}. Catat kelebihannya sebagai sewa di muka.`, 409);
  }
  const metode = wajibMetode(p.metode);
  wajibTanggal(p.tanggal);
  const nomor = await nomorUrut(tx, 'DEP', p.tanggal);
  const terima = await penerimaKas(tx, pelaku.username, metode, 'SEWA');
  const jurnalId = await posting(tx, {
    tanggal: p.tanggal, divisi: 'SEWA', cabang: 'Pusat', sumber: 'TITIPAN_SEWA', referensi: nomor, keterangan: `Terima ${NAMA_TITIPAN[jenis]} ${nomorKontrak(k)} dari ${k.pelanggan}`, user: pelaku.nama,
    baris: [{ akun: terima.akun, debit: jumlah, sales: terima.sales }, { akun: AKUN_TITIPAN[jenis], kredit: jumlah }],
  });
  await tx.insert(titipanSewa).values({ nomor, kontrakId, jenis, arah: 'masuk', jumlah, metode, tanggal: p.tanggal, jurnalId, oleh: pelaku.nama.slice(0, 100) });
  await catat(tx, pelaku, 'TERIMA_TITIPAN', `${nomor} ${nomorKontrak(k)} ${k.pelanggan}: ${rupiah(jumlah)} (${NAMA_TITIPAN[jenis]}, ${metode})`);
  return { nomor };
}

/** Uang yang sudah diterima dipakai melunasi tagihan sewa kontrak ini: piutang berkurang, kas tidak berubah. */
export async function pakaiTitipan(tx: Tx, kontrakId: string, p: { jenis: unknown; noFaktur: string; jumlah: number; nomor?: string }, pelaku: PelakuSewa): Promise<{ nomor: string }> {
  const k = await kunciKontrak(tx, kontrakId);
  const jenis = wajibJenis(p.jenis);
  const jumlah = wajibRupiah(p.jumlah, 'Jumlah', 1);
  const [t] = await tx.select({ id: tagihanSewa.id }).from(tagihanSewa).where(and(eq(tagihanSewa.kontrakId, kontrakId), eq(tagihanSewa.noFaktur, p.noFaktur))).limit(1);
  if (!t) throw new BusinessError('Tagihan tidak ditemukan di kontrak ini', 404);
  const saldo = (await saldoTitipan(tx, kontrakId))[jenis];
  if (jumlah > saldo) throw new BusinessError(`Sisa ${NAMA_TITIPAN[jenis]} hanya ${rupiah(saldo)}`);
  const tanggal = new Date();
  const nomor = p.nomor ?? (await nomorUrut(tx, 'DEP'));
  const { mutasi } = await bayarPiutang(tx, p.noFaktur, { jumlah, metode: jenis === 'deposit' ? 'titipan' : 'dimuka', tanggal, username: pelaku.username, jatuhTempoBaru: null, catatan: `Dari ${NAMA_TITIPAN[jenis]} ${nomorKontrak(k)}` }, pelaku.nama.slice(0, 50));
  await tx.insert(titipanSewa).values({ nomor, kontrakId, jenis, arah: 'pakai', jumlah, tanggal, noFaktur: p.noFaktur, mutasiId: mutasi.id, oleh: pelaku.nama.slice(0, 100) });
  await siapkanAkhir(tx, kontrakId, pelaku.nama);
  return { nomor };
}

export async function kembalikanTitipan(tx: Tx, kontrakId: string, p: { jenis: unknown; jumlah: number; metode: unknown; tanggal: Date; izin: string | null }, pelaku: PelakuSewa): Promise<{ nomor: string }> {
  const k = await kunciKontrak(tx, kontrakId);
  const jenis = wajibJenis(p.jenis);
  const jumlah = wajibRupiah(p.jumlah, 'Jumlah', 1);
  const metode = wajibMetode(p.metode);
  wajibTanggal(p.tanggal);
  const saldo = (await saldoTitipan(tx, kontrakId))[jenis];
  if (jumlah > saldo) throw new BusinessError(`Sisa ${NAMA_TITIPAN[jenis]} hanya ${rupiah(saldo)}`);
  if (k.status !== 'batal') {
    const d = await muatHitung(tx, kontrakId);
    const [{ rancangan, sisa }] = (await tx.execute(sql`
      SELECT COUNT(*) FILTER (WHERE t.status = 'rancangan')::int AS rancangan, COALESCE(SUM(f.sisa_piutang), 0)::float8 AS sisa
      FROM tagihan_sewa t LEFT JOIN faktur_penjualan f ON f.no_faktur = t.no_faktur WHERE t.kontrak_id = ${kontrakId}`)) as unknown as { rancangan: number; sisa: number }[];
    const masalah = !tuntas(d) ? 'Alat belum kembali semua atau belum diperiksa' : rancangan ? 'Tagihan akhir belum diterbitkan' : sisa > 0 ? `Tagihan sewa belum lunas ${rupiah(sisa)}` : '';
    if (masalah) await mintaIzin(tx, masalah, p.izin, pelaku, `Pengembalian ${NAMA_TITIPAN[jenis]} ${nomorKontrak(k)}`);
  }
  const nomor = await nomorUrut(tx, 'DEP', p.tanggal);
  const jurnalId = await posting(tx, {
    tanggal: p.tanggal, divisi: 'SEWA', cabang: 'Pusat', sumber: 'TITIPAN_SEWA', referensi: nomor, keterangan: `Kembalikan ${NAMA_TITIPAN[jenis]} ${nomorKontrak(k)} ke ${k.pelanggan}`, user: pelaku.nama,
    baris: [{ akun: AKUN_TITIPAN[jenis], debit: jumlah }, { akun: akunKas(metode), kredit: jumlah }],
  });
  await tx.insert(titipanSewa).values({ nomor, kontrakId, jenis, arah: 'kembali', jumlah, metode, tanggal: p.tanggal, jurnalId, oleh: pelaku.nama.slice(0, 100) });
  await catat(tx, pelaku, 'KEMBALI_TITIPAN', `${nomor} ${nomorKontrak(k)} ${k.pelanggan}: ${rupiah(jumlah)} (${metode})`);
  await siapkanAkhir(tx, kontrakId, pelaku.nama);
  return { nomor };
}

/** Salah catat terima atau kembali. Yang dipakai untuk tagihan dibatalkan lewat pembayarannya di Piutang. */
export async function batalkanTitipan(tx: Tx, kontrakId: string, titipanId: string, alasan: string, pelaku: PelakuSewa) {
  const k = await kunciKontrak(tx, kontrakId);
  const [t] = await tx.select().from(titipanSewa).where(and(eq(titipanSewa.id, titipanId), eq(titipanSewa.kontrakId, kontrakId))).limit(1);
  if (!t) throw new BusinessError('Catatan tidak ditemukan', 404);
  if (!alasan) throw new BusinessError('Alasan wajib diisi');
  if (t.batalPada) throw new BusinessError('Catatan ini sudah dibatalkan', 409);
  if (t.arah === 'pakai' || !t.jurnalId) throw new BusinessError('Batalkan lewat pembayaran tagihannya di halaman Piutang');
  if (t.arah === 'masuk' && (await saldoTitipan(tx, kontrakId))[t.jenis] < t.jumlah) throw new BusinessError('Uang ini sudah dipakai atau dikembalikan', 409);
  const [pegang] = await tx.select({ sales: jurnalBaris.sales }).from(jurnalBaris).where(and(eq(jurnalBaris.jurnalId, t.jurnalId), isNotNull(jurnalBaris.sales))).limit(1);
  if (pegang) throw new BusinessError(`Uang ini diterima ${pegang.sales}. Selesaikan lewat halaman Setoran.`, 409);
  await balikSatuJurnal(tx, t.jurnalId, `${t.nomor} dibatalkan: ${alasan}`, pelaku.nama);
  await tx.update(titipanSewa).set({ batalPada: new Date() }).where(eq(titipanSewa.id, t.id));
  if (k.status === 'selesai') await tx.update(kontrakSewa).set({ status: 'berjalan' }).where(eq(kontrakSewa.id, k.id));
  await catat(tx, pelaku, 'BATAL_TITIPAN', `${t.nomor} ${nomorKontrak(k)} ${rupiah(t.jumlah)}: ${alasan}`);
  await siapkanAkhir(tx, kontrakId, pelaku.nama);
}

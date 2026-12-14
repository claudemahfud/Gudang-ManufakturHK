import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { fakturPenjualan, jurnalBaris, keuangan, logs, piutangMutasi, titipanSewa } from '@/shared/lib/db/schema';
import { BusinessError } from '@/shared/lib/stock';
import { AKUN, balikSatuJurnal, penerimaKas, posting } from '@/shared/lib/jurnal';

// ============================================================
// Piutang pelanggan dari Faktur Penjualan.
// - bayarPiutang: lunas penuh atau cicilan (+ opsional mundurkan jatuh tempo sisa)
// - mundurkanJatuhTempo: tagihan ditunda tanpa pembayaran
// - auditPiutang: cocokkan header faktur, riwayat mutasi, dan kas
// Fungsi tulis wajib dipanggil di dalam db.transaction.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

export type MetodeTerima = 'tunai' | 'transfer' | 'qris' | 'titipan' | 'dimuka';
export const LABEL_METODE_TERIMA: Record<MetodeTerima, string> = { tunai: 'Tunai', transfer: 'Transfer', qris: 'QRIS', titipan: 'Uang titipan', dimuka: 'Bayar di muka' };
/** Uangnya sudah diterima sebelumnya (2-1600 / 2-1650): melunasi tagihan tanpa kas masuk baru. */
const AKUN_DITERIMA_DULU: Partial<Record<string, string>> = { titipan: AKUN.TITIPAN_PENYEWA, dimuka: AKUN.SEWA_DIMUKA };

const rp = (n: number) => Math.round(n * 100) / 100;
const HARI = 24 * 60 * 60 * 1000;
/** Awal hari menurut waktu Jakarta; server berjalan di UTC. */
const awalHari = (d: Date) => Math.floor((d.getTime() + 7 * 3_600_000) / HARI) * HARI;
const tgl = (d: Date | null) => (d ? d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');

async function kunciFaktur(tx: Tx, noFaktur: string) {
  // FOR UPDATE: dua pembayaran bersamaan untuk faktur yang sama antre, sisa tidak bisa minus
  const [f] = await tx.select().from(fakturPenjualan).where(eq(fakturPenjualan.noFaktur, noFaktur)).for('update').limit(1);
  if (!f) throw new BusinessError('Faktur tidak ditemukan (mungkin sudah dibatalkan)', 404);
  return f;
}

export interface BayarInput {
  jumlah: number;
  /** Dipotong penyewa dan disetor ke negara: mengurangi piutang, bukan uang masuk. */
  pph23?: number;
  buktiPotong?: string | null;
  metode: MetodeTerima;
  tanggal: Date;
  /** Username penerima uang: tunai wajib disetor ke Finance Pusat (kecuali Finance Pusat sendiri). */
  username?: string | null;
  /** Jatuh tempo baru untuk sisa (hanya bila belum lunas setelah pembayaran ini). */
  jatuhTempoBaru: Date | null;
  catatan: string | null;
}

export async function bayarPiutang(tx: Tx, noFaktur: string, p: BayarInput, user: string) {
  const f = await kunciFaktur(tx, noFaktur);
  const sisa = rp(Number(f.sisaPiutang));
  const uang = rp(p.jumlah);
  const pph23 = rp(p.pph23 ?? 0);
  const jumlah = rp(uang + pph23);
  if (sisa <= 0) throw new BusinessError(`Faktur ${noFaktur} sudah lunas`);
  if (!(uang >= 0) || !(pph23 >= 0)) throw new BusinessError('Jumlah pembayaran tidak valid');
  if (!(jumlah > 0)) throw new BusinessError('Jumlah pembayaran harus lebih dari 0');
  if (jumlah > sisa) {
    throw new BusinessError(`Pembayaran Rp ${jumlah.toLocaleString('id-ID')} melebihi sisa piutang Rp ${sisa.toLocaleString('id-ID')}`);
  }
  if (pph23 > 0) {
    const [{ sudah }] = await tx.select({ sudah: sql<number>`COALESCE(SUM(CASE WHEN ${piutangMutasi.jenis} = 'bayar' THEN ${piutangMutasi.pph23} ELSE -${piutangMutasi.pph23} END), 0)::float8` })
      .from(piutangMutasi).where(and(eq(piutangMutasi.noFaktur, noFaktur), inArray(piutangMutasi.jenis, ['bayar', 'batal_bayar'])));
    if (pph23 > rp(f.pph23 - sudah)) throw new BusinessError(`PPh 23 tagihan ini tinggal Rp ${rp(f.pph23 - sudah).toLocaleString('id-ID')}`);
  }
  if (awalHari(p.tanggal) < awalHari(f.tanggal)) throw new BusinessError('Tanggal bayar tidak boleh sebelum tanggal faktur');

  const dibayar = rp(Number(f.dibayar) + jumlah);
  const sisaBaru = rp(sisa - jumlah);
  const lunas = sisaBaru <= 0;

  let jatuhTempo = f.jatuhTempo;
  if (!lunas && p.jatuhTempoBaru) {
    if (awalHari(p.jatuhTempoBaru) < awalHari(p.tanggal)) {
      throw new BusinessError('Jatuh tempo baru tidak boleh sebelum tanggal pembayaran');
    }
    jatuhTempo = p.jatuhTempoBaru;
  }
  const tempoBerubah = !lunas && !!p.jatuhTempoBaru && jatuhTempo?.getTime() !== f.jatuhTempo?.getTime();

  const [faktur] = await tx
    .update(fakturPenjualan)
    .set({
      dibayar: String(dibayar),
      sisaPiutang: String(sisaBaru),
      status: lunas ? 'lunas' : 'sebagian',
      jatuhTempo,
    })
    .where(eq(fakturPenjualan.noFaktur, noFaktur))
    .returning();

  const [mutasi] = await tx
    .insert(piutangMutasi)
    .values({
      noFaktur,
      jenis: 'bayar',
      tanggal: p.tanggal,
      jumlah: String(jumlah),
      metode: p.metode,
      jatuhTempoLama: tempoBerubah ? f.jatuhTempo : null,
      jatuhTempoBaru: tempoBerubah ? jatuhTempo : null,
      sisaSetelah: String(sisaBaru),
      catatan: p.catatan,
      pph23,
      buktiPotong: p.buktiPotong || null,
      createdBy: user,
    })
    .returning();

  const akunDulu = AKUN_DITERIMA_DULU[p.metode];
  if (uang > 0 && !akunDulu) await tx.insert(keuangan).values({
    tanggal: p.tanggal,
    jenis: 'masuk',
    kategori: lunas ? 'Pelunasan Piutang' : 'Cicilan Piutang',
    jumlah: String(uang),
    divisi: f.divisi,
    cabang: f.cabang,
    keterangan: `${lunas ? 'Pelunasan' : 'Cicilan'} faktur ${noFaktur} (${LABEL_METODE_TERIMA[p.metode]}) dari ${f.pelanggan}${lunas ? '' : `, sisa Rp ${sisaBaru.toLocaleString('id-ID')}`}`,
    referensi: noFaktur,
    createdBy: user,
  });

  const terima = akunDulu ? { akun: akunDulu, sales: undefined } : await penerimaKas(tx, p.username, p.metode, f.divisi);
  const jurnalId = await posting(tx, {
    tanggal: p.tanggal,
    divisi: f.divisi,
    cabang: f.cabang,
    sumber: 'BAYAR_PIUTANG',
    referensi: noFaktur,
    keterangan: `${lunas ? 'Pelunasan' : 'Cicilan'} piutang faktur ${noFaktur} dari ${f.pelanggan} (${LABEL_METODE_TERIMA[p.metode]})`,
    user,
    baris: [
      { akun: terima.akun, debit: uang, sales: terima.sales },
      { akun: AKUN.PPH23_DIMUKA, debit: pph23 },
      { akun: AKUN.PIUTANG, kredit: jumlah },
    ],
  });

  if (jurnalId) await tx.update(piutangMutasi).set({ jurnalId }).where(eq(piutangMutasi.id, mutasi.id));

  await tx.insert(logs).values({
    user,
    aksi: lunas ? 'PELUNASAN_PIUTANG' : 'CICILAN_PIUTANG',
    detail: `Faktur ${noFaktur} (${f.pelanggan}): terima Rp ${uang.toLocaleString('id-ID')} ${LABEL_METODE_TERIMA[p.metode]}${pph23 ? `, dipotong PPh 23 Rp ${pph23.toLocaleString('id-ID')}` : ''}, sisa Rp ${sisaBaru.toLocaleString('id-ID')}${tempoBerubah ? `, jatuh tempo ${tgl(f.jatuhTempo)} -> ${tgl(jatuhTempo)}` : ''}`,
  });

  return { faktur, mutasi };
}

/**
 * Batalkan SATU pembayaran bon (Mode UMKM & Persewaan): sisa piutang pulih, kas keluar kembali,
 * jurnalnya dibalik. Riwayat tidak dihapus; pembatalan dicatat sebagai mutasi 'batal_bayar'.
 */
export async function batalBayarPiutang(tx: Tx, noFaktur: string, mutasiId: string, user: string) {
  const f = await kunciFaktur(tx, noFaktur); // dua pembatalan bersamaan antre di sini
  if (f.divisi !== 'UMKM' && f.divisi !== 'SEWA') throw new BusinessError('Pembatalan pembayaran hanya tersedia di Mode UMKM dan Persewaan');
  const [m] = await tx
    .select()
    .from(piutangMutasi)
    .where(and(eq(piutangMutasi.id, mutasiId), eq(piutangMutasi.noFaktur, noFaktur)))
    .limit(1);
  if (!m || m.jenis !== 'bayar') throw new BusinessError('Pembayaran tidak ditemukan', 404);
  const [sudah] = await tx.select({ id: piutangMutasi.id }).from(piutangMutasi).where(eq(piutangMutasi.pembalikDari, m.id)).limit(1);
  if (sudah) throw new BusinessError('Pembayaran ini sudah dibatalkan', 409);
  if (!m.jurnalId) throw new BusinessError('Pembayaran ini tidak bisa dibatalkan otomatis');
  // Uang yang masih atau pernah dipegang penjual diselesaikan lewat Setoran, bukan dibalik di sini
  const [pegang] = await tx.select({ sales: jurnalBaris.sales }).from(jurnalBaris).where(and(eq(jurnalBaris.jurnalId, m.jurnalId), isNotNull(jurnalBaris.sales))).limit(1);
  if (pegang) throw new BusinessError(`Uang ini diterima ${pegang.sales}. Selesaikan lewat halaman Setoran.`, 409);

  const jumlah = rp(Number(m.jumlah));
  const dibayar = rp(Number(f.dibayar) - jumlah);
  const sisa = rp(Number(f.sisaPiutang) + jumlah);
  const [faktur] = await tx
    .update(fakturPenjualan)
    .set({ dibayar: String(dibayar), sisaPiutang: String(sisa), status: dibayar > 0 ? 'sebagian' : 'belum_lunas' })
    .where(eq(fakturPenjualan.noFaktur, noFaktur))
    .returning();

  await tx.insert(piutangMutasi).values({
    noFaktur, jenis: 'batal_bayar', jumlah: String(jumlah), metode: m.metode, sisaSetelah: String(sisa),
    pembalikDari: m.id, pph23: m.pph23, createdBy: user.slice(0, 50),
  });
  // Dibayar dari titipan: saldo titipannya pulih
  await tx.update(titipanSewa).set({ batalPada: new Date() }).where(eq(titipanSewa.mutasiId, m.id));
  const uang = rp(jumlah - m.pph23);
  if (uang > 0 && !AKUN_DITERIMA_DULU[m.metode ?? '']) await tx.insert(keuangan).values({
    tanggal: new Date(), jenis: 'keluar', kategori: 'Pembatalan Pembayaran Piutang', jumlah: String(uang),
    divisi: f.divisi, cabang: f.cabang, referensi: noFaktur, createdBy: user.slice(0, 50),
    keterangan: `Pembatalan pembayaran faktur ${noFaktur} (${f.pelanggan})`,
  });
  await balikSatuJurnal(tx, m.jurnalId, `Batal pembayaran faktur ${noFaktur}`, user);
  await tx.insert(logs).values({
    user, aksi: 'BATAL_BAYAR_PIUTANG',
    detail: `Faktur ${noFaktur} (${f.pelanggan}): batalkan pembayaran Rp ${jumlah.toLocaleString('id-ID')}, sisa Rp ${sisa.toLocaleString('id-ID')}`,
  });
  return { faktur };
}

export async function mundurkanJatuhTempo(tx: Tx, noFaktur: string, baru: Date, alasan: string, user: string) {
  const f = await kunciFaktur(tx, noFaktur);
  if (Number(f.sisaPiutang) <= 0) throw new BusinessError(`Faktur ${noFaktur} sudah lunas`);
  if (!alasan.trim()) throw new BusinessError('Alasan penundaan wajib diisi');
  // Mundur = lebih lambat dari jatuh tempo sekarang (atau dari hari ini bila belum ada)
  const acuan = f.jatuhTempo ?? new Date();
  if (awalHari(baru) <= awalHari(acuan)) {
    throw new BusinessError(`Jatuh tempo baru harus setelah ${tgl(acuan)}`);
  }

  const [faktur] = await tx
    .update(fakturPenjualan)
    .set({ jatuhTempo: baru })
    .where(eq(fakturPenjualan.noFaktur, noFaktur))
    .returning();

  const [mutasi] = await tx
    .insert(piutangMutasi)
    .values({
      noFaktur,
      jenis: 'ubah_tempo',
      jumlah: '0',
      jatuhTempoLama: f.jatuhTempo,
      jatuhTempoBaru: baru,
      sisaSetelah: f.sisaPiutang,
      catatan: alasan.trim(),
      createdBy: user,
    })
    .returning();

  await tx.insert(logs).values({
    user,
    aksi: 'MUNDUR_JATUH_TEMPO',
    detail: `Faktur ${noFaktur} (${f.pelanggan}): jatuh tempo ${tgl(f.jatuhTempo)} -> ${tgl(baru)}. Alasan: ${alasan.trim()}`,
  });

  return { faktur, mutasi };
}

/** Hari lewat jatuh tempo (negatif = belum jatuh tempo). null bila tanpa jatuh tempo. */
export function hariTerlambat(jatuhTempo: Date | null, sekarang = new Date()) {
  return jatuhTempo ? Math.round((awalHari(sekarang) - awalHari(jatuhTempo)) / HARI) : null;
}

export interface TemuanAudit {
  noFaktur: string;
  pelanggan: string | null;
  masalah: string;
}

/**
 * Audit arus kas piutang. Untuk setiap faktur:
 * 1. grand total = dibayar + sisa piutang + nilai retur (potong piutang & refund)
 * 2. status sesuai sisa (lunas / sebagian / belum lunas)
 * 3. dibayar = kas bersih yang tercatat dengan referensi faktur ini
 * 4. jumlah cicilan − refund retur <= dibayar (selisihnya = uang muka saat faktur dibuat)
 * Ditambah kas berreferensi faktur yang fakturnya sudah tidak ada tetapi belum nol.
 */
export async function auditPiutang(ex: Executor = db) {
  const rows = (await ex.execute(sql`
    SELECT f.no_faktur, f.pelanggan, f.grand_total::float8 AS grand, f.dibayar::float8 AS dibayar,
           f.sisa_piutang::float8 AS sisa, f.status,
           COALESCE(k.net, 0)::float8 AS kas_net, COALESCE(m.cicilan, 0)::float8 AS cicilan,
           COALESCE(m.retur, 0)::float8 AS retur, COALESCE(m.refund, 0)::float8 AS refund
    FROM faktur_penjualan f
    LEFT JOIN (
      SELECT referensi, SUM(CASE WHEN jenis = 'masuk' THEN jumlah ELSE -jumlah END) AS net
      FROM keuangan WHERE referensi IS NOT NULL GROUP BY referensi
    ) k ON k.referensi = f.no_faktur
    LEFT JOIN (
      SELECT no_faktur,
             SUM(CASE jenis WHEN 'bayar' THEN jumlah WHEN 'batal_bayar' THEN -jumlah ELSE 0 END) AS cicilan,
             SUM(CASE jenis WHEN 'retur' THEN jumlah WHEN 'batal_retur' THEN -jumlah ELSE 0 END) AS retur,
             SUM(CASE jenis WHEN 'refund' THEN jumlah WHEN 'batal_refund' THEN -jumlah ELSE 0 END) AS refund
      FROM piutang_mutasi WHERE jenis <> 'ubah_tempo' GROUP BY no_faktur
    ) m ON m.no_faktur = f.no_faktur
    WHERE f.divisi NOT IN ('UMKM', 'SEWA')
  `)) as unknown as {
    no_faktur: string; pelanggan: string; grand: number; dibayar: number; sisa: number;
    status: string; kas_net: number; cicilan: number; retur: number; refund: number;
  }[];

  const yatim = (await ex.execute(sql`
    SELECT k.referensi, SUM(CASE WHEN k.jenis = 'masuk' THEN k.jumlah ELSE -k.jumlah END)::float8 AS net
    FROM keuangan k
    WHERE k.referensi IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM faktur_penjualan f WHERE f.no_faktur = k.referensi)
    GROUP BY k.referensi
    HAVING ABS(SUM(CASE WHEN k.jenis = 'masuk' THEN k.jumlah ELSE -k.jumlah END)) > 0.009
  `)) as unknown as { referensi: string; net: number }[];

  const beda = (a: number, b: number) => Math.abs(a - b) > 0.009;
  const f = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;
  const temuan: TemuanAudit[] = [];
  let totalPiutang = 0;
  let totalKasFaktur = 0;

  for (const r of rows) {
    totalPiutang += r.sisa;
    totalKasFaktur += r.kas_net;
    const t = (masalah: string) => temuan.push({ noFaktur: r.no_faktur, pelanggan: r.pelanggan, masalah });
    // Retur pelanggan memotong sisa (retur) atau mengembalikan uang yang sudah dibayar (refund)
    const diretur = r.retur + r.refund;
    if (beda(r.grand, r.dibayar + r.sisa + diretur)) {
      t(`Grand total ${f(r.grand)} ≠ dibayar ${f(r.dibayar)} + sisa ${f(r.sisa)}${diretur ? ` + retur ${f(diretur)}` : ''}`);
    }
    const statusSeharusnya = r.sisa <= 0.009 ? 'lunas' : r.dibayar > 0.009 ? 'sebagian' : 'belum_lunas';
    if (r.status !== statusSeharusnya) t(`Status "${r.status}" seharusnya "${statusSeharusnya}"`);
    if (beda(r.dibayar, r.kas_net)) t(`Dibayar ${f(r.dibayar)} ≠ kas tercatat ${f(r.kas_net)}`);
    if (r.cicilan - r.refund - r.dibayar > 0.009) t(`Total cicilan ${f(r.cicilan)} melebihi dibayar ${f(r.dibayar)}`);
  }
  for (const y of yatim) {
    temuan.push({ noFaktur: y.referensi, pelanggan: null, masalah: `Faktur tidak ada, tetapi kas bersihnya ${f(y.net)} (seharusnya 0)` });
  }

  return {
    jumlahFaktur: rows.length,
    totalPiutang: rp(totalPiutang),
    totalKasFaktur: rp(totalKasFaktur),
    temuan,
    sehat: temuan.length === 0,
  };
}

import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { akun, jurnal, jurnalBaris, kunciBuku, masterCabang, users } from '@/shared/lib/db/schema';
import { bulanBerikut, bulanWib } from '@/shared/lib/alat-hitung';
import { BusinessError } from '@/shared/lib/stock';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { modeDari, type ModeUsaha } from '@/shared/lib/mode';

// ============================================================
// Jurnal akuntansi berpasangan (double-entry). Wajib dipanggil di dalam db.transaction
// bersama transaksi asalnya, sehingga buku besar selalu sama dengan transaksi operasional.
// - Entitas MANUFAKTUR, FNB, UMKM, dan SEWA adalah usaha terpisah (diambil dari divisi).
// - Transaksi di cabang FRANCHISE milik pewaralaba, bukan buku perusahaan: tidak dijurnal.
// - Jurnal tidak diubah/dihapus; pembatalan = jurnal pembalik (balikJurnal).
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

export type Entitas = ModeUsaha;

/** Kode akun yang dipakai jurnal otomatis (lihat migrasi 012). */
export const AKUN = {
  KAS_TUNAI: '1-1100',
  BANK: '1-1200',
  KAS_QRIS: '1-1300',
  KAS_SALES: '1-1350',
  PIUTANG: '1-1400',
  PERSEDIAAN: '1-1500',
  HUTANG_USAHA: '2-1100',
  HUTANG_REIMBURSE: '2-1500',
  PPN_KELUARAN: '2-1200',
  PAJAK_RESTORAN: '2-1250',
  MODAL: '3-1000',
  PENJUALAN_POS: '4-1100',
  PENJUALAN_FAKTUR: '4-1200',
  PENJUALAN_FRANCHISE: '4-1300',
  PENDAPATAN_ONGKIR: '4-1400',
  PENDAPATAN_LAYANAN: '4-1500',
  PENDAPATAN_LAIN: '4-9000',
  RETUR_PENJUALAN: '4-2100',
  POTONGAN_PENJUALAN: '4-2200',
  HPP: '5-1100',
  SELISIH_PERSEDIAAN: '5-1200',
  KERUGIAN_RUSAK: '5-1300',
  PEMAKAIAN_SENDIRI: '5-1500',
  OVERHEAD_DIBEBANKAN: '5-1400',
  SELISIH_KAS: '6-2100',
  // Mode Persewaan (migrasi 036)
  PPN_MASUKAN: '1-1600',
  PPH23_DIMUKA: '1-1750',
  ALAT_DISEWAKAN: '1-2150',
  AKUMULASI_SUSUT: '1-2900',
  TITIPAN_PENYEWA: '2-1600',
  SEWA_DIMUKA: '2-1650',
  HUTANG_BANK: '2-2100',
  HUTANG_ALAT: '2-2200',
  PENDAPATAN_SEWA: '4-1600',
  PENDAPATAN_MOBILISASI: '4-1650',
  PENDAPATAN_DENDA: '4-1700',
  LABA_LEPAS_ALAT: '4-9100',
  BAYAR_DIMUKA: '1-1700',
  BEBAN_TRANSPORT: '6-1400',
  BEBAN_PEMELIHARAAN: '6-1700',
  BEBAN_SUSUT: '6-1800',
  BEBAN_LAIN: '6-1900',
  ADMIN_BANK: '6-2200',
  BEBAN_BUNGA: '6-2300',
} as const;

export const AKUN_KAS: readonly string[] = [AKUN.KAS_TUNAI, AKUN.BANK, AKUN.KAS_QRIS];

export const LABEL_SUMBER: Record<string, string> = {
  POS: 'Penjualan Kasir',
  BATAL_POS: 'Batal Item Kasir',
  FAKTUR: 'Faktur Penjualan',
  BAYAR_PIUTANG: 'Pembayaran Piutang',
  RETUR: 'Retur Pelanggan',
  PEMBELIAN: 'Pembelian',
  BATAL_PEMBELIAN: 'Batal Pembelian',
  BAYAR_HUTANG: 'Pembayaran Hutang',
  BIAYA: 'Biaya Operasional',
  REIMBURSE: 'Reimburse Karyawan',
  KAS_MANUAL: 'Kas Manual',
  SETORAN: 'Setoran ke Finance Pusat',
  VERIFIKASI: 'Transfer Tidak Ditemukan',
  KOREKSI_KAS: 'Batal Sesudah Disetor (Kas Kantor)',
  RUSAK: 'Barang Rusak',
  PAKAI_SENDIRI: 'Dipakai Sendiri / Bonus',
  BALANCING: 'Stock Balancing',
  SALDO_AWAL: 'Saldo Awal',
  MODAL: 'Tambah Modal',
  PRIVE: 'Ambil untuk Pribadi',
  PINDAH_KAS: 'Pindah Uang',
  PRODUKSI: 'Produksi Dapur',
  REVALUASI: 'Revaluasi HPP',
  KAS_OPNAME: 'Selisih Kas Opname',
  BELI_ALAT: 'Pembelian Alat',
  BIAYA_PINJAMAN: 'Biaya Pinjaman Alat',
  ANGSURAN_ALAT: 'Angsuran Alat',
  SUSUT_ALAT: 'Penyusutan Alat',
  LEPAS_ALAT: 'Pelepasan Alat',
  SERVIS_ALAT: 'Servis Alat',
  BBM_ALAT: 'BBM Alat',
  SURAT_ALAT: 'Asuransi dan Surat Alat',
  KLAIM_ALAT: 'Klaim Asuransi Alat',
  OPNAME_RAK: 'Opname Rak',
  TAGIHAN_SEWA: 'Tagihan Sewa',
  TITIPAN_SEWA: 'Uang Titipan Sewa',
  MANUAL: 'Jurnal Manual',
  PEMBALIK: 'Jurnal Pembalik',
};

export function entitasDari(divisi: string | null | undefined): Entitas {
  return modeDari(divisi);
}

/** Akun kas sesuai metode bayar (tunai/transfer/qris; tempo dengan uang muka = tunai). */
export function akunKas(metode: string | null | undefined): string {
  const m = String(metode || '').toLowerCase();
  if (m === 'transfer' || m.startsWith('transfer') || m === 'debit' || m === 'bank') return AKUN.BANK;
  if (m === 'qris' || m === 'e-wallet' || m === 'ewallet') return AKUN.KAS_QRIS;
  return AKUN.KAS_TUNAI;
}

const rp = (n: number) => Math.round(n * 100) / 100;

/**
 * Finance Pusat = penerima semua setoran: role UTAMA 'Finance & Accounting' di cabang Pusat.
 * Role tambahan tidak dihitung, agar penjual tidak bisa menghindari setoran lewat role tambahan.
 */
export function adalahFinancePusat(u: { role?: string | null; cabang?: string | null } | null | undefined) {
  return !!u && u.role === 'Finance & Accounting' && (u.cabang || 'Pusat') === 'Pusat';
}

export async function cekFinancePusat(ex: Executor, username: string | null | undefined) {
  if (!username) return false;
  const [u] = await ex.select({ role: users.role, cabang: users.cabang, aktif: users.aktif }).from(users).where(eq(users.username, username)).limit(1);
  return !!u?.aktif && adalahFinancePusat(u);
}

/**
 * Akun penerima uang untuk sebuah penjualan / penagihan. Siapa pun yang menerima TUNAI (Direktur,
 * Manager, gudang, sales) mencatatnya di 1-1350 sampai disetor ke Finance Pusat; transfer/QRIS
 * langsung ke Bank/QRIS perusahaan. Penerimaan ditandai username penerima: tunai untuk saldo
 * setoran, non-tunai untuk Verifikasi Transfer. Hanya Finance Pusat yang langsung ke Kas.
 * Mode UMKM (satu pengelola, tanpa setoran) selalu langsung ke akun kas.
 */
export async function penerimaKas(ex: Executor, username: string | null | undefined, metode: string | null | undefined, divisi: string) {
  const akunDasar = akunKas(metode);
  const langsung = { akun: akunDasar, sales: undefined as string | undefined };
  if (!username || entitasDari(divisi) === 'UMKM') return langsung;
  const [u] = await ex.select({ role: users.role, cabang: users.cabang }).from(users).where(eq(users.username, username)).limit(1);
  if (!u || adalahFinancePusat(u)) return langsung;
  const akunTujuan: string = akunDasar === AKUN.KAS_TUNAI ? AKUN.KAS_SALES : akunDasar;
  return { akun: akunTujuan, sales: username as string | undefined };
}

export interface BarisJurnal {
  akun: string;
  debit?: number;
  kredit?: number;
  keterangan?: string | null;
  /** Hanya untuk akun 1-1350: username sales pemegang kas. */
  sales?: string | null;
}

export interface JurnalInput {
  tanggal: Date;
  divisi: string; // MANUFAKTUR | FNB
  cabang: string;
  sumber: string;
  referensi: string | null;
  keterangan: string;
  user: string | null;
  baris: BarisJurnal[];
  /** Jurnal manual: abaikan pengecualian cabang franchise & simpan baris apa adanya. */
  manual?: boolean;
  pembalikDari?: string | null;
}

/** Cabang franchise = usaha pewaralaba, bukan buku perusahaan. */
export async function cabangFranchise(ex: Executor, cabang: string) {
  const [c] = await ex
    .select({ tipe: masterCabang.tipe })
    .from(masterCabang)
    .where(eq(masterCabang.namaCabang, cabang))
    .limit(1);
  return c?.tipe === 'FRANCHISE';
}

/**
 * Bersihkan baris: jumlah dibulatkan 2 desimal, akun sama digabung jadi saldo bersih
 * (mis. persediaan masuk & keluar dalam satu jurnal produksi), baris nol dibuang.
 * Jurnal manual tidak digabung (keterangan per baris dipertahankan).
 */
function rapikan(baris: BarisJurnal[], gabung: boolean) {
  const bersih = baris
    .map((b) => ({ akun: b.akun, debit: rp(Math.max(0, b.debit || 0)), kredit: rp(Math.max(0, b.kredit || 0)), keterangan: b.keterangan ?? null, sales: b.sales ?? null }))
    .filter((b) => b.debit > 0 || b.kredit > 0);
  if (!gabung) {
    return bersih.map((b) => {
      const net = rp(b.debit - b.kredit);
      return { ...b, debit: net > 0 ? net : 0, kredit: net < 0 ? -net : 0 };
    }).filter((b) => b.debit > 0 || b.kredit > 0);
  }
  // Digabung per akun (+ sales, agar saldo tiap sales terpisah)
  const per = new Map<string, { akun: string; sales: string | null; net: number }>();
  for (const b of bersih) {
    const kunci = `${b.akun}|${b.sales ?? ''}`;
    const cur = per.get(kunci) ?? { akun: b.akun, sales: b.sales, net: 0 };
    cur.net = rp(cur.net + b.debit - b.kredit);
    per.set(kunci, cur);
  }
  return [...per.values()]
    .filter((x) => Math.abs(x.net) >= 0.01)
    .map((x) => ({ akun: x.akun, debit: x.net > 0 ? x.net : 0, kredit: x.net < 0 ? rp(-x.net) : 0, keterangan: null, sales: x.sales }));
}

export const namaBulan = (bulan: string) => new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${bulan}-01T00:00:00Z`));

/**
 * Bulan yang sudah dikunci tidak boleh berubah; koreksinya masuk ke bulan berjalan.
 * FOR SHARE: penguncian bulan (UPDATE baris yang sama) menunggu transaksi yang sedang menulis jurnal.
 */
export async function wajibBulanTerbuka(tx: Tx, entitas: ModeUsaha, tanggal: Date) {
  const [k] = await tx.select({ sampai: kunciBuku.sampai }).from(kunciBuku).where(eq(kunciBuku.entitas, entitas)).for('share').limit(1);
  if (k?.sampai && bulanWib(tanggal) <= k.sampai) {
    throw new BusinessError(`Pembukuan sampai ${namaBulan(k.sampai)} sudah dikunci. Pakai tanggal sesudahnya.`, 409);
  }
}

/** Jurnal otomatis untuk bulan yang sudah dikunci (mis. penyusutan yang tertinggal) masuk ke awal bulan terbuka pertama. */
export async function tanggalTerbuka(tx: Tx, entitas: ModeUsaha, tanggal: Date): Promise<Date> {
  const [k] = await tx.select({ sampai: kunciBuku.sampai }).from(kunciBuku).where(eq(kunciBuku.entitas, entitas)).for('share').limit(1);
  return k?.sampai && bulanWib(tanggal) <= k.sampai ? new Date(`${bulanBerikut(k.sampai)}-01T12:00:00+07:00`) : tanggal;
}

/**
 * Catat satu jurnal seimbang. Return id jurnal, atau null bila tidak ada yang perlu dijurnal
 * (semua baris nol / cabang franchise). Tidak seimbang = kesalahan program: dilempar.
 */
export async function posting(tx: Tx, j: JurnalInput): Promise<string | null> {
  if (!j.manual && (await cabangFranchise(tx, j.cabang))) return null;

  const baris = rapikan(j.baris, !j.manual);
  if (baris.length === 0) return null;
  const d = rp(baris.reduce((s, b) => s + b.debit, 0));
  const k = rp(baris.reduce((s, b) => s + b.kredit, 0));
  if (Math.abs(d - k) >= 0.01) {
    throw new Error(`Jurnal ${j.sumber} ${j.referensi ?? ''} tidak seimbang: debit ${d} kredit ${k}`);
  }
  if (baris.length < 2) return null; // debit & kredit di akun yang sama: tidak ada mutasi
  await wajibBulanTerbuka(tx, entitasDari(j.divisi), j.tanggal);

  const noJurnal = await nomorUrut(tx, 'JRN', j.tanggal);
  const [h] = await tx
    .insert(jurnal)
    .values({
      noJurnal,
      tanggal: j.tanggal,
      entitas: entitasDari(j.divisi),
      cabang: j.cabang || 'Pusat',
      sumber: j.sumber,
      referensi: j.referensi,
      keterangan: j.keterangan.slice(0, 2000),
      pembalikDari: j.pembalikDari ?? null,
      dibuatOleh: j.user,
    })
    .returning({ id: jurnal.id });
  await tx.insert(jurnalBaris).values(
    baris.map((b) => ({
      jurnalId: h.id,
      akunKode: b.akun,
      debit: String(b.debit),
      kredit: String(b.kredit),
      keterangan: b.keterangan,
      sales: b.sales,
    }))
  );
  return h.id;
}

/** Jurnal aktif (belum dibalik, bukan pembalik) untuk referensi & sumber tertentu. */
async function jurnalAktif(tx: Tx, referensi: string, sumber: readonly string[]) {
  return tx
    .select()
    .from(jurnal)
    .where(
      and(
        eq(jurnal.referensi, referensi),
        inArray(jurnal.sumber, [...sumber]),
        isNull(jurnal.pembalikDari),
        sql`NOT EXISTS (SELECT 1 FROM jurnal p WHERE p.pembalik_dari = ${jurnal.id})`
      )
    )
    .for('update');
}

/** Balik satu jurnal: debit <-> kredit, sumber PEMBALIK, referensi sama. */
export async function balikSatuJurnal(tx: Tx, id: string, keterangan: string, user: string | null, tanggal = new Date()) {
  const [h] = await tx.select().from(jurnal).where(eq(jurnal.id, id)).for('update').limit(1);
  if (!h) throw new BusinessError('Jurnal tidak ditemukan', 404);
  if (h.pembalikDari) throw new BusinessError('Jurnal pembalik tidak bisa dibalik lagi');
  const [sudah] = await tx.select({ id: jurnal.id }).from(jurnal).where(eq(jurnal.pembalikDari, id)).limit(1);
  if (sudah) throw new BusinessError(`Jurnal ${h.noJurnal} sudah dibatalkan`);

  const baris = await tx.select().from(jurnalBaris).where(eq(jurnalBaris.jurnalId, id));
  return posting(tx, {
    tanggal,
    divisi: h.entitas,
    cabang: h.cabang,
    sumber: 'PEMBALIK',
    referensi: h.referensi,
    keterangan: `Pembalik ${h.noJurnal}: ${keterangan}`,
    user,
    manual: true, // salin apa adanya, termasuk cabang franchise (tidak pernah terjadi) & keterangan baris
    pembalikDari: id,
    baris: baris.map((b) => ({ akun: b.akunKode, debit: Number(b.kredit), kredit: Number(b.debit), keterangan: b.keterangan, sales: b.sales })),
  });
}

/**
 * Batalkan semua jurnal aktif sebuah dokumen (mis. faktur dibatalkan: jurnal faktur & pembayarannya).
 * Return jumlah jurnal yang dibalik.
 */
export async function balikJurnal(
  tx: Tx,
  p: { referensi: string; sumber: readonly string[]; keterangan: string; user: string | null; tanggal?: Date }
) {
  const aktif = await jurnalAktif(tx, p.referensi, p.sumber);
  for (const h of aktif) await balikSatuJurnal(tx, h.id, p.keterangan, p.user, p.tanggal);
  return aktif.length;
}

/** Baris jurnal aktif sebuah dokumen (dipakai pembatalan sebagian, mis. satu item POS). */
export async function barisJurnalAktif(tx: Tx, referensi: string, sumber: readonly string[]) {
  const aktif = await jurnalAktif(tx, referensi, sumber);
  if (!aktif.length) return [];
  return tx.select().from(jurnalBaris).where(inArray(jurnalBaris.jurnalId, aktif.map((h) => h.id)));
}

/** Validasi akun untuk input manual: ada, aktif, dan akun posting. */
export async function wajibAkunPosting(ex: Executor, kode: string) {
  const [a] = await ex.select().from(akun).where(eq(akun.kode, kode)).limit(1);
  if (!a || !a.aktif || !a.posting) throw new BusinessError(`Akun ${kode || '(kosong)'} tidak valid atau bukan akun posting`);
  return a;
}

import { eq, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { jurnal, logs } from '@/shared/lib/db/schema';
import { BusinessError } from '@/shared/lib/stock';
import { AKUN, akunKas, balikSatuJurnal, posting } from '@/shared/lib/jurnal';
import { akhirBulanWib, bulanWib, tanggalWib } from '@/shared/lib/alat-hitung';

// ============================================================
// UANG (Mode UMKM dan Persewaan): saldo, riwayat, modal, ambil pribadi, pindah uang.
// Saldo Tunai / Bank / QRIS dihitung dari buku besar entitas masing-masing (satu sumber kebenaran).
// Modal, ambil pribadi, dan pindah uang TIDAK mengubah laba (lawannya ekuitas).
// Fungsi tulis wajib dipanggil di dalam db.transaction.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;
export type ModeUang = 'UMKM' | 'SEWA';

export type AkunUang = 'tunai' | 'transfer' | 'qris';
const AKUN_UANG: readonly AkunUang[] = ['tunai', 'transfer', 'qris'];
export const JENIS_MUTASI = { modal: 'Tambah Modal', prive: 'Ambil untuk Pribadi', pindah: 'Pindah Uang' } as const;
export type JenisMutasi = keyof typeof JENIS_MUTASI;
const SUMBER_MUTASI: Record<JenisMutasi, string> = { modal: 'MODAL', prive: 'PRIVE', pindah: 'PINDAH_KAS' };
export const rp = (n: number) => Math.round(n * 100) / 100;
export const rupiah = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

export function wajibNominal(n: number) {
  const v = rp(n);
  if (!Number.isFinite(v) || v <= 0 || v > 1e12) throw new BusinessError('Nominal harus lebih dari 0');
  return v;
}
export function wajibAkunUang(v: unknown): AkunUang {
  if (!AKUN_UANG.includes(v as AkunUang)) throw new BusinessError('Pilih Tunai, Bank, atau QRIS');
  return v as AkunUang;
}

async function saldoAkun(ex: Executor, mode: ModeUang) {
  const rows = (await ex.execute(sql`
    SELECT b.akun_kode AS akun, COALESCE(SUM(b.debit - b.kredit), 0)::float8 AS saldo
    FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
    WHERE j.entitas = ${mode} AND b.akun_kode IN (${AKUN.KAS_TUNAI}, ${AKUN.BANK}, ${AKUN.KAS_QRIS}, ${AKUN.KAS_SALES}, ${AKUN.PIUTANG})
    GROUP BY b.akun_kode
  `)) as unknown as { akun: string; saldo: number }[];
  return (kode: string) => rp(rows.find((r) => r.akun === kode)?.saldo ?? 0);
}

export async function saldoUang(ex: Executor, mode: ModeUang): Promise<Record<AkunUang, number>> {
  const ambil = await saldoAkun(ex, mode);
  return { tunai: ambil(AKUN.KAS_TUNAI), transfer: ambil(AKUN.BANK), qris: ambil(AKUN.KAS_QRIS) };
}

/** Saldo minus hanya diperingatkan (catatan awal usaha belum tentu lengkap). */
export function peringatanSaldo(s: Record<AkunUang, number>): string | null {
  const minus = ([['Tunai', s.tunai], ['Bank', s.transfer], ['QRIS', s.qris]] as const).filter(([, v]) => v < 0).map(([n]) => n);
  return minus.length ? `Saldo ${minus.join(', ')} minus. Mungkin saldo awal atau tambahan modal belum dicatat.` : null;
}

/** Riwayat uang masuk & keluar satu saldo. */
export async function riwayatUang(ex: Executor, mode: ModeUang, akun: AkunUang, limit = 200) {
  return (await ex.execute(sql`
    SELECT j.id, j.tanggal, j.sumber, j.keterangan, (b.debit - b.kredit)::float8 AS nilai,
           (j.sumber IN ('MODAL', 'PRIVE', 'PINDAH_KAS') AND j.referensi IS NULL AND NOT EXISTS (SELECT 1 FROM jurnal p WHERE p.pembalik_dari = j.id)) AS bisa_batal
    FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
    WHERE j.entitas = ${mode} AND b.akun_kode = ${akunKas(akun)}
    ORDER BY j.tanggal DESC, j.created_at DESC
    LIMIT ${limit}
  `)) as unknown as { id: string; tanggal: string; sumber: string; keterangan: string; nilai: number; bisa_batal: boolean }[];
}

export async function catatMutasiUang(
  tx: Tx,
  p: { mode: ModeUang; jenis: JenisMutasi; dari?: AkunUang; ke?: AkunUang; jumlah: number; tanggal: Date; keterangan: string | null; user: string }
) {
  if (!Object.hasOwn(JENIS_MUTASI, p.jenis)) throw new BusinessError('Jenis tidak dikenal');
  if (Number.isNaN(p.tanggal.getTime())) throw new BusinessError('Tanggal tidak valid');
  const jumlah = wajibNominal(p.jumlah);
  const dari = p.jenis === 'modal' ? null : akunKas(wajibAkunUang(p.dari));
  const ke = p.jenis === 'prive' ? null : akunKas(wajibAkunUang(p.ke));
  if (dari && ke && dari === ke) throw new BusinessError('Asal dan tujuan pindah uang harus berbeda');
  const debit = ke ?? '3-2000'; // prive pemilik
  const kredit = dari ?? AKUN.MODAL;
  const uraian = [JENIS_MUTASI[p.jenis], p.keterangan?.trim().slice(0, 500)].filter(Boolean).join(': ');
  const id = await posting(tx, {
    sumber: SUMBER_MUTASI[p.jenis], referensi: null, keterangan: uraian, tanggal: p.tanggal, user: p.user, divisi: p.mode, cabang: 'Pusat',
    baris: [{ akun: debit, debit: jumlah }, { akun: kredit, kredit: jumlah }],
  });
  await tx.insert(logs).values({ user: p.user, aksi: `MUTASI_UANG_${p.mode}`, detail: `${uraian} ${rupiah(jumlah)}` });
  return { id };
}

/** `hanyaPindah`: akun yang tidak berhak atas modal hanya boleh membatalkan pindah uang. */
export async function batalMutasiUang(tx: Tx, mode: ModeUang, jurnalId: string, user: string, hanyaPindah = false) {
  const [j] = await tx.select().from(jurnal).where(eq(jurnal.id, jurnalId)).limit(1);
  // Jurnal modal milik pembelian alat punya referensi: dibatalkan lewat pembeliannya
  if (!j || j.entitas !== mode || j.referensi || !Object.values(SUMBER_MUTASI).includes(j.sumber)) throw new BusinessError('Catatan tidak ditemukan', 404);
  if (hanyaPindah && j.sumber !== SUMBER_MUTASI.pindah) throw new BusinessError('Hanya Direktur Utama dan Manager yang boleh membatalkan catatan ini', 403);
  await balikSatuJurnal(tx, jurnalId, 'Dibatalkan', user); // menolak bila sudah dibalik
  await tx.insert(logs).values({ user, aksi: `BATAL_MUTASI_UANG_${mode}`, detail: j.keterangan.slice(0, 250) });
}

/** Ringkasan halaman Uang Mode Persewaan. Yang harus dibayar termasuk yang sudah terlambat. */
export async function ringkasanUang(ex: Executor, kini = new Date()) {
  const ambil = await saldoAkun(ex, 'SEWA');
  const akhir = tanggalWib(akhirBulanWib(bulanWib(kini)));
  const hari = tanggalWib(kini);
  const [h] = (await ex.execute(sql`
    SELECT (SELECT COALESCE(SUM(sisa_hutang), 0) FROM hutang_supplier
            WHERE divisi = 'SEWA' AND sisa_hutang > 0 AND (jatuh_tempo + interval '7 hours')::date <= ${akhir}::date)::float8 AS suplier,
           (SELECT COALESCE(SUM(pokok + bunga), 0) FROM angsuran_alat WHERE dibayar_pada IS NULL AND jatuh_tempo <= ${akhir}::date)::float8 AS angsuran
  `)) as unknown as { suplier: number; angsuran: number }[];
  const telat = (await ex.execute(sql`
    SELECT pelanggan AS nama, SUM(sisa_piutang)::float8 AS jumlah FROM faktur_penjualan
    WHERE divisi = 'SEWA' AND sisa_piutang > 0 AND (jatuh_tempo + interval '7 hours')::date < ${hari}::date
    GROUP BY pelanggan ORDER BY 2 DESC LIMIT 5
  `)) as unknown as { nama: string; jumlah: number }[];
  return {
    uangKita: rp(ambil(AKUN.KAS_TUNAI) + ambil(AKUN.BANK) + ambil(AKUN.KAS_QRIS)),
    belumDisetor: ambil(AKUN.KAS_SALES),
    akanDiterima: ambil(AKUN.PIUTANG),
    harusDibayarBulanIni: rp(h.suplier + h.angsuran),
    terlambat: telat,
  };
}

import { and, eq, sql } from 'drizzle-orm';
import { alat, dimukaAlat, dokumenAlat, klaimAlat } from '@/shared/lib/db/schema';
import { rupiah, tanggalSah, wajibMetode, wajibRupiah, wajibTanggal, type Tx } from '@/shared/lib/alat';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import { simpanFoto, type FotoSiap } from '@/shared/lib/foto-sewa';
import { AKUN, akunKas, balikSatuJurnal, posting } from '@/shared/lib/jurnal';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { kejarDimuka } from '@/shared/lib/penyusutan-alat';
import { adalahAsuransi, bulanSurat, type StatusKlaim } from '@/shared/lib/servis-hitung';
import { catat, hariIni } from '@/shared/lib/sewa-kontrak';
import { BusinessError } from '@/shared/lib/stock';
import { formatTanggal } from '@/shared/lib/utils';

// ============================================================
// Surat alat (asuransi, STNK, KIR, K3) beserta biayanya, dan klaim asuransi.
// Biaya untuk lebih dari satu bulan menjadi Biaya Dibayar di Muka lalu dibebankan tiap bulan (penyusutan-alat.ts).
// Fungsi tulis wajib di dalam db.transaction.
// ============================================================

interface Pelaku { nama: string }

/** Surat yang diperpanjang tetap tersimpan; yang diingatkan hanya yang terbaru per alat dan nama surat. */
export const SURAT_TERBARU = sql`NOT EXISTS (SELECT 1 FROM dokumen_alat d2 WHERE d2.alat_id = dokumen_alat.alat_id AND lower(d2.jenis) = lower(dokumen_alat.jenis) AND d2.berlaku_sampai > dokumen_alat.berlaku_sampai)`;

export interface DokumenInput {
  alatId: string; jenis: string; nomor: string; berlakuSampai: string | null; penerbit?: string; cakupan?: string; mulai?: string | null;
  /** Hanya diisi oleh role uang. */
  biaya?: { jumlah: number; metode: string; tanggal: Date } | null;
}
export async function tambahDokumen(tx: Tx, p: DokumenInput, user: Pelaku): Promise<{ id: string }> {
  const jenis = p.jenis.trim().slice(0, 50);
  const mulai = p.mulai ?? null;
  if (!jenis) throw new BusinessError('Nama dokumen wajib diisi');
  if (p.berlakuSampai !== null && !tanggalSah(p.berlakuSampai)) throw new BusinessError('Tanggal berlaku tidak valid');
  if (mulai !== null && !tanggalSah(mulai)) throw new BusinessError('Tanggal mulai tidak valid');
  if (mulai && p.berlakuSampai && p.berlakuSampai < mulai) throw new BusinessError('Tanggal habis tidak boleh sebelum tanggal mulai');
  if (p.biaya) await kejarDimuka(tx); // surat lain dikunci sebelum alatnya, sama seperti saat alat dilepas
  const [a] = await tx.select({ kode: alat.kode, cabang: alat.cabang, jumlah: alat.jumlah }).from(alat).where(eq(alat.id, p.alatId)).for('update').limit(1);
  if (!a) throw new BusinessError('Unit tidak ditemukan', 404);
  let uang = null;
  if (p.biaya) {
    if (a.jumlah === 0) throw new BusinessError(`${a.kode} sudah tidak dimiliki`, 409);
    const biaya = wajibRupiah(p.biaya.jumlah, 'Biaya surat', 1);
    const metode = wajibMetode(p.biaya.metode);
    const dibayarPada = wajibTanggal(p.biaya.tanggal);
    // Dibebankan mulai bulan berlaku, atau bulan bayar bila dibayar belakangan, sampai suratnya habis
    const dari = mulai && mulai > tanggalWib(dibayarPada) ? mulai : tanggalWib(dibayarPada);
    const bulan = p.berlakuSampai ? bulanSurat(dari, p.berlakuSampai) : 1;
    const jurnalId = await posting(tx, {
      tanggal: dibayarPada, divisi: 'SEWA', cabang: a.cabang, sumber: 'SURAT_ALAT', referensi: a.kode, keterangan: `${jenis} ${a.kode}${p.nomor ? ` ${p.nomor}` : ''}`, user: user.nama,
      baris: [{ akun: bulan > 1 ? AKUN.BAYAR_DIMUKA : AKUN.BEBAN_LAIN, debit: biaya }, { akun: akunKas(metode), kredit: biaya }],
    });
    uang = { mulai: mulai ?? dari, biaya, bulan, dibayarPada, jurnalId };
  }
  const [d] = await tx.insert(dokumenAlat).values({
    alatId: p.alatId, jenis, nomor: p.nomor.trim().slice(0, 100), berlakuSampai: p.berlakuSampai, penerbit: (p.penerbit ?? '').trim().slice(0, 150), cakupan: (p.cakupan ?? '').trim().slice(0, 500), mulai, ...uang,
  }).returning({ id: dokumenAlat.id });
  if (uang && uang.bulan > 1) await kejarDimuka(tx);
  await catat(tx, user, 'DOKUMEN_ALAT', `${a.kode}: ${jenis}${uang ? `, ${rupiah(uang.biaya)}${uang.bulan > 1 ? ` dibebankan ${uang.bulan} bulan` : ''}` : ''}`);
  return d;
}

/** Surat salah catat. Biayanya dibalik seluruhnya, termasuk yang sudah dibebankan. */
export async function hapusDokumen(tx: Tx, alatId: string, id: string, user: Pelaku, bolehUang: boolean) {
  const [r] = await tx.select({ d: dokumenAlat, kode: alat.kode }).from(dokumenAlat).innerJoin(alat, eq(alat.id, dokumenAlat.alatId)).where(and(eq(dokumenAlat.id, id), eq(dokumenAlat.alatId, alatId))).for('update', { of: dokumenAlat }).limit(1);
  if (!r) throw new BusinessError('Surat tidak ditemukan', 404);
  const { d, kode } = r;
  if (d.biaya > 0 && !bolehUang) throw new BusinessError('Surat yang ada biayanya hanya bisa dihapus Finance atau pimpinan', 403);
  const [k] = await tx.select({ nomor: klaimAlat.nomor }).from(klaimAlat).where(eq(klaimAlat.dokumenId, id)).limit(1);
  if (k) throw new BusinessError(`Polis ini dipakai klaim ${k.nomor}`, 409);
  const beban = await tx.select({ jurnalId: dimukaAlat.jurnalId }).from(dimukaAlat).where(eq(dimukaAlat.dokumenId, id)).orderBy(dimukaAlat.bulan);
  for (const j of [...beban.map((b) => b.jurnalId), d.jurnalId]) if (j) await balikSatuJurnal(tx, j, `Hapus ${d.jenis} ${kode}`, user.nama);
  await tx.delete(dokumenAlat).where(eq(dokumenAlat.id, id));
  await catat(tx, user, 'HAPUS_DOKUMEN_ALAT', `${kode}: ${d.jenis} ${d.nomor}${d.biaya ? `, ${rupiah(d.biaya)} dibalik` : ''}`);
}

// ---------- Klaim asuransi ----------

/** Alat yang sudah hilang atau rusak total tetap bisa diklaim. */
export async function ajukanKlaim(tx: Tx, p: { alatId: string; dokumenId: string; tanggal: string; kronologi: string; foto: FotoSiap[] }, user: Pelaku): Promise<{ nomor: string }> {
  const [r] = await tx.select({ d: dokumenAlat, kode: alat.kode }).from(dokumenAlat).innerJoin(alat, eq(alat.id, dokumenAlat.alatId)).where(and(eq(dokumenAlat.id, p.dokumenId), eq(dokumenAlat.alatId, p.alatId))).for('update', { of: dokumenAlat }).limit(1);
  if (!r || !adalahAsuransi(r.d.jenis)) throw new BusinessError('Pilih polis asuransi alat ini');
  if (!tanggalSah(p.tanggal) || p.tanggal > hariIni()) throw new BusinessError('Tanggal kejadian tidak valid atau di masa depan');
  if ((r.d.mulai && p.tanggal < r.d.mulai) || (r.d.berlakuSampai && p.tanggal > r.d.berlakuSampai)) throw new BusinessError(`Kejadian ${formatTanggal(p.tanggal)} di luar masa berlaku polis`);
  if (!p.kronologi) throw new BusinessError('Ceritakan kejadiannya');
  const nomor = await nomorUrut(tx, 'BAR');
  const [k] = await tx.insert(klaimAlat).values({ nomor, alatId: p.alatId, dokumenId: p.dokumenId, tanggal: p.tanggal, kronologi: p.kronologi.slice(0, 1000), oleh: user.nama.slice(0, 100) }).returning({ id: klaimAlat.id });
  await simpanFoto(tx, k.id, p.foto);
  await catat(tx, user, 'KLAIM_ALAT', `${nomor} ${r.kode}: ${p.kronologi}`);
  return { nomor };
}

const LANJUT: Record<StatusKlaim, readonly StatusKlaim[]> = { diajukan: ['disetujui', 'ditolak'], disetujui: ['dibayar', 'ditolak'], ditolak: [], dibayar: ['disetujui'] };
/** Uang klaim masuk sebagai pendapatan lain. Dari Dibayar kembali ke Disetujui = uangnya salah catat dan jurnalnya dibalik. */
export async function ubahKlaim(tx: Tx, alatId: string, id: string, p: { status: string; jumlah: number; metode: string; tanggal: Date; catatan: string }, user: Pelaku) {
  const [r] = await tx.select({ k: klaimAlat, kode: alat.kode, cabang: alat.cabang }).from(klaimAlat).innerJoin(alat, eq(alat.id, klaimAlat.alatId)).where(and(eq(klaimAlat.id, id), eq(klaimAlat.alatId, alatId))).for('update', { of: klaimAlat }).limit(1);
  if (!r) throw new BusinessError('Klaim tidak ditemukan', 404);
  const { k, kode } = r;
  const tujuan = LANJUT[k.status].find((s) => s === p.status);
  if (!tujuan) throw new BusinessError(`Klaim ${k.nomor} sudah ${k.status}`, 409);
  if (tujuan === 'ditolak' && !p.catatan) throw new BusinessError('Alasan penolakan wajib diisi');
  let jumlah = 0;
  let jurnalId: string | null = null;
  if (tujuan === 'dibayar') {
    jumlah = wajibRupiah(p.jumlah, 'Uang klaim', 1);
    const metode = wajibMetode(p.metode);
    if (tanggalWib(wajibTanggal(p.tanggal)) < k.tanggal) throw new BusinessError('Tanggal bayar tidak boleh sebelum kejadian');
    jurnalId = await posting(tx, {
      tanggal: p.tanggal, divisi: 'SEWA', cabang: r.cabang, sumber: 'KLAIM_ALAT', referensi: k.nomor, keterangan: `Klaim asuransi ${k.nomor} ${kode}`, user: user.nama,
      baris: [{ akun: akunKas(metode), debit: jumlah }, { akun: AKUN.PENDAPATAN_LAIN, kredit: jumlah }],
    });
  } else if (k.jurnalId) await balikSatuJurnal(tx, k.jurnalId, `Batal terima klaim ${k.nomor}`, user.nama);
  await tx.update(klaimAlat).set({ status: tujuan, jumlah, jurnalId, catatan: (p.catatan || k.catatan).slice(0, 250) }).where(eq(klaimAlat.id, id));
  await catat(tx, user, 'STATUS_KLAIM_ALAT', `${k.nomor} ${kode}: ${tujuan}${jumlah ? ` ${rupiah(jumlah)}` : ''}`);
}

import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { alat, angsuranAlat, jenisAlat, kontrakUnit, logs, pembelianAlat, pembelianAlatBaris, penyusutanAlat, perintahKerja, pinjamanAlat, rencanaBeli } from '@/shared/lib/db/schema';
import { bagiNilai, bulanWib, jadwalAngsuran, jatuhTempoKe, tanggalWib } from '@/shared/lib/alat-hitung';
import { AKUN, akunKas, balikJurnal, posting } from '@/shared/lib/jurnal';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { getPengaturan } from '@/shared/lib/pengaturan';
import { habiskanDimuka, kejarDimuka, kejarPenyusutan } from '@/shared/lib/penyusutan-alat';
import { BusinessError } from '@/shared/lib/stock';
import { puncakTerpakai } from '@/shared/lib/sewa-hitung';
import { formatTanggal } from '@/shared/lib/utils';

// ============================================================
// Alat Mode Persewaan: ajukan beli, bukukan (Direktur Utama), terima, siap pakai, lepas.
// Alat sewa adalah aset tetap (1-2150), bukan persediaan. Fungsi tulis wajib di dalam db.transaction.
// ============================================================

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = typeof db | Tx;
export interface Pelaku { nama: string; username: string }

export const SUMBER_DANA = { sendiri: 'Uang usaha', modal: 'Modal pemilik', bank: 'Pinjaman bank', leasing: 'Leasing', penjual: 'Cicilan ke penjual' } as const;
export type SumberDana = keyof typeof SUMBER_DANA;
export type MetodeUangAlat = 'tunai' | 'transfer';

export interface SyaratPinjaman { pemberi: string; noKontrak: string | null; bungaPersen: number; lamaBulan: number; angsuranPertama: string; biayaAdmin: number; jaminan: string | null }
export interface AjuanBeli {
  rencanaId: string | null; penjual: string; tanggal: Date; ongkos: number; biayaLain: number; ppn: number; dibayar: number; metode: MetodeUangAlat; sumberDana: SumberDana;
  baris: { jenisId: number; merek: string; tipe: string; harga: number; jumlah: number }[];
  pinjaman: SyaratPinjaman | null;
}

const CABANG = 'Pusat'; // pembelian alat dibukukan di pusat; letak unit dicatat lewat pindai
export const rupiah = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;
/** Jumlah baris kontrak_unit yang belum kembali; untuk query dari tabel kontrak_unit tanpa alias. */
export const JUMLAH_DI_PENYEWA = sql<number>`(kontrak_unit.jumlah - COALESCE((SELECT SUM(su.jumlah) FROM serah_unit su JOIN serah_terima st ON st.id = su.serah_id WHERE su.kontrak_unit_id = kontrak_unit.id AND st.arah = 'masuk'), 0))::int`;

export function wajibRupiah(n: number, nama: string, min = 0): number {
  if (!Number.isInteger(n) || n < min || n > 1e12) throw new BusinessError(`${nama} harus rupiah bulat${min > 0 ? ' lebih dari 0' : ''}`);
  return n;
}
export function wajibMetode(m: unknown): MetodeUangAlat {
  if (m !== 'tunai' && m !== 'transfer') throw new BusinessError('Pilih tunai atau transfer');
  return m;
}
/** Tanggal transaksi: sah, tidak di masa depan, tidak lebih dari 10 tahun lalu. */
export function wajibTanggal(t: Date, kini = new Date()): Date {
  if (Number.isNaN(t.getTime())) throw new BusinessError('Tanggal tidak valid');
  if (tanggalWib(t) > tanggalWib(kini)) throw new BusinessError('Tanggal tidak boleh di masa depan');
  if (t.getTime() < kini.getTime() - 3660 * 86_400_000) throw new BusinessError('Tanggal terlalu lama');
  return t;
}
export function tanggalSah(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(v);
}

export const bulatJam = (n: number) => Math.round(n * 10) / 10;
export function wajibAngkaMeter(b: { hourMeter: number | null; kilometer: number | null }) {
  if (b.hourMeter !== null && !(b.hourMeter >= 0 && b.hourMeter <= 10_000_000)) throw new BusinessError('Hour meter tidak valid');
  if (b.kilometer !== null && !(Number.isInteger(b.kilometer) && b.kilometer >= 0 && b.kilometer <= 10_000_000)) throw new BusinessError('Kilometer tidak valid');
}
/** Kolom alat setelah meternya dibaca. Pembacaan pertama menjadi titik awal jadwal servis. */
export const setMeter = (b: { hourMeter: number | null; kilometer: number | null }, tanggal: string) =>
  b.hourMeter === null && b.kilometer === null ? {} : {
    ...(b.hourMeter !== null ? { hourMeter: b.hourMeter, hmAwal: sql`COALESCE(${alat.hmAwal}, ${b.hourMeter}::numeric + ${alat.hmTambah})` } : {}),
    ...(b.kilometer !== null ? { kilometer: b.kilometer, kmAwal: sql`COALESCE(${alat.kmAwal}, ${b.kilometer}::int + ${alat.kmTambah})` } : {}),
    meterPada: sql`GREATEST(${alat.meterPada}, ${tanggal}::date)`,
  };

export async function ajukanPembelian(tx: Tx, p: AjuanBeli, user: Pelaku): Promise<{ id: string; nomor: string }> {
  const penjual = p.penjual.trim().slice(0, 150);
  if (!penjual) throw new BusinessError('Nama penjual wajib diisi');
  wajibTanggal(p.tanggal);
  wajibMetode(p.metode);
  if (!Object.hasOwn(SUMBER_DANA, p.sumberDana)) throw new BusinessError('Pilih sumber dana');
  if (!p.baris.length || p.baris.length > 50) throw new BusinessError('Isi 1 sampai 50 baris alat');
  const jenis = await tx.select({ id: jenisAlat.id, pola: jenisAlat.pola }).from(jenisAlat);
  for (const b of p.baris) {
    wajibRupiah(b.harga, 'Harga alat', 1);
    if (!Number.isInteger(b.jumlah) || b.jumlah < 1 || b.jumlah > 100_000) throw new BusinessError('Jumlah alat tidak valid');
    const j = jenis.find((x) => x.id === b.jenisId);
    if (!j) throw new BusinessError('Jenis alat tidak ditemukan');
    if (j.pola === 'unit' && b.jumlah > 100) throw new BusinessError('Paling banyak 100 unit per baris');
  }
  const total = p.baris.reduce((s, b) => s + b.harga * b.jumlah, 0) + wajibRupiah(p.ongkos, 'Ongkos') + wajibRupiah(p.biayaLain, 'Biaya lain') + wajibRupiah(p.ppn, 'PPN');
  wajibRupiah(total, 'Total', 1);
  const dibayar = wajibRupiah(p.dibayar, 'Uang dibayar');
  if (dibayar > total) throw new BusinessError('Uang dibayar melebihi total');
  let pinjaman: SyaratPinjaman | null = null;
  if (p.pinjaman) {
    if (dibayar === total) throw new BusinessError('Pembelian sudah lunas, tidak perlu pinjaman');
    if (!['bank', 'leasing', 'penjual'].includes(p.sumberDana)) throw new BusinessError('Pilih bank, leasing, atau penjual sebagai pemberi hutang');
    const q = p.pinjaman;
    const pemberi = (q.pemberi.trim() || (p.sumberDana === 'penjual' ? penjual : '')).slice(0, 150);
    if (!pemberi) throw new BusinessError('Nama pemberi pinjaman wajib diisi');
    if (!Number.isFinite(q.bungaPersen) || q.bungaPersen < 0 || q.bungaPersen > 100) throw new BusinessError('Bunga per tahun harus 0 sampai 100 persen');
    if (!Number.isInteger(q.lamaBulan) || q.lamaBulan < 1 || q.lamaBulan > 240) throw new BusinessError('Lama cicilan harus 1 sampai 240 bulan');
    if (!tanggalSah(q.angsuranPertama)) throw new BusinessError('Tanggal angsuran pertama tidak valid');
    pinjaman = {
      pemberi, bungaPersen: q.bungaPersen, lamaBulan: q.lamaBulan, angsuranPertama: q.angsuranPertama,
      biayaAdmin: wajibRupiah(q.biayaAdmin, 'Biaya administrasi'),
      noKontrak: q.noKontrak?.trim().slice(0, 100) || null, jaminan: q.jaminan?.trim().slice(0, 200) || null,
    };
  } else if (dibayar < total) {
    throw new BusinessError(`Masih kurang ${rupiah(total - dibayar)}. Isi data pinjaman atau bayar penuh.`);
  }

  if (p.rencanaId) {
    const [r] = await tx.select({ status: rencanaBeli.status }).from(rencanaBeli).where(eq(rencanaBeli.id, p.rencanaId)).for('update').limit(1);
    if (!r || r.status !== 'rencana') throw new BusinessError('Rencana beli tidak ditemukan atau sudah selesai');
    const [ada] = await tx.select({ nomor: pembelianAlat.nomor }).from(pembelianAlat).where(eq(pembelianAlat.rencanaId, p.rencanaId)).limit(1);
    if (ada) throw new BusinessError(`Rencana ini sudah diajukan (${ada.nomor})`, 409);
  }
  const nomor = await nomorUrut(tx, 'BAL');
  const [b] = await tx.insert(pembelianAlat).values({
    nomor, rencanaId: p.rencanaId, penjual, tanggal: p.tanggal, ongkos: p.ongkos, biayaLain: p.biayaLain, ppn: p.ppn, total, dibayar,
    metode: p.metode, sumberDana: p.sumberDana, pinjaman, diajukanOleh: user.nama.slice(0, 100),
  }).returning({ id: pembelianAlat.id });
  await tx.insert(pembelianAlatBaris).values(p.baris.map((x, i) => ({
    pembelianId: b.id, urut: i, jenisId: x.jenisId, merek: x.merek.trim().slice(0, 100), tipe: x.tipe.trim().slice(0, 100), harga: x.harga, jumlah: x.jumlah,
  })));
  await tx.insert(logs).values({ user: user.nama, aksi: 'AJUKAN_BELI_ALAT', detail: `${nomor} dari ${penjual}, total ${rupiah(total)}` });
  return { id: b.id, nomor };
}

async function kunciPembelian(tx: Tx, id: string) {
  const [b] = await tx.select().from(pembelianAlat).where(eq(pembelianAlat.id, id)).for('update').limit(1);
  if (!b) throw new BusinessError('Pembelian tidak ditemukan', 404);
  return b;
}

/** Persetujuan Direktur Utama: uang, hutang, dan aset dibukukan pada tanggal beli. */
export async function bukukanPembelian(tx: Tx, id: string, user: Pelaku): Promise<void> {
  const b = await kunciPembelian(tx, id);
  if (b.status !== 'diajukan') throw new BusinessError(`Pembelian ${b.nomor} sudah ${b.status}`, 409);
  const rows = await tx.select().from(pembelianAlatBaris).where(eq(pembelianAlatBaris.pembelianId, id)).orderBy(pembelianAlatBaris.urut);
  const ppnMasukan = (await getPengaturan(tx)).sewaPpn ? b.ppn : 0; // PKP: PPN menjadi pajak masukan, bukan harga alat
  const tambahan = bagiNilai(b.ongkos + b.biayaLain + b.ppn - ppnMasukan, rows.map((r) => r.harga * r.jumlah));
  for (const [i, r] of rows.entries()) {
    await tx.update(pembelianAlatBaris).set({ perolehan: r.harga * r.jumlah + tambahan[i] }).where(eq(pembelianAlatBaris.id, r.id));
  }

  const umum = { tanggal: b.tanggal, divisi: 'SEWA', cabang: CABANG, referensi: b.nomor, user: user.nama };
  const kas = akunKas(b.metode);
  if (b.sumberDana === 'modal' && b.dibayar > 0) {
    await posting(tx, {
      ...umum, sumber: 'MODAL', keterangan: `Modal pemilik untuk beli alat ${b.nomor}`,
      baris: [{ akun: kas, debit: b.dibayar }, { akun: AKUN.MODAL, kredit: b.dibayar }],
    });
  }
  const pokok = b.total - b.dibayar;
  const akunHutang = b.sumberDana === 'bank' ? AKUN.HUTANG_BANK : AKUN.HUTANG_ALAT;
  await posting(tx, {
    ...umum, sumber: 'BELI_ALAT', keterangan: `Beli alat ${b.nomor} dari ${b.penjual}`,
    baris: [
      { akun: AKUN.ALAT_DISEWAKAN, debit: b.total - ppnMasukan },
      { akun: AKUN.PPN_MASUKAN, debit: ppnMasukan },
      { akun: kas, kredit: b.dibayar },
      { akun: akunHutang, kredit: pokok },
    ],
  });
  const s = b.pinjaman as SyaratPinjaman | null;
  if (s && pokok > 0) {
    if (s.biayaAdmin > 0) {
      await posting(tx, {
        ...umum, sumber: 'BIAYA_PINJAMAN', keterangan: `Biaya administrasi pinjaman ${b.nomor}`,
        baris: [{ akun: AKUN.ADMIN_BANK, debit: s.biayaAdmin }, { akun: kas, kredit: s.biayaAdmin }],
      });
    }
    const [h] = await tx.insert(pinjamanAlat).values({
      pembelianId: b.id, pemberi: s.pemberi, noKontrak: s.noKontrak, akunHutang, pokok, bungaPersen: s.bungaPersen, lamaBulan: s.lamaBulan, jaminan: s.jaminan,
    }).returning({ id: pinjamanAlat.id });
    await tx.insert(angsuranAlat).values(jadwalAngsuran(pokok, s.bungaPersen, s.lamaBulan).map((a) => ({
      pinjamanId: h.id, ke: a.ke, jatuhTempo: jatuhTempoKe(s.angsuranPertama, a.ke), pokok: a.pokok, bunga: a.bunga,
    })));
  }
  await tx.update(pembelianAlat).set({ status: 'dibukukan', disetujuiOleh: user.nama.slice(0, 100), disetujuiPada: new Date() }).where(eq(pembelianAlat.id, id));
  if (b.rencanaId) await tx.update(rencanaBeli).set({ status: 'dibeli' }).where(eq(rencanaBeli.id, b.rencanaId));
  await tx.insert(logs).values({ user: user.nama, aksi: 'BUKUKAN_BELI_ALAT', detail: `${b.nomor} ${rupiah(b.total)}, dibayar ${rupiah(b.dibayar)}, hutang ${rupiah(pokok)}` });
}

export async function tolakPembelian(tx: Tx, id: string, alasan: string, user: Pelaku): Promise<void> {
  const b = await kunciPembelian(tx, id);
  if (b.status !== 'diajukan') throw new BusinessError(`Pembelian ${b.nomor} sudah ${b.status}`, 409);
  if (!alasan.trim()) throw new BusinessError('Alasan wajib diisi');
  // rencana dilepas agar bisa diajukan lagi dengan angka baru
  await tx.update(pembelianAlat).set({
    status: 'ditolak', alasanTolak: alasan.trim().slice(0, 250), disetujuiOleh: user.nama.slice(0, 100), disetujuiPada: new Date(), rencanaId: null,
  }).where(eq(pembelianAlat.id, id));
  await tx.insert(logs).values({ user: user.nama, aksi: 'TOLAK_BELI_ALAT', detail: `${b.nomor}: ${alasan.trim().slice(0, 200)}` });
}

/** Pembelian yang salah dibukukan: hanya sebelum ada alat diterima atau angsuran dibayar. */
export async function batalkanPembelian(tx: Tx, id: string, alasan: string, user: Pelaku): Promise<void> {
  const b = await kunciPembelian(tx, id);
  if (b.status !== 'dibukukan') throw new BusinessError('Hanya pembelian yang sudah dibukukan yang bisa dibatalkan', 409);
  if (!alasan.trim()) throw new BusinessError('Alasan wajib diisi');
  const [unit] = await tx.select({ kode: alat.kode }).from(alat).innerJoin(pembelianAlatBaris, eq(pembelianAlatBaris.id, alat.barisId)).where(eq(pembelianAlatBaris.pembelianId, id)).limit(1);
  if (unit) throw new BusinessError(`Tidak bisa dibatalkan: ${unit.kode} sudah diterima. Catat sebagai dijual, rusak, atau hilang.`);
  const [h] = await tx.select().from(pinjamanAlat).where(eq(pinjamanAlat.pembelianId, id)).for('update').limit(1);
  if (h) {
    const [bayar] = await tx.select({ ke: angsuranAlat.ke }).from(angsuranAlat).where(and(eq(angsuranAlat.pinjamanId, h.id), sql`${angsuranAlat.dibayarPada} IS NOT NULL`)).limit(1);
    if (bayar) throw new BusinessError('Tidak bisa dibatalkan: angsurannya sudah dibayar');
    await tx.delete(angsuranAlat).where(eq(angsuranAlat.pinjamanId, h.id));
    await tx.delete(pinjamanAlat).where(eq(pinjamanAlat.id, h.id));
  }
  await balikJurnal(tx, { referensi: b.nomor, sumber: ['MODAL', 'BELI_ALAT', 'BIAYA_PINJAMAN'], keterangan: `Pembelian alat ${b.nomor} dibatalkan`, user: user.nama });
  if (b.rencanaId) await tx.update(rencanaBeli).set({ status: 'rencana' }).where(eq(rencanaBeli.id, b.rencanaId));
  await tx.update(pembelianAlat).set({ status: 'dibatalkan', alasanTolak: alasan.trim().slice(0, 250), rencanaId: null }).where(eq(pembelianAlat.id, id));
  await tx.insert(logs).values({ user: user.nama, aksi: 'BATAL_BELI_ALAT', detail: `${b.nomor}: ${alasan.trim().slice(0, 200)}` });
}

/** Kode unit berikutnya per jenis, mis. EXC-001. Nomor tidak pernah dipakai ulang. */
async function kodeUnit(tx: Tx, awalan: string) {
  const rows = (await tx.execute(sql`
    INSERT INTO nomor_urut (prefix, tanggal, terakhir) VALUES (${`ALT${awalan}`}, '2000-01-01', 1)
    ON CONFLICT (prefix, tanggal) DO UPDATE SET terakhir = nomor_urut.terakhir + 1 RETURNING terakhir`)) as unknown as { terakhir: number }[];
  return `${awalan}-${String(rows[0].terakhir).padStart(3, '0')}`;
}

export interface TerimaAlat {
  barisId: string; urutan: number; noSeri: string | null; noMesin: string | null; tahun: number | null; kondisi: 'baru' | 'bekas';
  hourMeter: number | null; kilometer: number | null; nilaiSisa: number; umurBulan: number;
}
export async function terimaAlat(tx: Tx, p: TerimaAlat, user: Pelaku): Promise<{ id: string; kode: string }> {
  const [r] = await tx
    .select({ baris: pembelianAlatBaris, nomor: pembelianAlat.nomor, status: pembelianAlat.status, awalan: jenisAlat.awalan, pola: jenisAlat.pola })
    .from(pembelianAlatBaris)
    .innerJoin(pembelianAlat, eq(pembelianAlat.id, pembelianAlatBaris.pembelianId))
    .innerJoin(jenisAlat, eq(jenisAlat.id, pembelianAlatBaris.jenisId))
    .where(eq(pembelianAlatBaris.id, p.barisId)).for('update', { of: pembelianAlat }).limit(1);
  if (!r || r.status !== 'dibukukan' || r.baris.perolehan === null) throw new BusinessError('Pembelian belum disetujui Direktur Utama', 409);
  const kartu = r.pola === 'jumlah' ? 1 : r.baris.jumlah; // pola jumlah: satu kartu untuk seluruh barang sejenis
  if (!Number.isInteger(p.urutan) || p.urutan < 1 || p.urutan > kartu) throw new BusinessError(`Pembelian ini hanya berisi ${kartu} unit`);
  const perolehan = bagiNilai(r.baris.perolehan, Array<number>(kartu).fill(1))[p.urutan - 1];
  if (wajibRupiah(p.nilaiSisa, 'Perkiraan harga jual nanti') > perolehan) throw new BusinessError('Perkiraan harga jual nanti tidak boleh melebihi harga beli');
  if (!Number.isInteger(p.umurBulan) || p.umurBulan < 1 || p.umurBulan > 600) throw new BusinessError('Umur pakai harus 1 sampai 600 bulan');
  if (p.tahun !== null && (!Number.isInteger(p.tahun) || p.tahun < 1950 || p.tahun > new Date().getFullYear() + 1)) throw new BusinessError('Tahun tidak valid');
  for (const n of [p.hourMeter, p.kilometer]) if (n !== null && (!Number.isInteger(n) || n < 0 || n > 10_000_000)) throw new BusinessError('Hour meter atau kilometer tidak valid');
  if (p.kondisi !== 'baru' && p.kondisi !== 'bekas') throw new BusinessError('Pilih kondisi baru atau bekas');
  const [sudah] = await tx.select({ kode: alat.kode }).from(alat).where(and(eq(alat.barisId, p.barisId), eq(alat.urutan, p.urutan))).limit(1);
  if (sudah) throw new BusinessError(`Unit ini sudah diterima sebagai ${sudah.kode}`, 409);

  const kode = await kodeUnit(tx, r.awalan);
  const [baru] = await tx.insert(alat).values({
    kode, barisId: p.barisId, urutan: p.urutan, jenisId: r.baris.jenisId, merek: r.baris.merek, tipe: r.baris.tipe,
    noSeri: p.noSeri?.trim().slice(0, 100) || null, noMesin: p.noMesin?.trim().slice(0, 100) || null, tahun: p.tahun, kondisi: p.kondisi,
    jumlah: r.pola === 'jumlah' ? r.baris.jumlah : 1, perolehan, nilaiSisa: p.nilaiSisa, umurBulan: p.umurBulan, sisaBulan: p.umurBulan,
    hourMeter: p.hourMeter, kilometer: p.kilometer, hmAwal: p.hourMeter, kmAwal: p.kilometer, meterPada: p.hourMeter === null && p.kilometer === null ? null : tanggalWib(new Date()), cabang: CABANG,
  }).returning({ id: alat.id });
  await tx.insert(logs).values({ user: user.nama, aksi: 'TERIMA_ALAT', detail: `${kode} dari ${r.nomor}` });
  return { id: baru.id, kode };
}

/** Salah pilih tahun membuat penyusutan atau pelepasan dibukukan sebelum alat dimiliki. */
async function wajibSesudahBeli(tx: Tx, barisId: string, tanggal: Date) {
  const [b] = await tx.select({ tanggal: pembelianAlat.tanggal }).from(pembelianAlat)
    .innerJoin(pembelianAlatBaris, eq(pembelianAlatBaris.pembelianId, pembelianAlat.id)).where(eq(pembelianAlatBaris.id, barisId)).limit(1);
  if (b && tanggalWib(tanggal) < tanggalWib(b.tanggal)) throw new BusinessError(`Tanggal tidak boleh sebelum tanggal beli (${formatTanggal(b.tanggal)})`);
}

/** Penyusutan mulai bulan berikutnya. */
export async function siapPakai(tx: Tx, alatId: string, pada: Date, user: Pelaku): Promise<void> {
  const [a] = await tx.select().from(alat).where(eq(alat.id, alatId)).for('update').limit(1);
  if (!a) throw new BusinessError('Unit tidak ditemukan', 404);
  if (a.status === 'servis') throw new BusinessError(`${a.kode} sedang servis. Selesaikan perintah kerjanya di menu Servis.`, 409);
  if (a.status !== 'disiapkan') throw new BusinessError(`${a.kode} sudah tidak dalam persiapan`, 409);
  await wajibSesudahBeli(tx, a.barisId, wajibTanggal(pada));
  await tx.update(alat).set({ status: 'tersedia', siapPakaiPada: pada }).where(eq(alat.id, alatId));
  await tx.insert(logs).values({ user: user.nama, aksi: 'SIAP_PAKAI_ALAT', detail: `${a.kode} siap pakai ${tanggalWib(pada)}` });
}

export const CARA_LEPAS = { dijual: 'Dijual', rusak: 'Rusak total', hilang: 'Hilang' } as const;
export type CaraLepas = keyof typeof CARA_LEPAS;

/** Dijual, rusak total, atau hilang. Pola jumlah boleh sebagian. Selisih nilai buku masuk akun laba/rugi pelepasan. */
export async function lepasAlat(
  tx: Tx,
  p: { alatId: string; cara: CaraLepas; jumlah: number; hargaJual: number; metode: MetodeUangAlat; tanggal: Date; izin: string | null; /** Hilang saat disewa: dipanggil inspeksi, alatnya memang sedang di kontrak. */ dariSewa?: boolean },
  user: Pelaku
): Promise<void> {
  if (!Object.hasOwn(CARA_LEPAS, p.cara)) throw new BusinessError('Pilih dijual, rusak, atau hilang');
  wajibTanggal(p.tanggal);
  const harga = p.cara === 'dijual' ? wajibRupiah(p.hargaJual, 'Harga jual', 1) : 0;
  await kejarPenyusutan(tx); // nilai buku harus terkini
  await kejarDimuka(tx);
  const [a] = await tx.select().from(alat).where(eq(alat.id, p.alatId)).for('update').limit(1);
  if (!a) throw new BusinessError('Unit tidak ditemukan', 404);
  if (a.jumlah === 0) throw new BusinessError(`${a.kode} sudah ${a.status}`, 409);
  if (!Number.isInteger(p.jumlah) || p.jumlah < 1 || p.jumlah > a.jumlah) throw new BusinessError(`Jumlah harus 1 sampai ${a.jumlah}`);
  const [wo] = p.jumlah === a.jumlah ? await tx.select().from(perintahKerja).where(and(eq(perintahKerja.alatId, a.id), eq(perintahKerja.status, 'buka'))).for('update').limit(1) : [];
  if (wo && !p.dariSewa) throw new BusinessError(`${a.kode} masih dikerjakan di ${wo.nomor}. Selesaikan atau batalkan dulu di menu Servis.`, 409);
  if (wo) { // alatnya tidak ada lagi, biaya yang sudah keluar tetap tercatat
    const hari = tanggalWib(new Date());
    await tx.update(perintahKerja).set({ status: 'selesai', selesai: wo.mulai > hari ? wo.mulai : hari, tindakan: 'Ditutup otomatis: alat hilang', ditutupOleh: user.nama.slice(0, 100) }).where(eq(perintahKerja.id, wo.id));
  }
  if (!p.dariSewa) {
    const pesanan = await tx.select({ mulai: kontrakUnit.mulai, selesai: kontrakUnit.selesai, jumlah: JUMLAH_DI_PENYEWA, status: kontrakUnit.status }).from(kontrakUnit)
      .where(and(eq(kontrakUnit.alatId, a.id), inArray(kontrakUnit.status, ['dipesan', 'keluar'])));
    const hari = tanggalWib(new Date());
    // Yang terlambat kembali tetap dihitung terpakai
    const terpakai = puncakTerpakai(pesanan.map((x) => (x.status === 'keluar' && x.selesai < hari ? { ...x, selesai: hari } : x)), hari, '9999-12-31');
    if (a.status === 'disewa' || a.status === 'inspeksi') throw new BusinessError(`${a.kode} sedang disewa atau belum diperiksa. Selesaikan di kontraknya dulu.`, 409);
    if (p.jumlah > a.jumlah - terpakai) throw new BusinessError(`${a.kode} masih dipesan atau disewa ${terpakai}. Yang bisa dilepas paling banyak ${Math.max(0, a.jumlah - terpakai)}.`, 409);
  }
  await wajibSesudahBeli(tx, a.barisId, p.tanggal);
  const [susut] = await tx.select({ bulan: sql<string | null>`MAX(${penyusutanAlat.bulan})` }).from(penyusutanAlat).where(eq(penyusutanAlat.alatId, a.id));
  if (susut.bulan && bulanWib(p.tanggal) < susut.bulan) throw new BusinessError(`${a.kode} sudah disusutkan sampai bulan ${susut.bulan}. Pilih tanggal pada bulan itu atau sesudahnya.`);

  if (p.cara === 'dijual') {
    const [h] = await tx.select({ pemberi: pinjamanAlat.pemberi }).from(pinjamanAlat)
      .innerJoin(pembelianAlatBaris, eq(pembelianAlatBaris.pembelianId, pinjamanAlat.pembelianId))
      .where(and(eq(pembelianAlatBaris.id, a.barisId), eq(pinjamanAlat.status, 'berjalan'))).limit(1);
    if (h && !p.izin?.trim()) throw new BusinessError(`${a.kode} masih dijaminkan ke ${h.pemberi}. Perlu izin Direktur Utama dan alasannya.`, 409);
  }
  const habis = p.jumlah === a.jumlah;
  const bagian = (n: number) => (habis ? n : Math.round((n * p.jumlah) / a.jumlah));
  const perolehan = bagian(a.perolehan);
  const akumulasi = bagian(a.akumulasi);
  const laba = harga - (perolehan - akumulasi);
  await posting(tx, {
    tanggal: p.tanggal, divisi: 'SEWA', cabang: CABANG, sumber: 'LEPAS_ALAT', referensi: a.kode, user: user.nama,
    keterangan: `${a.kode} ${CARA_LEPAS[p.cara].toLowerCase()}${a.jumlah > 1 ? ` ${p.jumlah} dari ${a.jumlah}` : ''}`,
    baris: [
      { akun: akunKas(wajibMetode(p.metode)), debit: harga },
      { akun: AKUN.AKUMULASI_SUSUT, debit: akumulasi },
      { akun: AKUN.ALAT_DISEWAKAN, kredit: perolehan },
      { akun: AKUN.LABA_LEPAS_ALAT, debit: Math.max(0, -laba), kredit: Math.max(0, laba) },
    ],
  });
  await tx.update(alat).set({
    jumlah: a.jumlah - p.jumlah, perolehan: a.perolehan - perolehan, akumulasi: a.akumulasi - akumulasi, nilaiSisa: a.nilaiSisa - bagian(a.nilaiSisa),
    ...(habis ? { status: p.cara, sisaBulan: 0, lokasiKode: null } : {}),
  }).where(eq(alat.id, a.id));
  if (habis) await habiskanDimuka(tx, a, p.tanggal, user.nama);
  const izin = p.izin?.trim() ? `. Izin jaminan: ${p.izin.trim().slice(0, 250)}` : '';
  await tx.insert(logs).values({
    user: user.nama, aksi: 'LEPAS_ALAT',
    detail: `${a.kode} ${p.cara} ${p.jumlah}, harga ${rupiah(harga)}, ${laba < 0 ? 'rugi' : 'laba'} ${rupiah(Math.abs(laba))}${izin}`,
  });
}

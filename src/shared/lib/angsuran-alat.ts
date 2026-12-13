import { and, asc, desc, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { angsuranAlat, logs, pinjamanAlat } from '@/shared/lib/db/schema';
import { rupiah, tanggalSah, wajibMetode, wajibRupiah, wajibTanggal, type Executor, type MetodeUangAlat, type Pelaku, type Tx } from '@/shared/lib/alat';
import { AKUN, akunKas, balikSatuJurnal, posting } from '@/shared/lib/jurnal';
import { BusinessError } from '@/shared/lib/stock';

// Angsuran pembelian alat. Pokok mengurangi hutang, bunga dan denda menjadi beban.
// Fungsi tulis wajib di dalam db.transaction; baris pinjaman dikunci lebih dulu.

async function kunciPinjaman(tx: Tx, id: string) {
  const [h] = await tx.select().from(pinjamanAlat).where(eq(pinjamanAlat.id, id)).for('update').limit(1);
  if (!h) throw new BusinessError('Pinjaman tidak ditemukan', 404);
  return h;
}
const belumDibayar = (tx: Tx, id: string) =>
  tx.select().from(angsuranAlat).where(and(eq(angsuranAlat.pinjamanId, id), isNull(angsuranAlat.dibayarPada))).orderBy(asc(angsuranAlat.ke));
const jumlahPokok = (r: { pokok: number }[]) => r.reduce((s, b) => s + b.pokok, 0);

async function catatBayar(
  tx: Tx,
  h: typeof pinjamanAlat.$inferSelect,
  p: { ke: number; pokok: number; bunga: number; denda: number; metode: MetodeUangAlat; tanggal: Date; uraian: string },
  user: Pelaku
) {
  const jurnalId = await posting(tx, {
    tanggal: wajibTanggal(p.tanggal), divisi: 'SEWA', cabang: 'Pusat', sumber: 'ANGSURAN_ALAT', referensi: h.id, keterangan: `${p.uraian} ke ${h.pemberi}`, user: user.nama,
    baris: [
      { akun: h.akunHutang, debit: p.pokok },
      { akun: AKUN.BEBAN_BUNGA, debit: p.bunga + p.denda },
      { akun: akunKas(wajibMetode(p.metode)), kredit: p.pokok + p.bunga + p.denda },
    ],
  });
  await tx.update(angsuranAlat).set({ pokok: p.pokok, bunga: p.bunga, denda: p.denda, dibayarPada: p.tanggal, jurnalId })
    .where(and(eq(angsuranAlat.pinjamanId, h.id), eq(angsuranAlat.ke, p.ke)));
  await tx.insert(logs).values({ user: user.nama, aksi: 'BAYAR_ANGSURAN_ALAT', detail: `${p.uraian} ke ${h.pemberi}: ${rupiah(p.pokok + p.bunga + p.denda)}` });
}

export async function bayarAngsuran(tx: Tx, p: { pinjamanId: string; ke: number; denda: number; metode: MetodeUangAlat; tanggal: Date }, user: Pelaku): Promise<{ sisaPokok: number }> {
  const h = await kunciPinjaman(tx, p.pinjamanId);
  const sisa = await belumDibayar(tx, h.id);
  const a = sisa.find((b) => b.ke === p.ke);
  if (!a) throw new BusinessError(`Angsuran ke-${p.ke} sudah dibayar atau tidak ada`, 409);
  if (sisa[0].ke !== p.ke) throw new BusinessError(`Bayar angsuran ke-${sisa[0].ke} lebih dulu`);
  await catatBayar(tx, h, { ke: a.ke, pokok: a.pokok, bunga: a.bunga, denda: wajibRupiah(p.denda, 'Denda'), metode: p.metode, tanggal: p.tanggal, uraian: `Angsuran ke-${a.ke}` }, user);
  if (sisa.length === 1) await tx.update(pinjamanAlat).set({ status: 'lunas' }).where(eq(pinjamanAlat.id, h.id));
  return { sisaPokok: jumlahPokok(sisa) - a.pokok };
}

/** Salah catat: hanya pembayaran terakhir yang bisa dibatalkan, agar urutannya tetap benar. */
export async function batalBayarAngsuran(tx: Tx, p: { pinjamanId: string; ke: number }, user: Pelaku): Promise<void> {
  const h = await kunciPinjaman(tx, p.pinjamanId);
  const [akhir] = await tx.select().from(angsuranAlat).where(and(eq(angsuranAlat.pinjamanId, h.id), isNotNull(angsuranAlat.dibayarPada))).orderBy(desc(angsuranAlat.ke)).limit(1);
  if (!akhir || akhir.ke !== p.ke) throw new BusinessError('Hanya pembayaran terakhir yang bisa dibatalkan', 409);
  if (akhir.jurnalId) await balikSatuJurnal(tx, akhir.jurnalId, `Pembayaran angsuran ke-${p.ke} dibatalkan`, user.nama);
  if (h.jadwalLama) {
    // Yang dibatalkan adalah pelunasan: jadwal semula dikembalikan
    await tx.delete(angsuranAlat).where(eq(angsuranAlat.id, akhir.id));
    await tx.insert(angsuranAlat).values(h.jadwalLama.map((b) => ({ ...b, pinjamanId: h.id })));
  } else {
    await tx.update(angsuranAlat).set({ dibayarPada: null, jurnalId: null, denda: 0 }).where(eq(angsuranAlat.id, akhir.id));
  }
  await tx.update(pinjamanAlat).set({ status: 'berjalan', jadwalLama: null }).where(eq(pinjamanAlat.id, h.id));
  await tx.insert(logs).values({ user: user.nama, aksi: 'BATAL_ANGSURAN_ALAT', detail: `Angsuran ke-${p.ke} ke ${h.pemberi}` });
}

/** Menyamakan jadwal dengan kontrak. Seluruh sisa jadwal diganti; jumlah pokoknya harus tetap sama dengan sisa hutang. */
export async function ubahJadwal(tx: Tx, pinjamanId: string, baris: { ke: number; jatuhTempo: string; pokok: number; bunga: number }[], user: Pelaku): Promise<void> {
  const h = await kunciPinjaman(tx, pinjamanId);
  const sisa = await belumDibayar(tx, h.id);
  if (!sisa.length) throw new BusinessError('Pinjaman sudah lunas', 409);
  if (!baris.length || baris.length > 240) throw new BusinessError('Jadwal harus 1 sampai 240 baris');
  const urut = [...baris].sort((a, b) => a.ke - b.ke);
  urut.forEach((b, i) => {
    if (b.ke !== sisa[0].ke + i) throw new BusinessError(`Nomor angsuran harus urut mulai ke-${sisa[0].ke}; yang sudah dibayar tidak bisa diubah`);
    if (!tanggalSah(b.jatuhTempo) || (i > 0 && b.jatuhTempo <= urut[i - 1].jatuhTempo)) throw new BusinessError(`Tanggal jatuh tempo angsuran ke-${b.ke} tidak valid`);
    wajibRupiah(b.pokok, `Pokok angsuran ke-${b.ke}`);
    wajibRupiah(b.bunga, `Bunga angsuran ke-${b.ke}`);
  });
  if (jumlahPokok(urut) !== jumlahPokok(sisa)) throw new BusinessError(`Jumlah pokok ${rupiah(jumlahPokok(urut))} harus sama dengan sisa hutang ${rupiah(jumlahPokok(sisa))}`);
  await tx.delete(angsuranAlat).where(and(eq(angsuranAlat.pinjamanId, h.id), isNull(angsuranAlat.dibayarPada)));
  await tx.insert(angsuranAlat).values(urut.map((b) => ({ pinjamanId: h.id, ke: b.ke, jatuhTempo: b.jatuhTempo, pokok: b.pokok, bunga: b.bunga })));
  await tx.insert(logs).values({ user: user.nama, aksi: 'UBAH_JADWAL_ANGSURAN', detail: `${h.pemberi}: ${urut.length} angsuran mulai ke-${urut[0].ke}` });
}

/** Melunasi sisa hutang sekaligus. Bunga mengikuti angka dari pemberi pinjaman. */
export async function lunasiPinjaman(tx: Tx, p: { pinjamanId: string; bunga: number; denda: number; metode: MetodeUangAlat; tanggal: Date }, user: Pelaku): Promise<void> {
  const h = await kunciPinjaman(tx, p.pinjamanId);
  const sisa = await belumDibayar(tx, h.id);
  if (!sisa.length) throw new BusinessError('Pinjaman sudah lunas', 409);
  await tx.delete(angsuranAlat).where(and(eq(angsuranAlat.pinjamanId, h.id), isNull(angsuranAlat.dibayarPada), gt(angsuranAlat.ke, sisa[0].ke)));
  await catatBayar(tx, h, {
    ke: sisa[0].ke, pokok: jumlahPokok(sisa), bunga: wajibRupiah(p.bunga, 'Bunga'), denda: wajibRupiah(p.denda, 'Denda'), metode: p.metode, tanggal: p.tanggal, uraian: 'Pelunasan pinjaman alat',
  }, user);
  const jadwalLama = sisa.map(({ ke, jatuhTempo, pokok, bunga }) => ({ ke, jatuhTempo, pokok, bunga }));
  await tx.update(pinjamanAlat).set({ status: 'lunas', jadwalLama }).where(eq(pinjamanAlat.id, h.id));
}

export async function daftarPinjaman(ex: Executor) {
  const pinjaman = (await ex.execute(sql`
    SELECT h.id, h.pemberi, h.no_kontrak AS "noKontrak", h.akun_hutang AS "akunHutang", h.pokok::float8 AS pokok, h.bunga_persen::float8 AS "bungaPersen",
           h.lama_bulan AS "lamaBulan", h.jaminan, h.status, b.nomor, b.penjual,
           (SELECT string_agg(a.kode, ', ' ORDER BY a.kode) FROM alat a JOIN pembelian_alat_baris r ON r.id = a.baris_id WHERE r.pembelian_id = b.id) AS unit
    FROM pinjaman_alat h JOIN pembelian_alat b ON b.id = h.pembelian_id ORDER BY h.status, b.tanggal DESC
  `)) as unknown as {
    id: string; pemberi: string; noKontrak: string | null; akunHutang: string; pokok: number; bungaPersen: number;
    lamaBulan: number; jaminan: string | null; status: string; nomor: string; penjual: string; unit: string | null;
  }[];
  const semua = pinjaman.length ? await ex.select().from(angsuranAlat).orderBy(asc(angsuranAlat.ke)) : [];
  return pinjaman.map((h) => {
    const angsuran = semua.filter((a) => a.pinjamanId === h.id).map(({ ke, jatuhTempo, pokok, bunga, denda, dibayarPada }) => ({ ke, jatuhTempo, pokok, bunga, denda, dibayarPada }));
    return { ...h, angsuran, sisaPokok: jumlahPokok(angsuran.filter((a) => !a.dibayarPada)) };
  });
}

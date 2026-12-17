import { and, eq, lte, sql } from 'drizzle-orm';
import { kunciBuku, tagihanSewa } from '@/shared/lib/db/schema';
import type { Executor, Tx } from '@/shared/lib/alat';
import { bulanBerikut, bulanWib } from '@/shared/lib/alat-hitung';
import { AKUN, namaBulan } from '@/shared/lib/jurnal';
import type { ModeUsaha } from '@/shared/lib/mode';
import { kejarDimuka, kejarPenyusutan } from '@/shared/lib/penyusutan-alat';
import { geserHari } from '@/shared/lib/sewa-hitung';
import { catat } from '@/shared/lib/sewa-kontrak';
import { kejarTagihan } from '@/shared/lib/sewa-tagihan';
import { BusinessError } from '@/shared/lib/stock';

// ============================================================
// Tutup bulan: pemeriksaan buku dan kunci bulan. Penolakan jurnal di bulan terkunci ada di posting() (jurnal.ts).
// Kunci menerus: mengunci bulan M berarti semua bulan sampai M terkunci.
// ============================================================

export type CekBuku = { kode: string; nama: string; buku: number; rincian: number; selisih: number; toleransi: number; href: string | null; dokumen: { nomor: string; buku: number; rincian: number }[] };

const rp = (n: number) => Math.round(n * 100) / 100;
const angkaSql = async (ex: Executor, q: ReturnType<typeof sql>) => Number(((await ex.execute(q)) as unknown as { n: number | null }[])[0]?.n ?? 0);

/** Saldo debit dikurangi kredit untuk akun-akun ini di buku satu Mode. */
const saldo = (ex: Executor, entitas: ModeUsaha, akun: string[]) => angkaSql(ex, sql`
  SELECT COALESCE(SUM(b.debit - b.kredit), 0)::float8 AS n FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id
  WHERE j.entitas = ${entitas} AND b.akun_kode IN (${sql.join(akun.map((a) => sql`${a}`), sql`, `)})`);

/**
 * Membandingkan saldo akun dengan rinciannya. Tidak membuat jurnal penyesuaian.
 * shortcut: dokumen yang tidak cocok hanya ditunjuk untuk tagihan pelanggan, akun lain cukup selisihnya; tambah bila sering terjadi.
 */
export async function periksaBuku(ex: Executor, entitas: ModeUsaha): Promise<CekBuku[]> {
  const cek: CekBuku[] = [];
  const tambah = (kode: string, nama: string, buku: number, rincian: number, href: string | null, dokumen: CekBuku['dokumen'] = [], toleransi = 0) =>
    cek.push({ kode, nama, buku: rp(buku), rincian: rp(rincian), selisih: rp(buku - rincian), toleransi, href, dokumen });

  const timpang = await angkaSql(ex, sql`
    SELECT COUNT(*)::int AS n FROM (SELECT j.id FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id WHERE j.entitas = ${entitas}
    GROUP BY j.id HAVING ABS(SUM(b.debit) - SUM(b.kredit)) >= 0.01) x`);
  tambah('seimbang', 'Jurnal tidak seimbang', timpang, 0, '/jurnal');

  const piutang = await saldo(ex, entitas, [AKUN.PIUTANG]);
  const sisa = await angkaSql(ex, sql`SELECT COALESCE(SUM(sisa_piutang), 0)::float8 AS n FROM faktur_penjualan WHERE divisi = ${entitas}`);
  const dokumen = Math.abs(piutang - sisa) < 0.01 ? [] : ((await ex.execute(sql`
    SELECT f.no_faktur AS nomor, COALESCE(SUM(b.debit - b.kredit), 0)::float8 AS buku, f.sisa_piutang::float8 AS rincian
    FROM faktur_penjualan f LEFT JOIN jurnal j ON j.referensi = f.no_faktur AND j.entitas = ${entitas}
    LEFT JOIN jurnal_baris b ON b.jurnal_id = j.id AND b.akun_kode = ${AKUN.PIUTANG}
    WHERE f.divisi = ${entitas} GROUP BY f.no_faktur, f.sisa_piutang
    HAVING ABS(COALESCE(SUM(b.debit - b.kredit), 0) - f.sisa_piutang) >= 0.01 ORDER BY f.no_faktur LIMIT 10`)) as unknown as CekBuku['dokumen']);
  tambah('piutang', 'Tagihan pelanggan', piutang, sisa, '/piutang', dokumen);

  const hutang = await angkaSql(ex, sql`SELECT COALESCE(SUM(sisa_hutang), 0)::float8 AS n FROM hutang_supplier WHERE divisi = ${entitas}`);
  tambah('hutang', 'Hutang suplier', -(await saldo(ex, entitas, [AKUN.HUTANG_USAHA])), hutang, '/hutang');

  const persediaan = await angkaSql(ex, sql`
    SELECT COALESCE(SUM(sc.stok * COALESCE(i.harga_beli, 0)), 0)::float8 AS n FROM stok_cabang sc JOIN inventory i ON i.sku = sc.sku
    LEFT JOIN master_cabang mc ON mc.nama_cabang = sc.cabang WHERE i.divisi = ${entitas} AND COALESCE(mc.tipe, '') <> 'FRANCHISE'`);
  // Harga rata-rata disimpan dua desimal, jadi nilai stok wajar bergeser sedikit dari jurnal karena pembulatan
  tambah('persediaan', 'Nilai stok barang', await saldo(ex, entitas, [AKUN.PERSEDIAAN, '1-1510']), persediaan, '/inventory', [], Math.max(1000, Math.abs(persediaan) / 10_000));

  if (entitas === 'SEWA') {
    const titipan = (jenis: string) => angkaSql(ex, sql`
      SELECT COALESCE(SUM(CASE WHEN arah = 'masuk' THEN jumlah ELSE -jumlah END), 0)::float8 AS n FROM titipan_sewa WHERE jenis = ${jenis} AND batal_pada IS NULL`);
    tambah('titipan', 'Uang titipan penyewa', -(await saldo(ex, entitas, [AKUN.TITIPAN_PENYEWA])), await titipan('deposit'), '/sewa');
    tambah('dimuka', 'Sewa dibayar di muka', -(await saldo(ex, entitas, [AKUN.SEWA_DIMUKA])), await titipan('dimuka'), '/sewa');

    // Pokok yang belum dibayar, ditambah pembelian berhutang yang tidak punya jadwal angsuran
    const sisaPinjaman = await angkaSql(ex, sql`
      SELECT (SELECT COALESCE(SUM(a.pokok), 0) FROM angsuran_alat a WHERE a.dibayar_pada IS NULL)
        + (SELECT COALESCE(SUM(p.total - p.dibayar), 0) FROM pembelian_alat p WHERE p.status = 'dibukukan'
           AND NOT EXISTS (SELECT 1 FROM pinjaman_alat x WHERE x.pembelian_id = p.id)) AS n`);
    tambah('hutang-alat', 'Hutang alat', -(await saldo(ex, entitas, [AKUN.HUTANG_BANK, AKUN.HUTANG_ALAT])), sisaPinjaman, '/hutang?tab=angsuran');

    // Termasuk alat yang sudah dibeli tetapi belum diterima (dihitung dari jumlah kartu, karena kartu terjual nilainya nol).
    // Alat jumlahan punya satu kartu per baris. Toleransi Rp100: harga baris dibagi rata ke kartu dengan pembulatan rupiah
    const lepas = sql`status IN ('dijual', 'rusak', 'hilang')`;
    tambah('alat', 'Harga beli alat', await saldo(ex, entitas, [AKUN.ALAT_DISEWAKAN]), await angkaSql(ex, sql`
      SELECT (SELECT COALESCE(SUM(perolehan), 0) FROM alat WHERE NOT (${lepas}))
        + (SELECT COALESCE(SUM(CASE WHEN j.pola = 'jumlah' THEN CASE WHEN x.n = 0 THEN b.perolehan ELSE 0 END ELSE ROUND(b.perolehan * (b.jumlah - x.n)::numeric / b.jumlah) END), 0)
           FROM pembelian_alat_baris b JOIN pembelian_alat p ON p.id = b.pembelian_id AND p.status = 'dibukukan' JOIN jenis_alat j ON j.id = b.jenis_id
           CROSS JOIN LATERAL (SELECT COUNT(*) AS n FROM alat a WHERE a.baris_id = b.id) x) AS n`), '/alat', [], 100);
    tambah('susut', 'Penyusutan alat', -(await saldo(ex, entitas, [AKUN.AKUMULASI_SUSUT])), await angkaSql(ex, sql`SELECT COALESCE(SUM(akumulasi), 0)::float8 AS n FROM alat WHERE NOT (${lepas})`), '/alat');
    tambah('surat', 'Surat alat dibayar di muka', await saldo(ex, entitas, [AKUN.BAYAR_DIMUKA]), await angkaSql(ex, sql`
      SELECT (SELECT COALESCE(SUM(biaya), 0) FROM dokumen_alat WHERE bulan > 1 AND dibayar_pada IS NOT NULL)
        - (SELECT COALESCE(SUM(nilai), 0) FROM dimuka_alat) AS n`), '/alat');
  }
  return cek;
}

export const cocok = (x: CekBuku) => Math.abs(x.selisih) < 0.01 + x.toleransi;
export const cekBersih = (c: CekBuku[]) => c.every(cocok);

/** Akhir hari terakhir bulan, sebagai tanggal YYYY-MM-DD. */
const akhirBulanTeks = (bulan: string) => geserHari(`${bulanBerikut(bulan)}-01`, -1);

export async function kunciSekarang(ex: Executor, entitas: ModeUsaha): Promise<string | null> {
  const [k] = await ex.select({ sampai: kunciBuku.sampai }).from(kunciBuku).where(eq(kunciBuku.entitas, entitas)).limit(1);
  return k?.sampai ?? null;
}

const bulanSebelum = (bulan: string) => bulanWib(new Date(new Date(`${bulan}-01T00:00:00+07:00`).getTime() - 1));

/** Bulan yang boleh dikunci berikutnya: tepat sesudah kunci terakhir, dan sudah lewat. */
export function bulanCalon(sampai: string | null, kini: Date): string | null {
  const lalu = bulanSebelum(bulanWib(kini));
  if (!sampai) return lalu;
  const calon = bulanBerikut(sampai);
  return calon <= lalu ? calon : null;
}

/** Hal yang masih menghalangi penguncian bulan. Kosong = boleh dikunci. */
export async function halangan(ex: Executor, entitas: ModeUsaha, bulan: string, cek: CekBuku[]): Promise<string[]> {
  const h: string[] = [];
  const [r] = await ex.select({ n: sql<number>`COUNT(*)::int` }).from(tagihanSewa)
    .where(and(eq(tagihanSewa.status, 'rancangan'), lte(tagihanSewa.sampai, akhirBulanTeks(bulan))));
  if (entitas === 'SEWA' && r.n > 0) h.push(`${r.n} tagihan sewa sampai ${namaBulan(bulan)} belum diterbitkan`);
  // Yang masih menunggu persetujuan akan dijurnal pada tanggal aslinya, jadi harus beres sebelum bulannya dikunci
  const [t] = (await ex.execute(sql`
    SELECT (SELECT COUNT(*) FROM biaya_operasional WHERE status = 'menunggu' AND divisi = ${entitas} AND (tanggal + interval '7 hours')::date <= ${akhirBulanTeks(bulan)}::date)::int AS biaya,
           (SELECT COUNT(*) FROM pembelian_alat WHERE status = 'diajukan' AND ${entitas} = 'SEWA' AND (tanggal + interval '7 hours')::date <= ${akhirBulanTeks(bulan)}::date)::int AS beli`)) as unknown as { biaya: number; beli: number }[];
  if (t.biaya > 0) h.push(`${t.biaya} biaya sampai ${namaBulan(bulan)} masih menunggu persetujuan`);
  if (t.beli > 0) h.push(`${t.beli} pembelian alat sampai ${namaBulan(bulan)} masih menunggu persetujuan`);
  for (const c of cek) if (!cocok(c)) h.push(`${c.nama} tidak cocok, selisih ${c.selisih.toLocaleString('id-ID')}`);
  return h;
}

export async function kunciBulan(tx: Tx, entitas: ModeUsaha, bulan: string, pelaku: { nama: string }, kini = new Date()) {
  if (entitas !== 'SEWA') throw new BusinessError('Tutup bulan baru tersedia di Mode Persewaan');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) throw new BusinessError('Bulan tidak valid');
  // Pekerjaan otomatis diselesaikan dulu, agar tidak ada yang tertinggal di balik kunci. Dijalankan sebelum kunci_buku
  // dikunci: jalur lain mengunci baris alat/kontrak dulu baru kunci_buku, jadi urutan terbalik bisa saling menunggu.
  await kejarPenyusutan(tx, kini);
  await kejarDimuka(tx, kini);
  await kejarTagihan(tx, kini);
  await tx.insert(kunciBuku).values({ entitas }).onConflictDoNothing();
  const [k] = await tx.select().from(kunciBuku).where(eq(kunciBuku.entitas, entitas)).for('update').limit(1);
  const calon = bulanCalon(k.sampai, kini);
  if (bulan !== calon) {
    throw new BusinessError(calon ? `Yang bisa dikunci sekarang adalah ${namaBulan(calon)}` : 'Belum ada bulan yang bisa dikunci. Bulan berjalan baru bisa dikunci setelah lewat.', 409);
  }
  const h = await halangan(tx, entitas, bulan, await periksaBuku(tx, entitas));
  if (h.length) throw new BusinessError(`${namaBulan(bulan)} belum bisa dikunci: ${h.join('; ')}`, 409);
  await tx.update(kunciBuku).set({ sampai: bulan, diubahOleh: pelaku.nama, diubahPada: new Date() }).where(eq(kunciBuku.entitas, entitas));
  await catat(tx, pelaku, 'KUNCI_BULAN', `${entitas}: pembukuan sampai ${namaBulan(bulan)} dikunci`);
}

/** Untuk salah kunci: mundur satu bulan. Hanya Direktur Utama (diperiksa di API). */
export async function bukaKunci(tx: Tx, entitas: ModeUsaha, sampai: string, alasan: string, pelaku: { nama: string }) {
  if (!alasan) throw new BusinessError('Alasan wajib diisi');
  const [k] = await tx.select().from(kunciBuku).where(eq(kunciBuku.entitas, entitas)).for('update').limit(1);
  if (!k?.sampai) throw new BusinessError('Belum ada bulan yang dikunci', 409);
  // Klik ganda atau layar lama tidak boleh membuka dua bulan
  if (k.sampai !== sampai) throw new BusinessError(`Kunci sekarang sampai ${namaBulan(k.sampai)}. Muat ulang halaman.`, 409);
  const sebelum = bulanSebelum(k.sampai);
  await tx.update(kunciBuku).set({ sampai: sebelum, diubahOleh: pelaku.nama, diubahPada: new Date() }).where(eq(kunciBuku.entitas, entitas));
  await catat(tx, pelaku, 'BUKA_KUNCI_BULAN', `${entitas}: kunci ${namaBulan(k.sampai)} dibuka. ${alasan}`);
}

/** Satu bacaan untuk tab Tutup bulan. */
export async function keadaanTutup(ex: Executor, entitas: ModeUsaha, kini = new Date()) {
  const sampai = await kunciSekarang(ex, entitas);
  const cek = await periksaBuku(ex, entitas);
  const calon = bulanCalon(sampai, kini);
  return { sampai, calon, cek, bersih: cekBersih(cek), halangan: calon ? await halangan(ex, entitas, calon, cek) : [] };
}

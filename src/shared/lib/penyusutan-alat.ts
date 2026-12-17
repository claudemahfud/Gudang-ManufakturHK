import { and, eq, gt, isNotNull, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { alat, dimukaAlat, dokumenAlat, penyusutanAlat } from '@/shared/lib/db/schema';
import { akhirBulanWib, bulanBerikut, bulanTertunda, bulanWib, nilaiPenyusutan, tanggalWib } from '@/shared/lib/alat-hitung';
import { AKUN, posting, tanggalTerbuka } from '@/shared/lib/jurnal';
import { bulanDimuka } from '@/shared/lib/servis-hitung';

// Penyusutan dan biaya surat di muka, bulanan tanpa jadwal server: bulan yang tertinggal dibukukan saat data keuangan dibuka.
// Aman dipanggil berulang dan bersamaan: satu baris per unit per bulan (kunci utama), unit dikunci saat dihitung.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

const masihSusut = and(isNotNull(alat.siapPakaiPada), gt(alat.sisaBulan, 0), gt(alat.jumlah, 0));

async function tertinggal(ex: Executor, kini: Date) {
  const unit = await ex
    .select({ id: alat.id, siap: alat.siapPakaiPada, sisa: alat.sisaBulan, terakhir: sql<string | null>`MAX(${penyusutanAlat.bulan})` })
    .from(alat).leftJoin(penyusutanAlat, eq(penyusutanAlat.alatId, alat.id)).where(masihSusut).groupBy(alat.id).orderBy(alat.id);
  return unit.filter((u) => bulanTertunda(u.siap!, u.terakhir, u.sisa, kini).length > 0).map((u) => u.id);
}

/** Mengembalikan jumlah penyusutan yang dibukukan. */
export async function kejarPenyusutan(tx: Tx, kini = new Date()): Promise<number> {
  let n = 0;
  for (const id of await tertinggal(tx, kini)) {
    const [a] = await tx.select().from(alat).where(and(eq(alat.id, id), masihSusut)).for('update').limit(1);
    if (!a) continue;
    const [t] = await tx.select({ bulan: sql<string | null>`MAX(${penyusutanAlat.bulan})` }).from(penyusutanAlat).where(eq(penyusutanAlat.alatId, id));
    let { akumulasi, sisaBulan } = a;
    for (const bulan of bulanTertunda(a.siapPakaiPada!, t.bulan, sisaBulan, kini)) {
      const nilai = nilaiPenyusutan({ harga: a.perolehan, nilaiSisa: a.nilaiSisa, akumulasi, sisaBulan });
      const [baru] = await tx.insert(penyusutanAlat).values({ alatId: id, bulan, nilai }).onConflictDoNothing().returning();
      if (!baru) continue;
      const jurnalId = await posting(tx, {
        tanggal: await tanggalTerbuka(tx, 'SEWA', akhirBulanWib(bulan)), divisi: 'SEWA', cabang: a.cabang, sumber: 'SUSUT_ALAT', referensi: a.kode, keterangan: `Penyusutan ${a.kode} ${bulan}`, user: 'Otomatis',
        baris: [{ akun: AKUN.BEBAN_SUSUT, debit: nilai }, { akun: AKUN.AKUMULASI_SUSUT, kredit: nilai }],
      });
      await tx.update(penyusutanAlat).set({ jurnalId }).where(and(eq(penyusutanAlat.alatId, id), eq(penyusutanAlat.bulan, bulan)));
      akumulasi += nilai;
      sisaBulan -= 1;
      n++;
    }
    await tx.update(alat).set({ akumulasi, sisaBulan }).where(eq(alat.id, id));
  }
  return n;
}

// ---------- Biaya surat di muka ----------

/** Surat yang dibayar untuk lebih dari satu bulan dan belum habis dibebankan. */
const suratBerjalan = (ex: Executor, alatId?: string) => ex
  .select({ id: dokumenAlat.id, jenis: dokumenAlat.jenis, mulai: dokumenAlat.mulai, biaya: dokumenAlat.biaya, bulan: dokumenAlat.bulan, dibayar: dokumenAlat.dibayarPada, kode: alat.kode, cabang: alat.cabang,
    n: sql<number>`COUNT(${dimukaAlat.bulan})::int`, nilai: sql<number>`COALESCE(SUM(${dimukaAlat.nilai}), 0)::float8`, terakhir: sql<string | null>`MAX(${dimukaAlat.bulan})` })
  .from(dokumenAlat).innerJoin(alat, eq(alat.id, dokumenAlat.alatId)).leftJoin(dimukaAlat, eq(dimukaAlat.dokumenId, dokumenAlat.id))
  .where(and(gt(dokumenAlat.bulan, 1), isNotNull(dokumenAlat.dibayarPada), alatId ? eq(dokumenAlat.alatId, alatId) : gt(alat.jumlah, 0)))
  .groupBy(dokumenAlat.id, alat.id).having(sql`COALESCE(SUM(${dimukaAlat.nilai}), 0) < ${dokumenAlat.biaya}`).orderBy(dokumenAlat.id);
type Surat = Awaited<ReturnType<typeof suratBerjalan>>[number];
const bulanSurat = (d: Surat, kini: Date) => bulanDimuka(d.mulai!, tanggalWib(d.dibayar!), d.terakhir, d.bulan - d.n, kini);

async function bebankan(tx: Tx, d: Surat, bulan: string, nilai: number, tanggal: Date, user: string) {
  const [baru] = await tx.insert(dimukaAlat).values({ dokumenId: d.id, bulan, nilai }).onConflictDoNothing().returning();
  if (!baru) return false;
  const jurnalId = await posting(tx, {
    tanggal: await tanggalTerbuka(tx, 'SEWA', tanggal), divisi: 'SEWA', cabang: d.cabang, sumber: 'SURAT_ALAT', referensi: d.kode, keterangan: `${d.jenis} ${d.kode} ${bulan}`, user,
    baris: [{ akun: AKUN.BEBAN_LAIN, debit: nilai }, { akun: AKUN.BAYAR_DIMUKA, kredit: nilai }],
  });
  await tx.update(dimukaAlat).set({ jurnalId }).where(and(eq(dimukaAlat.dokumenId, d.id), eq(dimukaAlat.bulan, bulan)));
  return true;
}

export async function kejarDimuka(tx: Tx, kini = new Date()): Promise<number> {
  let n = 0;
  for (const calon of await suratBerjalan(tx)) {
    if (!bulanSurat(calon, kini).length) continue;
    const [kunci] = await tx.select({ alatId: dokumenAlat.alatId }).from(dokumenAlat).where(eq(dokumenAlat.id, calon.id)).for('update').limit(1);
    const d = kunci && (await suratBerjalan(tx, kunci.alatId)).find((x) => x.id === calon.id); // dibaca ulang setelah terkunci
    if (!d) continue;
    let { nilai, n: sudah } = d;
    for (const bulan of bulanSurat(d, kini)) {
      const bagian = Math.round((d.biaya - nilai) / (d.bulan - sudah)); // bulan terakhir tepat habis
      if (!(await bebankan(tx, d, bulan, bagian, akhirBulanWib(bulan), 'Otomatis'))) continue;
      nilai += bagian;
      sudah += 1;
      n++;
    }
  }
  return n;
}

/** Alat dijual, rusak total, atau hilang: sisa biaya suratnya langsung menjadi beban. Alat wajib sudah dikunci. */
export async function habiskanDimuka(tx: Tx, a: { id: string }, tanggal: Date, user: string) {
  await tx.select({ id: dokumenAlat.id }).from(dokumenAlat).where(eq(dokumenAlat.alatId, a.id)).orderBy(dokumenAlat.id).for('update');
  for (const d of await suratBerjalan(tx, a.id)) {
    const lepas = bulanWib(tanggal);
    await bebankan(tx, d, d.terakhir && d.terakhir >= lepas ? bulanBerikut(d.terakhir) : lepas, d.biaya - d.nilai, tanggal, user);
  }
}

/** Dipanggil halaman keuangan Mode Persewaan. Gagal menyusutkan tidak boleh menutup halaman. */
export async function susutkanBilaPerlu(mode: string) {
  if (mode !== 'SEWA') return;
  try {
    const kini = new Date();
    if ((await tertinggal(db, kini)).length) await db.transaction((tx) => kejarPenyusutan(tx, kini));
    if ((await suratBerjalan(db)).some((d) => bulanSurat(d, kini).length)) await db.transaction((tx) => kejarDimuka(tx, kini));
  } catch (err) {
    console.error('[PENYUSUTAN_ALAT]', err);
  }
}

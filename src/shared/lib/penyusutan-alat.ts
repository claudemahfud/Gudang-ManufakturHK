import { and, eq, gt, isNotNull, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { alat, penyusutanAlat } from '@/shared/lib/db/schema';
import { akhirBulanWib, bulanTertunda, nilaiPenyusutan } from '@/shared/lib/alat-hitung';
import { AKUN, posting } from '@/shared/lib/jurnal';

// Penyusutan bulanan tanpa jadwal server: bulan yang tertinggal dibukukan saat data keuangan dibuka.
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
        tanggal: akhirBulanWib(bulan), divisi: 'SEWA', cabang: a.cabang, sumber: 'SUSUT_ALAT', referensi: a.kode, keterangan: `Penyusutan ${a.kode} ${bulan}`, user: 'Otomatis',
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

/** Dipanggil halaman keuangan Mode Persewaan. Gagal menyusutkan tidak boleh menutup halaman. */
export async function susutkanBilaPerlu(mode: string) {
  if (mode !== 'SEWA') return;
  try {
    if ((await tertinggal(db, new Date())).length) await db.transaction((tx) => kejarPenyusutan(tx));
  } catch (err) {
    console.error('[PENYUSUTAN_ALAT]', err);
  }
}

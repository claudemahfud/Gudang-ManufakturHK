import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { jenisAlat, logs, pembelianAlat, rencanaBeli } from '@/shared/lib/db/schema';
import { ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { daftarRencana } from '@/shared/lib/alat-lihat';
import type { MasukanSimulasi } from '@/shared/lib/alat-hitung';
import { angka, badan, ruteSewa, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// Rencana beli alat. GET | POST {jenisId, spesifikasi, kondisi, prioritas, alasan, simulasi?} | PATCH {id, aksi: ditolak|batal|simulasi}
const KUNCI: (keyof MasukanSimulasi)[] = ['harga', 'nilaiSisa', 'umurBulan', 'tarif', 'biayaPerJam', 'biayaTetap', 'jamPerBulan', 'uangMuka', 'bungaPersenTahun', 'lamaBulan'];

function simulasiDari(v: unknown): MasukanSimulasi | null {
  if (!v || typeof v !== 'object') return null;
  const isi = v as Record<string, unknown>;
  const hasil = Object.fromEntries(KUNCI.map((k) => [k, angka(isi[k])])) as unknown as MasukanSimulasi;
  if (KUNCI.some((k) => !Number.isFinite(hasil[k]) || hasil[k] < 0 || hasil[k] > 1e12)) throw new BusinessError('Isian simulasi tidak valid');
  return hasil;
}

export const GET = ruteSewa('RENCANA_GET', ROLES_UANG_SEWA, () => daftarRencana(db));

export const POST = ruteSewa('RENCANA_POST', ROLES_UANG_SEWA, async ({ req, pelaku }) => {
  const b = await badan(req);
  const prioritas = angka(b.prioritas);
  if (![1, 2, 3].includes(prioritas)) throw new BusinessError('Pilih prioritas');
  if (b.kondisi !== 'baru' && b.kondisi !== 'bekas') throw new BusinessError('Pilih kondisi baru atau bekas');
  const kondisi = b.kondisi;
  return db.transaction(async (tx) => {
    const jenisId = angka(b.jenisId);
    const [j] = Number.isInteger(jenisId) ? await tx.select({ nama: jenisAlat.nama }).from(jenisAlat).where(eq(jenisAlat.id, jenisId)).limit(1) : [];
    if (!j) throw new BusinessError('Pilih jenis alat');
    const [r] = await tx.insert(rencanaBeli).values({
      jenisId, spesifikasi: teks(b.spesifikasi, 200), kondisi, prioritas, alasan: teks(b.alasan, 500), simulasi: simulasiDari(b.simulasi), dibuatOleh: pelaku.nama.slice(0, 100),
    }).returning({ id: rencanaBeli.id });
    await tx.insert(logs).values({ user: pelaku.nama, aksi: 'RENCANA_BELI_ALAT', detail: `${j.nama} ${teks(b.spesifikasi, 200)}`.trim() });
    return r;
  });
});

export const PATCH = ruteSewa('RENCANA_PATCH', ROLES_UANG_SEWA, async ({ req, pelaku }) => {
  const b = await badan(req);
  const id = wajibUuid(b.id, 'Rencana beli');
  await db.transaction(async (tx) => {
    const [r] = await tx.select().from(rencanaBeli).where(and(eq(rencanaBeli.id, id), eq(rencanaBeli.status, 'rencana'))).for('update').limit(1);
    if (!r) throw new BusinessError('Rencana beli tidak ditemukan atau sudah selesai', 404);
    if (b.aksi === 'ditolak') {
      await tx.update(rencanaBeli).set({ permintaanDitolak: sql`${rencanaBeli.permintaanDitolak} + 1` }).where(eq(rencanaBeli.id, id));
    } else if (b.aksi === 'simulasi') {
      await tx.update(rencanaBeli).set({ simulasi: simulasiDari(b.simulasi) }).where(eq(rencanaBeli.id, id));
    } else if (b.aksi === 'batal') {
      const [p] = await tx.select({ nomor: pembelianAlat.nomor }).from(pembelianAlat).where(eq(pembelianAlat.rencanaId, id)).limit(1);
      if (p) throw new BusinessError(`Rencana ini sudah diajukan (${p.nomor})`, 409);
      await tx.update(rencanaBeli).set({ status: 'batal' }).where(eq(rencanaBeli.id, id));
      await tx.insert(logs).values({ user: pelaku.nama, aksi: 'BATAL_RENCANA_BELI', detail: r.spesifikasi || id });
    } else throw new BusinessError('Aksi tidak dikenal');
  });
});

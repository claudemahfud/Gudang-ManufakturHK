import { and, asc, desc, eq, gt } from 'drizzle-orm';
import { alat, jenisAlat, kontak, logs, lokasiRak, pindaiAlat, proyek } from '@/shared/lib/db/schema';
import type { Executor, Pelaku, Tx } from '@/shared/lib/alat';
import { kodeDariPindaian } from '@/shared/lib/rak-aturan';
import { BusinessError } from '@/shared/lib/stock';

// Pindai QR alat: siapa memindai, di mana, dan untuk apa. Pindai tidak pernah mengubah status unit.

export const KEJADIAN = { keluar: 'Keluar gudang', tiba: 'Tiba di proyek', pindah: 'Pindah tempat', servis: 'Dibawa servis', kembali: 'Kembali ke gudang' } as const;
export type Kejadian = keyof typeof KEJADIAN;
/** Unit di luar gudang yang lebih lama dari ini tidak dipindai diberi tanda. */
export const BATAS_HARI_PINDAI = 7;

export async function catatPindai(
  tx: Tx,
  p: { kode: string; kejadian: Kejadian; lokasiKode: string | null; proyekId: string | null; tempat: string | null; titik: { lat: number; lng: number; akurasi: number } | null },
  user: Pelaku
): Promise<void> {
  if (!Object.hasOwn(KEJADIAN, p.kejadian)) throw new BusinessError('Pilih kejadian');
  const [a] = await tx.select({ id: alat.id, kode: alat.kode, jumlah: alat.jumlah }).from(alat).where(eq(alat.kode, p.kode)).for('update').limit(1);
  if (!a) throw new BusinessError('Kode tidak ditemukan', 404);
  if (a.jumlah === 0) throw new BusinessError(`${a.kode} sudah dilepas`, 409);
  if ([p.lokasiKode, p.proyekId].filter(Boolean).length > 1) throw new BusinessError('Pilih satu tempat saja');
  if (!p.lokasiKode && !p.proyekId && !p.tempat) throw new BusinessError('Isi tempat alat sekarang');
  let lokasi: string | null = null;
  if (p.lokasiKode) {
    const kode = kodeDariPindaian(p.lokasiKode);
    const [l] = kode ? await tx.select({ kode: lokasiRak.kode }).from(lokasiRak).where(eq(lokasiRak.kode, kode)).limit(1) : [];
    if (!l) throw new BusinessError('Alamat rak tidak ditemukan', 404);
    lokasi = l.kode;
  }
  if (p.proyekId) {
    const [pr] = await tx.select({ id: proyek.id }).from(proyek).innerJoin(kontak, eq(kontak.id, proyek.kontakId)).where(and(eq(proyek.id, p.proyekId), eq(kontak.divisi, 'SEWA'))).limit(1);
    if (!pr) throw new BusinessError('Proyek tidak ditemukan', 404);
  }
  if (p.titik) {
    const { lat, lng, akurasi } = p.titik;
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && akurasi >= 0)) throw new BusinessError('Titik lokasi tidak valid');
  }
  await tx.insert(pindaiAlat).values({
    alatId: a.id, kejadian: p.kejadian, lokasiKode: lokasi, proyekId: p.proyekId, tempat: p.tempat?.slice(0, 200) ?? null, pada: new Date(),
    lat: p.titik?.lat ?? null, lng: p.titik?.lng ?? null, akurasiM: p.titik ? Math.min(Math.round(p.titik.akurasi), 1_000_000) : null, oleh: user.nama.slice(0, 100),
  });
  await tx.update(alat).set({ lokasiKode: lokasi }).where(eq(alat.id, a.id));
  await tx.insert(logs).values({ user: user.nama, aksi: 'PINDAI_ALAT', detail: `${a.kode}: ${KEJADIAN[p.kejadian]}${lokasi ? ` di ${lokasi}` : ''}` });
}

const kolomPindai = {
  kejadian: pindaiAlat.kejadian, lokasiKode: pindaiAlat.lokasiKode, proyek: proyek.nama, pelanggan: kontak.nama, tempat: pindaiAlat.tempat,
  lat: pindaiAlat.lat, lng: pindaiAlat.lng, akurasiM: pindaiAlat.akurasiM, oleh: pindaiAlat.oleh, pada: pindaiAlat.pada,
};
export const riwayatPindai = (ex: Executor, alatId: string, batas = 20) =>
  ex.select(kolomPindai).from(pindaiAlat).leftJoin(proyek, eq(proyek.id, pindaiAlat.proyekId)).leftJoin(kontak, eq(kontak.id, proyek.kontakId))
    .where(eq(pindaiAlat.alatId, alatId)).orderBy(desc(pindaiAlat.pada)).limit(batas);

/** Tempat terakhir setiap unit yang masih dimiliki. */
export async function lokasiTerakhir(ex: Executor, kini = new Date()) {
  const unit = await ex.select({ id: alat.id, kode: alat.kode, jenis: jenisAlat.nama, merek: alat.merek, tipe: alat.tipe, status: alat.status, rak: alat.lokasiKode })
    .from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId)).where(gt(alat.jumlah, 0)).orderBy(asc(alat.kode));
  const pindai = await ex.selectDistinctOn([pindaiAlat.alatId], { alatId: pindaiAlat.alatId, ...kolomPindai })
    .from(pindaiAlat).leftJoin(proyek, eq(proyek.id, pindaiAlat.proyekId)).leftJoin(kontak, eq(kontak.id, proyek.kontakId))
    .orderBy(pindaiAlat.alatId, desc(pindaiAlat.pada));
  return unit.map(({ id, ...u }) => {
    const p = pindai.find((x) => x.alatId === id) ?? null;
    const diLuar = Boolean(p && !p.lokasiKode && p.kejadian !== 'kembali');
    return {
      ...u,
      terakhir: p && { kejadian: p.kejadian, lokasiKode: p.lokasiKode, proyek: p.proyek, pelanggan: p.pelanggan, tempat: p.tempat, lat: p.lat, lng: p.lng, akurasiM: p.akurasiM, oleh: p.oleh, pada: p.pada },
      diLuar,
      lamaTidakDipindai: diLuar && kini.getTime() - p!.pada.getTime() > BATAS_HARI_PINDAI * 86_400_000,
    };
  });
}

export async function simpanProyek(tx: Tx, p: { kontakId: string; nama: string; alamat: string }, user: Pelaku) {
  const nama = p.nama.trim().slice(0, 150);
  if (!nama) throw new BusinessError('Nama proyek wajib diisi');
  const [k] = await tx.select({ nama: kontak.nama }).from(kontak).where(and(eq(kontak.id, p.kontakId), eq(kontak.divisi, 'SEWA'))).limit(1);
  if (!k) throw new BusinessError('Pelanggan tidak ditemukan', 404);
  const [row] = await tx.insert(proyek).values({ kontakId: p.kontakId, nama, alamat: p.alamat.trim().slice(0, 500) }).onConflictDoNothing().returning();
  if (!row) throw new BusinessError(`Proyek ${nama} sudah ada untuk ${k.nama}`, 409);
  await tx.insert(logs).values({ user: user.nama, aksi: 'TAMBAH_PROYEK', detail: `${nama} (${k.nama})` });
  return row;
}

export const daftarProyek = (ex: Executor, saring: { kontakId?: string; hanyaAktif?: boolean } = {}) =>
  ex.select({ id: proyek.id, kontakId: proyek.kontakId, nama: proyek.nama, alamat: proyek.alamat, aktif: proyek.aktif, pelanggan: kontak.nama })
    .from(proyek).innerJoin(kontak, eq(kontak.id, proyek.kontakId))
    .where(and(eq(kontak.divisi, 'SEWA'), saring.kontakId ? eq(proyek.kontakId, saring.kontakId) : undefined, saring.hanyaAktif ? eq(proyek.aktif, true) : undefined))
    .orderBy(asc(kontak.nama), asc(proyek.nama));

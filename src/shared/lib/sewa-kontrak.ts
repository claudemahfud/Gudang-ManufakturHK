import { and, asc, eq, inArray, ne, notInArray, sql } from 'drizzle-orm';
import { adendumSewa, alat, jenisAlat, kontrakSewa, kontrakUnit, logs, operatorAlat } from '@/shared/lib/db/schema';
import { JUMLAH_DI_PENYEWA, rupiah, tanggalSah, wajibRupiah, type Executor, type Tx } from '@/shared/lib/alat';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import { batalkanPesanan, buatPesanan, cekKredit, daftarPesanan, wajibPelanggan, wajibProyek, type BarisJual } from '@/shared/lib/material';
import { wajibBarang, type PelakuMaterial } from '@/shared/lib/material-beli';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { getPengaturan } from '@/shared/lib/pengaturan';
import { PASAL_BAWAAN, SATUAN_TARIF, perkiraan, puncakTerpakai, type Perlengkapan, type SatuanTarif } from '@/shared/lib/sewa-hitung';
import { BusinessError } from '@/shared/lib/stock';
import { formatTanggal } from '@/shared/lib/utils';

// ============================================================
// Kontrak sewa: penawaran, setujui, perpanjang, ganti unit, pindah lokasi, lapor selesai, batal.
// Fungsi tulis wajib di dalam db.transaction. Urutan kunci: kontrak, kontak, alat (urut id), faktur.
// Tanggal memakai 'YYYY-MM-DD' waktu Jakarta.
// ============================================================

export type PelakuSewa = PelakuMaterial;
type Kontrak = typeof kontrakSewa.$inferSelect;
type Unit = typeof kontrakUnit.$inferSelect;

export const hariIni = () => tanggalWib(new Date());
/** Nama dokumen yang dikenal pelanggan. */
export const nomorKontrak = (k: { noKontrak: string | null; noPenawaran: string }) => k.noKontrak ?? k.noPenawaran;

export async function kunciKontrak(tx: Tx, id: string): Promise<Kontrak> {
  const [k] = await tx.select().from(kontrakSewa).where(eq(kontrakSewa.id, id)).for('update').limit(1);
  if (!k) throw new BusinessError('Kontrak tidak ditemukan', 404);
  return k;
}
export async function kunciAlat(tx: Tx, id: string[]) {
  const rows = await tx.select({ a: alat, jenis: jenisAlat }).from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId))
    .where(inArray(alat.id, [...new Set(id)])).orderBy(asc(alat.id)).for('update', { of: alat });
  return new Map(rows.map((r) => [r.a.id, { ...r.a, jenis: r.jenis }]));
}
export const unitKontrak = (ex: Executor, kontrakId: string): Promise<Unit[]> =>
  ex.select().from(kontrakUnit).where(eq(kontrakUnit.kontrakId, kontrakId)).orderBy(asc(kontrakUnit.mulai), asc(kontrakUnit.id));
export const catat = (tx: Tx, pelaku: { nama: string }, aksi: string, detail: string) => tx.insert(logs).values({ user: pelaku.nama, aksi, detail: detail.slice(0, 2000) });

/** Larangan yang hanya boleh dilewati pimpinan dengan alasan; alasannya menetap di Log Audit. */
export async function mintaIzin(tx: Tx, masalah: string, izin: string | null, pelaku: PelakuSewa, dokumen: string) {
  if (!pelaku.pimpinan || !izin) throw new BusinessError(`${masalah}. ${pelaku.pimpinan ? 'Isi alasan izin untuk melanjutkan.' : 'Perlu izin Direktur atau Manager.'}`, 409);
  await catat(tx, pelaku, 'IZIN_SEWA', `${dokumen}: ${masalah}. Alasan: ${izin}`);
}

// ---------- Ketersediaan ----------

/** Pesanan lain atas sebuah alat pada rentang itu. Alat wajib sudah dikunci, jadi dua pemesanan bersamaan antre. */
async function pesananLain(tx: Tx, alatId: string, mulai: string, selesai: string, kecuali: string[]) {
  const hari = hariIni();
  const rows = await tx
    .select({
      id: kontrakUnit.id, mulai: kontrakUnit.mulai, selesai: kontrakUnit.selesai, status: kontrakUnit.status, pelanggan: kontrakSewa.pelanggan, noKontrak: kontrakSewa.noKontrak, noPenawaran: kontrakSewa.noPenawaran,
      jumlah: JUMLAH_DI_PENYEWA,
    })
    .from(kontrakUnit).innerJoin(kontrakSewa, eq(kontrakSewa.id, kontrakUnit.kontrakId))
    .where(and(eq(kontrakUnit.alatId, alatId), inArray(kontrakUnit.status, ['dipesan', 'keluar']), kecuali.length ? notInArray(kontrakUnit.id, kecuali) : undefined));
  // Yang terlambat kembali masih memakai alatnya hari ini
  return rows.map((r) => (r.status === 'keluar' && r.selesai < hari ? { ...r, selesai: hari } : r)).filter((r) => r.mulai <= selesai && r.selesai >= mulai);
}

type AlatTerkunci = NonNullable<ReturnType<Awaited<ReturnType<typeof kunciAlat>>['get']>>;
export async function wajibTersedia(tx: Tx, a: AlatTerkunci, jumlah: number, mulai: string, selesai: string, kecuali: string[] = []) {
  if (a.jumlah === 0 || ['dijual', 'rusak', 'hilang'].includes(a.status)) throw new BusinessError(`${a.kode} sudah tidak dimiliki (${a.status})`, 409);
  if (a.status === 'disiapkan' || (a.status === 'servis' && !a.siapPakaiPada)) throw new BusinessError(`${a.kode} belum siap disewakan. Tandai siap pakai di kartu alat.`, 409);
  const lain = await pesananLain(tx, a.id, mulai, selesai, kecuali);
  const sisa = a.jumlah - puncakTerpakai(lain, mulai, selesai);
  if (sisa >= jumlah) return;
  const siapa = lain.map((r) => `${r.pelanggan} (${nomorKontrak(r)}, ${formatTanggal(r.mulai)} sampai ${formatTanggal(r.selesai)})`).join('; ');
  throw new BusinessError(a.jenis.pola === 'unit' ? `${a.kode} sudah dipesan ${siapa}` : `${a.kode} hanya tersisa ${Math.max(0, sisa)} pada tanggal itu. Dipakai ${siapa}`, 409);
}

export async function wajibOperator(tx: Tx, operatorId: string, mulai: string, selesai: string, kecuali: string[] = []) {
  const [o] = await tx.select().from(operatorAlat).where(eq(operatorAlat.id, operatorId)).for('update').limit(1);
  if (!o || !o.aktif) throw new BusinessError('Operator tidak ditemukan', 404);
  const [tugas] = await tx.select({ kode: alat.kode, mulai: kontrakUnit.mulai, selesai: kontrakUnit.selesai }).from(kontrakUnit).innerJoin(alat, eq(alat.id, kontrakUnit.alatId))
    .where(and(eq(kontrakUnit.operatorId, operatorId), inArray(kontrakUnit.status, ['dipesan', 'keluar']), kecuali.length ? notInArray(kontrakUnit.id, kecuali) : undefined,
      sql`${kontrakUnit.mulai} <= ${selesai}::date AND ${kontrakUnit.selesai} >= ${mulai}::date`)).limit(1);
  if (tugas) throw new BusinessError(`${o.nama} sudah bertugas di ${tugas.kode} (${formatTanggal(tugas.mulai)} sampai ${formatTanggal(tugas.selesai)})`, 409);
  return o;
}

// ---------- Penawaran ----------

export interface UnitInput {
  alatId: string; jumlah: number; tarif: number; satuan: string; minimum: number; mobilisasi: number; demobilisasi: number; denganOperator: boolean; operatorId: string | null; perlengkapan: Perlengkapan[];
}
export interface PenawaranInput {
  kontakId: string; proyekId: string | null; alamat: string; mulai: string; selesai: string; berlakuSampai: string | null; deposit: number; tempoHari: number; bbm: string; hujanDitagih: boolean; hentiTagih: string;
  dendaPerHari: number; catatan: string; unit: UnitInput[]; material: BarisJual[];
}

export function wajibRentang(mulai: string, selesai: string) {
  if (!tanggalSah(mulai) || !tanggalSah(selesai)) throw new BusinessError('Tanggal mulai dan selesai wajib diisi');
  if (selesai < mulai) throw new BusinessError('Tanggal selesai tidak boleh sebelum tanggal mulai');
  if (mulai < '2000-01-01' || Date.parse(selesai) - Date.parse(mulai) > 1830 * 86_400_000) throw new BusinessError('Lama sewa paling banyak 5 tahun');
}
export const bersihPerlengkapan = (p: Perlengkapan[]): Perlengkapan[] => p.map((x) => {
  const nama = x.nama.trim().slice(0, 100);
  if (!nama || !Number.isInteger(x.jumlah) || x.jumlah < 1 || x.jumlah > 100_000) throw new BusinessError('Perlengkapan: isi nama dan jumlahnya');
  return { nama, jumlah: x.jumlah, sku: x.sku || null };
});

/** Buat atau ubah penawaran. Penawaran belum mengunci unit; yang mengunci adalah persetujuan. */
export async function simpanPenawaran(tx: Tx, id: string | null, p: PenawaranInput, pelaku: PelakuSewa): Promise<{ id: string; noPenawaran: string }> {
  const lama = id ? await kunciKontrak(tx, id) : null;
  if (lama && lama.status !== 'penawaran') throw new BusinessError('Penawaran ini sudah diputuskan, tidak bisa diubah', 409);
  const k = await wajibPelanggan(tx, p.kontakId);
  const pr = p.proyekId ? await wajibProyek(tx, p.proyekId, p.kontakId) : null;
  wajibRentang(p.mulai, p.selesai);
  if (p.berlakuSampai !== null && !tanggalSah(p.berlakuSampai)) throw new BusinessError('Tanggal berlaku penawaran tidak valid');
  if (!Number.isInteger(p.tempoHari) || p.tempoHari < 0 || p.tempoHari > 365) throw new BusinessError('Tempo bayar harus 0 sampai 365 hari');
  if (!['penyewa', 'pemilik'].includes(p.bbm)) throw new BusinessError('Pilih penanggung BBM');
  if (!['tiba', 'lapor'].includes(p.hentiTagih)) throw new BusinessError('Pilih kapan tagihan berhenti');
  if (!p.unit.length || p.unit.length > 50) throw new BusinessError('Isi 1 sampai 50 alat');
  if (new Set(p.unit.map((u) => u.alatId)).size !== p.unit.length) throw new BusinessError('Alat yang sama diisi dua kali. Gabungkan jumlahnya.');

  const daftar = await tx.select({ id: alat.id, kode: alat.kode, pola: jenisAlat.pola, jumlah: alat.jumlah }).from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId)).where(inArray(alat.id, p.unit.map((u) => u.alatId)));
  const unit = p.unit.map((u) => {
    const a = daftar.find((x) => x.id === u.alatId);
    if (!a) throw new BusinessError('Alat tidak ditemukan', 404);
    if (!Number.isInteger(u.jumlah) || u.jumlah < 1 || u.jumlah > a.jumlah) throw new BusinessError(`${a.kode}: jumlah harus 1 sampai ${a.jumlah}`);
    if (!Object.hasOwn(SATUAN_TARIF, u.satuan)) throw new BusinessError('Pilih satuan tarif');
    if (u.satuan === 'jam' && a.pola !== 'unit') throw new BusinessError(`${a.kode}: tarif per jam hanya untuk alat yang dicatat per unit`);
    if (!(u.minimum >= 0) || u.minimum > 10_000) throw new BusinessError('Pemakaian minimum tidak valid');
    return {
      alatId: a.id, tunggal: a.pola === 'unit', jumlah: u.jumlah, tarif: wajibRupiah(u.tarif, `Tarif ${a.kode}`, 1), satuan: u.satuan as SatuanTarif, minimum: u.satuan === 'paket' ? 0 : u.minimum,
      mobilisasi: wajibRupiah(u.mobilisasi, 'Mobilisasi'), demobilisasi: wajibRupiah(u.demobilisasi, 'Demobilisasi'), denganOperator: u.denganOperator, operatorId: u.denganOperator ? u.operatorId : null,
      perlengkapan: bersihPerlengkapan(u.perlengkapan), mulai: p.mulai, selesai: p.selesai,
    };
  });
  const material = [];
  for (const m of p.material) {
    const b = await wajibBarang(tx, m.sku);
    if (!(m.qty > 0)) throw new BusinessError(`Jumlah ${b.namaBarang} wajib diisi`);
    material.push({ sku: b.sku, namaBarang: b.namaBarang, qty: m.qty, satuan: m.satuan, isi: m.isi ?? null, harga: m.harga });
  }
  const isi = {
    kontakId: k.id, pelanggan: k.nama, proyekId: p.proyekId, alamat: (p.alamat || pr?.alamat || k.alamat || '').slice(0, 500), mulai: p.mulai, selesai: p.selesai, berlakuSampai: p.berlakuSampai,
    deposit: wajibRupiah(p.deposit, 'Uang titipan'), tempoHari: p.tempoHari, bbm: p.bbm, hujanDitagih: p.hujanDitagih, hentiTagih: p.hentiTagih, dendaPerHari: wajibRupiah(p.dendaPerHari, 'Denda per hari'),
    catatan: p.catatan.slice(0, 1000), material,
  };
  let h: { id: string; noPenawaran: string };
  if (lama) {
    await tx.update(kontrakSewa).set(isi).where(eq(kontrakSewa.id, lama.id));
    await tx.delete(kontrakUnit).where(eq(kontrakUnit.kontrakId, lama.id));
    h = lama;
  } else {
    [h] = await tx.insert(kontrakSewa).values({ ...isi, noPenawaran: await nomorUrut(tx, 'PNW'), createdBy: pelaku.nama.slice(0, 100) }).returning({ id: kontrakSewa.id, noPenawaran: kontrakSewa.noPenawaran });
  }
  await tx.insert(kontrakUnit).values(unit.map((u) => ({ ...u, kontrakId: h.id })));
  await catat(tx, pelaku, lama ? 'UBAH_PENAWARAN_SEWA' : 'PENAWARAN_SEWA', `${h.noPenawaran} ${k.nama}: ${unit.map((u) => `${daftar.find((a) => a.id === u.alatId)!.kode} ${rupiah(u.tarif)} ${SATUAN_TARIF[u.satuan]}`).join(', ')}`);
  return { id: h.id, noPenawaran: h.noPenawaran };
}

/** Pelanggan setuju: unit dikunci pada tanggalnya, nomor kontrak lahir, dan baris material menjadi pesanan. */
export async function setujuiKontrak(tx: Tx, id: string, p: { izin: string | null; cabang: string }, pelaku: PelakuSewa): Promise<{ noKontrak: string }> {
  const k = await kunciKontrak(tx, id);
  if (k.status !== 'penawaran') throw new BusinessError('Penawaran ini sudah diputuskan', 409);
  if (k.berlakuSampai && k.berlakuSampai < hariIni()) throw new BusinessError(`Penawaran hanya berlaku sampai ${formatTanggal(k.berlakuSampai)}. Ubah tanggal berlakunya dulu.`, 409);
  const unit = await unitKontrak(tx, id);
  const nilai = unit.reduce((s, u) => s + perkiraan(u, u.mulai, u.selesai), 0);
  await cekKredit(tx, k.kontakId, nilai, p.izin, pelaku, k.noPenawaran);
  const semua = await kunciAlat(tx, unit.map((u) => u.alatId));
  for (const u of unit) {
    const a = semua.get(u.alatId)!;
    await wajibTersedia(tx, a, u.jumlah, u.mulai, u.selesai);
    if (u.operatorId) await wajibOperator(tx, u.operatorId, u.mulai, u.selesai);
    // Tarif daftar ada di Templat; yang di bawahnya hanya disetujui pimpinan
    // Satuan yang berbeda tidak bisa dibandingkan, jadi juga diputuskan pimpinan
    if (a.jenis.tarif !== null && (a.jenis.tarifSatuan !== u.satuan || u.tarif < a.jenis.tarif)) {
      const daftar = `${rupiah(a.jenis.tarif)} ${SATUAN_TARIF[a.jenis.tarifSatuan as SatuanTarif]}`;
      if (!pelaku.pimpinan) throw new BusinessError(`Tarif ${a.kode} ${a.jenis.tarifSatuan === u.satuan ? 'di bawah' : 'tidak sesuai'} daftar (${daftar}). Persetujuannya oleh Direktur atau Manager.`, 409);
      await catat(tx, pelaku, 'TARIF_DI_BAWAH_DAFTAR', `${k.noPenawaran}: ${a.kode} ${rupiah(u.tarif)} ${SATUAN_TARIF[u.satuan]}, daftar ${daftar}`);
    }
    await tx.update(kontrakUnit).set({ status: 'dipesan' }).where(eq(kontrakUnit.id, u.id));
  }
  const noKontrak = await nomorUrut(tx, 'KSW');
  const pesanan = k.material.length
    ? await buatPesanan(tx, { tanggal: new Date(), kontakId: k.kontakId, proyekId: k.proyekId, alamat: k.alamat, salesman: pelaku.nama.slice(0, 100), cabang: p.cabang, catatan: `Kontrak ${noKontrak}`, baris: k.material }, pelaku)
    : null;
  const pasal = (await getPengaturan(tx)).sewaPasal ?? PASAL_BAWAAN;
  await tx.update(kontrakSewa).set({ status: 'dipesan', noKontrak, pasal, pesananId: pesanan?.id ?? null, disetujuiPada: new Date() }).where(eq(kontrakSewa.id, id));
  await catat(tx, pelaku, 'SETUJUI_SEWA', `${noKontrak} dari ${k.noPenawaran}, ${k.pelanggan}, perkiraan ${rupiah(nilai)}${pesanan ? `, pesanan material ${pesanan.noPesanan}` : ''}`);
  return { noKontrak };
}

/** Penawaran ditolak, atau kontrak batal sebelum ada alat yang keluar. Uang titipan dikembalikan sebagai langkah tersendiri. */
export async function batalkanKontrak(tx: Tx, id: string, alasan: string, pelaku: PelakuSewa) {
  const k = await kunciKontrak(tx, id);
  if (!alasan) throw new BusinessError('Alasan wajib diisi');
  if (k.status !== 'penawaran' && k.status !== 'dipesan') throw new BusinessError('Kontrak yang alatnya sudah keluar tidak bisa dibatalkan. Catat pengembaliannya.', 409);
  await tx.update(kontrakUnit).set({ status: 'batal' }).where(eq(kontrakUnit.kontrakId, id));
  if (k.pesananId) {
    const [ps] = await daftarPesanan(tx, { cabang: null, id: k.pesananId });
    if (ps && ps.status !== 'batal' && ps.status !== 'selesai') await batalkanPesanan(tx, k.pesananId, pelaku);
  }
  await tx.update(kontrakSewa).set({ status: k.status === 'penawaran' ? 'ditolak' : 'batal', alasan: alasan.slice(0, 250) }).where(eq(kontrakSewa.id, id));
  await catat(tx, pelaku, k.status === 'penawaran' ? 'TOLAK_PENAWARAN_SEWA' : 'BATAL_SEWA', `${nomorKontrak(k)} ${k.pelanggan}: ${alasan}`);
}

// ---------- Adendum ----------

export async function tulisAdendum(tx: Tx, k: Kontrak, jenis: 'perpanjang' | 'ganti' | 'pindah' | 'batal', uraian: string, pelaku: PelakuSewa) {
  const [{ n }] = await tx.select({ n: sql<number>`COALESCE(MAX(${adendumSewa.urut}), 0)::int` }).from(adendumSewa).where(eq(adendumSewa.kontrakId, k.id));
  await tx.insert(adendumSewa).values({ kontrakId: k.id, urut: n + 1, jenis, uraian, oleh: pelaku.nama.slice(0, 100) });
  await catat(tx, pelaku, 'ADENDUM_SEWA', `${k.noKontrak} adendum ${n + 1}: ${uraian}`);
}
export const wajibBerjalan = (k: Kontrak) => {
  if (k.status !== 'dipesan' && k.status !== 'berjalan') throw new BusinessError('Kontrak ini tidak sedang berjalan', 409);
};

export async function perpanjang(tx: Tx, id: string, selesai: string, pelaku: PelakuSewa) {
  const k = await kunciKontrak(tx, id);
  wajibBerjalan(k);
  wajibRentang(k.mulai, selesai);
  if (selesai <= k.selesai) throw new BusinessError(`Tanggal baru harus sesudah ${formatTanggal(k.selesai)}`);
  // Alat yang sudah diganti hanya menunggu dijemput
  const unit = (await unitKontrak(tx, id)).filter((u) => (u.status === 'dipesan' || u.status === 'keluar') && !u.hentiPada);
  if (!unit.length) throw new BusinessError('Semua alat sudah kembali. Buat penawaran baru.', 409);
  const [denda] = (await tx.execute(sql`SELECT t.no_faktur FROM tagihan_sewa t JOIN tagihan_sewa_baris b ON b.tagihan_id = t.id WHERE t.kontrak_id = ${id} AND t.status = 'terbit' AND b.jenis = 'denda' AND NOT b.manual ORDER BY t.terbit_pada LIMIT 1`)) as unknown as { no_faktur: string }[];
  if (denda) throw new BusinessError(`Denda terlambat sudah ditagih di ${denda.no_faktur}. Batalkan tagihan itu dulu, lalu perpanjang.`, 409);
  const semua = await kunciAlat(tx, unit.map((u) => u.alatId));
  for (const u of unit) {
    await wajibTersedia(tx, semua.get(u.alatId)!, u.jumlah, u.mulai, selesai, [u.id]);
    if (u.operatorId) await wajibOperator(tx, u.operatorId, u.mulai, selesai, [u.id]);
    await tx.update(kontrakUnit).set({ selesai }).where(eq(kontrakUnit.id, u.id));
  }
  await tx.update(kontrakSewa).set({ selesai, laporSelesai: null }).where(eq(kontrakSewa.id, id));
  await tulisAdendum(tx, k, 'perpanjang', `Masa sewa diperpanjang dari ${formatTanggal(k.selesai)} menjadi ${formatTanggal(selesai)}`, pelaku);
}

/** Alat rusak diganti: kontrak dan tarif tetap, alat lama berhenti dihitung pada tanggal ini dan menunggu dijemput. */
export async function gantiUnit(tx: Tx, p: { kontrakUnitId: string; alatId: string; tanggal: string; alasan: string }, pelaku: PelakuSewa) {
  const [cari] = await tx.select({ kontrakId: kontrakUnit.kontrakId }).from(kontrakUnit).where(eq(kontrakUnit.id, p.kontrakUnitId)).limit(1);
  if (!cari) throw new BusinessError('Alat tidak ditemukan di kontrak ini', 404);
  const k = await kunciKontrak(tx, cari.kontrakId);
  wajibBerjalan(k);
  if (!p.alasan) throw new BusinessError('Alasan wajib diisi');
  const u = (await unitKontrak(tx, k.id)).find((x) => x.id === p.kontrakUnitId)!;
  if (!u.tunggal) throw new BusinessError('Alat yang dihitung jumlahnya tidak perlu diganti. Catat pengembalian sebagian.');
  if (!['dipesan', 'keluar'].includes(u.status) || u.hentiPada) throw new BusinessError('Alat ini sudah kembali atau sudah diganti', 409);
  if (u.alatId === p.alatId) throw new BusinessError('Pilih alat lain sebagai pengganti');
  const keluar = u.status === 'keluar';
  const tanggal = keluar ? p.tanggal : u.mulai;
  if (keluar) {
    if (!tanggalSah(tanggal) || tanggal > hariIni() || tanggal < u.keluarPada!) throw new BusinessError(`Tanggal ganti harus antara ${formatTanggal(u.keluarPada!)} dan hari ini`);
    await wajibBelumDitagih(tx, k.id, tanggal);
  }
  const selesai = u.selesai < tanggal ? tanggal : u.selesai;
  const semua = await kunciAlat(tx, [u.alatId, p.alatId]);
  const baru = semua.get(p.alatId);
  if (!baru || baru.jenis.pola !== 'unit') throw new BusinessError('Alat pengganti tidak ditemukan', 404);
  await wajibTersedia(tx, baru, 1, tanggal, selesai);
  // Operator ikut ke alat pengganti
  await tx.update(kontrakUnit).set(keluar ? { hentiPada: tanggal, operatorId: null } : { status: 'batal', operatorId: null }).where(eq(kontrakUnit.id, u.id));
  await tx.insert(kontrakUnit).values({
    kontrakId: k.id, alatId: baru.id, tunggal: true, jumlah: 1, tarif: u.tarif, satuan: u.satuan, minimum: u.minimum, mobilisasi: keluar ? 0 : u.mobilisasi, demobilisasi: keluar ? 0 : u.demobilisasi,
    denganOperator: u.denganOperator, operatorId: u.operatorId, perlengkapan: u.perlengkapan, mulai: tanggal, selesai, status: 'dipesan', penggantiDari: keluar ? u.id : u.penggantiDari,
  });
  await tulisAdendum(tx, k, 'ganti', `${semua.get(u.alatId)!.kode} diganti ${baru.kode} mulai ${formatTanggal(tanggal)}. ${p.alasan}`, pelaku);
}

/** Tetapkan atau ganti operator. Perjanjian dan tarifnya tidak berubah, jadi bukan adendum. */
export async function tugaskanOperator(tx: Tx, p: { kontrakUnitId: string; operatorId: string | null; izin: string | null }, pelaku: PelakuSewa) {
  const [cari] = await tx.select({ kontrakId: kontrakUnit.kontrakId }).from(kontrakUnit).where(eq(kontrakUnit.id, p.kontrakUnitId)).limit(1);
  if (!cari) throw new BusinessError('Alat tidak ditemukan di kontrak ini', 404);
  const k = await kunciKontrak(tx, cari.kontrakId);
  wajibBerjalan(k);
  const u = (await unitKontrak(tx, k.id)).find((x) => x.id === p.kontrakUnitId)!;
  if (!u.denganOperator) throw new BusinessError('Alat ini disewa tanpa operator', 409);
  if (!['dipesan', 'keluar'].includes(u.status) || u.hentiPada) throw new BusinessError('Alat ini sudah kembali atau sudah diganti', 409);
  const a = (await kunciAlat(tx, [u.alatId])).get(u.alatId)!;
  const o = p.operatorId ? await wajibOperator(tx, p.operatorId, u.mulai, u.selesai, [u.id]) : null;
  // Alat yang belum keluar diperiksa lisensinya saat serah terima
  if (o && u.status === 'keluar' && a.jenis.wajibLisensi && (!o.lisensiSampai || o.lisensiSampai < hariIni())) await mintaIzin(tx, `Lisensi ${o.nama} belum dicatat atau sudah habis`, p.izin, pelaku, `Operator ${a.kode} ${nomorKontrak(k)}`);
  await tx.update(kontrakUnit).set({ operatorId: o?.id ?? null }).where(eq(kontrakUnit.id, u.id));
  await catat(tx, pelaku, 'TUGASKAN_OPERATOR', `${nomorKontrak(k)} ${a.kode}: ${o?.nama ?? 'operator dilepas'}`);
}

/** Pindah lokasi kerja perlu persetujuan pemilik alat. */
export async function pindahLokasi(tx: Tx, id: string, p: { proyekId: string | null; alamat: string }, pelaku: PelakuSewa) {
  if (!pelaku.pimpinan) throw new BusinessError('Pindah lokasi hanya disetujui Direktur atau Manager', 403);
  const k = await kunciKontrak(tx, id);
  wajibBerjalan(k);
  const pr = p.proyekId ? await wajibProyek(tx, p.proyekId, k.kontakId) : null;
  const alamat = (p.alamat || pr?.alamat || '').slice(0, 500);
  if (!alamat && !pr) throw new BusinessError('Isi proyek atau alamat yang baru');
  await tx.update(kontrakSewa).set({ proyekId: p.proyekId, alamat }).where(eq(kontrakSewa.id, id));
  await tulisAdendum(tx, k, 'pindah', `Lokasi kerja pindah ke ${[pr?.nama, alamat].filter(Boolean).join(', ')}`, pelaku);
}

/** Tanggal penyewa memberi tahu selesai, terpisah dari tanggal alat tiba. null = dicabut. */
export async function laporSelesai(tx: Tx, id: string, tanggal: string | null, pelaku: PelakuSewa) {
  const k = await kunciKontrak(tx, id);
  if (k.status !== 'berjalan') throw new BusinessError('Alat belum keluar', 409);
  if (tanggal !== null) {
    if (!tanggalSah(tanggal) || tanggal > hariIni() || tanggal < k.mulai) throw new BusinessError('Tanggal lapor tidak valid');
    await wajibBelumDitagih(tx, id, tanggal);
  }
  await tx.update(kontrakSewa).set({ laporSelesai: tanggal }).where(eq(kontrakSewa.id, id));
  await catat(tx, pelaku, 'LAPOR_SELESAI_SEWA', `${k.noKontrak}: ${tanggal ? `penyewa lapor selesai ${formatTanggal(tanggal)}` : 'laporan selesai dicabut'}`);
}

/** Tanggal terakhir yang sudah ditagih; perubahan sebelum tanggal itu akan membuat tagihan terbit menjadi salah. */
export async function sudahDitagihSampai(ex: Executor, kontrakId: string): Promise<string | null> {
  const [r] = (await ex.execute(sql`SELECT MAX(sampai)::text AS t FROM tagihan_sewa WHERE kontrak_id = ${kontrakId} AND status = 'terbit'`)) as unknown as { t: string | null }[];
  return r.t;
}
export async function wajibBelumDitagih(tx: Tx, kontrakId: string, tanggal: string) {
  const t = await sudahDitagihSampai(tx, kontrakId);
  if (t && tanggal < t) throw new BusinessError(`Tagihan sampai ${formatTanggal(t)} sudah terbit. Batalkan tagihannya dulu bila tanggalnya harus ${formatTanggal(tanggal)}.`, 409);
}

// ---------- Operator ----------

export async function simpanOperator(tx: Tx, id: string | null, p: { nama: string; telepon: string; lisensi: string; lisensiSampai: string | null; aktif: boolean }, pelaku: PelakuSewa) {
  if (!p.nama) throw new BusinessError('Nama operator wajib diisi');
  if (p.lisensiSampai !== null && !tanggalSah(p.lisensiSampai)) throw new BusinessError('Tanggal lisensi tidak valid');
  const [kembar] = await tx.select({ id: operatorAlat.id }).from(operatorAlat).where(and(sql`lower(${operatorAlat.nama}) = lower(${p.nama})`, id ? ne(operatorAlat.id, id) : undefined)).limit(1);
  if (kembar) throw new BusinessError(`Operator ${p.nama} sudah ada`, 409);
  const [o] = id ? await tx.update(operatorAlat).set(p).where(eq(operatorAlat.id, id)).returning() : await tx.insert(operatorAlat).values(p).returning();
  if (!o) throw new BusinessError('Operator tidak ditemukan', 404);
  await catat(tx, pelaku, 'SIMPAN_OPERATOR', `${o.nama}${o.lisensiSampai ? `, lisensi sampai ${o.lisensiSampai}` : ''}${o.aktif ? '' : ', tidak aktif'}`);
  return o;
}

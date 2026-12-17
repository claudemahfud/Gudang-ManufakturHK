import { eq, sql } from 'drizzle-orm';
import { fakturPenjualan, piutangMutasi } from '@/shared/lib/db/schema';
import { catat } from '@/shared/lib/sewa-kontrak';
import type { Tx } from '@/shared/lib/alat';
import type { Executor } from '@/shared/lib/alat';
import { BIAYA_KOSONG, hariTumpang, labaAlat, modalKembali, persen, utilisasiNilai, type BiayaAlat } from '@/shared/lib/laporan-alat-hitung';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import { AKUN } from '@/shared/lib/jurnal';
import { BusinessError } from '@/shared/lib/stock';

// ============================================================
// Laporan Alat: utilisasi, laba, dan modal kembali per unit. Hanya untuk pimpinan dan Finance.
// Biaya diambil dari jurnal (jadi pembatalan ikut terhitung), dikaitkan ke unit lewat referensinya:
// kode alat (penyusutan, BBM, surat, klaim), nomor perintah kerja (servis), pinjaman dan pembelian (bunga, dibagi sebanding harga beli).
// ============================================================

type BarisBiaya = { alat_id: string; kategori: keyof BiayaAlat; periode: number; semua: number };

/** Biaya per unit per kategori, untuk periode dan sejak dibeli. */
async function biayaAlat(ex: Executor, dari: string, sampai: string, alatId: string | null) {
  const rows = (await ex.execute(sql`
    WITH ref AS (
      SELECT a.id AS alat_id, a.kode AS ref, 'alat' AS jenis, 1::float8 AS bagian FROM alat a
      UNION ALL SELECT w.alat_id, w.nomor, 'wo', 1 FROM perintah_kerja w
      UNION ALL SELECT k.alat_id, k.nomor, 'klaim', 1 FROM klaim_alat k
      UNION ALL SELECT a.id, p.id::text, 'pinjaman', a.perolehan::float8 / NULLIF(SUM(a.perolehan) OVER (PARTITION BY p.id), 0)
        FROM pinjaman_alat p JOIN pembelian_alat_baris b ON b.pembelian_id = p.pembelian_id JOIN alat a ON a.baris_id = b.id
      UNION ALL SELECT a.id, pb.nomor, 'beli', a.perolehan::float8 / NULLIF(SUM(a.perolehan) OVER (PARTITION BY pb.id), 0)
        FROM pembelian_alat pb JOIN pembelian_alat_baris b ON b.pembelian_id = pb.id JOIN alat a ON a.baris_id = b.id
    ), j AS (
      SELECT j.id, (j.tanggal + interval '7 hours')::date AS hari, j.referensi, COALESCE(o.sumber, j.sumber) AS asal
      FROM jurnal j LEFT JOIN jurnal o ON o.id = j.pembalik_dari WHERE j.entitas = 'SEWA'
    )
    SELECT r.alat_id,
      CASE j.asal WHEN 'SERVIS_ALAT' THEN 'servis' WHEN 'KLAIM_ALAT' THEN 'servis' WHEN 'BBM_ALAT' THEN 'bbm' WHEN 'SURAT_ALAT' THEN 'surat'
        WHEN 'SUSUT_ALAT' THEN 'susut' ELSE 'bunga' END AS kategori,
      COALESCE(SUM(CASE WHEN j.hari BETWEEN ${dari}::date AND ${sampai}::date THEN (b.debit - b.kredit) * r.bagian END), 0)::float8 AS periode,
      COALESCE(SUM((b.debit - b.kredit) * r.bagian), 0)::float8 AS semua
    FROM j JOIN ref r ON r.ref = j.referensi AND (
      (r.jenis = 'alat' AND j.asal IN ('BBM_ALAT', 'SURAT_ALAT', 'SUSUT_ALAT'))
      OR (r.jenis = 'klaim' AND j.asal = 'KLAIM_ALAT')
      OR (r.jenis = 'wo' AND j.asal = 'SERVIS_ALAT')
      OR (r.jenis = 'pinjaman' AND j.asal = 'ANGSURAN_ALAT')
      OR (r.jenis = 'beli' AND j.asal = 'BIAYA_PINJAMAN'))
    JOIN jurnal_baris b ON b.jurnal_id = j.id AND (b.akun_kode LIKE '5-%' OR b.akun_kode LIKE '6-%'
      OR (r.jenis = 'klaim' AND b.akun_kode = ${AKUN.PENDAPATAN_LAIN}))
    WHERE ${alatId}::uuid IS NULL OR r.alat_id = ${alatId}::uuid
    GROUP BY 1, 2`)) as unknown as BarisBiaya[];
  const per = new Map<string, { periode: BiayaAlat; semua: BiayaAlat }>();
  for (const r of rows) {
    const x = per.get(r.alat_id) ?? { periode: { ...BIAYA_KOSONG }, semua: { ...BIAYA_KOSONG } };
    x.periode[r.kategori] += Number(r.periode);
    x.semua[r.kategori] += Number(r.semua);
    per.set(r.alat_id, x);
  }
  return per;
}

/** Pendapatan sewa (sewa dan kekurangan jam minimum) dari tagihan yang sudah terbit, menurut tanggal fakturnya. */
async function pendapatan(ex: Executor, dari: string, sampai: string, alatId: string | null) {
  const rows = (await ex.execute(sql`
    SELECT u.alat_id,
      COALESCE(SUM(CASE WHEN (f.tanggal + interval '7 hours')::date BETWEEN ${dari}::date AND ${sampai}::date THEN b.total END), 0)::float8 AS periode,
      COALESCE(SUM(b.total), 0)::float8 AS semua
    FROM tagihan_sewa_baris b JOIN tagihan_sewa t ON t.id = b.tagihan_id AND t.status = 'terbit'
    JOIN faktur_penjualan f ON f.no_faktur = t.no_faktur JOIN kontrak_unit u ON u.id = b.kontrak_unit_id
    WHERE b.jenis IN ('sewa', 'minimum') AND (${alatId}::uuid IS NULL OR u.alat_id = ${alatId}::uuid)
    GROUP BY 1`)) as unknown as { alat_id: string; periode: number; semua: number }[];
  return new Map(rows.map((r) => [r.alat_id, { periode: Number(r.periode), semua: Number(r.semua) }]));
}

/** Uang yang sudah dihasilkan satu unit sejak dibeli; dipakai kartu unit. */
export async function modalKembaliAlat(ex: Executor, alatId: string): Promise<number> {
  const kini = tanggalWib(new Date());
  const b = (await biayaAlat(ex, kini, kini, alatId)).get(alatId)?.semua ?? BIAYA_KOSONG;
  return modalKembali((await pendapatan(ex, kini, kini, alatId)).get(alatId)?.semua ?? 0, b);
}

export async function laporanAlat(ex: Executor, tahun: number, kini = new Date()) {
  const hariIni = tanggalWib(kini);
  if (!Number.isInteger(tahun) || tahun < 2000 || `${tahun}` > hariIni.slice(0, 4)) throw new BusinessError('Tahun tidak valid');
  const dari = `${tahun}-01-01`;
  const sampai = `${tahun}-12-31` < hariIni ? `${tahun}-12-31` : hariIni;

  const unit = (await ex.execute(sql`
    SELECT a.id, a.kode, j.nama AS jenis, a.merek, a.tipe, a.status, a.jumlah, a.perolehan::float8 AS perolehan,
      ((a.siap_pakai_pada + interval '7 hours')::date)::text AS siap
    FROM alat a JOIN jenis_alat j ON j.id = a.jenis_id WHERE a.siap_pakai_pada IS NOT NULL ORDER BY a.kode`)) as unknown as
    { id: string; kode: string; jenis: string; merek: string; tipe: string; status: string; jumlah: number; perolehan: number; siap: string }[];

  // Masa disewa: keluar sampai kembali (atau hari ini bila masih di penyewa), dikali jumlah unitnya
  const sewa = (await ex.execute(sql`
    SELECT u.alat_id, u.jumlah, u.keluar_pada::text AS mulai,
      COALESCE((SELECT MAX(st.tanggal) FROM serah_unit su JOIN serah_terima st ON st.id = su.serah_id WHERE su.kontrak_unit_id = u.id AND st.arah = 'masuk'),
        u.henti_pada, CASE WHEN u.status = 'keluar' THEN ${hariIni}::date END)::text AS akhir
    FROM kontrak_unit u WHERE u.keluar_pada IS NOT NULL AND u.status IN ('keluar', 'kembali')`)) as unknown as { alat_id: string; jumlah: number; mulai: string; akhir: string | null }[];

  const biaya = await biayaAlat(ex, dari, sampai, null);
  const uang = await pendapatan(ex, dari, sampai, null);
  const lepas = ['dijual', 'rusak', 'hilang'];

  const baris = unit.map((u) => {
    // shortcut: alat yang sudah dilepas tidak dihitung tersedia sama sekali di periode ini; pakai tanggal lepasnya bila utilisasi tahun lepas perlu tepat
    const tersedia = lepas.includes(u.status) ? 0 : hariTumpang(u.siap, sampai, dari, sampai) * u.jumlah;
    const tersewa = sewa.filter((s) => s.alat_id === u.id && s.akhir).reduce((n, s) => n + hariTumpang(s.mulai, s.akhir!, dari, sampai) * s.jumlah, 0);
    const b = biaya.get(u.id) ?? { periode: BIAYA_KOSONG, semua: BIAYA_KOSONG };
    const p = uang.get(u.id) ?? { periode: 0, semua: 0 };
    const hariPeriode = hariTumpang(u.siap, sampai, dari, sampai);
    const kembali = modalKembali(p.semua, b.semua);
    return {
      id: u.id, kode: u.kode, nama: [u.jenis, u.merek, u.tipe].filter(Boolean).join(' '), status: u.status, perolehan: u.perolehan,
      hariTersedia: tersedia, hariTersewa: tersewa, utilWaktu: persen(Math.min(tersewa, tersedia), tersedia),
      pendapatan: p.periode, utilNilai: utilisasiNilai(p.periode, hariPeriode, u.perolehan),
      biaya: b.periode, laba: labaAlat(p.periode, b.periode),
      modalKembali: kembali, modalKembaliPersen: persen(kembali, u.perolehan),
    };
  });
  const jumlah = (f: (x: (typeof baris)[number]) => number) => baris.reduce((s, x) => s + f(x), 0);
  const total = {
    perolehan: jumlah((x) => x.perolehan), pendapatan: jumlah((x) => x.pendapatan), laba: jumlah((x) => x.laba),
    utilWaktu: persen(jumlah((x) => Math.min(x.hariTersewa, x.hariTersedia)), jumlah((x) => x.hariTersedia)),
  };
  return { tahun, dari, sampai, baris, total };
}

// ---------- Uang titipan dan bukti potong ----------

/** Kontrak yang sudah selesai atau batal tetapi titipannya belum dikembalikan, dan potongan PPh 23 yang bukti potongnya belum ada. */
export async function titipanDanBukti(ex: Executor) {
  const titipan = (await ex.execute(sql`
    SELECT k.id, COALESCE(k.no_kontrak, k.no_penawaran) AS nomor, k.pelanggan, k.status,
      COALESCE(SUM(CASE WHEN t.jenis = 'deposit' THEN CASE WHEN t.arah = 'masuk' THEN t.jumlah ELSE -t.jumlah END END), 0)::float8 AS deposit,
      COALESCE(SUM(CASE WHEN t.jenis = 'dimuka' THEN CASE WHEN t.arah = 'masuk' THEN t.jumlah ELSE -t.jumlah END END), 0)::float8 AS dimuka
    FROM kontrak_sewa k JOIN titipan_sewa t ON t.kontrak_id = k.id AND t.batal_pada IS NULL
    WHERE k.status IN ('selesai', 'batal', 'ditolak') GROUP BY k.id
    HAVING SUM(CASE WHEN t.arah = 'masuk' THEN t.jumlah ELSE -t.jumlah END) > 0 ORDER BY 2`)) as unknown as
    { id: string; nomor: string; pelanggan: string; status: string; deposit: number; dimuka: number }[];
  const bukti = (await ex.execute(sql`
    SELECT m.id, m.no_faktur AS "noFaktur", f.pelanggan, ((m.tanggal + interval '7 hours')::date)::text AS tanggal, m.pph23::float8 AS pph23
    FROM piutang_mutasi m JOIN faktur_penjualan f ON f.no_faktur = m.no_faktur
    WHERE f.divisi = 'SEWA' AND m.jenis = 'bayar' AND m.pph23 > 0 AND COALESCE(m.bukti_potong, '') = ''
      AND NOT EXISTS (SELECT 1 FROM piutang_mutasi x WHERE x.pembalik_dari = m.id)
    ORDER BY m.tanggal`)) as unknown as { id: string; noFaktur: string; pelanggan: string; tanggal: string; pph23: number }[];
  return { titipan, bukti };
}

/** Nomor bukti potong yang diterima belakangan. Tidak membuat jurnal: potongannya sudah dibukukan saat pembayaran. */
export async function catatBuktiPotong(tx: Tx, mutasiId: string, nomor: string, pelaku: { nama: string }) {
  if (!nomor) throw new BusinessError('Nomor bukti potong wajib diisi');
  const [m] = await tx.select({ noFaktur: piutangMutasi.noFaktur, pph23: piutangMutasi.pph23, bukti: piutangMutasi.buktiPotong, divisi: fakturPenjualan.divisi })
    .from(piutangMutasi).innerJoin(fakturPenjualan, eq(fakturPenjualan.noFaktur, piutangMutasi.noFaktur))
    .where(eq(piutangMutasi.id, mutasiId)).for('update').limit(1);
  if (!m || m.divisi !== 'SEWA' || m.pph23 <= 0) throw new BusinessError('Pembayaran dengan potongan PPh 23 tidak ditemukan', 404);
  if (m.bukti) throw new BusinessError(`Bukti potong ${m.bukti} sudah dicatat`, 409);
  await tx.update(piutangMutasi).set({ buktiPotong: nomor }).where(eq(piutangMutasi.id, mutasiId));
  await catat(tx, pelaku, 'BUKTI_POTONG', `${m.noFaktur}: bukti potong PPh 23 ${nomor}`);
}
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { barangKeluar, biayaOperasional, cashOpname, keuangan, logs } from '@/shared/lib/db/schema';
import { AKUN, cabangFranchise, penerimaKas, posting, wajibAkunPosting } from '@/shared/lib/jurnal';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { BusinessError } from '@/shared/lib/stock';
import { ajukanSetoran, saldoSales } from '@/shared/lib/setoran';

// ============================================================
// Shift kasir F&B: satu baris cash_opname per shift. Wajib di dalam db.transaction.
// Lihat docs/superpowers/specs/2026-12-10-shift-laporan-f3-design.md
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

/** Akun beban untuk kas keluar saat tutup shift ("Beban Operasional Lain"). */
const AKUN_BEBAN_SHIFT = '6-1900';

const rp = (n: number) => Math.round(n * 100) / 100;

const milikTerbuka = (username: string) => and(eq(cashOpname.createdBy, username), eq(cashOpname.status, 'buka'));

export async function shiftTerbuka(ex: Executor, username: string) {
  const [row] = await ex.select().from(cashOpname).where(milikTerbuka(username)).limit(1);
  return row ?? null;
}

/** Semua shift terbuka (sebatas `milik`), tanpa batas jumlah riwayat: tidak boleh ada yang hilang. */
export async function daftarTerbuka(ex: Executor, milik?: SQL) {
  return ex.select().from(cashOpname).where(and(eq(cashOpname.status, 'buka'), milik)).orderBy(desc(cashOpname.tanggal));
}

/** Dipakai checkout: kunci bersama agar shift tidak ditutup saat penjualannya belum selesai disimpan. */
export async function shiftUntukJual(tx: Tx, username: string, cabang: string) {
  const [row] = await tx.select({ id: cashOpname.id }).from(cashOpname)
    .where(and(milikTerbuka(username), eq(cashOpname.cabang, cabang))).for('share').limit(1);
  return row?.id ?? null;
}

/** Uang yang dibayar pelanggan selama shift (barang + layanan + pajak + pembulatan). */
export async function omsetShift(ex: Executor, shiftId: string) {
  const dibayar = sql`${barangKeluar.total}
    + coalesce((${barangKeluar.biayaKasir}->>'layanan')::numeric, 0)
    + coalesce((${barangKeluar.biayaKasir}->>'pajak')::numeric, 0)
    + coalesce((${barangKeluar.biayaKasir}->>'pembulatan')::numeric, 0)`;
  const [r] = await ex
    .select({
      tunai: sql<string>`coalesce(sum(${dibayar}) filter (where ${barangKeluar.metodeBayar} = 'Tunai'), 0)`,
      nonTunai: sql<string>`coalesce(sum(${dibayar}) filter (where ${barangKeluar.metodeBayar} is distinct from 'Tunai'), 0)`,
      transaksi: sql<number>`count(distinct ${barangKeluar.trxId})::int`,
    })
    .from(barangKeluar)
    .where(eq(barangKeluar.shiftId, shiftId));
  return { tunai: rp(Number(r.tunai)), nonTunai: rp(Number(r.nonTunai)), transaksi: r.transaksi };
}

/** Petty cash = modal kembalian: kas awal shift terakhir di cabang ini (selalu sama tiap hari dan shift). Null bila belum pernah ada shift. */
export async function pettyCash(ex: Executor, cabang: string) {
  const [r] = await ex.select({ kasAwal: cashOpname.kasAwal }).from(cashOpname).where(eq(cashOpname.cabang, cabang)).orderBy(desc(cashOpname.tanggal)).limit(1);
  return r ? Number(r.kasAwal) : null;
}

export async function bukaShift(tx: Tx, p: { username: string; nama: string; cabang: string; shift: string; kasAwal: number }) {
  if (!Number.isFinite(p.kasAwal) || p.kasAwal < 0) throw new BusinessError('Kas awal tidak boleh negatif');
  const [row] = await tx
    .insert(cashOpname)
    .values({
      tanggal: new Date(),
      shift: p.shift.trim().slice(0, 50) || 'Shift',
      kasir: p.nama,
      cabang: p.cabang,
      kasAwal: String(rp(p.kasAwal)),
      status: 'buka',
      createdBy: p.username,
    })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new BusinessError('Anda masih punya shift yang belum ditutup', 409);
  await tx.insert(logs).values({ user: p.username, aksi: 'BUKA_SHIFT', detail: `${row.shift} (${p.cabang}), kas awal Rp ${p.kasAwal.toLocaleString('id-ID')}` });
  return row;
}

export async function tutupShift(
  tx: Tx,
  p: { id: string; username: string; pimpinan: boolean; kasFisik: number; kasKeluar: number; catatan: string; tunaiDilihat: number }
) {
  if (!Number.isFinite(p.kasFisik) || p.kasFisik < 0) throw new BusinessError('Uang fisik di laci wajib diisi');
  if (!Number.isFinite(p.kasKeluar) || p.kasKeluar < 0) throw new BusinessError('Kas keluar tidak boleh negatif');
  const [s] = await tx.select().from(cashOpname).where(eq(cashOpname.id, p.id)).for('update').limit(1);
  if (!s || (!p.pimpinan && s.createdBy !== p.username)) throw new BusinessError('Shift tidak ditemukan', 404);
  if (s.status !== 'buka') throw new BusinessError('Shift sudah ditutup', 409);

  const { tunai, nonTunai } = await omsetShift(tx, s.id);
  // Shift tertutup tidak bisa dibuka lagi: jangan simpan selisih yang berbeda dari yang dilihat kasir
  if (rp(p.tunaiDilihat) !== rp(tunai)) throw new BusinessError('Ada penjualan atau pembatalan baru di shift ini. Periksa angkanya, lalu tutup lagi.', 409);
  const seharusnya = rp(Number(s.kasAwal) + tunai - p.kasKeluar);
  const selisih = rp(p.kasFisik - seharusnya);
  const status = selisih > 0 ? 'lebih' : selisih < 0 ? 'kurang' : 'pas';
  const [row] = await tx
    .update(cashOpname)
    .set({
      omsetTunai: String(tunai),
      kasKeluar: String(rp(p.kasKeluar)),
      kasSeharusnya: String(seharusnya),
      kasFisik: String(rp(p.kasFisik)),
      selisih: String(selisih),
      status,
      catatan: p.catatan.trim().slice(0, 500),
      ditutupPada: new Date(),
    })
    .where(eq(cashOpname.id, s.id))
    .returning();

  // Selisih laci dibukukan ke Selisih Kas, pada akun kas yang dipegang pemilik shift
  const laci = await penerimaKas(tx, s.createdBy, 'tunai', 'FNB');
  await posting(tx, {
    tanggal: row.ditutupPada!,
    divisi: 'FNB',
    cabang: s.cabang,
    sumber: 'KAS_OPNAME',
    referensi: s.id,
    keterangan: `Selisih kas ${s.shift} (${s.kasir}): ${status}`,
    user: p.username,
    baris:
      selisih > 0
        ? [{ akun: laci.akun, debit: selisih, sales: laci.sales }, { akun: AKUN.SELISIH_KAS, kredit: selisih }]
        : [{ akun: AKUN.SELISIH_KAS, debit: -selisih }, { akun: laci.akun, kredit: -selisih, sales: laci.sales }],
  });
  await tx.insert(logs).values({
    user: p.username,
    aksi: 'TUTUP_SHIFT',
    detail: `${s.shift} (${s.kasir}): fisik Rp ${p.kasFisik.toLocaleString('id-ID')} vs sistem Rp ${seharusnya.toLocaleString('id-ID')} (selisih Rp ${selisih.toLocaleString('id-ID')})`,
  });
  // Setoran tunai = uang fisik dikurangi petty cash, diajukan otomatis ke Finance Pusat (jurnal Dr Kas, Cr 1-1350
  // tercatat saat Finance mengonfirmasi, supaya penerimaan uangnya tetap diperiksa). Transfer/QRIS sudah
  // masuk Bank/QRIS lewat jurnal penjualan, tidak perlu setoran. Dibatasi saldo yang tersedia (biaya menunggu, dll).
  // Kas keluar operasional dibukukan otomatis sebagai biaya (Dr Beban Operasional Lain, Cr kas laci) dan
  // masuk buku kas, sebelum setoran dihitung agar saldo kas penjual sudah berkurang. Nota menyusul lewat Biaya Operasional.
  const kasKeluarRp = rp(p.kasKeluar);
  if (kasKeluarRp > 0 && !(await cabangFranchise(tx, s.cabang))) {
    const beban = await wajibAkunPosting(tx, AKUN_BEBAN_SHIFT);
    const noBiaya = await nomorUrut(tx, 'BOP', row.ditutupPada!);
    const keterangan = `Kas keluar operasional ${s.shift} (${s.kasir})`;
    const [kk] = await tx.insert(keuangan).values({
      tanggal: row.ditutupPada!, jenis: 'keluar', kategori: beban.nama, jumlah: String(kasKeluarRp), divisi: 'FNB', cabang: s.cabang,
      keterangan: `Biaya ${noBiaya}: ${keterangan}`, createdBy: p.username,
    }).returning({ id: keuangan.id });
    const [b] = await tx.insert(biayaOperasional).values({
      noBiaya, tanggal: row.ditutupPada!, kategori: beban.nama, jumlah: String(kasKeluarRp), divisi: 'FNB', cabang: s.cabang, keterangan,
      akunKode: beban.kode, sumber: 'penjualan', metode: 'tunai', status: 'disetujui', username: s.createdBy, createdBy: s.kasir.slice(0, 50),
      diprosesOleh: p.username, diprosesAt: row.ditutupPada!, keuanganId: kk.id,
    }).returning({ id: biayaOperasional.id });
    await posting(tx, {
      tanggal: row.ditutupPada!, divisi: 'FNB', cabang: s.cabang, sumber: 'BIAYA', referensi: b.id,
      keterangan: `${noBiaya} ${beban.nama}: ${keterangan}`, user: p.username, manual: true,
      baris: [{ akun: beban.kode, debit: kasKeluarRp }, { akun: laci.akun, kredit: kasKeluarRp, sales: laci.sales }],
    });
  }

  const pemilik = s.createdBy ?? '';
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'setoran:' + pemilik}))`);
  const [saldo] = pemilik ? await saldoSales(tx, 'FNB', pemilik) : [];
  const setorTunai = rp(Math.max(0, Math.min(p.kasFisik - Number(s.kasAwal), saldo?.tersedia ?? 0)));
  const setoran = setorTunai > 0
    ? await ajukanSetoran(tx, {
        username: pemilik, nama: s.kasir, divisi: 'FNB', jumlah: setorTunai, metode: 'tunai', tanggal: row.ditutupPada!,
        catatan: `Setoran otomatis tutup ${s.shift} (${s.cabang}), petty cash Rp ${Number(s.kasAwal).toLocaleString('id-ID')} tetap di laci`,
      })
    : null;
  return { ...row, omsetNonTunai: nonTunai, setorTunai, setorNonTunai: nonTunai, noSetoran: setoran?.noSetoran ?? null };
}

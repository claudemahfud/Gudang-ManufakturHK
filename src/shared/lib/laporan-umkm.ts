import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { saldoUang } from '@/shared/lib/uang';
import { saldoAwalSelesai } from '@/shared/lib/uang-umkm';
import { awalHariWib, akhirHariWib, hariIniWib } from '@/shared/lib/laporan-keuangan';

// ============================================================
// LAPORAN & BERANDA Mode UMKM.
// Angka laba diambil dari buku besar entitas UMKM, sehingga pembatalan (jurnal pembalik)
// otomatis terhitung. Rincian per barang & cara bayar dari penjualan yang masih berlaku.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;
const rp = (n: number) => Math.round(n * 100) / 100;

export interface LabaUmkm {
  omset: number;
  potongan: number;
  hpp: number;
  labaKotor: number;
  marginPersen: number;
  pengeluaran: number;
  pemakaian: number;
  rusak: number;
  /** Positif = stok kurang (mengurangi laba); negatif = stok lebih. */
  selisihStok: number;
  labaBersih: number;
}

/** `dari` inklusif, `sampai` eksklusif. */
export async function labaUmkm(ex: Executor, dari: Date, sampai: Date): Promise<LabaUmkm> {
  const rows = (await ex.execute(sql`
    SELECT b.akun_kode AS akun, SUM(b.debit - b.kredit)::float8 AS saldo
    FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
    WHERE j.entitas = 'UMKM' AND j.tanggal >= ${dari.toISOString()}::timestamp AND j.tanggal < ${sampai.toISOString()}::timestamp
    GROUP BY b.akun_kode
  `)) as unknown as { akun: string; saldo: number }[];
  const debit = (cocok: (kode: string) => boolean) => rp(rows.filter((r) => cocok(r.akun)).reduce((s, r) => s + r.saldo, 0));
  const satu = (kode: string) => debit((k) => k === kode);

  const potongan = debit((k) => k.startsWith('4-2'));
  const omset = rp(-debit((k) => k.startsWith('4-1')));
  const hpp = satu('5-1100');
  const pemakaian = satu('5-1500');
  const rusak = satu('5-1300');
  const selisihStok = satu('5-1200');
  const pengeluaran = debit((k) => k.startsWith('6-'));
  const penjualanBersih = rp(omset - potongan);
  const labaKotor = rp(penjualanBersih - hpp);
  return {
    omset,
    potongan,
    hpp,
    labaKotor,
    marginPersen: penjualanBersih > 0 ? Math.round((labaKotor / penjualanBersih) * 1000) / 10 : 0,
    pengeluaran,
    pemakaian,
    rusak,
    selisihStok,
    labaBersih: rp(labaKotor - pengeluaran - pemakaian - rusak - selisihStok),
  };
}

export async function rincianPenjualan(ex: Executor, dari: Date, sampai: Date) {
  const rentang = (kolom: string) => sql`${sql.raw(kolom)} >= ${dari.toISOString()}::timestamp AND ${sql.raw(kolom)} < ${sampai.toISOString()}::timestamp`;
  const perProduk = (await ex.execute(sql`
    SELECT sku, MAX(nama_barang) AS nama, SUM(qty)::int AS qty, SUM(total)::float8 AS omset, SUM(COALESCE(hpp, 0))::float8 AS hpp
    FROM barang_keluar
    WHERE divisi = 'UMKM' AND channel = 'GROSIR' AND ${rentang('tanggal')}
    GROUP BY sku ORDER BY omset DESC
  `)) as unknown as { sku: string; nama: string; qty: number; omset: number; hpp: number }[];
  // hanya faktur yang punya barang: bon lama dari Saldo Awal bukan penjualan
  const perCara = (await ex.execute(sql`
    SELECT f.metode_bayar AS cara, COUNT(*)::int AS jumlah, SUM(f.grand_total)::float8 AS total,
           SUM(f.dibayar)::float8 AS dibayar, SUM(f.sisa_piutang)::float8 AS sisa
    FROM faktur_penjualan f
    WHERE f.divisi = 'UMKM' AND ${rentang('f.tanggal')} AND EXISTS (SELECT 1 FROM barang_keluar k WHERE k.trx_id = f.no_faktur)
    GROUP BY f.metode_bayar ORDER BY total DESC
  `)) as unknown as { cara: string; jumlah: number; total: number; dibayar: number; sisa: number }[];
  return { perProduk, perCara };
}

export async function berandaUmkm(ex: Executor = db) {
  const hari = hariIniWib();
  const dari = awalHariWib(hari);
  const sampai = akhirHariWib(hari);
  const laba = await labaUmkm(ex, dari, sampai);
  const saldo = await saldoUang(ex, 'UMKM');
  const [kas] = (await ex.execute(sql`
    SELECT COALESCE(SUM(b.debit), 0)::float8 AS masuk, COALESCE(SUM(b.kredit), 0)::float8 AS keluar
    FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
    WHERE j.entitas = 'UMKM' AND b.akun_kode IN ('1-1100', '1-1200', '1-1300') AND j.sumber <> 'PINDAH_KAS'
      AND j.tanggal >= ${dari.toISOString()}::timestamp AND j.tanggal < ${sampai.toISOString()}::timestamp
  `)) as unknown as { masuk: number; keluar: number }[];
  const [utang] = (await ex.execute(sql`
    SELECT
      (SELECT COALESCE(SUM(sisa_hutang), 0)::float8 FROM hutang_supplier WHERE divisi = 'UMKM' AND sisa_hutang > 0) AS hutang,
      (SELECT COALESCE(SUM(sisa_piutang), 0)::float8 FROM faktur_penjualan WHERE divisi = 'UMKM' AND sisa_piutang > 0) AS piutang
  `)) as unknown as { hutang: number; piutang: number }[];
  const menipis = (await ex.execute(sql`
    SELECT sku, nama_barang AS nama, stok::int AS stok FROM inventory
    WHERE divisi = 'UMKM' AND stok <= COALESCE(stok_minimum, 10) ORDER BY stok, nama_barang LIMIT 10
  `)) as unknown as { sku: string; nama: string; stok: number }[];
  return {
    omsetHariIni: rp(laba.omset - laba.potongan),
    labaKotorHariIni: laba.labaKotor,
    uangMasuk: rp(kas.masuk),
    uangKeluar: rp(kas.keluar),
    saldo,
    hutang: rp(utang.hutang),
    piutang: rp(utang.piutang),
    menipis,
    saldoAwalSelesai: await saldoAwalSelesai(ex),
  };
}

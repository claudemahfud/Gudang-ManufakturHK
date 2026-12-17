// Mode Persewaan terpisah dari tiga Mode lain. Pakai: DATABASE_URL=<postgres lokal> npx tsx scripts/uji-db/036-mode-sewa.ts
import { eq, sql } from 'drizzle-orm';
import { barangMasuk, inventory, kontak, logs } from '@/shared/lib/db/schema';
import { catatBarangMasuk, catatPembayaranPembelian } from '@/shared/lib/barang-masuk';
import { buatFakturPenjualan } from '@/shared/lib/faktur-penjualan';
import { AKUN, posting } from '@/shared/lib/jurnal';
import { kontakDalamMode } from '@/shared/lib/kontak-mode';
import { labaRugi, neraca } from '@/shared/lib/laporan-keuangan';
import { auditPiutang } from '@/shared/lib/piutang';
import { daftarFakturRetur } from '@/shared/lib/retur-pelanggan';
import { ubahSakelarSewa } from '@/shared/lib/pengaturan';
import { wajibSkuBebasRiwayat, wajibSkuMode } from '@/shared/lib/stock';
import type { ModeUsaha } from '@/shared/lib/mode';
import { baris, cek, ditolak, jalankan, selesai, type Tx } from './alat';

const LAMA: ModeUsaha[] = ['MANUFAKTUR', 'FNB', 'UMKM'];
const buku = async (tx: Tx, m: ModeUsaha) => JSON.stringify([await labaRugi(m, '2026-01-01', '2026-12-31', tx), await neraca(m, '2026-12-31', tx)]);
const tanggal = new Date('2026-12-10T05:00:00Z');

async function beli(tx: Tx, sku: string, divisi: ModeUsaha, qty: number, harga: number) {
  await catatBarangMasuk(tx, { tanggal, sku, namaBarang: sku, qty, satuan: 'pcs', hargaBeli: harga, supplier: 'Toko Uji', noFaktur: `F-${sku}`, skemaBayar: 'lunas', jatuhTempo: null, divisi, cabang: 'Pusat', keterangan: null, user: 'uji' });
  await catatPembayaranPembelian(tx, { tanggal, total: qty * harga, supplier: 'Toko Uji', noFaktur: `F-${sku}`, skemaBayar: 'lunas', jatuhTempo: null, divisi, cabang: 'Pusat', uraian: sku, user: 'uji' });
}
const jual = (tx: Tx, sku: string, divisi: ModeUsaha, no: string) => buatFakturPenjualan(tx, {
  noFaktur: no, tanggal, jatuhTempo: null, pelanggan: `Pelanggan ${divisi}`, pelangganId: null, telepon: null, alamat: null, salesman: null,
  baris: [{ sku, qty: 2, hargaJual: 1500, diskon: 0, satuan: 'pcs' }], diskonFaktur: 0, ppnPersen: 0, ongkir: 0, metodeBayar: 'tempo', dibayar: 0, divisi, cabang: 'Pusat', catatan: null, user: 'uji',
});

async function utama() {
await jalankan(['036_mode_sewa.sql', '037_gudang_rak.sql', '038_alat.sql', '039_pindai_proyek.sql', '040_material.sql', '041_sewa.sql', '042_servis.sql', '043_kunci_buku.sql'], async (tx) => {
  const [a] = await baris<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM akun WHERE kode IN ('1-1750','1-2150','2-1600','2-1650','2-2200','4-1600','4-1650','4-1700','4-9100','6-2300') AND posting AND induk IN (SELECT kode FROM akun)`);
  cek('10 akun baru, induknya ada', a.n === 10, a);
  const [p] = await baris<{ ada: boolean; m: boolean }>(tx, sql`SELECT paket ? 'SEWA' AS ada, paket ? 'MANUFAKTUR' AS m FROM langganan WHERE id = 1`);
  cek('paket SEWA ditambahkan tanpa menghapus paket lain', !p || (p.ada && p.m), p);

  for (const m of LAMA) await beli(tx, `L-${m}`, m, 10, 1000);
  await jual(tx, 'L-MANUFAKTUR', 'MANUFAKTUR', 'UJI-M');
  const sebelum = await Promise.all(LAMA.map((m) => buku(tx, m)));

  await beli(tx, 'SEMEN', 'SEWA', 100, 1000);
  const f = await jual(tx, 'SEMEN', 'SEWA', 'UJI-S');
  cek('faktur Persewaan ber-divisi SEWA', f.faktur.divisi === 'SEWA');
  await posting(tx, { tanggal, divisi: 'SEWA', cabang: 'Pusat', sumber: 'BIAYA', referensi: 'UJI-B', keterangan: 'solar', user: 'uji', baris: [{ akun: '6-1900', debit: 700 }, { akun: AKUN.KAS_TUNAI, kredit: 700 }] });

  const sesudah = await Promise.all(LAMA.map((m) => buku(tx, m)));
  LAMA.forEach((m, i) => cek(`laba rugi dan neraca ${m} tidak berubah`, sebelum[i] === sesudah[i]));
  const lr = await labaRugi('SEWA', '2026-01-01', '2026-12-31', tx);
  cek('laba SEWA = jual 3.000 - modal 2.000 - biaya 700', lr.labaBersih === 300, lr);
  const [sei] = await baris<{ d: number; k: number }>(tx, sql`SELECT sum(b.debit)::float8 AS d, sum(b.kredit)::float8 AS k FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id WHERE j.entitas = 'SEWA'`);
  cek('jurnal SEWA seimbang', sei.d === sei.k && sei.d > 0, sei);
  cek('semua baris barang masuk SEWA', (await tx.select().from(barangMasuk).where(eq(barangMasuk.sku, 'SEMEN'))).every((b) => b.divisi === 'SEWA'));

  await ditolak(tx, 'barang SEWA tidak bisa dipakai Manufaktur', 'usaha lain', (sp) => wajibSkuMode(sp, 'SEMEN', 'MANUFAKTUR'));
  await ditolak(tx, 'barang Manufaktur tidak bisa dipakai SEWA', 'usaha lain', (sp) => wajibSkuMode(sp, 'L-MANUFAKTUR', 'SEWA'));
  await ditolak(tx, 'barang UMKM tidak bisa dipakai SEWA', 'usaha lain', (sp) => wajibSkuMode(sp, 'L-UMKM', 'SEWA'));
  await ditolak(tx, 'jual barang SEWA lewat faktur Manufaktur ditolak', 'usaha lain', (sp) => jual(sp, 'SEMEN', 'MANUFAKTUR', 'UJI-X'));
  await tx.transaction(async (sp) => {
    await sp.delete(inventory).where(eq(inventory.sku, 'SEMEN'));
    await ditolak(sp as unknown as Tx, 'SKU bekas SEWA tidak bisa didaftarkan Manufaktur', 'usaha lain', (s) => wajibSkuBebasRiwayat(s, 'SEMEN', 'MANUFAKTUR'));
    await wajibSkuBebasRiwayat(sp, 'SEMEN', 'SEWA');
    cek('SKU bekas SEWA boleh didaftarkan SEWA', true);
  });

  for (const d of ['SEMUA', 'UMKM', 'SEWA', 'FNB']) await tx.insert(kontak).values({ nama: `K-${d}`, divisi: d });
  const nama = async (m: ModeUsaha) => (await tx.select({ n: kontak.nama }).from(kontak).where(kontakDalamMode(m))).map((k) => k.n).filter((n) => n.startsWith('K-')).sort();
  cek('kontak SEWA hanya milik SEWA', JSON.stringify(await nama('SEWA')) === '["K-SEWA"]', await nama('SEWA'));
  cek('kontak Manufaktur tanpa UMKM dan SEWA', !(await nama('MANUFAKTUR')).some((n) => /UMKM|SEWA/.test(n)), await nama('MANUFAKTUR'));

  const retur = JSON.stringify(await daftarFakturRetur(tx, null));
  cek('daftar retur tidak memuat faktur SEWA', retur.includes('UJI-M') && !retur.includes('UJI-S'));
  cek('audit piutang tidak memuat faktur SEWA', !JSON.stringify(await auditPiutang(tx)).includes('UJI-S'));

  const [awal] = await baris<{ sewa_ppn: boolean; sewa_pph23: boolean }>(tx, sql`INSERT INTO pengaturan_perusahaan (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET id = 1 RETURNING sewa_ppn, sewa_pph23`);
  cek('sakelar pajak awalnya mati', !awal.sewa_ppn && !awal.sewa_pph23, awal);
  const s = await ubahSakelarSewa(tx, { sewaPpn: true, sewaPph23: false }, 'uji.pemilik');
  const [l] = await tx.select().from(logs).where(eq(logs.aksi, 'UBAH_SAKELAR_SEWA'));
  cek('sakelar PPN aktif dan tercatat di log', s.sewaPpn && !s.sewaPph23 && /PPN: mati menjadi aktif/.test(l?.detail ?? ''), l);

  await tx.transaction(async (sp) => { await sp.execute(sql`INSERT INTO membership (nama_usaha, mode) VALUES ('uji', 'SEWA')`); });
  cek('membership menerima Mode SEWA', true);
});
// Database member tidak punya tabel membership
await jalankan([], async (tx) => {
  await tx.execute(sql`DROP TABLE IF EXISTS membership`);
  const { readFileSync } = await import('node:fs');
  await tx.execute(sql.raw(readFileSync('supabase/migrations/036_mode_sewa.sql', 'utf8')));
  cek('migrasi jalan tanpa tabel membership', true);
});
selesai();
}
void utama();
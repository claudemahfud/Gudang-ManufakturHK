import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { biayaOperasional, keuangan, logs } from '@/shared/lib/db/schema';
import { BusinessError } from '@/shared/lib/stock';
import { akunKas, balikJurnal, posting, wajibAkunPosting } from '@/shared/lib/jurnal';
import { nomorUrut } from '@/shared/lib/nomor-urut';
import { hariIniWib } from '@/shared/lib/laporan-keuangan';
import { bolehAkunBiaya } from '@/shared/lib/biaya-aturan';

// ============================================================
// PENGELUARAN UMKM: biaya usaha dicatat langsung, selalu lunas, tanpa persetujuan.
// Disimpan di biaya_operasional (status 'disetujui') agar laporan tetap satu sumber.
// Fungsi tulis wajib dipanggil di dalam db.transaction.
// ============================================================

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function catatPengeluaran(
  tx: Tx,
  p: { tanggal: Date; akunKode: string; jumlah: number; metode: string; keterangan: string; username: string; nama: string }
) {
  const jumlah = Math.round(p.jumlah * 100) / 100;
  if (!Number.isFinite(jumlah) || jumlah <= 0 || jumlah > 1e12) throw new BusinessError('Nominal tidak valid');
  if (Number.isNaN(p.tanggal.getTime())) throw new BusinessError('Tanggal tidak valid');
  if (hariIniWib(p.tanggal) > hariIniWib()) throw new BusinessError('Tanggal pengeluaran tidak boleh melewati hari ini');
  const keterangan = p.keterangan.trim().slice(0, 500);
  if (!keterangan) throw new BusinessError('Keterangan wajib diisi');
  if (!bolehAkunBiaya(p.akunKode)) throw new BusinessError('Jenis pengeluaran ini tidak bisa dipilih');
  const a = await wajibAkunPosting(tx, p.akunKode);
  if (a.tipe !== 'BEBAN') throw new BusinessError('Pilih jenis pengeluaran usaha');
  const metode = p.metode === 'transfer' ? 'transfer' : 'tunai';
  const nomor = await nomorUrut(tx, 'BOP', p.tanggal);

  const [kas] = await tx
    .insert(keuangan)
    .values({ tanggal: p.tanggal, jenis: 'keluar', kategori: a.nama, jumlah: String(jumlah), divisi: 'UMKM', cabang: 'Pusat', keterangan: `Pengeluaran ${nomor}: ${keterangan}`, createdBy: p.username })
    .returning({ id: keuangan.id });
  const [row] = await tx
    .insert(biayaOperasional)
    .values({
      noBiaya: nomor, tanggal: p.tanggal, kategori: a.nama, jumlah: String(jumlah), divisi: 'UMKM', cabang: 'Pusat',
      keterangan, akunKode: a.kode, sumber: 'kantor', metode, status: 'disetujui', username: p.username,
      createdBy: p.nama.slice(0, 50), diprosesOleh: p.username, diprosesAt: new Date(), keuanganId: kas.id,
    })
    .returning();
  await posting(tx, {
    tanggal: p.tanggal, divisi: 'UMKM', cabang: 'Pusat', sumber: 'BIAYA', referensi: row.id,
    keterangan: `${nomor} ${a.nama}: ${keterangan}`, user: p.nama,
    baris: [
      { akun: a.kode, debit: jumlah },
      { akun: akunKas(metode), kredit: jumlah },
    ],
  });
  await tx.insert(logs).values({ user: p.nama, aksi: 'PENGELUARAN_UMKM', detail: `${nomor} ${a.nama} Rp ${jumlah.toLocaleString('id-ID')} (${metode})` });
  return row;
}

export async function batalPengeluaran(tx: Tx, id: string, nama: string, username: string) {
  const [r] = await tx.select().from(biayaOperasional).where(and(eq(biayaOperasional.id, id), eq(biayaOperasional.divisi, 'UMKM'))).for('update').limit(1);
  if (!r) throw new BusinessError('Pengeluaran tidak ditemukan', 404);
  if (r.status !== 'disetujui') throw new BusinessError('Pengeluaran ini sudah dibatalkan', 409);
  await balikJurnal(tx, { referensi: r.id, sumber: ['BIAYA'], keterangan: `Batal pengeluaran ${r.noBiaya}`, user: nama });
  await tx.update(biayaOperasional).set({ status: 'dibatalkan', diprosesOleh: username, diprosesAt: new Date(), keuanganId: null }).where(eq(biayaOperasional.id, id));
  if (r.keuanganId) await tx.delete(keuangan).where(eq(keuangan.id, r.keuanganId));
  await tx.insert(logs).values({ user: nama, aksi: 'BATAL_PENGELUARAN_UMKM', detail: `${r.noBiaya} ${r.kategori}` });
}

export async function daftarPengeluaran(limit = 300) {
  return db.select().from(biayaOperasional).where(eq(biayaOperasional.divisi, 'UMKM')).orderBy(desc(biayaOperasional.tanggal)).limit(limit);
}

import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { bangunan, inventory, masterCabang } from '@/shared/lib/db/schema';
import { ROLES_PEMBUKUAN, ROLES_WAREHOUSE } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { antreanOpname, belumDitempatkan, buatArea, buatBangunan, buatRak, denah, hapusLorong, opnameRak, pindahRak, tempatkan } from '@/shared/lib/rak';
import { angka, angkaAtauNull, badan, daftar, ruteSewa, teks } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';
import type { UserRole } from '@/shared/types';

// Rak Mode Persewaan.
// GET ?bangunan=<id>: daftar bangunan, denah, barang belum ditempatkan, antrean opname
// POST {aksi: bangunan|rak|area|hapus-lorong (pimpinan & Kepala Gudang) | tempatkan|pindah|opname|berat (gudang)}

const GUDANG: UserRole[] = ROLES_WAREHOUSE.filter((r) => r !== 'Administrator');
const PENATA: UserRole[] = [...ROLES_PEMBUKUAN, 'Kepala Gudang'];
const LIHAT: UserRole[] = [...GUDANG, 'Finance & Accounting', 'Salesman', 'Admin Salesman'];

export const GET = ruteSewa('RAK_GET', LIHAT, async ({ req, user }) => {
  const semua = await db.select().from(bangunan).orderBy(asc(bangunan.kode));
  const cabang = await db.select({ nama: masterCabang.namaCabang }).from(masterCabang).where(inArray(masterCabang.divisi, ['ALL', 'SEWA'])).orderBy(asc(masterCabang.namaCabang));
  const hak = { tata: punyaRole(user, PENATA), gudang: punyaRole(user, GUDANG) };
  const pilih = semua.find((b) => b.id === Number(new URL(req.url).searchParams.get('bangunan'))) ?? semua[0];
  if (!pilih) return { bangunan: [], cabang: cabang.map((c) => c.nama), pilih: null, denah: [], belum: await belumDitempatkan(db, 'Pusat'), antrean: [], hak };
  const [kotak, belum, antrean] = await Promise.all([denah(db, pilih.id), belumDitempatkan(db, pilih.cabang), antreanOpname(db, pilih.cabang, 20)]);
  // nilai rupiah hanya dipakai mengurutkan, tidak dikirim ke akun gudang
  const opname = antrean.map(({ kode, terakhir, barang }) => ({ kode, terakhir, barang }));
  return { bangunan: semua, cabang: cabang.map((c) => c.nama), pilih: pilih.id, denah: kotak, belum, antrean: opname, hak };
});

export const POST = ruteSewa('RAK_POST', GUDANG, async ({ req, user, pelaku }) => {
  const b = await badan(req);
  const aksi = teks(b.aksi);
  const oleh = pelaku.nama;
  const bangunanId = angka(b.bangunanId);
  if (['bangunan', 'rak', 'area', 'hapus-lorong'].includes(aksi)) {
    if (!punyaRole(user, PENATA)) throw new BusinessError('Hanya pimpinan dan Kepala Gudang yang boleh menata rak', 403);
    if (aksi !== 'bangunan' && !Number.isInteger(bangunanId)) throw new BusinessError('Pilih bangunan');
  }
  const kode = teks(b.kode, 30).toUpperCase();
  const lorong = teks(b.lorong, 10).toUpperCase();
  const sku = teks(b.sku, 50);
  return db.transaction(async (tx): Promise<unknown> => {
    switch (aksi) {
      case 'bangunan':
        return buatBangunan(tx, { kode, nama: teks(b.nama), cabang: teks(b.cabang) || 'Pusat', user: oleh });
      case 'rak':
        return buatRak(tx, { bangunanId, lorong, rakDari: angka(b.rakDari), rakSampai: angka(b.rakSampai), tingkat: angka(b.tingkat), posisi: angka(b.posisi), bebanMaksKg: angkaAtauNull(b.bebanMaksKg), user: oleh });
      case 'area':
        return buatArea(tx, { bangunanId, area: lorong, jumlah: angka(b.jumlah), user: oleh });
      case 'hapus-lorong':
        return hapusLorong(tx, { bangunanId, lorong, user: oleh });
      case 'tempatkan':
        return tempatkan(tx, { sku, kode, qty: angka(b.qty), user: oleh });
      case 'pindah':
        return pindahRak(tx, { sku, dari: teks(b.dari, 30).toUpperCase(), ke: kode, qty: angka(b.qty), user: oleh });
      case 'opname':
        return opnameRak(tx, { kode, items: daftar(b.items).map((i) => ({ sku: teks(i.sku, 50), tercatat: angka(i.tercatat), aktual: angka(i.aktual) })), user: oleh });
      case 'berat': {
        const gram = angka(b.beratGram);
        if (!Number.isInteger(gram) || gram < 1 || gram > 1e9) throw new BusinessError('Berat tidak valid');
        const [inv] = await tx.select({ divisi: inventory.divisi }).from(inventory).where(eq(inventory.sku, sku)).limit(1);
        if (inv?.divisi !== 'SEWA') throw new BusinessError('Barang tidak ditemukan', 404);
        await tx.update(inventory).set({ beratGram: gram }).where(eq(inventory.sku, sku));
        return null;
      }
      default:
        throw new BusinessError('Aksi tidak dikenal');
    }
  });
});

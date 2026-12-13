import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { pesananJual, poLoading } from '@/shared/lib/db/schema';
import { canViewCostPrice, ROLES_PEMBUKUAN, ROLES_STOCK_OUT, ROLES_WAREHOUSE } from '@/shared/lib/auth/rbac';
import { punyaRole, roleUtamaDi } from '@/shared/lib/auth/roles';
import { bacaFoto } from '@/shared/lib/biaya';
import { adalahPdf } from '@/shared/lib/biaya-aturan';
import type { MetodeBeli } from '@/shared/lib/barang-masuk';
import type { BarisBeli, PelakuMaterial } from '@/shared/lib/material-beli';
import type { BarisJual, JualInput, LangsungInput } from '@/shared/lib/material';
import { angka, angkaAtauNol, angkaAtauNull, daftar, tanggalIsian, teks, teksAtauNull, wajibUuid, type Konteks } from '@/shared/lib/sewa-api';
import { BusinessError, normalizeSku, resolveRequestCabang } from '@/shared/lib/stock';
import type { UserRole } from '@/shared/types';

// Pembaca isian formulir material, dipakai bersama oleh rute /api/material/*.

/** Yang boleh menjual dan memesan; Finance ikut karena mencatat kiriman langsung dari pabrik. */
export const ROLES_MATERIAL: UserRole[] = [...ROLES_STOCK_OUT, 'Finance & Accounting'];
/** Yang boleh membuat PO dan menerima barang. */
export const ROLES_MATERIAL_TERIMA: UserRole[] = [...ROLES_WAREHOUSE, 'Finance & Accounting'];

export const pelakuMaterial = ({ user, pelaku }: Pick<Konteks, 'user' | 'pelaku'>): PelakuMaterial => ({
  ...pelaku, pimpinan: punyaRole(user, ROLES_PEMBUKUAN), lihatModal: canViewCostPrice(user),
});

/** Cabang yang datanya boleh dilihat; null = semua. Karyawan cabang hanya cabangnya sendiri. */
export function cabangLihat(user: Konteks['user']): string | null {
  const milik = user?.cabang || 'Pusat';
  return roleUtamaDi(user, ROLES_PEMBUKUAN) || milik === 'ALL' || milik === 'Pusat' ? null : milik;
}

/** Pesanan atau PO milik cabang lain diperlakukan seperti tidak ada. */
export async function wajibCabangDokumen(tabel: 'pesanan' | 'po', id: string, user: Konteks['user']) {
  const t = tabel === 'po' ? poLoading : pesananJual;
  const [d] = await db.select({ cabang: t.cabang }).from(t).where(eq(t.id, id)).limit(1);
  const lihat = cabangLihat(user);
  if (!d || (lihat && d.cabang !== lihat)) throw new BusinessError(tabel === 'po' ? 'PO tidak ditemukan' : 'Pesanan tidak ditemukan', 404);
  return d.cabang;
}

export function wajibTanggal(v: unknown): Date {
  const t = tanggalIsian(v);
  if (Number.isNaN(t.getTime())) throw new BusinessError('Tanggal tidak valid');
  return t;
}
const tempo = (v: unknown) => (teks(v) ? wajibTanggal(v) : null);
const metodeBeli = (v: unknown): MetodeBeli => (v === 'tunai' ? 'tunai' : 'transfer');

export async function bacaSertifikat(v: unknown): Promise<{ nama: string; data: string }[]> {
  return (await bacaFoto(v)).map((data, i) => ({ nama: `Sertifikat ${i + 1}${adalahPdf(data) ? ' (PDF)' : ''}`, data }));
}

export const bacaBarisJual = (v: unknown): BarisJual[] =>
  daftar(v).map((x) => ({ sku: normalizeSku(x.sku), qty: angka(x.qty), satuan: teks(x.satuan, 20), isi: angkaAtauNull(x.isi), harga: angkaAtauNull(x.harga) }));

export async function bacaBarisBeli(v: unknown): Promise<(BarisBeli & { poItemId: string | null; sertifikat: { nama: string; data: string }[] })[]> {
  const hasil = [];
  for (const x of daftar(v)) {
    hasil.push({
      sku: normalizeSku(x.sku), qty: angka(x.qty), satuan: teks(x.satuan, 20), isi: angkaAtauNull(x.isi), harga: angkaAtauNull(x.harga),
      poItemId: x.poItemId ? wajibUuid(x.poItemId, 'Barang PO') : null, sertifikat: await bacaSertifikat(x.sertifikat),
    });
  }
  return hasil;
}

async function bacaLangsung(v: unknown): Promise<LangsungInput | null> {
  if (!v || typeof v !== 'object') return null;
  const l = v as Record<string, unknown>;
  const harga: LangsungInput['harga'] = {};
  const sertifikat: LangsungInput['sertifikat'] = {};
  for (const x of daftar(l.barang)) {
    const sku = normalizeSku(x.sku);
    harga[sku] = angka(x.harga);
    sertifikat[sku] = await bacaSertifikat(x.sertifikat);
  }
  return {
    supplier: teks(l.supplier, 150), noFaktur: teksAtauNull(l.noFaktur, 100), ppn: angkaAtauNol(l.ppn), harga, sertifikat,
    skemaBayar: l.skemaBayar === 'hutang' ? 'hutang' : 'lunas', metodeBayar: metodeBeli(l.metodeBayar), jatuhTempo: l.skemaBayar === 'hutang' ? tempo(l.jatuhTempo) : null,
  };
}

/** Bagian formulir yang sama untuk jual langsung dan kirim dari pesanan. */
export async function bacaJual(b: Record<string, unknown>): Promise<Omit<JualInput, 'kontakId' | 'pelanggan' | 'proyekId' | 'cabang' | 'baris'>> {
  return {
    tanggal: wajibTanggal(b.tanggal), alamat: teks(b.alamat, 500), salesman: teksAtauNull(b.salesman, 100), catatan: teksAtauNull(b.catatan, 500), ongkir: angkaAtauNol(b.ongkir),
    metodeBayar: b.metodeBayar === 'tempo' || b.metodeBayar === 'transfer' ? b.metodeBayar : 'tunai', metodeUangMuka: b.metodeUangMuka === 'transfer' ? 'transfer' : 'tunai',
    dibayar: angkaAtauNull(b.dibayar) ?? undefined, jatuhTempo: tempo(b.jatuhTempo), izin: teksAtauNull(b.izin, 250), langsung: await bacaLangsung(b.langsung),
  };
}

export async function bacaBeli(b: Record<string, unknown>, user: Konteks['user']) {
  const hutang = b.skemaBayar === 'hutang';
  return {
    tanggal: wajibTanggal(b.tanggal), supplier: teks(b.supplier, 150), noFaktur: teksAtauNull(b.noFaktur, 100), ppn: angkaAtauNol(b.ppn), baris: await bacaBarisBeli(b.baris),
    skemaBayar: hutang ? ('hutang' as const) : ('lunas' as const), metodeBayar: metodeBeli(b.metodeBayar), jatuhTempo: hutang ? tempo(b.jatuhTempo) : null,
    keterangan: teksAtauNull(b.keterangan, 500), cabang: await resolveRequestCabang(user, b.cabang || undefined),
  };
}

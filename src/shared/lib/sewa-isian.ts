import { ROLES_EXPEDISI, ROLES_PEMBUKUAN, ROLES_UANG_SEWA, ROLES_WAREHOUSE } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { ROLE_MEKANIK } from '@/shared/lib/mode';
import { bacaBarisJual } from '@/shared/lib/material-api';
import { angka, angkaAtauNol, angkaAtauNull, daftar, teks, teksAtauNull, wajibUuid, type Konteks } from '@/shared/lib/sewa-api';
import type { Perlengkapan } from '@/shared/lib/sewa-hitung';
import type { PenawaranInput } from '@/shared/lib/sewa-kontrak';
import { siapkanFoto, type InspeksiInput, type SerahInput } from '@/shared/lib/sewa-serah';
import { BusinessError, normalizeSku } from '@/shared/lib/stock';
import type { UserRole } from '@/shared/types';

// Hak dan pembaca isian rute /api/sewa/*.

/** Melihat tarif, membuat dan menyetujui penawaran. Gudang dan Expedisi tidak termasuk. */
export const ROLES_TARIF: UserRole[] = [...ROLES_UANG_SEWA, 'Salesman', 'Admin Salesman', 'Staff Admin Salesman'];
/** Serah terima, timesheet, inspeksi. */
export const ROLES_LAPANGAN: UserRole[] = ROLES_WAREHOUSE;
export const ROLES_SEWA: UserRole[] = [...new Set([...ROLES_TARIF, ...ROLES_LAPANGAN])];
export const ROLES_GANTI: UserRole[] = [...ROLES_PEMBUKUAN, 'Kepala Gudang'];
export const ROLES_OPERATOR: UserRole[] = [...ROLES_TARIF, 'Kepala Gudang'];
export const ROLES_KIRIM: UserRole[] = [...new Set([...ROLES_EXPEDISI, ...ROLES_LAPANGAN])];

/** Membuka dan menyelesaikan perintah kerja, menyiapkan alat, mengisi meter. Biayanya hanya pimpinan dan Finance. */
export const ROLES_SERVIS_KERJA: UserRole[] = [...ROLES_PEMBUKUAN, 'Kepala Gudang', ROLE_MEKANIK];
export const ROLES_SERVIS: UserRole[] = [...new Set<UserRole>([...ROLES_UANG_SEWA, ...ROLES_LAPANGAN, ROLE_MEKANIK])];

export const hakSewa = (user: Konteks['user']) => ({
  tarif: punyaRole(user, ROLES_TARIF), lapangan: punyaRole(user, ROLES_LAPANGAN), uang: punyaRole(user, ROLES_UANG_SEWA), pimpinan: punyaRole(user, ROLES_PEMBUKUAN), ganti: punyaRole(user, ROLES_GANTI), operator: punyaRole(user, ROLES_OPERATOR), kirim: punyaRole(user, ROLES_KIRIM), servis: punyaRole(user, ROLES_SERVIS),
});
export type HakSewa = ReturnType<typeof hakSewa>;

export const uuidAtauNull = (v: unknown, nama: string) => (v ? wajibUuid(v, nama) : null);
export function bacaUuid(v: unknown, nama: string): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 50) throw new BusinessError('Isian daftar tidak valid');
  return v.map((x) => wajibUuid(x, nama));
}
export const bacaPerlengkapan = (v: unknown): Perlengkapan[] => daftar(v).slice(0, 50).map((x) => ({ nama: teks(x.nama, 100), jumlah: angka(x.jumlah), sku: x.sku ? normalizeSku(x.sku) : null }));

export function bacaPenawaran(b: Record<string, unknown>): PenawaranInput {
  return {
    kontakId: wajibUuid(b.kontakId, 'Pelanggan'), proyekId: uuidAtauNull(b.proyekId, 'Proyek'), alamat: teks(b.alamat, 500), mulai: teks(b.mulai, 10), selesai: teks(b.selesai, 10), berlakuSampai: teksAtauNull(b.berlakuSampai, 10),
    deposit: angkaAtauNol(b.deposit), tempoHari: angkaAtauNull(b.tempoHari) ?? 14, bbm: teks(b.bbm, 10), hujanDitagih: b.hujanDitagih === true, hentiTagih: teks(b.hentiTagih, 10), dendaPerHari: angkaAtauNol(b.dendaPerHari), catatan: teks(b.catatan, 1000),
    unit: daftar(b.unit).map((u) => ({
      alatId: wajibUuid(u.alatId, 'Alat'), jumlah: angkaAtauNull(u.jumlah) ?? 1, tarif: angka(u.tarif), satuan: teks(u.satuan, 10), minimum: angkaAtauNol(u.minimum), mobilisasi: angkaAtauNol(u.mobilisasi), demobilisasi: angkaAtauNol(u.demobilisasi),
      denganOperator: u.denganOperator === true, operatorId: uuidAtauNull(u.operatorId, 'Operator'), perlengkapan: bacaPerlengkapan(u.perlengkapan),
    })),
    material: bacaBarisJual(b.material),
  };
}

/** Foto dan tanda tangan dikonversi di sini, sebelum transaksi dibuka. */
export async function bacaSerah(b: Record<string, unknown>): Promise<SerahInput> {
  const mentah = daftar(b.baris);
  if (mentah.length > 50) throw new BusinessError('Paling banyak 50 alat sekali serah terima');
  const baris: SerahInput['baris'] = [];
  for (const x of mentah) {
    baris.push({
      kontrakUnitId: wajibUuid(x.kontrakUnitId, 'Alat'), jumlah: angkaAtauNull(x.jumlah) ?? 1, hilang: angkaAtauNol(x.hilang), hourMeter: angkaAtauNull(x.hourMeter), kilometer: angkaAtauNull(x.kilometer), bbm: angkaAtauNull(x.bbm),
      periksa: daftar(x.periksa).map((p) => ({ nama: teks(p.nama, 100), baik: p.baik === true })), perlengkapan: daftar(x.perlengkapan).map((p) => ({ nama: teks(p.nama, 100), ada: angkaAtauNol(p.ada) })),
      catatan: teks(x.catatan, 500), foto: await siapkanFoto(x.foto, 'foto'),
    });
  }
  return {
    tanggal: teks(b.tanggal, 10), penerima: teks(b.penerima, 100), catatan: teks(b.catatan, 500), izin: teksAtauNull(b.izin), baris,
    ttd: [...(await siapkanFoto(b.ttdPetugas ? [b.ttdPetugas] : [], 'ttd_petugas', 1)), ...(await siapkanFoto(b.ttdPenyewa ? [b.ttdPenyewa] : [], 'ttd_penyewa', 1))],
  };
}

export async function bacaInspeksi(b: Record<string, unknown>): Promise<InspeksiInput> {
  const mentah = daftar(b.temuan);
  if (mentah.length > 30) throw new BusinessError('Paling banyak 30 temuan');
  const temuan: InspeksiInput['temuan'] = [];
  for (const t of mentah) temuan.push({ uraian: teks(t.uraian), golongan: teks(t.golongan, 10), biaya: angkaAtauNol(t.biaya), foto: await siapkanFoto(t.foto, 'foto') });
  return { temuan, jumlahHilang: angkaAtauNol(b.jumlahHilang), perluServis: b.perluServis === true };
}

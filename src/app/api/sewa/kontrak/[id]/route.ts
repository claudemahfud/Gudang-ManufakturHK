import { db } from '@/shared/lib/db';
import { ROLES_PEMBUKUAN, ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { pelakuMaterial, wajibTanggal } from '@/shared/lib/material-api';
import { angka, angkaAtauNol, angkaAtauNull, badan, daftar, ruteSewa, teks, teksAtauNull, wajibUuid } from '@/shared/lib/sewa-api';
import { bacaInspeksi, bacaPenawaran, bacaSerah, hakSewa, ROLES_GANTI, ROLES_LAPANGAN, ROLES_OPERATOR, ROLES_SEWA, ROLES_TARIF, uuidAtauNull } from '@/shared/lib/sewa-isian';
import { batalkanKontrak, gantiUnit, laporSelesai, perpanjang, pindahLokasi, setujuiKontrak, simpanPenawaran, tugaskanOperator, type PelakuSewa } from '@/shared/lib/sewa-kontrak';
import { rincianKontrak } from '@/shared/lib/sewa-lihat';
import { batalkanAlat, catatTimesheet, periksaKembali, serahKeluar, serahMasuk } from '@/shared/lib/sewa-serah';
import { batalkanTagihan, batalkanTitipan, kembalikanTitipan, pakaiTitipan, simpanRancangan, terbitkanTagihan, terimaTitipan } from '@/shared/lib/sewa-tagihan';
import type { Tx } from '@/shared/lib/alat';
import { BusinessError, resolveRequestCabang } from '@/shared/lib/stock';
import type { UserRole } from '@/shared/types';

// Satu kontrak, satu alamat. GET rincian | PUT ubah penawaran | POST {aksi, ...}

export const GET = ruteSewa('KONTRAK_RINCI', ROLES_SEWA, async ({ user, params }) => {
  const hak = hakSewa(user);
  const k = await rincianKontrak(db, wajibUuid(params.id, 'Kontrak'), hak.tarif);
  if (!k) throw new BusinessError('Kontrak tidak ditemukan', 404);
  return { ...k, hak };
});

export const PUT = ruteSewa('KONTRAK_PUT', ROLES_TARIF, async ({ req, user, pelaku, params }) => {
  const p = bacaPenawaran(await badan(req));
  return db.transaction((tx) => simpanPenawaran(tx, wajibUuid(params.id, 'Kontrak'), p, pelakuMaterial({ user, pelaku })));
});

type Isi = Record<string, unknown>;
/** `siap` membaca isian dan mengonversi foto di luar transaksi; hasilnya dijalankan di dalam transaksi. */
type Aksi = { roles: UserRole[]; siap: (b: Isi, id: string, pelaku: PelakuSewa, cabang: () => Promise<string>) => Promise<(tx: Tx) => Promise<unknown>> };
const uang = (b: Isi) => ({ jenis: b.jenis, jumlah: angka(b.jumlah), metode: b.metode, tanggal: wajibTanggal(b.tanggal) });

const AKSI: Record<string, Aksi> = {
  setujui: { roles: ROLES_TARIF, siap: async (b, id, o, cabang) => { const c = await cabang(); return (tx) => setujuiKontrak(tx, id, { izin: teksAtauNull(b.izin), cabang: c }, o); } },
  batal: { roles: ROLES_TARIF, siap: async (b, id, o) => (tx) => batalkanKontrak(tx, id, teks(b.alasan), o) },
  perpanjang: { roles: ROLES_TARIF, siap: async (b, id, o) => (tx) => perpanjang(tx, id, teks(b.selesai, 10), o) },
  pindah: { roles: ROLES_PEMBUKUAN, siap: async (b, id, o) => (tx) => pindahLokasi(tx, id, { proyekId: uuidAtauNull(b.proyekId, 'Proyek'), alamat: teks(b.alamat, 500) }, o) },
  'lapor-selesai': { roles: ROLES_SEWA, siap: async (b, id, o) => (tx) => laporSelesai(tx, id, teksAtauNull(b.tanggal, 10), o) },
  ganti: { roles: ROLES_GANTI, siap: async (b, _id, o) => (tx) => gantiUnit(tx, { kontrakUnitId: wajibUuid(b.kontrakUnitId, 'Alat'), alatId: wajibUuid(b.alatId, 'Alat pengganti'), tanggal: teks(b.tanggal, 10), alasan: teks(b.alasan) }, o) },
  'batal-alat': { roles: ROLES_TARIF, siap: async (b, id, o) => (tx) => batalkanAlat(tx, id, { kontrakUnitId: wajibUuid(b.kontrakUnitId, 'Alat'), alasan: teks(b.alasan) }, o) },
  operator: { roles: ROLES_OPERATOR, siap: async (b, _id, o) => (tx) => tugaskanOperator(tx, { kontrakUnitId: wajibUuid(b.kontrakUnitId, 'Alat'), operatorId: uuidAtauNull(b.operatorId, 'Operator'), izin: teksAtauNull(b.izin) }, o) },
  keluar: { roles: ROLES_LAPANGAN, siap: async (b, id, o) => { const p = await bacaSerah(b); return (tx) => serahKeluar(tx, id, p, o); } },
  masuk: { roles: ROLES_LAPANGAN, siap: async (b, id, o) => { const p = await bacaSerah(b); return (tx) => serahMasuk(tx, id, p, o); } },
  inspeksi: { roles: ROLES_LAPANGAN, siap: async (b, _id, o) => { const p = await bacaInspeksi(b); return (tx) => periksaKembali(tx, wajibUuid(b.serahUnitId, 'Alat'), p, o); } },
  timesheet: {
    roles: ROLES_LAPANGAN, siap: async (b, _id, o) => (tx) => catatTimesheet(tx, {
      kontrakUnitId: wajibUuid(b.kontrakUnitId, 'Alat'), tanggal: teks(b.tanggal, 10), hmAwal: angkaAtauNull(b.hmAwal), hmAkhir: angkaAtauNull(b.hmAkhir), jamKerja: angkaAtauNol(b.jamKerja), jamHenti: angkaAtauNol(b.jamHenti),
      sebab: teksAtauNull(b.sebab, 10), operator: teks(b.operator, 100), paraf: teks(b.paraf, 100), catatan: teks(b.catatan),
    }, o),
  },
  rancangan: { roles: ROLES_UANG_SEWA, siap: async (b, id, o) => (tx) => simpanRancangan(tx, id, { sampai: teks(b.sampai, 10), tambahan: daftar(b.tambahan).map((x) => ({ jenis: teks(x.jenis, 15), uraian: teks(x.uraian), jumlah: angka(x.jumlah) })) }, o) },
  terbit: { roles: ROLES_UANG_SEWA, siap: async (b, _id, o) => { const tanggal = wajibTanggal(b.tanggal); return (tx) => terbitkanTagihan(tx, wajibUuid(b.tagihanId, 'Tagihan'), { tanggal, izin: teksAtauNull(b.izin) }, o); } },
  'batal-tagihan': { roles: ROLES_UANG_SEWA, siap: async (b, _id, o) => (tx) => batalkanTagihan(tx, teks(b.noFaktur, 50), teks(b.alasan), o) },
  'terima-titipan': { roles: ROLES_UANG_SEWA, siap: async (b, id, o) => { const p = uang(b); return (tx) => terimaTitipan(tx, id, p, o); } },
  'pakai-titipan': { roles: ROLES_UANG_SEWA, siap: async (b, id, o) => (tx) => pakaiTitipan(tx, id, { jenis: b.jenis, noFaktur: teks(b.noFaktur, 50), jumlah: angka(b.jumlah) }, o) },
  'kembalikan-titipan': { roles: ROLES_UANG_SEWA, siap: async (b, id, o) => { const p = uang(b); return (tx) => kembalikanTitipan(tx, id, { ...p, izin: teksAtauNull(b.izin) }, o); } },
  'batal-titipan': { roles: ROLES_UANG_SEWA, siap: async (b, id, o) => (tx) => batalkanTitipan(tx, id, wajibUuid(b.titipanId, 'Uang titipan'), teks(b.alasan), o) },
};

export const POST = ruteSewa('KONTRAK_AKSI', ROLES_SEWA, async ({ req, user, pelaku, params }) => {
  const id = wajibUuid(params.id, 'Kontrak');
  const b = await badan(req);
  const nama = teks(b.aksi, 30);
  const a = Object.hasOwn(AKSI, nama) ? AKSI[nama] : null;
  if (!a) throw new BusinessError('Aksi tidak dikenal');
  if (!punyaRole(user, a.roles)) throw new BusinessError('Akun Anda tidak berhak melakukan ini', 403);
  const kerja = await a.siap(b, id, pelakuMaterial({ user, pelaku }), () => resolveRequestCabang(user, undefined));
  return db.transaction((tx) => kerja(tx as Tx));
});

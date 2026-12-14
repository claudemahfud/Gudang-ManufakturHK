import { db } from '@/shared/lib/db';
import { bolehHargaAlat, ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import type { Tx } from '@/shared/lib/alat';
import { siapkanFoto } from '@/shared/lib/foto-sewa';
import { batalkanJasa, batalkanSuku, batalkanWo, selesaikanWo, tagihPenyewa, tambahJasa, tambahSuku } from '@/shared/lib/servis';
import { rincianWo } from '@/shared/lib/servis-lihat';
import { angka, angkaAtauNol, angkaAtauNull, badan, ruteSewa, tanggalIsian, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { bacaUuid, ROLES_SERVIS, ROLES_SERVIS_KERJA } from '@/shared/lib/sewa-isian';
import { BusinessError, normalizeSku, resolveRequestCabang } from '@/shared/lib/stock';

// GET /api/servis/[id]: isi perintah kerja | POST {aksi: suku|batal-suku|selesai|batal (petugas servis), jasa|batal-jasa|tagih (pimpinan dan Finance)}
const AKSI_UANG = ['jasa', 'batal-jasa', 'tagih'];

export const GET = ruteSewa('SERVIS_RINCIAN', ROLES_SERVIS, async ({ params, user }) => {
  const wo = await rincianWo(db, wajibUuid(params.id, 'Perintah kerja'), bolehHargaAlat(user));
  if (!wo) throw new BusinessError('Perintah kerja tidak ditemukan', 404);
  return { ...wo, hak: { kerja: punyaRole(user, ROLES_SERVIS_KERJA), uang: punyaRole(user, ROLES_UANG_SEWA) } };
});

export const POST = ruteSewa('SERVIS_POST', ROLES_SERVIS, async ({ req, params, user, pelaku }) => {
  const b = await badan(req);
  const id = wajibUuid(params.id, 'Perintah kerja');
  const aksi = teks(b.aksi, 20);
  if (!punyaRole(user, AKSI_UANG.includes(aksi) ? ROLES_UANG_SEWA : ROLES_SERVIS_KERJA)) throw new BusinessError('Akun Anda tidak boleh melakukan ini', 403);
  let kerja: (tx: Tx) => Promise<unknown>;
  if (aksi === 'suku') {
    const p = { sku: normalizeSku(b.sku), qty: angka(b.qty), satuan: teks(b.satuan, 20), isi: angkaAtauNull(b.isi), cabang: await resolveRequestCabang(user) };
    kerja = (tx) => tambahSuku(tx, id, p, pelaku);
  } else if (aksi === 'batal-suku') kerja = (tx) => batalkanSuku(tx, id, wajibUuid(b.id, 'Suku cadang'), pelaku);
  else if (aksi === 'jasa') {
    const p = { bengkel: teks(b.bengkel, 150), uraian: teks(b.uraian), jumlah: angka(b.jumlah), tanggal: tanggalIsian(b.tanggal), metode: teks(b.metode, 10), jatuhTempo: teks(b.jatuhTempo) ? tanggalIsian(b.jatuhTempo) : null };
    kerja = (tx) => tambahJasa(tx, id, p, pelaku);
  } else if (aksi === 'batal-jasa') kerja = (tx) => batalkanJasa(tx, id, wajibUuid(b.id, 'Jasa'), pelaku);
  else if (aksi === 'selesai') {
    const p = { selesai: teks(b.selesai, 10), tindakan: teks(b.tindakan, 1000), mekanik: teks(b.mekanik, 100), jadwalId: bacaUuid(b.jadwalId, 'Jadwal servis'), hourMeter: angkaAtauNull(b.hourMeter), kilometer: angkaAtauNull(b.kilometer), foto: await siapkanFoto(b.foto, 'foto') };
    kerja = (tx) => selesaikanWo(tx, id, p, pelaku);
  } else if (aksi === 'batal') kerja = (tx) => batalkanWo(tx, id, teks(b.alasan), pelaku);
  else if (aksi === 'tagih') kerja = (tx) => tagihPenyewa(tx, id, angkaAtauNol(b.jumlah), pelaku);
  else throw new BusinessError('Aksi tidak dikenal');
  await db.transaction(kerja);
});

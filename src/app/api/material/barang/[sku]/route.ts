import { db } from '@/shared/lib/db';
import { canViewCostPrice, ROLES_PEMBUKUAN, ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { aturanBarang, hapusHargaKhusus, simpanAturan, tambahHargaKhusus } from '@/shared/lib/material';
import { bandingPabrik, catatHargaPabrik, riwayatPabrik } from '@/shared/lib/material-beli';
import { pelakuMaterial, ROLES_MATERIAL, wajibTanggal } from '@/shared/lib/material-api';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import { angka, angkaAtauNull, badan, daftar, ruteSewa, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError, normalizeSku } from '@/shared/lib/stock';

// Satuan dan harga satu barang. GET | PUT aturan (pimpinan) | POST {aksi: khusus | hapus-khusus | pabrik}
const sku = (p: Record<string, string>) => normalizeSku(decodeURIComponent(p.sku));

export const GET = ruteSewa('MATERIAL_ATURAN', ROLES_MATERIAL, async ({ user, params }) => {
  const modal = canViewCostPrice(user);
  const b = await aturanBarang(db, sku(params));
  return {
    sku: b.sku, namaBarang: b.namaBarang, satuanDasar: b.satuanDasar, satuanUtama: b.satuanUtama, ecer: Number(b.hargaJual) || 0, modal: modal ? Number(b.hargaBeli) || 0 : null,
    satuan: b.satuan, tingkat: b.tingkat, khusus: punyaRole(user, ROLES_UANG_SEWA) ? b.khusus : null, umurMaksHari: b.umurMaksHari, tumpukanMaks: b.tumpukanMaks, wajibSertifikat: b.wajibSertifikat,
    pabrik: modal ? await bandingPabrik(db, b.sku) : null, riwayat: modal ? await riwayatPabrik(db, b.sku) : null, bolehAtur: punyaRole(user, ROLES_PEMBUKUAN), direktur: punyaRole(user, ['Direktur Utama']),
  };
});

export const PUT = ruteSewa('MATERIAL_ATUR', ROLES_PEMBUKUAN, async ({ req, user, pelaku, params }) => {
  const b = await badan(req);
  const ecer = (b.ecer ?? {}) as Record<string, unknown>;
  const du = punyaRole(user, ['Direktur Utama']);
  await db.transaction((tx) => simpanAturan(tx, sku(params), {
    satuanDasar: teks(b.satuanDasar, 20), satuanUtama: teks(b.satuanUtama, 20), satuan: daftar(b.satuan).map((x) => ({ nama: teks(x.nama, 20), isi: angkaAtauNull(x.isi) })),
    ecer: { harga: angka(ecer.harga), satuan: teks(ecer.satuan, 20) },
    tingkat: daftar(b.tingkat).map((x) => ({ nama: teks(x.nama, 30), minQty: angka(x.minQty), satuan: teks(x.satuan, 20), harga: angka(x.harga) })),
    umurMaksHari: angkaAtauNull(b.umurMaksHari), tumpukanMaks: angkaAtauNull(b.tumpukanMaks),
    // sakelar wajib sertifikat milik Direktur Utama
    ...(du && typeof b.wajibSertifikat === 'boolean' ? { wajibSertifikat: b.wajibSertifikat } : {}),
  }, pelakuMaterial({ user, pelaku })));
});

export const POST = ruteSewa('MATERIAL_HARGA', ROLES_UANG_SEWA, async ({ req, user, pelaku, params }) => {
  const b = await badan(req);
  const p = pelakuMaterial({ user, pelaku });
  if (b.aksi !== 'pabrik' && !p.pimpinan) throw new BusinessError('Harga khusus diatur Direktur atau Manager', 403);
  await db.transaction(async (tx) => {
    switch (b.aksi) {
      case 'khusus':
        return tambahHargaKhusus(tx, {
          sku: sku(params), kontakId: wajibUuid(b.kontakId, 'Pelanggan'), proyekId: b.proyekId ? wajibUuid(b.proyekId, 'Proyek') : null, harga: angka(b.harga), satuan: teks(b.satuan, 20),
          mulai: tanggalWib(wajibTanggal(b.mulai)), sampai: teks(b.sampai) ? tanggalWib(wajibTanggal(b.sampai)) : null,
        }, p);
      case 'hapus-khusus':
        return hapusHargaKhusus(tx, wajibUuid(b.id, 'Harga khusus'), p);
      case 'pabrik':
        return catatHargaPabrik(tx, {
          sku: sku(params), supplier: teks(b.supplier, 150), harga: angka(b.harga), satuan: teks(b.satuan, 20), isi: angkaAtauNull(b.isi), waktuKirimHari: angkaAtauNull(b.waktuKirimHari), berlakuSejak: tanggalWib(wajibTanggal(b.berlakuSejak)),
        }, p);
      default:
        throw new BusinessError('Aksi tidak dikenal');
    }
  });
});

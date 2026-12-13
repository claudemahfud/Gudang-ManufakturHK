import { db } from '@/shared/lib/db';
import { ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { batalBayarAngsuran, bayarAngsuran, daftarPinjaman, lunasiPinjaman, ubahJadwal } from '@/shared/lib/angsuran-alat';
import { angka, angkaAtauNol, badan, daftar, ruteSewa, tanggalIsian, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { BusinessError } from '@/shared/lib/stock';

// Angsuran alat. GET | POST {pinjamanId, aksi: bayar|batal|jadwal|lunasi}
export const GET = ruteSewa('ANGSURAN_GET', ROLES_UANG_SEWA, () => daftarPinjaman(db));

export const POST = ruteSewa('ANGSURAN_POST', ROLES_UANG_SEWA, async ({ req, pelaku }) => {
  const b = await badan(req);
  const pinjamanId = wajibUuid(b.pinjamanId, 'Pinjaman');
  const uang = () => ({ pinjamanId, denda: angkaAtauNol(b.denda), metode: b.metode === 'tunai' ? ('tunai' as const) : ('transfer' as const), tanggal: tanggalIsian(b.tanggal) });
  return db.transaction(async (tx): Promise<unknown> => {
    switch (b.aksi) {
      case 'bayar':
        return bayarAngsuran(tx, { ...uang(), ke: angka(b.ke) }, pelaku);
      case 'batal':
        return batalBayarAngsuran(tx, { pinjamanId, ke: angka(b.ke) }, pelaku);
      case 'lunasi':
        return lunasiPinjaman(tx, { ...uang(), bunga: angkaAtauNol(b.bunga) }, pelaku);
      case 'jadwal':
        return ubahJadwal(tx, pinjamanId, daftar(b.baris).map((x) => ({ ke: angka(x.ke), jatuhTempo: teks(x.jatuhTempo, 10), pokok: angka(x.pokok), bunga: angka(x.bunga) })), pelaku);
      default:
        throw new BusinessError('Aksi tidak dikenal');
    }
  });
});

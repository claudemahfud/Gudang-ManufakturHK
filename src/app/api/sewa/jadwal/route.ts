import { db } from '@/shared/lib/db';
import { tanggalSah } from '@/shared/lib/alat';
import { badan, ruteSewa, teks } from '@/shared/lib/sewa-api';
import { hakSewa, ROLES_KIRIM, uuidAtauNull } from '@/shared/lib/sewa-isian';
import { hariIni } from '@/shared/lib/sewa-kontrak';
import { papanKirim } from '@/shared/lib/sewa-lihat';
import { buatJadwal } from '@/shared/lib/sewa-serah';

// Papan kirim dan jemput. GET ?tanggal=YYYY-MM-DD | POST {jenis, tanggal, berangkat, sampai, sampaiTanggal?, ...}
export const GET = ruteSewa('JADWAL_GET', ROLES_KIRIM, async ({ req, user }) => {
  const t = new URL(req.url).searchParams.get('tanggal') ?? '';
  return { ...(await papanKirim(db, tanggalSah(t) ? t : hariIni())), bolehKontrak: hakSewa(user).lapangan };
});

const waktu = (tanggal: string, jam: string) => new Date(`${tanggal}T${jam}:00+07:00`);
export const POST = ruteSewa('JADWAL_POST', ROLES_KIRIM, async ({ req, pelaku }) => {
  const b = await badan(req);
  const tanggal = teks(b.tanggal, 10);
  return db.transaction((tx) => buatJadwal(tx, {
    jenis: teks(b.jenis, 10), mulai: waktu(tanggal, teks(b.berangkat, 5)), selesai: waktu(teks(b.sampaiTanggal, 10) || tanggal, teks(b.sampai, 5)), kontrakId: uuidAtauNull(b.kontrakId, 'Kontrak'),
    tujuan: teks(b.tujuan), muatan: teks(b.muatan, 500), truk: teks(b.truk, 30), sopir: teks(b.sopir, 100),
  }, pelaku));
});

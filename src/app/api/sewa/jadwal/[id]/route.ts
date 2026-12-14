import { db } from '@/shared/lib/db';
import { badan, ruteSewa, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { ROLES_KIRIM } from '@/shared/lib/sewa-isian';
import { siapkanFoto, tutupJadwal } from '@/shared/lib/sewa-serah';

// Selesaikan perjalanan dengan bukti terima, atau batalkan. POST {batal} atau {penerima, foto[], ttd?}
export const POST = ruteSewa('JADWAL_TUTUP', ROLES_KIRIM, async ({ req, pelaku, params }) => {
  const b = await badan(req);
  const foto = [...(await siapkanFoto(b.foto, 'foto')), ...(await siapkanFoto(b.ttd ? [b.ttd] : [], 'ttd_penyewa', 1))];
  await db.transaction((tx) => tutupJadwal(tx, wajibUuid(params.id, 'Jadwal'), { batal: b.batal === true, penerima: teks(b.penerima, 100), foto }, pelaku));
});

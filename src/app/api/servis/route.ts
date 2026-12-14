import { db } from '@/shared/lib/db';
import { punyaRole } from '@/shared/lib/auth/roles';
import { siapkanFoto } from '@/shared/lib/foto-sewa';
import { bukaWo } from '@/shared/lib/servis';
import { daftarServis } from '@/shared/lib/servis-lihat';
import { badan, ruteSewa, teks, wajibUuid } from '@/shared/lib/sewa-api';
import { bacaUuid, ROLES_SERVIS, ROLES_SERVIS_KERJA } from '@/shared/lib/sewa-isian';

// GET /api/servis: jatuh tempo dan perintah kerja | POST: buka perintah kerja
export const GET = ruteSewa('SERVIS_GET', ROLES_SERVIS, async ({ user }) => ({ ...(await daftarServis(db)), hak: { kerja: punyaRole(user, ROLES_SERVIS_KERJA) } }));

export const POST = ruteSewa('SERVIS_BUKA', ROLES_SERVIS_KERJA, async ({ req, pelaku }) => {
  const b = await badan(req);
  const isi = {
    alatId: wajibUuid(b.alatId, 'Unit'), jenis: teks(b.jenis, 20), keluhan: teks(b.keluhan, 500), mekanik: teks(b.mekanik, 100), mulai: teks(b.mulai, 10), jadwalId: bacaUuid(b.jadwalId, 'Jadwal servis'),
    penanggung: teks(b.penanggung, 10), foto: await siapkanFoto(b.foto, 'foto'),
  };
  return db.transaction((tx) => bukaWo(tx, isi, pelaku));
});

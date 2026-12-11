import { formatRupiah } from '@/shared/lib/utils';

/** Nomor Indonesia untuk wa.me: 08xx menjadi 628xx; kosong = pilih kontak di WhatsApp. */
export const nomorWa = (telepon: string | null | undefined) => {
  const angka = String(telepon ?? '').replace(/\D/g, '');
  return angka.startsWith('0') ? `62${angka.slice(1)}` : angka;
};

/** Pesan tagihan piutang; nada mengikuti umur tagihan (hariTerlambat > 0 = lewat tempo). */
export function pesanTagih(p: {
  toko: string;
  pelanggan: string;
  noFaktur: string;
  sisa: number;
  tempo: string | null;
  hariTerlambat: number | null;
}): string {
  const t = p.hariTerlambat;
  const keadaan =
    t === null || !p.tempo
      ? ''
      : t > 0
        ? ` Tagihan ini sudah terlambat ${t} hari (jatuh tempo ${p.tempo}).`
        : t === 0
          ? ` Tagihan ini jatuh tempo hari ini (${p.tempo}).`
          : ` Tagihan ini jatuh tempo ${-t} hari lagi (${p.tempo}).`;
  return [
    `Halo ${p.pelanggan},`,
    `Kami dari ${p.toko} mengingatkan faktur ${p.noFaktur} masih tersisa ${formatRupiah(p.sisa)}.${keadaan}`,
    'Mohon konfirmasi bila sudah dibayar. Terima kasih.',
  ].join('\n');
}

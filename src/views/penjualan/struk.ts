'use client';

// Struk penjualan UMKM: PNG 58 mm (penggambar nota yang sama dengan Kasir) dan ringkasan WhatsApp.
import { gambarNotaPng, simpanPng } from '@/shared/lib/unduh-png';
import { getIdentitasPerusahaan } from '@/shared/lib/identitas-perusahaan';
import { LABEL_METODE, type MetodeBayar } from '@/shared/lib/faktur-hitung';
import { formatRupiah } from '@/shared/lib/utils';

interface Nota {
  trxId: string;
  tanggal: string;
  pelanggan: string | null;
  createdBy: string | null;
  total: number;
  items: { namaBarang: string; qty: number; total: string | null }[];
  faktur: {
    subtotal: string;
    diskonFaktur: string;
    grandTotal: string;
    dibayar: string;
    sisaPiutang: string;
    metodeBayar: MetodeBayar;
    telepon: string | null;
  } | null;
}

async function ambil(trxId: string) {
  const res = await fetch(`/api/barang-keluar/invoice/${encodeURIComponent(trxId)}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.message || 'Transaksi tidak ditemukan');
  return { nota: json.data as Nota, toko: await getIdentitasPerusahaan('UMKM') };
}

const isiToko = (v: string | null | undefined) => (v && v !== '-' ? v : undefined);

export async function unduhStruk(trxId: string) {
  const { nota, toko } = await ambil(trxId);
  const f = nota.faktur;
  const sisa = Number(f?.sisaPiutang) || 0;
  const png = await gambarNotaPng(
    {
      trxId: nota.trxId,
      tanggal: nota.tanggal,
      kasir: nota.createdBy || '-',
      pelanggan: nota.pelanggan || 'Umum',
      // harga satuan dihitung dari total baris agar jumlah per baris persis sama dengan faktur
      items: nota.items.map((i) => ({ namaBarang: i.namaBarang, qty: i.qty, hargaJual: (Number(i.total) || 0) / (i.qty || 1) })),
      subtotal: Number(f?.subtotal ?? nota.total) || 0,
      nominalDiskon: Number(f?.diskonFaktur) || 0,
      grandTotal: Number(f?.grandTotal ?? nota.total) || 0,
      metodePembayaran: sisa > 0 ? 'Uang muka' : LABEL_METODE[f?.metodeBayar ?? 'tunai'],
      uangDiterima: Number(f?.dibayar ?? nota.total) || 0,
      kembalian: 0,
    },
    {
      namaToko: toko.namaPerusahaan,
      alamatToko: isiToko(toko.alamat),
      teleponToko: isiToko(toko.telepon),
      pesanFooter: sisa > 0 ? `Sisa bon: ${formatRupiah(sisa)}\nTerima kasih` : 'Terima kasih',
    }
  );
  await simpanPng(png, `struk-${nota.trxId}.png`);
}

/** Nomor Indonesia untuk wa.me: 08xx menjadi 628xx; kosong = pilih kontak di WhatsApp. */
const nomorWa = (telepon: string | null | undefined) => {
  const angka = String(telepon ?? '').replace(/\D/g, '');
  return angka.startsWith('0') ? `62${angka.slice(1)}` : angka;
};

export async function kirimWhatsApp(trxId: string) {
  // jendela dibuka sebelum menunggu data agar tidak diblokir sebagai popup
  const jendela = window.open('', '_blank');
  try {
    const { nota, toko } = await ambil(trxId);
    const f = nota.faktur;
    const sisa = Number(f?.sisaPiutang) || 0;
    const teks = [
      `*${toko.namaPerusahaan}*`,
      `Nota ${nota.trxId}`,
      ...nota.items.map((i) => `- ${i.namaBarang} x${i.qty}: ${formatRupiah(Number(i.total) || 0)}`),
      `*Total: ${formatRupiah(Number(f?.grandTotal ?? nota.total) || 0)}*`,
      sisa > 0 ? `Dibayar: ${formatRupiah(Number(f?.dibayar) || 0)}\nSisa bon: ${formatRupiah(sisa)}` : 'Lunas',
      'Terima kasih',
    ].join('\n');
    const url = `https://wa.me/${nomorWa(f?.telepon)}?text=${encodeURIComponent(teks)}`;
    if (jendela) {
      jendela.opener = null;
      jendela.location.href = url;
    } else window.location.href = url;
  } catch (e) {
    jendela?.close();
    throw e;
  }
}

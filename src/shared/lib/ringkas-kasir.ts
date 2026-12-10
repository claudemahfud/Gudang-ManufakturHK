// Ringkasan laporan kasir F&B (murni): per kategori, cara bayar, jam, dan shift.

export interface BarisKasir {
  trxId: string;
  tanggal: string;
  total: string;
  kategori?: string | null;
  metodeBayar?: string | null;
  biayaKasir?: { layanan?: number; pajak?: number; pembulatan?: number } | null;
  promoKasir?: { promo?: string | null; potonganPromo?: number } | null;
  shiftId?: string | null;
  shiftNama?: string | null;
  shiftKasir?: string | null;
  shiftBuka?: string | null;
}

export interface Kelompok {
  label: string;
  nilai: number;
  transaksi: number;
}

const rp = (n: number) => Math.round(n * 100) / 100;
const dibayar = (b: BarisKasir) =>
  Number(b.total || 0) + (b.biayaKasir?.layanan ?? 0) + (b.biayaKasir?.pajak ?? 0) + (b.biayaKasir?.pembulatan ?? 0);

function kelompokkan(baris: BarisKasir[], label: (b: BarisKasir) => string, nilai: (b: BarisKasir) => number): Kelompok[] {
  const per = new Map<string, { nilai: number; trx: Set<string> }>();
  for (const b of baris) {
    const k = label(b);
    const g = per.get(k) ?? { nilai: 0, trx: new Set<string>() };
    g.nilai += nilai(b);
    g.trx.add(b.trxId);
    per.set(k, g);
  }
  return [...per].map(([k, g]) => ({ label: k, nilai: rp(g.nilai), transaksi: g.trx.size }));
}

const terbesar = (l: Kelompok[]) => l.sort((a, b) => b.nilai - a.nilai);
const barang = (b: BarisKasir) => Number(b.total || 0);
const waktu = (s: string) => new Date(s).toLocaleString('id-ID', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function ringkasKasir(baris: BarisKasir[]) {
  return {
    kategori: terbesar(kelompokkan(baris, (b) => b.kategori?.trim() || 'Tanpa kategori', barang)),
    caraBayar: terbesar(kelompokkan(baris, (b) => b.metodeBayar || 'Non-kasir', dibayar)),
    jam: kelompokkan(baris, (b) => `${String(new Date(b.tanggal).getHours()).padStart(2, '0')}.00`, barang).sort((a, b) => a.label.localeCompare(b.label)),
    // nilai = besar potongan yang diberikan
    promo: terbesar(kelompokkan(baris.filter((b) => b.promoKasir?.promo), (b) => b.promoKasir!.promo!, (b) => b.promoKasir!.potonganPromo ?? 0)),
    shift: terbesar(
      kelompokkan(baris, (b) => (b.shiftId ? `${b.shiftNama} · ${b.shiftKasir} · ${waktu(b.shiftBuka!)}` : 'Tanpa shift'), dibayar)
    ),
  };
}

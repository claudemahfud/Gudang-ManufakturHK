// Hitungan alat: angsuran, penyusutan, simulasi beli. Tanpa database, aman untuk browser dan server.
// Semua uang dalam rupiah penuh; bulan menurut waktu Asia/Jakarta.

export interface BarisAngsuran { ke: number; pokok: number; bunga: number; jumlah: number; sisa: number }

/** Angsuran tetap (anuitas). Baris terakhir menampung sisa pembulatan sehingga hutang tepat nol. */
export function jadwalAngsuran(pokok: number, bungaPersenTahun: number, lamaBulan: number): BarisAngsuran[] {
  const i = bungaPersenTahun / 1200;
  const tetap = Math.round(i > 0 ? (pokok * i) / (1 - (1 + i) ** -lamaBulan) : pokok / lamaBulan);
  const hasil: BarisAngsuran[] = [];
  let sisa = pokok;
  for (let ke = 1; ke <= lamaBulan; ke++) {
    const bunga = Math.round(sisa * i);
    const bayar = ke === lamaBulan ? sisa : Math.min(sisa, Math.max(0, tetap - bunga));
    sisa -= bayar;
    hasil.push({ ke, pokok: bayar, bunga, jumlah: bayar + bunga, sisa });
  }
  return hasil;
}

/** Tanggal jatuh tempo angsuran ke-n; tanggal 29 sampai 31 dipangkas ke akhir bulan pendek. */
export function jatuhTempoKe(pertama: string, ke: number): string {
  const [t, b, h] = pertama.split('-').map(Number);
  const akhir = new Date(Date.UTC(t, b - 1 + ke, 0)); // hari terakhir bulan tujuan
  akhir.setUTCDate(Math.min(h, akhir.getUTCDate()));
  return akhir.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' menurut WIB. */
export const tanggalWib = (t: Date) => new Date(t.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
export const bulanWib = (t: Date) => tanggalWib(t).slice(0, 7);
export const bulanBerikut = (bulan: string) => jatuhTempoKe(`${bulan}-01`, 2).slice(0, 7);
/** Hari terakhir bulan pukul 12.00 WIB: tanggal jurnal bulanan. */
export const akhirBulanWib = (bulan: string) => new Date(`${jatuhTempoKe(`${bulan}-31`, 1)}T12:00:00+07:00`);

/** Bulan yang belum disusutkan: sesudah siap pakai sampai bulan sebelum bulan berjalan. */
export function bulanTertunda(siapPakai: Date, terakhir: string | null, sisaBulan: number, kini: Date): string[] {
  const hasil: string[] = [];
  const berjalan = bulanWib(kini);
  for (let b = bulanBerikut(terakhir ?? bulanWib(siapPakai)); b < berjalan && hasil.length < sisaBulan; b = bulanBerikut(b)) hasil.push(b);
  return hasil;
}

/** Sisa yang belum disusutkan dibagi sisa bulan, sehingga bulan terakhir selalu tepat habis. */
export function nilaiPenyusutan(p: { harga: number; nilaiSisa: number; akumulasi: number; sisaBulan: number }): number {
  if (p.sisaBulan <= 0) return 0;
  return Math.max(0, Math.round((p.harga - p.nilaiSisa - p.akumulasi) / p.sisaBulan));
}

/** Bagi jumlah menurut bobot; sisa pembulatan masuk ke bagian terakhir. */
export function bagiNilai(jumlah: number, bobot: number[]): number[] {
  const total = bobot.reduce((s, b) => s + b, 0);
  let terpakai = 0;
  return bobot.map((b, i) => {
    const bagian = i === bobot.length - 1 ? jumlah - terpakai : total > 0 ? Math.round((jumlah * b) / total) : 0;
    terpakai += bagian;
    return bagian;
  });
}

export interface MasukanSimulasi {
  harga: number; nilaiSisa: number; umurBulan: number;
  tarif: number; biayaPerJam: number; biayaTetap: number; jamPerBulan: number;
  uangMuka: number; bungaPersenTahun: number; lamaBulan: number;
}
export interface HasilSimulasi {
  uangAwal: number; angsuran: number; totalBunga: number; penyusutan: number;
  /** Jam sewa per bulan agar tidak rugi / agar kas tidak berkurang; null = tarif tidak menutup biaya per jam. */
  jamLaba: number | null; jamKas: number | null;
  laba: number; kas: number;
}

export function simulasi(p: MasukanSimulasi): { lunas: HasilSimulasi; hutang: HasilSimulasi } {
  const untungPerJam = p.tarif - p.biayaPerJam;
  const penyusutan = nilaiPenyusutan({ harga: p.harga, nilaiSisa: p.nilaiSisa, akumulasi: 0, sisaBulan: p.umurBulan });
  const jam = (beban: number) => (untungPerJam > 0 ? Math.ceil(beban / untungPerJam) : null);
  const hitung = (uangAwal: number, jadwal: BarisAngsuran[]): HasilSimulasi => {
    const angsuran = jadwal[0]?.jumlah ?? 0;
    const bunga = jadwal[0]?.bunga ?? 0; // bulan pertama = bunga tertinggi
    const bebanLaba = p.biayaTetap + penyusutan + bunga;
    const bebanKas = p.biayaTetap + angsuran;
    return {
      uangAwal, angsuran, penyusutan,
      totalBunga: jadwal.reduce((s, b) => s + b.bunga, 0),
      jamLaba: jam(bebanLaba), jamKas: jam(bebanKas),
      laba: untungPerJam * p.jamPerBulan - bebanLaba,
      kas: untungPerJam * p.jamPerBulan - bebanKas,
    };
  };
  const pokok = Math.max(0, p.harga - p.uangMuka);
  return { lunas: hitung(p.harga, []), hutang: hitung(p.uangMuka, pokok > 0 && p.lamaBulan > 0 ? jadwalAngsuran(pokok, p.bungaPersenTahun, p.lamaBulan) : []) };
}
import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { adendumSewa, alat, fakturPenjualan, inventory, jadwalKirim, jenisAlat, kontak, kontrakSewa, kontrakUnit, operatorAlat, pesananJual, perintahKerja, proyek, serahTerima, serahUnit, tagihanSewa, tagihanSewaBaris, temuanSewa, timesheetSewa, titipanSewa } from '@/shared/lib/db/schema';
import type { Executor } from '@/shared/lib/alat';
import { daftarProyek } from '@/shared/lib/pindai';
import { getPengaturan } from '@/shared/lib/pengaturan';
import { geserHari, langkahBerikut, perkiraan, PERIKSA_BAWAAN } from '@/shared/lib/sewa-hitung';
import type { HakSewa } from '@/shared/lib/sewa-isian';
import { hariIni } from '@/shared/lib/sewa-kontrak';
import { keadaanServis } from '@/shared/lib/servis';
import { daftarFoto } from '@/shared/lib/sewa-serah';
import { belumDitagih, isiRancangan, saldoTitipan, timesheetKurang } from '@/shared/lib/sewa-tagihan';

// Bacaan transaksi sewa. Tarif, titipan, dan tagihan hanya dikirim bila `lihatTarif`; disaring di server, bukan di layar.

/** Alat beserta pemakaiannya pada rentang tanggal, untuk kalender dan formulir penawaran. */
export async function kalender(ex: Executor, dari: string, sampai: string) {
  const unit = await ex.select({ id: alat.id, kode: alat.kode, jenis: jenisAlat.nama, pola: jenisAlat.pola, merek: alat.merek, tipe: alat.tipe, jumlah: alat.jumlah, status: alat.status })
    .from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId)).where(gt(alat.jumlah, 0)).orderBy(asc(jenisAlat.nama), asc(alat.kode));
  const hari = hariIni();
  const pakai = await ex.select({ alatId: kontrakUnit.alatId, mulai: kontrakUnit.mulai, selesai: kontrakUnit.selesai, status: kontrakUnit.status, jumlah: kontrakUnit.jumlah, kontrakId: kontrakSewa.id, noKontrak: kontrakSewa.noKontrak, pelanggan: kontrakSewa.pelanggan })
    .from(kontrakUnit).innerJoin(kontrakSewa, eq(kontrakSewa.id, kontrakUnit.kontrakId))
    .where(and(inArray(kontrakUnit.status, ['dipesan', 'keluar', 'kembali']), sql`${kontrakUnit.mulai} <= ${sampai}::date`, sql`(${kontrakUnit.selesai} >= ${dari}::date OR ${kontrakUnit.status} = 'keluar')`)).orderBy(asc(kontrakUnit.mulai));
  // Yang belum kembali tetap tampil terpakai sampai hari ini
  const sesuai = pakai.map((p) => ({ ...p, terlambat: p.status === 'keluar' && p.selesai < hari, selesai: p.status === 'keluar' && p.selesai < hari ? hari : p.selesai })).filter((p) => p.selesai >= dari);
  return unit.map((u) => ({ ...u, pakai: sesuai.filter((p) => p.alatId === u.id).map(({ alatId: _a, ...p }) => p) }));
}

/** Isian awal formulir penawaran. */
export async function pilihanSewa(ex: Executor) {
  const [unit, pelanggan, operator, proyekAktif] = await Promise.all([
    ex.select({
      id: alat.id, kode: alat.kode, jenis: jenisAlat.nama, pola: jenisAlat.pola, merek: alat.merek, tipe: alat.tipe, jumlah: alat.jumlah, status: alat.status, hourMeter: alat.hourMeter,
      tarif: jenisAlat.tarif, satuan: jenisAlat.tarifSatuan, minimum: jenisAlat.minPakai, denganOperator: jenisAlat.denganOperator, perlengkapan: jenisAlat.perlengkapan,
    }).from(alat).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId)).where(and(gt(alat.jumlah, 0), sql`${alat.status} <> 'disiapkan' AND NOT (${alat.status} = 'servis' AND ${alat.siapPakaiPada} IS NULL)`)).orderBy(asc(alat.kode)),
    ex.select({ id: kontak.id, nama: kontak.nama, alamat: kontak.alamat }).from(kontak).where(and(eq(kontak.divisi, 'SEWA'), inArray(kontak.tipe, ['pelanggan', 'keduanya']))).orderBy(asc(kontak.nama)),
    ex.select({ id: operatorAlat.id, nama: operatorAlat.nama }).from(operatorAlat).where(eq(operatorAlat.aktif, true)).orderBy(asc(operatorAlat.nama)),
    daftarProyek(ex, { hanyaAktif: true }),
  ]);
  const sku = [...new Set(unit.flatMap((u) => u.perlengkapan.flatMap((p) => p.sku ?? [])))];
  const habisPakai = sku.length ? await ex.select({ sku: inventory.sku, satuan: sql<string>`COALESCE(NULLIF(${inventory.satuanDasar}, ''), 'pcs')` }).from(inventory).where(and(eq(inventory.divisi, 'SEWA'), inArray(inventory.sku, sku))) : [];
  return { unit, pelanggan, operator, proyek: proyekAktif, habisPakai };
}

export async function daftarKontrak(ex: Executor, jenis: 'penawaran' | 'kontrak', lihatTarif: boolean) {
  const rows = await ex.select({ k: kontrakSewa, proyek: proyek.nama }).from(kontrakSewa).leftJoin(proyek, eq(proyek.id, kontrakSewa.proyekId))
    .where(inArray(kontrakSewa.status, jenis === 'penawaran' ? ['penawaran', 'ditolak'] : ['dipesan', 'berjalan', 'selesai', 'batal']))
    .orderBy(sql`CASE ${kontrakSewa.status} WHEN 'berjalan' THEN 0 WHEN 'dipesan' THEN 1 WHEN 'penawaran' THEN 1 ELSE 2 END`, desc(kontrakSewa.createdAt)).limit(300);
  const id = rows.map((r) => r.k.id);
  const unit = id.length ? await ex.select({ u: kontrakUnit, kode: alat.kode }).from(kontrakUnit).innerJoin(alat, eq(alat.id, kontrakUnit.alatId)).where(inArray(kontrakUnit.kontrakId, id)).orderBy(asc(alat.kode)) : [];
  const hari = hariIni();
  return rows.map(({ k, proyek: namaProyek }) => {
    const milik = unit.filter((x) => x.u.kontrakId === k.id);
    const dipakai = milik.filter((x) => x.u.status !== 'batal' || k.status === 'batal' || k.status === 'ditolak');
    return {
      id: k.id, nomor: k.noKontrak ?? k.noPenawaran, status: k.status, pelanggan: k.pelanggan, proyek: namaProyek, mulai: k.mulai, selesai: k.selesai, berlakuSampai: k.berlakuSampai,
      alat: dipakai.map((x) => `${x.kode}${x.u.jumlah > 1 ? ` (${x.u.jumlah})` : ''}`).join(', '), terlambat: milik.some((x) => x.u.status === 'keluar' && x.u.selesai < hari),
      ...(lihatTarif ? { nilai: dipakai.reduce((s, x) => s + perkiraan(x.u, x.u.mulai, x.u.selesai), 0) } : {}),
    };
  });
}

/** Seluruh isi halaman kontrak. */
export async function rincianKontrak(ex: Executor, id: string, lihatTarif: boolean) {
  const [r] = await ex.select({ k: kontrakSewa, proyek: proyek.nama, telepon: kontak.telepon, alamatPelanggan: kontak.alamat }).from(kontrakSewa).innerJoin(kontak, eq(kontak.id, kontrakSewa.kontakId)).leftJoin(proyek, eq(proyek.id, kontrakSewa.proyekId)).where(eq(kontrakSewa.id, id)).limit(1);
  if (!r) return null;
  const { k } = r;
  const barisUnit = await ex.select({ u: kontrakUnit, a: alat, jenis: jenisAlat, operator: operatorAlat.nama, lisensiSampai: operatorAlat.lisensiSampai }).from(kontrakUnit).innerJoin(alat, eq(alat.id, kontrakUnit.alatId)).innerJoin(jenisAlat, eq(jenisAlat.id, alat.jenisId))
    .leftJoin(operatorAlat, eq(operatorAlat.id, kontrakUnit.operatorId)).where(eq(kontrakUnit.kontrakId, id)).orderBy(asc(kontrakUnit.mulai), asc(alat.kode));
  const idUnit = barisUnit.map((x) => x.u.id);
  const [adendum, serah, isiSerah, jam, jadwal] = await Promise.all([
    ex.select().from(adendumSewa).where(eq(adendumSewa.kontrakId, id)).orderBy(asc(adendumSewa.urut)),
    ex.select().from(serahTerima).where(eq(serahTerima.kontrakId, id)).orderBy(asc(serahTerima.pada)),
    ex.select({ su: serahUnit, kode: alat.kode, merek: alat.merek, tipe: alat.tipe }).from(serahUnit).innerJoin(kontrakUnit, eq(kontrakUnit.id, serahUnit.kontrakUnitId)).innerJoin(alat, eq(alat.id, kontrakUnit.alatId)).where(inArray(serahUnit.kontrakUnitId, idUnit)).orderBy(asc(alat.kode)),
    ex.select().from(timesheetSewa).where(inArray(timesheetSewa.kontrakUnitId, idUnit)).orderBy(asc(timesheetSewa.tanggal)),
    ex.select({ id: jadwalKirim.id, noSj: jadwalKirim.noSj, jenis: jadwalKirim.jenis, mulai: jadwalKirim.mulai, truk: jadwalKirim.truk, sopir: jadwalKirim.sopir, status: jadwalKirim.status }).from(jadwalKirim).where(eq(jadwalKirim.kontrakId, id)).orderBy(asc(jadwalKirim.mulai)),
  ]);
  const temuan = isiSerah.length ? await ex.select().from(temuanSewa).where(inArray(temuanSewa.serahUnitId, isiSerah.map((x) => x.su.id))) : [];
  const foto = await daftarFoto(ex, [...serah.map((s) => s.id), ...isiSerah.map((x) => x.su.id), ...temuan.map((t) => t.id)]);
  const fotoDari = (ref: string) => foto.filter((f) => f.refId === ref).map((f) => ({ id: f.id, jenis: f.jenis }));
  const masuk = (unitId: string) => isiSerah.filter((x) => x.su.kontrakUnitId === unitId && serah.find((s) => s.id === x.su.serahId)?.arah === 'masuk');
  const hari = hariIni();
  const servis = k.status === 'dipesan' || k.status === 'berjalan' ? await keadaanServis(ex, { alatId: barisUnit.filter((x) => x.u.tunggal && (x.u.status === 'dipesan' || x.u.status === 'keluar')).map((x) => x.a.id) }) : [];

  const unit = barisUnit.map(({ u, a, jenis, operator, lisensiSampai }) => {
    const kembali = masuk(u.id);
    const { tarif, mobilisasi, demobilisasi, ...umum } = u;
    const s = u.status === 'dipesan' || u.status === 'keluar' ? servis.find((x) => x.id === a.id) : undefined;
    return {
      ...umum, kode: a.kode, jenis: jenis.nama, pola: jenis.pola, merek: a.merek, tipe: a.tipe, noSeri: a.noSeri, tahun: a.tahun, statusAlat: a.status, hourMeter: a.hourMeter, kilometer: a.kilometer, operator, lisensiSampai,
      periksa: jenis.periksa.length ? jenis.periksa : PERIKSA_BAWAAN, sisa: u.jumlah - kembali.reduce((s, x) => s + x.su.jumlah, 0), belumInspeksi: kembali.some((x) => !x.su.inspeksiPada),
      timesheetHariIni: jam.some((t) => t.kontrakUnitId === u.id && t.tanggal === hari), terlambat: u.status === 'keluar' && u.selesai < hari,
      servis: s?.jadwal.length ? { keadaan: s.keadaan, teks: s.jadwal.filter((j) => j.status === s.keadaan).map((j) => `${j.nama} ${j.teks}`).join(', ') } : null,
      ...(lihatTarif ? { tarif, mobilisasi, demobilisasi } : {}),
    };
  });
  const daftarSerah = serah.map((s) => ({
    ...s, foto: fotoDari(s.id),
    unit: isiSerah.filter((x) => x.su.serahId === s.id).map((x) => ({
      ...x.su, kode: x.kode, merek: x.merek, tipe: x.tipe, foto: fotoDari(x.su.id),
      temuan: temuan.filter((t) => t.serahUnitId === x.su.id).map(({ biaya, ...t }) => ({ ...t, foto: fotoDari(t.id), ...(lihatTarif ? { biaya } : {}) })),
    })),
  }));

  const t = await saldoTitipan(ex, id);
  const [rancangan] = await ex.select().from(tagihanSewa).where(and(eq(tagihanSewa.kontrakId, id), eq(tagihanSewa.status, 'rancangan'))).limit(1);
  const terbit = await ex.select({ id: tagihanSewa.id, sampai: tagihanSewa.sampai, akhir: tagihanSewa.akhir, noFaktur: fakturPenjualan.noFaktur, tanggal: fakturPenjualan.tanggal, jatuhTempo: fakturPenjualan.jatuhTempo, total: fakturPenjualan.grandTotal, sisa: fakturPenjualan.sisaPiutang })
    .from(tagihanSewa).innerJoin(fakturPenjualan, eq(fakturPenjualan.noFaktur, tagihanSewa.noFaktur)).where(eq(tagihanSewa.kontrakId, id)).orderBy(asc(tagihanSewa.terbitPada));
  const langkah = langkahBerikut({
    status: k.status, hari, selesai: k.selesai, laporSelesai: k.laporSelesai, kurangDeposit: k.status === 'dipesan' ? Math.max(0, k.deposit - t.deposit) : 0, titipan: t.deposit + t.dimuka, belumLunas: terbit.reduce((s, x) => s + Number(x.sisa), 0), adaRancangan: Boolean(rancangan),
    unit, jamKurang: k.status === 'berjalan' && unit.every((u) => u.status === 'kembali' || u.status === 'batal') && (await timesheetKurang(ex, id)),
  });
  const { deposit, dendaPerHari, material, pasal, ...umum } = k;
  const dasar = {
    ...umum, nomor: k.noKontrak ?? k.noPenawaran, proyek: r.proyek, telepon: r.telepon, alamatPelanggan: r.alamatPelanggan, unit, adendum, serah: daftarSerah, timesheet: jam, jadwal, langkah,
    titipanCukup: k.status !== 'dipesan' || t.deposit >= k.deposit, terlambat: unit.some((u) => u.terlambat),
  };
  if (!lihatTarif) return { ...dasar, uang: null };
  const [pesanan] = k.pesananId ? await ex.select({ id: pesananJual.id, noPesanan: pesananJual.noPesanan }).from(pesananJual).where(eq(pesananJual.id, k.pesananId)).limit(1) : [];
  const titipan = await ex.select().from(titipanSewa).where(eq(titipanSewa.kontrakId, id)).orderBy(asc(titipanSewa.createdAt));
  const pajak = await getPengaturan(ex);
  return {
    ...dasar,
    uang: {
      deposit, dendaPerHari, material, pasal, pesanan: pesanan ?? null, titipan, saldo: t, pajak: { ppn: pajak.sewaPpn, pph23: pajak.sewaPph23 }, perkiraan: barisUnit.filter((x) => x.u.status !== 'batal').reduce((s, x) => s + perkiraan(x.u, x.u.mulai, x.u.selesai), 0),
      tagihan: terbit.map((x) => ({ ...x, total: Number(x.total), sisa: Number(x.sisa) })), rancangan: rancangan ? { id: rancangan.id, sampai: rancangan.sampai, akhir: rancangan.akhir, ...(await isiRancangan(ex, rancangan)) } : null,
    },
  };
}
export type RincianKontrak = NonNullable<Awaited<ReturnType<typeof rincianKontrak>>>;

/** Isi tagihan terbit untuk cetak; baris dan pajaknya dari saat diterbitkan, bukan dihitung ulang. */
export async function tagihanTerbit(ex: Executor, noFaktur: string) {
  const [f] = await ex.select({ t: tagihanSewa, f: fakturPenjualan, noKontrak: kontrakSewa.noKontrak, proyek: proyek.nama }).from(tagihanSewa).innerJoin(fakturPenjualan, eq(fakturPenjualan.noFaktur, tagihanSewa.noFaktur))
    .innerJoin(kontrakSewa, eq(kontrakSewa.id, tagihanSewa.kontrakId)).leftJoin(proyek, eq(proyek.id, kontrakSewa.proyekId)).where(eq(tagihanSewa.noFaktur, noFaktur)).limit(1);
  if (!f) return null;
  const baris = await ex.select({ uraian: tagihanSewaBaris.uraian, qty: tagihanSewaBaris.qty, satuan: tagihanSewaBaris.satuan, harga: tagihanSewaBaris.harga, total: tagihanSewaBaris.total }).from(tagihanSewaBaris).where(eq(tagihanSewaBaris.tagihanId, f.t.id)).orderBy(asc(tagihanSewaBaris.urut));
  return {
    noFaktur, kontrakId: f.t.kontrakId, noKontrak: f.noKontrak, proyek: f.proyek, pelanggan: f.f.pelanggan, alamat: f.f.alamat, tanggal: f.f.tanggal, jatuhTempo: f.f.jatuhTempo, subtotal: Number(f.f.subtotal), ppn: Number(f.f.ppn), pph23: f.f.pph23,
    total: Number(f.f.grandTotal), dibayar: Number(f.f.dibayar), sisa: Number(f.f.sisaPiutang), baris,
  };
}

/** Tagihan sewa dan material yang belum lunas milik satu pelanggan, dalam satu cetakan. */
export async function rekapTagihan(ex: Executor, kontakId: string) {
  const [p] = await ex.select({ nama: kontak.nama, alamat: kontak.alamat, telepon: kontak.telepon }).from(kontak).where(and(eq(kontak.id, kontakId), eq(kontak.divisi, 'SEWA'))).limit(1);
  if (!p) return null;
  const faktur = await ex.select({ noFaktur: fakturPenjualan.noFaktur, tanggal: fakturPenjualan.tanggal, jatuhTempo: fakturPenjualan.jatuhTempo, total: fakturPenjualan.grandTotal, dibayar: fakturPenjualan.dibayar, sisa: fakturPenjualan.sisaPiutang, catatan: fakturPenjualan.catatan, proyek: proyek.nama, sewa: tagihanSewa.id })
    .from(fakturPenjualan).leftJoin(proyek, eq(proyek.id, fakturPenjualan.proyekId)).leftJoin(tagihanSewa, eq(tagihanSewa.noFaktur, fakturPenjualan.noFaktur))
    .where(and(eq(fakturPenjualan.divisi, 'SEWA'), eq(fakturPenjualan.pelangganId, kontakId), sql`${fakturPenjualan.sisaPiutang} > 0`)).orderBy(asc(fakturPenjualan.tanggal));
  return { pelanggan: p, faktur: faktur.map(({ sewa, ...f }) => ({ ...f, jenis: sewa ? 'Sewa alat' : 'Material', total: Number(f.total), dibayar: Number(f.dibayar), sisa: Number(f.sisa) })) };
}

/** Operator, penugasan, dan jam kerjanya bulan ini. Bukan penggajian. */
export async function daftarOperator(ex: Executor, bulan = hariIni().slice(0, 7)) {
  const operator = await ex.select().from(operatorAlat).orderBy(desc(operatorAlat.aktif), asc(operatorAlat.nama));
  const tugas = await ex.select({ operatorId: kontrakUnit.operatorId, kode: alat.kode, mulai: kontrakUnit.mulai, selesai: kontrakUnit.selesai, status: kontrakUnit.status, pelanggan: kontrakSewa.pelanggan, kontrakId: kontrakSewa.id })
    .from(kontrakUnit).innerJoin(alat, eq(alat.id, kontrakUnit.alatId)).innerJoin(kontrakSewa, eq(kontrakSewa.id, kontrakUnit.kontrakId)).where(and(sql`${kontrakUnit.operatorId} IS NOT NULL`, inArray(kontrakUnit.status, ['dipesan', 'keluar']))).orderBy(asc(kontrakUnit.mulai));
  const jam = await ex.select({ nama: sql<string>`lower(${timesheetSewa.operator})`, jam: sql<number>`SUM(${timesheetSewa.jamKerja})::float8` }).from(timesheetSewa).where(sql`to_char(${timesheetSewa.tanggal}, 'YYYY-MM') = ${bulan}`).groupBy(sql`lower(${timesheetSewa.operator})`);
  return operator.map((o) => ({ ...o, jamBulanIni: jam.find((j) => j.nama === o.nama.toLowerCase())?.jam ?? 0, tugas: tugas.filter((x) => x.operatorId === o.id).map(({ operatorId: _o, ...x }) => x) }));
}

/** Papan kirim dan jemput pada satu tanggal, beserta truk dan sopir yang pernah dipakai. */
export async function papanKirim(ex: Executor, tanggal: string) {
  const awal = new Date(`${tanggal}T00:00:00+07:00`), akhir = new Date(awal.getTime() + 86_400_000);
  const jadwal = await ex.select({ j: jadwalKirim, noKontrak: kontrakSewa.noKontrak, pelanggan: kontrakSewa.pelanggan }).from(jadwalKirim).leftJoin(kontrakSewa, eq(kontrakSewa.id, jadwalKirim.kontrakId))
    .where(and(lt(jadwalKirim.mulai, akhir), gt(jadwalKirim.selesai, awal))).orderBy(asc(jadwalKirim.mulai));
  const foto = await daftarFoto(ex, jadwal.map((x) => x.j.id));
  const pernah = async (kolom: typeof jadwalKirim.truk | typeof jadwalKirim.sopir) => (await ex.selectDistinct({ n: kolom }).from(jadwalKirim).orderBy(asc(kolom)).limit(100)).map((x) => x.n);
  const kontrak = await ex.select({ id: kontrakSewa.id, nomor: kontrakSewa.noKontrak, pelanggan: kontrakSewa.pelanggan, alamat: kontrakSewa.alamat, proyek: proyek.nama, status: kontrakSewa.status }).from(kontrakSewa).leftJoin(proyek, eq(proyek.id, kontrakSewa.proyekId))
    .where(inArray(kontrakSewa.status, ['dipesan', 'berjalan'])).orderBy(desc(kontrakSewa.createdAt));
  const isi = kontrak.length ? await ex.select({ kontrakId: kontrakUnit.kontrakId, kode: alat.kode, jumlah: kontrakUnit.jumlah, status: kontrakUnit.status }).from(kontrakUnit).innerJoin(alat, eq(alat.id, kontrakUnit.alatId)).where(inArray(kontrakUnit.kontrakId, kontrak.map((x) => x.id))) : [];
  const muatan = (id: string, status: string) => isi.filter((x) => x.kontrakId === id && x.status === status).map((x) => `${x.kode}${x.jumlah > 1 ? ` ${x.jumlah}` : ''}`).join(', ');
  return {
    jadwal: jadwal.map((x) => ({ ...x.j, noKontrak: x.noKontrak, pelanggan: x.pelanggan, foto: foto.filter((f) => f.refId === x.j.id).map((f) => ({ id: f.id, jenis: f.jenis })) })),
    truk: await pernah(jadwalKirim.truk), sopir: await pernah(jadwalKirim.sopir), kontrak: kontrak.map((x) => ({ ...x, akanKirim: muatan(x.id, 'dipesan'), akanJemput: muatan(x.id, 'keluar') })),
  };
}

/** Pekerjaan sewa yang menunggu, untuk Beranda dan lonceng. Setiap hak hanya menerima barisnya sendiri; tanpa nilai uang. */
export async function pekerjaanSewa(ex: Executor, hak: HakSewa) {
  const hari = hariIni(), besok = geserHari(hari, 1);
  const kerja: { judul: string; isi: string; href: string; genting: boolean }[] = [];
  const bukaKontrak = (id: string) => `/sewa/${id}`;
  if (hak.kirim) {
    const jadwal = await ex.select().from(jadwalKirim).where(and(eq(jadwalKirim.status, 'terjadwal'), lt(jadwalKirim.mulai, new Date(`${besok}T00:00:00+07:00`)))).orderBy(asc(jadwalKirim.mulai)).limit(10);
    for (const j of jadwal) kerja.push({ judul: j.jenis === 'kirim' ? 'Kirim' : 'Jemput', isi: `${j.muatan}, ${j.tujuan}, ${j.truk}`, href: '/jadwal-kirim', genting: j.selesai < new Date() });
  }
  if (hak.lapangan || hak.tarif) {
    const unit = await ex.select({ id: kontrakSewa.id, pelanggan: kontrakSewa.pelanggan, kode: alat.kode, status: kontrakUnit.status, satuan: kontrakUnit.satuan, mulai: kontrakUnit.mulai, selesai: kontrakUnit.selesai, unitId: kontrakUnit.id })
      .from(kontrakUnit).innerJoin(kontrakSewa, eq(kontrakSewa.id, kontrakUnit.kontrakId)).innerJoin(alat, eq(alat.id, kontrakUnit.alatId))
      .where(or(and(eq(kontrakUnit.status, 'dipesan'), lte(kontrakUnit.mulai, hari)), eq(kontrakUnit.status, 'keluar'))).orderBy(asc(kontrakUnit.selesai));
    for (const u of unit.filter((x) => x.status === 'keluar' && x.selesai <= besok).slice(0, 10)) kerja.push({ judul: u.selesai < hari ? 'Alat terlambat kembali' : u.selesai === hari ? 'Alat kembali hari ini' : 'Alat kembali besok', isi: `${u.kode}, ${u.pelanggan}`, href: bukaKontrak(u.id), genting: u.selesai < hari });
    if (hak.lapangan) {
      for (const u of unit.filter((x) => x.status === 'dipesan').slice(0, 10)) kerja.push({ judul: 'Serahkan alat ke penyewa', isi: `${u.kode}, ${u.pelanggan}`, href: bukaKontrak(u.id), genting: u.mulai < hari });
      const jam = unit.filter((x) => x.status === 'keluar' && x.satuan === 'jam');
      const sudah = jam.length ? await ex.select({ id: timesheetSewa.kontrakUnitId }).from(timesheetSewa).where(and(eq(timesheetSewa.tanggal, hari), inArray(timesheetSewa.kontrakUnitId, jam.map((x) => x.unitId)))) : [];
      for (const u of jam.filter((x) => !sudah.some((y) => y.id === x.unitId)).slice(0, 10)) kerja.push({ judul: 'Isi timesheet hari ini', isi: `${u.kode}, ${u.pelanggan}`, href: bukaKontrak(u.id), genting: false });
      const periksa = await ex.select({ id: serahTerima.kontrakId, kode: alat.kode }).from(serahUnit).innerJoin(serahTerima, eq(serahTerima.id, serahUnit.serahId)).innerJoin(kontrakUnit, eq(kontrakUnit.id, serahUnit.kontrakUnitId)).innerJoin(alat, eq(alat.id, kontrakUnit.alatId))
        .where(and(eq(serahTerima.arah, 'masuk'), isNull(serahUnit.inspeksiPada))).limit(10);
      for (const u of periksa) kerja.push({ judul: 'Periksa alat kembali', isi: u.kode, href: bukaKontrak(u.id), genting: false });
    }
  }
  if (hak.servis) {
    const unit = await keadaanServis(ex);
    const di = (u: (typeof unit)[number]) => (u.pelanggan ? `, di ${[u.pelanggan, u.tempat].filter(Boolean).join(', ')}` : '');
    for (const u of unit.filter((x) => x.woId).slice(0, 10)) kerja.push({ judul: 'Selesaikan servis', isi: `${u.kode}, ${u.woNomor}${di(u)}`, href: `/servis/${u.woId}`, genting: false });
    for (const keadaan of ['lewat', 'segera'] as const) {
      for (const u of unit.filter((x) => !x.woId && x.keadaan === keadaan).slice(0, 10)) {
        kerja.push({ judul: keadaan === 'lewat' ? 'Servis lewat' : 'Servis segera', isi: `${u.kode}, ${u.jadwal.filter((j) => j.status === keadaan).map((j) => `${j.nama} ${j.teks}`).join(', ')}${di(u)}`, href: '/servis', genting: keadaan === 'lewat' });
      }
    }
    const meter = unit.filter((x) => x.meterLama || (x.keadaan === 'tanpa-meter' && x.pola === 'unit'));
    if (meter.length) kerja.push({ judul: 'Isi meter alat', isi: meter.slice(0, 5).map((u) => u.kode).join(', '), href: '/servis', genting: false });
  }
  if (hak.tarif) {
    const tawar = await ex.select({ id: kontrakSewa.id, no: kontrakSewa.noPenawaran, pelanggan: kontrakSewa.pelanggan, sampai: kontrakSewa.berlakuSampai }).from(kontrakSewa).where(eq(kontrakSewa.status, 'penawaran')).orderBy(asc(kontrakSewa.createdAt)).limit(5);
    for (const t of tawar) kerja.push({ judul: t.sampai && t.sampai < hari ? 'Penawaran lewat masa berlaku' : 'Penawaran menunggu jawaban', isi: `${t.no}, ${t.pelanggan}`, href: bukaKontrak(t.id), genting: false });
  }
  if (hak.uang) {
    const servis = await ex.select({ id: perintahKerja.id, nomor: perintahKerja.nomor, kode: alat.kode, pelanggan: kontrakSewa.pelanggan }).from(perintahKerja).innerJoin(alat, eq(alat.id, perintahKerja.alatId)).innerJoin(kontrakUnit, eq(kontrakUnit.id, perintahKerja.kontrakUnitId)).innerJoin(kontrakSewa, eq(kontrakSewa.id, kontrakUnit.kontrakId))
      .where(and(eq(kontrakSewa.status, 'berjalan'), eq(perintahKerja.status, 'selesai'), belumDitagih)).orderBy(asc(perintahKerja.selesai)).limit(10);
    for (const s of servis) kerja.push({ judul: 'Tagih servis ke penyewa', isi: `${s.kode}, ${s.nomor}, ${s.pelanggan}`, href: `/servis/${s.id}`, genting: false });
    const tagihan = await ex.select({ id: kontrakSewa.id, no: kontrakSewa.noKontrak, pelanggan: kontrakSewa.pelanggan }).from(tagihanSewa).innerJoin(kontrakSewa, eq(kontrakSewa.id, tagihanSewa.kontrakId)).where(eq(tagihanSewa.status, 'rancangan')).orderBy(asc(tagihanSewa.sampai)).limit(10);
    for (const t of tagihan) kerja.push({ judul: 'Terbitkan tagihan sewa', isi: `${t.no}, ${t.pelanggan}`, href: bukaKontrak(t.id), genting: false });
    const titipan = await ex.select({ id: kontrakSewa.id, no: kontrakSewa.noKontrak, pelanggan: kontrakSewa.pelanggan }).from(kontrakSewa).where(and(eq(kontrakSewa.status, 'dipesan'), gt(kontrakSewa.deposit, 0),
      // Nama tabel ditulis tangan: drizzle menghilangkannya di kueri satu tabel, sehingga id terbaca sebagai t.id
      sql`kontrak_sewa.deposit > COALESCE((SELECT SUM(CASE WHEN t.arah = 'masuk' THEN t.jumlah ELSE -t.jumlah END) FROM titipan_sewa t WHERE t.kontrak_id = kontrak_sewa.id AND t.jenis = 'deposit' AND t.batal_pada IS NULL), 0)`)).orderBy(asc(kontrakSewa.mulai)).limit(10);
    for (const t of titipan) kerja.push({ judul: 'Terima uang titipan', isi: `${t.no}, ${t.pelanggan}`, href: bukaKontrak(t.id), genting: false });
  }
  return kerja;
}

/** Pendapatan sewa per alat, dari tagihan yang sudah terbit. */
export async function pendapatanAlat(ex: Executor, alatId: string): Promise<number> {
  const [r] = await ex.select({ n: sql<number>`COALESCE(SUM(${tagihanSewaBaris.total}), 0)::float8` }).from(tagihanSewaBaris).innerJoin(tagihanSewa, eq(tagihanSewa.id, tagihanSewaBaris.tagihanId)).innerJoin(kontrakUnit, eq(kontrakUnit.id, tagihanSewaBaris.kontrakUnitId))
    .where(and(eq(kontrakUnit.alatId, alatId), eq(tagihanSewa.status, 'terbit'), inArray(tagihanSewaBaris.jenis, ['sewa', 'minimum'])));
  return r.n;
}

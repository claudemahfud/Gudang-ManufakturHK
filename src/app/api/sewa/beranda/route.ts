import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { ROLES_PEMBUKUAN, ROLES_UANG_SEWA, ROLES_WAREHOUSE } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { daftarDokumen } from '@/shared/lib/alat-lihat';
import { tanggalWib } from '@/shared/lib/alat-hitung';
import { ROLE_MEKANIK } from '@/shared/lib/mode';
import { daftarPesanan, stokTua } from '@/shared/lib/material';
import { cabangLihat, ROLES_MATERIAL } from '@/shared/lib/material-api';
import { tulisJumlah, tulisSisa } from '@/shared/lib/material-hitung';
import { PO_STATUS } from '@/shared/lib/po-status';
import { lokasiTerakhir } from '@/shared/lib/pindai';
import { antreanOpname, belumDitempatkan } from '@/shared/lib/rak';
import { cekBersih, periksaBuku } from '@/shared/lib/kunci-buku';
import { ruteSewa } from '@/shared/lib/sewa-api';
import { pekerjaanSewa } from '@/shared/lib/sewa-lihat';
import { hakSewa } from '@/shared/lib/sewa-isian';
import { siapkanTagihanBilaPerlu } from '@/shared/lib/sewa-tagihan';
import { susutkanBilaPerlu } from '@/shared/lib/penyusutan-alat';
import { ringkasanUang } from '@/shared/lib/uang';
import { formatTanggal } from '@/shared/lib/utils';

// Beranda Mode Persewaan: daftar kerja hari ini. Setiap role hanya menerima baris yang menjadi haknya.
interface Kerja { judul: string; isi: string; href: string; genting: boolean }
type Baris = Record<string, unknown>;
const rp = (n: unknown) => `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`;

export const GET = ruteSewa('BERANDA_SEWA', undefined, async ({ user }) => {
  const gudang = punyaRole(user, ROLES_WAREHOUSE);
  const uang = punyaRole(user, ROLES_UANG_SEWA);
  const pimpinan = punyaRole(user, ROLES_PEMBUKUAN);
  const lihatAlat = gudang || uang || punyaRole(user, [ROLE_MEKANIK]);
  const kerja: Kerja[] = [];
  const hari = tanggalWib(new Date());

  if (uang) {
    await susutkanBilaPerlu('SEWA');
    await siapkanTagihanBilaPerlu();
    const angsuran = (await db.execute(sql`
      SELECT h.pemberi, a.ke, a.jatuh_tempo::text AS tempo, (a.pokok + a.bunga)::float8 AS jumlah
      FROM angsuran_alat a JOIN pinjaman_alat h ON h.id = a.pinjaman_id
      WHERE a.dibayar_pada IS NULL AND a.jatuh_tempo <= ${hari}::date + 7 ORDER BY a.jatuh_tempo LIMIT 10`)) as unknown as Baris[];
    for (const a of angsuran) {
      const telat = String(a.tempo) < hari;
      kerja.push({ judul: telat ? 'Angsuran terlambat' : 'Angsuran jatuh tempo', isi: `${a.pemberi} ke-${a.ke}, ${rp(a.jumlah)}, ${formatTanggal(String(a.tempo))}`, href: '/hutang?tab=angsuran', genting: telat });
    }
  }
  kerja.push(...await pekerjaanSewa(db, hakSewa(user)));
  if (pimpinan) {
    const [p] = (await db.execute(sql`
      SELECT (SELECT COUNT(*) FROM pembelian_alat WHERE status = 'diajukan')::int AS tunggu,
             (SELECT COALESCE(SUM(CASE WHEN j.pola = 'jumlah' THEN 1 ELSE r.jumlah END), 0) FROM pembelian_alat_baris r JOIN pembelian_alat b ON b.id = r.pembelian_id JOIN jenis_alat j ON j.id = r.jenis_id WHERE b.status = 'dibukukan')::int
             - (SELECT COUNT(*) FROM alat)::int AS belum_terima`)) as unknown as Baris[];
    if (Number(p.tunggu) > 0) kerja.push({ judul: 'Pembelian alat menunggu persetujuan', isi: `${p.tunggu} pembelian`, href: '/alat?tab=beli', genting: false });
    if (Number(p.belum_terima) > 0) kerja.push({ judul: 'Alat sudah dibeli, belum diterima', isi: `${p.belum_terima} unit`, href: '/alat?tab=beli', genting: false });
  }
  let unit: { tersedia: number; disewa: number; servis: number; belumSiap: number; diLuar: number } | null = null;
  if (lihatAlat) {
    const lokasi = await lokasiTerakhir(db);
    unit = { tersedia: lokasi.filter((u) => u.status === 'tersedia').length, disewa: lokasi.filter((u) => u.status === 'disewa').length, servis: lokasi.filter((u) => u.status === 'servis').length, belumSiap: lokasi.filter((u) => ['disiapkan', 'inspeksi'].includes(u.status)).length, diLuar: lokasi.filter((u) => u.diLuar).length };
    for (const u of lokasi.filter((x) => x.status === 'disiapkan').slice(0, 5)) kerja.push({ judul: 'Siapkan alat', isi: `${u.kode} ${u.jenis}`, href: `/alat/${u.kode}`, genting: false });
    const lama = lokasi.filter((u) => u.lamaTidakDipindai);
    if (lama.length) kerja.push({ judul: 'Lama tidak dipindai', isi: lama.slice(0, 5).map((u) => u.kode).join(', '), href: '/alat?tab=lokasi', genting: true });
    const batas = tanggalWib(new Date(Date.now() + 30 * 86_400_000));
    for (const d of (await daftarDokumen(db)).filter((x) => x.berlakuSampai && x.berlakuSampai <= batas).slice(0, 5)) {
      const mati = d.berlakuSampai! < hari;
      kerja.push({ judul: mati ? 'Surat alat sudah mati' : 'Surat alat hampir habis', isi: `${d.kode} ${d.jenis}, ${formatTanggal(d.berlakuSampai)}`, href: `/alat/${d.kode}`, genting: mati });
    }
  }
  if (gudang) {
    const cabang = user?.cabang || 'Pusat';
    const belum = await belumDitempatkan(db, cabang);
    if (belum.length) kerja.push({ judul: 'Barang belum ditempatkan di rak', isi: `${belum.length} barang`, href: '/rak?tab=tempat', genting: false });
    const [hitung] = await antreanOpname(db, cabang, 1);
    if (hitung && (!hitung.terakhir || hitung.terakhir.slice(0, 10) < tanggalWib(new Date(Date.now() - 30 * 86_400_000)))) kerja.push({ judul: 'Hitung isi rak', isi: hitung.kode, href: '/rak?tab=opname', genting: false });
  }
  if (pimpinan) {
    const [n] = (await db.execute(sql`SELECT COUNT(*)::int AS n FROM diskon_request WHERE divisi = 'SEWA' AND status = 'pending'`)) as unknown as Baris[];
    if (Number(n.n) > 0) kerja.push({ judul: 'Pengajuan harga menunggu', isi: `${n.n} pengajuan`, href: '/pengajuan-diskon', genting: false });
    const beda = (await periksaBuku(db, 'SEWA')).filter((c) => !cekBersih([c]));
    if (beda.length) kerja.push({ judul: 'Buku tidak cocok dengan rinciannya', isi: beda.map((c) => c.nama).join(', '), href: '/jurnal', genting: true });
  }
  if (punyaRole(user, ROLES_MATERIAL)) {
    const kirim = (await daftarPesanan(db, { cabang: cabangLihat(user) })).filter((p) => p.status === 'menunggu' || p.status === 'sebagian');
    for (const p of kirim.slice(-5)) kerja.push({ judul: 'Kirim pesanan', isi: `${p.pelanggan}: ${p.baris.filter((b) => b.sisa > 0).map((b) => `${b.namaBarang} ${tulisSisa(b.sisa, b.satuan, b.isi, b.dasar)}`).join(', ')}`, href: '/barang-keluar?tab=pesanan', genting: false });
  }
  if (gudang || uang) {
    const cabang = cabangLihat(user);
    const [po] = (await db.execute(sql`SELECT COUNT(*)::int AS n FROM po_loading WHERE divisi = 'SEWA' AND status IN (${PO_STATUS.PROSES}, ${PO_STATUS.SEBAGIAN}) AND (${cabang}::text IS NULL OR cabang = ${cabang})`)) as unknown as Baris[];
    if (Number(po.n) > 0) kerja.push({ judul: 'PO belum datang', isi: `${po.n} PO`, href: '/barang-masuk?tab=po', genting: false });
    for (const t of (await stokTua(db)).slice(0, 5)) kerja.push({ judul: t.lewat ? 'Stok lewat umur' : 'Stok hampir lewat umur', isi: `${t.namaBarang} ${tulisJumlah(t.lewat || t.waspada, t.satuan)}`, href: '/stok-kritis', genting: t.lewat > 0 });
  }
  const r = uang ? await ringkasanUang(db) : null;
  return { kerja: kerja.sort((a, b) => Number(b.genting) - Number(a.genting)), unit, uang: r };
});

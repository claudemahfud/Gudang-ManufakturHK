import { NextRequest, NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { requireAuthRole, ROLES_FINANCE, ROLES_PEMBUKUAN, ROLES_PENYETOR, ROLES_UANG_SEWA, ROLES_WAREHOUSE, tolakMode } from '@/shared/lib/auth/rbac';
import { saldoSales } from '@/shared/lib/setoran';
import { cekFinancePusat } from '@/shared/lib/jurnal';
import { daftarTransferSales } from '@/shared/lib/verifikasi-transfer';
import { punyaRole } from '@/shared/lib/auth/roles';
import { PO_STATUS } from '@/shared/lib/po-status';
import { ROUTES } from '@/router/routes';
import { modeDiizinkan } from '@/shared/lib/mode';
import { pekerjaanSewa } from '@/shared/lib/sewa-lihat';
import { hakSewa } from '@/shared/lib/sewa-isian';
import { susutkanBilaPerlu } from '@/shared/lib/penyusutan-alat';

// ============================================================
// API: Notifikasi lonceng header
// GET /api/notifikasi?divisi=MANUFAKTUR|FNB
// Dihitung langsung dari data (tanpa tabel antrean): stok kritis, PO menunggu,
// piutang & hutang jatuh tempo, pengajuan diskon menunggu. Isi mengikuti role.
// ============================================================

type Notif = {
  id: string; // kunci stabil: berubah bila isinya berubah, dipakai penanda "sudah dilihat"
  tipe: 'warning' | 'error' | 'info';
  judul: string;
  pesan: string;
  href: string;
  waktu: string | null;
};

type Baris = Record<string, unknown>;
const rp = (n: unknown) => `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`;

export async function GET(req: NextRequest) {
  const auth = await requireAuthRole();
  if (!auth.authorized) return auth.response;
  const user = auth.user;

  const divisi = modeDiizinkan(auth.user, new URL(req.url).searchParams.get('divisi'));
  if (!divisi) return tolakMode();
  await susutkanBilaPerlu(divisi);
  const daftar: Notif[] = [];

  try {
    if (punyaRole(user, ROLES_WAREHOUSE)) {
      const [k] = (await db.execute(sql`
        SELECT COUNT(*)::int AS n,
               COUNT(*) FILTER (WHERE stok <= 0)::int AS habis,
               string_agg(nama_barang, ', ' ORDER BY stok) FILTER (WHERE rn <= 3) AS contoh
        FROM (SELECT nama_barang, stok, ROW_NUMBER() OVER (ORDER BY stok) AS rn
              FROM inventory
              WHERE divisi = ${divisi} AND stok <= COALESCE(stok_minimum, 10)) t
      `)) as unknown as Baris[];
      const n = Number(k?.n) || 0;
      if (n > 0) {
        daftar.push({
          id: `stok:${n}:${k.habis}`,
          tipe: Number(k.habis) > 0 ? 'error' : 'warning',
          judul: `${n} barang stok kritis`,
          pesan: `${Number(k.habis) > 0 ? `${k.habis} habis. ` : ''}${k.contoh ?? ''}`,
          href: ROUTES.STOK_KRITIS,
          waktu: null,
        });
      }

      // PO lama tidak mencatat Mode-nya, jadi Mode selain Persewaan melihat daftar yang sama
      const [po] = (await db.execute(sql`
        SELECT COUNT(*)::int AS n, MIN(tanggal) AS tertua
        FROM po_loading WHERE status IN (${PO_STATUS.PROSES}, ${PO_STATUS.SEBAGIAN}) AND (divisi = 'SEWA') = ${divisi === 'SEWA'}
      `)) as unknown as Baris[];
      if (Number(po?.n) > 0) {
        daftar.push({
          id: `po:${po.n}`,
          tipe: 'info',
          judul: `${po.n} PO menunggu barang datang`,
          pesan: 'Terima barang lewat Barang Masuk saat armada tiba.',
          href: divisi === 'SEWA' ? '/barang-masuk?tab=po' : ROUTES.PO_LOADING,
          waktu: po.tertua ? new Date(String(po.tertua)).toISOString() : null,
        });
      }
    }

    if (punyaRole(user, ROLES_FINANCE)) {
      const [pt] = (await db.execute(sql`
        SELECT COUNT(*)::int AS n,
               COUNT(*) FILTER (WHERE jatuh_tempo < now())::int AS lewat,
               COALESCE(SUM(sisa_piutang), 0) AS total
        FROM faktur_penjualan
        WHERE divisi = ${divisi} AND sisa_piutang > 0
          AND jatuh_tempo IS NOT NULL AND jatuh_tempo < now() + interval '3 days'
      `)) as unknown as Baris[];
      if (Number(pt?.n) > 0) {
        daftar.push({
          id: `piutang:${pt.n}:${pt.lewat}:${pt.total}`,
          tipe: Number(pt.lewat) > 0 ? 'error' : 'warning',
          judul: `${pt.n} piutang jatuh tempo`,
          pesan: `${Number(pt.lewat) > 0 ? `${pt.lewat} sudah lewat tempo. ` : ''}Total ${rp(pt.total)}`,
          href: ROUTES.PIUTANG,
          waktu: null,
        });
      }
    }

    if (divisi === 'SEWA') {
      for (const k of (await pekerjaanSewa(db, hakSewa(user))).filter((x) => x.genting)) daftar.push({ id: `sewa:${k.judul}:${k.isi}`, tipe: 'error', judul: k.judul, pesan: k.isi, href: k.href, waktu: null });
    }
    if (divisi === 'SEWA' && punyaRole(user, ROLES_UANG_SEWA)) {
      const [ag] = (await db.execute(sql`
        SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE jatuh_tempo < hari)::int AS lewat, COALESCE(SUM(pokok + bunga), 0) AS total
        FROM angsuran_alat, (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS hari) h
        WHERE dibayar_pada IS NULL AND jatuh_tempo <= hari + 7
      `)) as unknown as Baris[];
      if (Number(ag?.n) > 0) {
        daftar.push({
          id: `angsuran:${ag.n}:${ag.lewat}:${ag.total}`,
          tipe: Number(ag.lewat) > 0 ? 'error' : 'warning',
          judul: `${ag.n} angsuran alat jatuh tempo`,
          pesan: `${Number(ag.lewat) > 0 ? `${ag.lewat} sudah terlambat. ` : ''}Total ${rp(ag.total)}`,
          href: '/hutang?tab=angsuran',
          waktu: null,
        });
      }
    }

    // Hutang suplier dikelola pembukuan (Direktur Utama & Manager); di Persewaan juga Finance
    if (punyaRole(user, divisi === 'SEWA' ? ROLES_UANG_SEWA : ROLES_PEMBUKUAN)) {
      const [ht] = (await db.execute(sql`
        SELECT COUNT(*)::int AS n,
               COUNT(*) FILTER (WHERE jatuh_tempo < now())::int AS lewat,
               COALESCE(SUM(sisa_hutang), 0) AS total
        FROM hutang_supplier
        WHERE divisi = ${divisi} AND sisa_hutang > 0 AND lower(status) <> 'lunas'
          AND jatuh_tempo IS NOT NULL AND jatuh_tempo < now() + interval '3 days'
      `)) as unknown as Baris[];
      if (Number(ht?.n) > 0) {
        daftar.push({
          id: `hutang:${ht.n}:${ht.lewat}:${ht.total}`,
          tipe: Number(ht.lewat) > 0 ? 'error' : 'warning',
          judul: `${ht.n} hutang suplier jatuh tempo`,
          pesan: `${Number(ht.lewat) > 0 ? `${ht.lewat} sudah lewat tempo. ` : ''}Total ${rp(ht.total)}`,
          href: '/hutang',
          waktu: null,
        });
      }
    }

    // Setoran: Finance Pusat melihat yang menunggu konfirmasi; penyetor melihat kas yang belum disetor
    const financePusat = await cekFinancePusat(db, user?.username);
    if (financePusat) {
      const [st] = (await db.execute(sql`
        SELECT COUNT(*)::int AS n, COALESCE(SUM(jumlah), 0) AS total, MAX(created_at) AS terbaru
        FROM setoran_sales WHERE status = 'menunggu' AND divisi = ${divisi}
      `)) as unknown as Baris[];
      if (Number(st?.n) > 0) {
        daftar.push({
          id: `setoran:${st.n}:${st.total}`,
          tipe: 'warning',
          judul: `${st.n} setoran menunggu konfirmasi`,
          pesan: `Total ${rp(st.total)}. Cek uangnya lalu konfirmasi.`,
          href: '/setoran',
          waktu: st.terbaru ? new Date(String(st.terbaru)).toISOString() : null,
        });
      }
    }
    if (financePusat) {
      const lama = (await daftarTransferSales(db, divisi)).filter((t) => t.umurHari >= 1);
      if (lama.length > 0) {
        const total = lama.reduce((s, t) => s + t.jumlah, 0);
        daftar.push({
          id: `verif:${lama.length}:${total}`,
          tipe: 'warning',
          judul: `${lama.length} transfer penjualan belum dicek > 1 hari`,
          pesan: `Total ${rp(total)}. Cocokkan dengan mutasi rekening.`,
          href: '/setoran',
          waktu: null,
        });
      }
    }
    const direkturUtama = punyaRole(user, ['Direktur Utama']);
    if (financePusat || direkturUtama) {
      // Finance Pusat: milik orang lain. Direktur Utama: hanya milik Finance Pusat.
      const saya = String(user?.username ?? '');
      const lingkup = financePusat
        ? sql`username IS DISTINCT FROM ${saya}`
        : sql`username IN (SELECT u.username FROM users u WHERE u.role = 'Finance & Accounting' AND COALESCE(NULLIF(u.cabang, ''), 'Pusat') = 'Pusat' AND u.username <> ${saya})`;
      const [bop] = (await db.execute(sql`
        SELECT COUNT(*) FILTER (WHERE status = 'menunggu')::int AS tunggu,
               COUNT(*) FILTER (WHERE status = 'disetujui' AND sumber = 'pribadi')::int AS ganti,
               COALESCE(SUM(jumlah) FILTER (WHERE status = 'menunggu'), 0) AS total_tunggu,
               COALESCE(SUM(jumlah) FILTER (WHERE status = 'disetujui' AND sumber = 'pribadi'), 0) AS total_ganti
        FROM biaya_operasional WHERE divisi = ${divisi} AND ${lingkup}
      `)) as unknown as Baris[];
      if (Number(bop?.tunggu) > 0) {
        daftar.push({ id: `biaya:${bop.tunggu}:${bop.total_tunggu}`, tipe: 'warning', judul: `${bop.tunggu} biaya operasional menunggu persetujuan`, pesan: `Total ${rp(bop.total_tunggu)}. Cek nota fisik dan fotonya.`, href: '/laporan-operasional', waktu: null });
      }
      if (Number(bop?.ganti) > 0) {
        daftar.push({ id: `reimburse:${bop.ganti}:${bop.total_ganti}`, tipe: 'warning', judul: `${bop.ganti} reimburse belum dibayar`, pesan: `Total ${rp(bop.total_ganti)}.`, href: '/laporan-operasional', waktu: null });
      }
    }
    if (!financePusat && punyaRole(user, ROLES_PENYETOR) && user?.username) {
      const [s] = await saldoSales(db, divisi, String(user.username));
      if (s && s.tersedia > 0) {
        daftar.push({
          id: `kassales:${Math.round(s.tersedia)}`,
          tipe: 'info',
          judul: 'Kas belum disetor ke Finance Pusat',
          pesan: `Rp ${Math.round(s.tersedia).toLocaleString('id-ID')} masih di tangan Anda. Setor lewat menu Setoran ke Finance.`,
          href: '/setoran',
          waktu: null,
        });
      }
    }

    if (punyaRole(user, ['Administrator', 'Direktur Utama', 'Manager', 'Manager Umum', ...(divisi === 'SEWA' ? [] : ['Admin Salesman' as const])])) {
      const [dk] = (await db.execute(sql`
        SELECT COUNT(*)::int AS n, MAX(created_at) AS terbaru
        FROM diskon_request WHERE status = 'pending' AND (divisi = 'SEWA') = ${divisi === 'SEWA'}
      `)) as unknown as Baris[];
      if (Number(dk?.n) > 0) {
        daftar.push({
          id: `diskon:${dk.n}:${dk.terbaru}`,
          tipe: 'info',
          judul: `${dk.n} pengajuan ${divisi === 'SEWA' ? 'harga' : 'diskon'} menunggu`,
          pesan: 'Setujui atau tolak pengajuan dari salesman.',
          href: ROUTES.PENGAJUAN_DISKON,
          waktu: dk.terbaru ? new Date(String(dk.terbaru)).toISOString() : null,
        });
      }
    }

    return NextResponse.json({ success: true, data: daftar });
  } catch (error) {
    console.error('Error GET /api/notifikasi:', error);
    return NextResponse.json({ success: false, message: 'Gagal memuat notifikasi' }, { status: 500 });
  }
}

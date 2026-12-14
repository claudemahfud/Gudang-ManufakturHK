import { NextResponse } from 'next/server';
import { and, asc, desc, gt, ilike, or, inArray, sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { fakturPenjualan, piutangMutasi } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_FINANCE, denganUmkm, tolakMode } from '@/shared/lib/auth/rbac';
import { errorResponse } from '@/shared/lib/stock';
import { hariTerlambat } from '@/shared/lib/piutang';
import { modeSaringan } from '@/shared/lib/mode';

// ============================================================
// API: GET /api/piutang?q=&semua=1
// Daftar faktur penjualan yang masih punya sisa piutang (semua=1: termasuk lunas),
// plus ringkasan umur piutang (aging) dari jatuh tempo.
// ============================================================

export async function GET(req: Request) {
  try {
    const authResult = await requireAuthRole(denganUmkm(ROLES_FINANCE));
    if (!authResult.authorized) return authResult.response;

    const { searchParams } = new URL(req.url);
    const q = searchParams.get('q')?.trim();
    const semua = searchParams.get('semua') === '1';
    // Tanpa pilihan Mode = MANUFAKTUR + FNB; bon UMKM hanya muncul bila diminta oleh yang berhak
    const modes = modeSaringan(authResult.user, searchParams.get('divisi'));
    if (!modes) return tolakMode();

    const filter = and(
      inArray(fakturPenjualan.divisi, modes),
      semua ? undefined : gt(fakturPenjualan.sisaPiutang, '0'),
      q ? or(ilike(fakturPenjualan.pelanggan, `%${q}%`), ilike(fakturPenjualan.noFaktur, `%${q}%`)) : undefined
    );
    const rows = await db
      .select()
      .from(fakturPenjualan)
      .where(filter)
      .orderBy(asc(fakturPenjualan.jatuhTempo), desc(fakturPenjualan.tanggal))
      .limit(500);

    // Persewaan: PPh 23 yang masih bisa dilunasi dengan bukti potong
    const berpph = rows.filter((r) => r.pph23 > 0).map((r) => r.noFaktur);
    const dipotong = berpph.length
      ? await db.select({ noFaktur: piutangMutasi.noFaktur, n: sql<number>`SUM(CASE WHEN ${piutangMutasi.jenis} = 'bayar' THEN ${piutangMutasi.pph23} ELSE -${piutangMutasi.pph23} END)::float8` })
          .from(piutangMutasi).where(and(inArray(piutangMutasi.noFaktur, berpph), inArray(piutangMutasi.jenis, ['bayar', 'batal_bayar']))).groupBy(piutangMutasi.noFaktur)
      : [];

    const umur = { belumJatuhTempo: 0, terlambat1_30: 0, terlambat31_60: 0, terlambatLebih60: 0 };
    let totalPiutang = 0;
    let jatuhTempo7Hari = 0;
    let jumlahTerlambat = 0;
    let jumlahFaktur = 0;

    const data = rows.map((r) => {
      const sisa = Number(r.sisaPiutang) || 0;
      const telat = hariTerlambat(r.jatuhTempo);
      if (sisa > 0) {
        jumlahFaktur++;
        totalPiutang += sisa;
        if (telat === null || telat <= 0) {
          umur.belumJatuhTempo += sisa;
          if (telat !== null && telat >= -7) jatuhTempo7Hari += sisa;
        } else {
          jumlahTerlambat++;
          if (telat <= 30) umur.terlambat1_30 += sisa;
          else if (telat <= 60) umur.terlambat31_60 += sisa;
          else umur.terlambatLebih60 += sisa;
        }
      }
      return { ...r, hariTerlambat: telat, pph23Sisa: r.pph23 - (dipotong.find((d) => d.noFaktur === r.noFaktur)?.n ?? 0) };
    });

    return NextResponse.json({
      success: true,
      data,
      ringkasan: { totalPiutang, jatuhTempo7Hari, jumlahTerlambat, jumlahFaktur, umur },
    });
  } catch (err) {
    return errorResponse(err, 'PIUTANG_GET');
  }
}

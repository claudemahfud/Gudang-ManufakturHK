import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { requireUmkm } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import { batalMutasiUang, catatMutasiUang, peringatanSaldo, riwayatUang, saldoUang, type AkunUang, type JenisMutasi } from '@/shared/lib/uang-umkm';

// Uang Mode UMKM.
// GET ?akun=tunai|transfer|qris : saldo ketiganya + riwayat satu saldo
// POST {jenis: modal|prive|pindah, dari?, ke?, jumlah, tanggal?, keterangan?} | {batalkan: jurnalId}

export async function GET(req: Request) {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const q = new URL(req.url).searchParams.get('akun');
    const akun: AkunUang = q === 'transfer' || q === 'qris' ? q : 'tunai';
    const [saldo, riwayat] = await Promise.all([saldoUang(db), riwayatUang(db, akun)]);
    return NextResponse.json({ success: true, data: { saldo, riwayat, peringatan: peringatanSaldo(saldo) } });
  } catch (err) {
    return errorResponse(err, 'UANG_GET');
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const body = await req.json();
    const user = auth.user?.name || auth.user?.username || 'System';

    if (body.batalkan) {
      if (typeof body.batalkan !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.batalkan)) throw new BusinessError('Catatan tidak ditemukan', 404);
      await db.transaction((tx) => batalMutasiUang(tx, body.batalkan, user));
      return NextResponse.json({ success: true, message: 'Catatan dibatalkan' });
    }

    await db.transaction((tx) =>
      catatMutasiUang(tx, {
        jenis: body.jenis as JenisMutasi,
        dari: body.dari,
        ke: body.ke,
        jumlah: Number(body.jumlah),
        tanggal: body.tanggal ? new Date(`${String(body.tanggal).slice(0, 10)}T12:00:00+07:00`) : new Date(),
        keterangan: typeof body.keterangan === 'string' ? body.keterangan : null,
        user,
      })
    );
    return NextResponse.json({ success: true, message: peringatanSaldo(await saldoUang(db)) ?? 'Tersimpan' }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'UANG_POST');
  }
}

import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { requireSewa, requireUmkm, ROLES_PEMBUKUAN, ROLES_UANG_SEWA } from '@/shared/lib/auth/rbac';
import { punyaRole } from '@/shared/lib/auth/roles';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import { batalMutasiUang, catatMutasiUang, peringatanSaldo, ringkasanUang, riwayatUang, saldoUang, type AkunUang, type JenisMutasi } from '@/shared/lib/uang';

// Uang Mode UMKM dan Persewaan (divisi=SEWA; selain itu UMKM).
// GET ?akun=tunai|transfer|qris : saldo ketiganya + riwayat satu saldo (+ ringkasan di Persewaan)
// POST {jenis: modal|prive|pindah, dari?, ke?, jumlah, tanggal?, keterangan?} | {batalkan: jurnalId}

const penjaga = (mode: 'SEWA' | 'UMKM') => (mode === 'SEWA' ? requireSewa(ROLES_UANG_SEWA) : requireUmkm());

export async function GET(req: Request) {
  try {
    const param = new URL(req.url).searchParams;
    const mode = param.get('divisi') === 'SEWA' ? 'SEWA' : 'UMKM';
    const auth = await penjaga(mode);
    if (!auth.authorized) return auth.response;
    const q = param.get('akun');
    const akun: AkunUang = q === 'transfer' || q === 'qris' ? q : 'tunai';
    const [saldo, riwayat, ringkasan] = await Promise.all([saldoUang(db, mode), riwayatUang(db, mode, akun), mode === 'SEWA' ? ringkasanUang(db) : null]);
    const bolehModal = mode === 'UMKM' || punyaRole(auth.user, ROLES_PEMBUKUAN);
    return NextResponse.json({ success: true, data: { saldo, riwayat, ringkasan, bolehModal, peringatan: peringatanSaldo(saldo) } });
  } catch (err) {
    return errorResponse(err, 'UANG_GET');
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const mode = body?.divisi === 'SEWA' ? 'SEWA' : 'UMKM';
    const auth = await penjaga(mode);
    if (!auth.authorized) return auth.response;
    const user = auth.user?.name || auth.user?.username || 'System';
    // Modal dan ambil pribadi di Persewaan: hanya Direktur Utama & Manager
    const hanyaPindah = mode === 'SEWA' && !punyaRole(auth.user, ROLES_PEMBUKUAN);

    if (body.batalkan) {
      if (typeof body.batalkan !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.batalkan)) throw new BusinessError('Catatan tidak ditemukan', 404);
      await db.transaction((tx) => batalMutasiUang(tx, mode, body.batalkan, user, hanyaPindah));
      return NextResponse.json({ success: true, message: 'Catatan dibatalkan' });
    }
    if (hanyaPindah && body.jenis !== 'pindah') throw new BusinessError('Hanya Direktur Utama dan Manager yang boleh mencatat modal atau ambil pribadi', 403);

    await db.transaction((tx) =>
      catatMutasiUang(tx, {
        mode,
        jenis: body.jenis as JenisMutasi,
        dari: body.dari,
        ke: body.ke,
        jumlah: Number(body.jumlah),
        tanggal: body.tanggal ? new Date(`${String(body.tanggal).slice(0, 10)}T12:00:00+07:00`) : new Date(),
        keterangan: typeof body.keterangan === 'string' ? body.keterangan : null,
        user,
      })
    );
    return NextResponse.json({ success: true, message: peringatanSaldo(await saldoUang(db, mode)) ?? 'Tersimpan' }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'UANG_POST');
  }
}

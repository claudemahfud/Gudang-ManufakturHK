import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { requireUmkm } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse, normalizeSku } from '@/shared/lib/stock';
import {
  batalSaldoAwal, daftarSaldoAwal, saldoAwalBon, saldoAwalHutang, saldoAwalSelesai, saldoAwalStok, saldoAwalUang, tandaiSaldoAwal,
} from '@/shared/lib/uang-umkm';

// Saldo Awal Mode UMKM.
// GET daftar isian + tanda selesai
// POST {jenis: 'stok'|'uang'|'hutang'|'bon', ...} | {batalkan: id} | {selesai: boolean}

const tanggal = (v: unknown) => (typeof v === 'string' && v ? new Date(`${v.slice(0, 10)}T12:00:00+07:00`) : null);
const teks = (v: unknown) => (typeof v === 'string' ? v : '');

export async function GET() {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const [items, selesai] = await Promise.all([daftarSaldoAwal(db), saldoAwalSelesai(db)]);
    return NextResponse.json({ success: true, data: { items, selesai } });
  } catch (err) {
    return errorResponse(err, 'SALDO_AWAL_GET');
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const body = await req.json();
    const user = auth.user?.name || auth.user?.username || 'System';

    await db.transaction(async (tx) => {
      if (body.batalkan) {
        if (typeof body.batalkan !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.batalkan)) throw new BusinessError('Catatan tidak ditemukan', 404);
        await batalSaldoAwal(tx, body.batalkan, user);
        return;
      }
      if (typeof body.selesai === 'boolean') return tandaiSaldoAwal(tx, body.selesai, user);
      if (body.jenis === 'stok') {
        await saldoAwalStok(tx, { sku: normalizeSku(body.sku), qtyPcs: Number(body.qtyPcs), hargaBeliPcs: Number(body.hargaBeliPcs), user });
      } else if (body.jenis === 'uang') {
        await saldoAwalUang(tx, { akun: body.akun, jumlah: Number(body.jumlah), user });
      } else if (body.jenis === 'hutang') {
        await saldoAwalHutang(tx, { supplier: teks(body.nama), jumlah: Number(body.jumlah), tanggal: tanggal(body.tanggal) ?? new Date(), jatuhTempo: tanggal(body.jatuhTempo), user });
      } else if (body.jenis === 'bon') {
        await saldoAwalBon(tx, { pelanggan: teks(body.nama), telepon: teks(body.telepon) || null, jumlah: Number(body.jumlah), tanggal: tanggal(body.tanggal) ?? new Date(), jatuhTempo: tanggal(body.jatuhTempo), user });
      } else {
        throw new BusinessError('Jenis saldo awal tidak dikenal');
      }
    });
    return NextResponse.json({ success: true, message: 'Tersimpan' }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'SALDO_AWAL_POST');
  }
}

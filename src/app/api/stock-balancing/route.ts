import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { requireUmkm } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse, normalizeSku } from '@/shared/lib/stock';
import { batalBalancing, riwayatBalancing, simpanBalancing, type ItemBalancing } from '@/shared/lib/stock-balancing';
import { alasanDari } from '@/shared/lib/stock-balancing-aturan';
import { akhirHariWib, awalHariWib } from '@/shared/lib/laporan-keuangan';

// Stock Balancing Mode UMKM.
// GET ?dari=&sampai=&sku=  riwayat
// POST {items:[{sku, stokTercatat, aktualPcs, alasan, keterangan}]}  (409 bila stok berubah)
// POST {batalkan: sesiId}

const POLA_TGL = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const q = new URL(req.url).searchParams;
    const dari = q.get('dari') ?? '';
    const sampai = q.get('sampai') ?? '';
    const data = await riwayatBalancing(
      POLA_TGL.test(dari) ? awalHariWib(dari) : null,
      POLA_TGL.test(sampai) ? akhirHariWib(sampai) : null,
      normalizeSku(q.get('sku')) || null
    );
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return errorResponse(err, 'BALANCING_GET');
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireUmkm();
    if (!auth.authorized) return auth.response;
    const body = await req.json();
    const user = auth.user?.name || auth.user?.username || 'System';

    if (body.batalkan) {
      if (typeof body.batalkan !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.batalkan)) throw new BusinessError('Hitungan tidak ditemukan', 404);
      const data = await db.transaction((tx) => batalBalancing(tx, body.batalkan, user));
      return NextResponse.json({ success: true, data, message: 'Hitungan dibatalkan' });
    }

    const mentah: Record<string, unknown>[] = Array.isArray(body.items) ? body.items : [];
    const items: ItemBalancing[] = mentah.map((i) => {
      // angka kosong tidak boleh diam-diam menjadi 0: stok bisa terhapus
      if (typeof i?.aktualPcs !== 'number' || typeof i?.stokTercatat !== 'number') throw new BusinessError('Jumlah aktual setiap barang wajib diisi');
      return {
        sku: normalizeSku(i.sku),
        stokTercatat: i.stokTercatat,
        aktualPcs: i.aktualPcs,
        alasan: alasanDari(i.alasan),
        keterangan: typeof i.keterangan === 'string' ? i.keterangan.trim() || null : null,
      };
    });
    const data = await db.transaction((tx) => simpanBalancing(tx, { items, user }));
    return NextResponse.json({ success: true, data, message: 'Stok disesuaikan' }, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'BALANCING_POST');
  }
}

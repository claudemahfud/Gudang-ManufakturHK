import { NextResponse } from 'next/server';
import { desc, eq, or } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { cashOpname } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_POS } from '@/shared/lib/auth/rbac';
import { roleUtamaDi } from '@/shared/lib/auth/roles';
import { BusinessError, errorResponse, resolveCabang } from '@/shared/lib/stock';
import { bukaShift, daftarTerbuka, omsetShift, pettyCash, tutupShift } from '@/shared/lib/shift-kasir';

// ============================================================
// API: /api/fnb/cash-opname — shift kasir (buka, tutup) dan riwayatnya.
// Kasir hanya melihat miliknya; pimpinan melihat semua dan boleh menutup shift akun lain.
// ============================================================

const PIMPINAN = ['Administrator', 'Direktur Utama', 'Manager', 'Manager Umum'];

export async function GET(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_POS);
    if (!auth.authorized) return auth.response;
    const { user } = auth;
    const petty = await pettyCash(db, resolveCabang(user, new URL(req.url).searchParams.get('cabang')));

    // data lama menyimpan nama di created_by, shift menyimpan username
    const nama = user.name || user.username;
    const milik = roleUtamaDi(user, PIMPINAN)
      ? undefined
      : or(eq(cashOpname.createdBy, user.username), eq(cashOpname.createdBy, nama), eq(cashOpname.kasir, nama));
    const list = await db.select().from(cashOpname).where(milik).orderBy(desc(cashOpname.tanggal)).limit(100);
    const terbuka = await Promise.all(
      (await daftarTerbuka(db, milik)).map(async (s) => ({ ...s, milikSaya: s.createdBy === user.username, omset: await omsetShift(db, s.id) }))
    );

    const awalHari = new Date();
    awalHari.setHours(0, 0, 0, 0);
    const hariIni = list.filter((i) => new Date(i.tanggal) >= awalHari);

    return NextResponse.json({
      success: true,
      data: list,
      terbuka,
      petty,
      pimpinan: roleUtamaDi(user, PIMPINAN),
      summary: {
        totalSesiHariIni: hariIni.length,
        totalSelisihHariIni: hariIni.reduce((s, c) => s + Number(c.selisih || 0), 0),
      },
    });
  } catch (err) {
    return errorResponse(err, 'SHIFT_GET');
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuthRole(ROLES_POS);
    if (!auth.authorized) return auth.response;
    const { user } = auth;
    const body = await req.json();

    if (body?.aksi === 'buka') {
      const cabang = resolveCabang(user, body.cabang);
      const row = await db.transaction(async (tx) => {
        // Petty cash selalu sama: kasir tidak bisa mengubahnya; hanya pimpinan (atau shift pertama di cabang)
        const petty = await pettyCash(tx, cabang);
        return bukaShift(tx, {
          username: user.username,
          nama: user.name || user.username,
          cabang,
          shift: String(body.shift ?? ''),
          kasAwal: petty !== null && !roleUtamaDi(user, PIMPINAN) ? petty : Number(body.kasAwal),
        });
      });
      return NextResponse.json({ success: true, data: row, message: 'Shift dibuka' }, { status: 201 });
    }

    if (body?.aksi === 'tutup') {
      const id = String(body.id ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BusinessError('Shift tidak ditemukan', 404);
      if (body.kasFisik === '' || body.kasFisik === null || body.kasFisik === undefined) throw new BusinessError('Uang fisik di laci wajib diisi');
      const row = await db.transaction((tx) =>
        tutupShift(tx, {
          id,
          username: user.username,
          pimpinan: roleUtamaDi(user, PIMPINAN),
          kasFisik: Number(body.kasFisik),
          kasKeluar: Number(body.kasKeluar || 0),
          catatan: String(body.catatan ?? ''),
          tunaiDilihat: Number(body.tunaiDilihat),
        })
      );
      return NextResponse.json({ success: true, data: row, message: row.noSetoran ? `Shift ditutup. Setoran ${row.noSetoran} menunggu konfirmasi Finance` : 'Shift ditutup' });
    }

    throw new BusinessError('Aksi tidak dikenal');
  } catch (err) {
    return errorResponse(err, 'SHIFT_POST');
  }
}

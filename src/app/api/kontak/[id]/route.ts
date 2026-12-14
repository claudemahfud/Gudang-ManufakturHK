import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { hargaKhusus, kontrakSewa, kontak, logs, pesananJual, proyek } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_EXECUTIVE, denganUmkm } from '@/shared/lib/auth/rbac';
import { and, eq, ne, sql } from 'drizzle-orm';
import { bolehKontak, gantiNamaSuplier, kontakDalamMode } from '@/shared/lib/kontak-mode';
import { divisiKelompok } from '@/shared/lib/mode';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireAuthRole(denganUmkm(ROLES_EXECUTIVE));
    if (!authResult.authorized) return authResult.response;

    const { id } = await params;
    const body = await req.json();

    const [lama] = await db.select({ divisi: kontak.divisi, nama: kontak.nama, tipe: kontak.tipe }).from(kontak).where(eq(kontak.id, id)).limit(1);
    if (!lama || !bolehKontak(authResult.user, lama.divisi)) {
      return NextResponse.json({ success: false, message: 'Kontak tidak ditemukan' }, { status: 404 });
    }
    // Hanya kolom data kontak yang boleh diubah klien (bukan id, divisi, atau penanda waktu)
    const ubah: Partial<typeof kontak.$inferInsert> = {};
    for (const k of ['nama', 'tipe', 'telepon', 'alamat', 'email', 'keterangan', 'aktif'] as const) {
      if (body[k] !== undefined) Object.assign(ubah, { [k]: body[k] });
    }

    const ganti = typeof ubah.nama === 'string' && lama.tipe !== 'pelanggan' && ubah.nama.trim() !== lama.nama;
    if (ganti) {
      // Nama suplier menghubungkan barang, hutang, dan PO: nama kosong atau kembar akan mencampur catatan dua suplier
      ubah.nama = ubah.nama!.trim();
      const [kembar] = ubah.nama ? await db.select({ id: kontak.id }).from(kontak)
        .where(and(sql`LOWER(TRIM(${kontak.nama})) = LOWER(${ubah.nama})`, ne(kontak.id, id), kontakDalamMode(divisiKelompok(lama.divisi)[0]))).limit(1) : [null];
      if (kembar !== undefined) {
        return NextResponse.json({ success: false, message: ubah.nama ? `Nama suplier "${ubah.nama}" sudah dipakai kontak lain` : 'Nama kontak wajib diisi' }, { status: 400 });
      }
    }
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(kontak).set({ ...ubah, updatedAt: new Date() }).where(eq(kontak.id, id)).returning();
      if (ganti) await gantiNamaSuplier(tx, lama.nama, row.nama, lama.divisi);
      return row;
    });

    const user = authResult.user?.name || authResult.user?.username || 'System';
    await db.insert(logs).values({
      user,
      aksi: 'UPDATE_KONTAK',
      detail: `Update kontak ID: ${id} (${updated?.nama || ''})`,
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireAuthRole(denganUmkm(ROLES_EXECUTIVE));
    if (!authResult.authorized) return authResult.response;

    const { id } = await params;

    const [item] = await db
      .select()
      .from(kontak)
      .where(eq(kontak.id, id))
      .limit(1);

    if (!item || !bolehKontak(authResult.user, item.divisi)) {
      return NextResponse.json({ success: false, message: 'Kontak tidak ditemukan' }, { status: 404 });
    }
    const [punyaProyek] = await db.select({ nama: proyek.nama }).from(proyek).where(eq(proyek.kontakId, id)).limit(1);
    if (punyaProyek) {
      return NextResponse.json({ success: false, message: `${item.nama} masih punya proyek (${punyaProyek.nama}), jadi tidak bisa dihapus` }, { status: 409 });
    }

    const [punyaPesanan] = await db.select({ no: pesananJual.noPesanan }).from(pesananJual).where(eq(pesananJual.kontakId, id)).limit(1);
    const [punyaHarga] = await db.select({ id: hargaKhusus.id }).from(hargaKhusus).where(eq(hargaKhusus.kontakId, id)).limit(1);
    if (punyaPesanan || punyaHarga) {
      return NextResponse.json({ success: false, message: `${item.nama} masih punya ${punyaPesanan ? `pesanan (${punyaPesanan.no})` : 'harga khusus di Master Barang'}, jadi tidak bisa dihapus` }, { status: 409 });
    }

    const [punyaKontrak] = await db.select({ no: kontrakSewa.noPenawaran }).from(kontrakSewa).where(eq(kontrakSewa.kontakId, id)).limit(1);
    if (punyaKontrak) return NextResponse.json({ success: false, message: `${item.nama} masih punya penawaran atau kontrak sewa (${punyaKontrak.no}), jadi tidak bisa dihapus` }, { status: 409 });

    await db.delete(kontak).where(eq(kontak.id, id));

    const user = authResult.user?.name || authResult.user?.username || 'System';
    await db.insert(logs).values({
      user,
      aksi: 'HAPUS_KONTAK',
      detail: `Menghapus kontak ID: ${id} (${item.nama})`,
    });

    return NextResponse.json({ success: true, message: 'Kontak berhasil dihapus' });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

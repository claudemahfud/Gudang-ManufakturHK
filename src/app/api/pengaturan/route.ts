import { NextResponse } from 'next/server';
import { db } from '@/shared/lib/db';
import { logs, pengaturanPerusahaan } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_COMPANY_SETTINGS } from '@/shared/lib/auth/rbac';
import { errorResponse } from '@/shared/lib/stock';
import { KELIPATAN_PEMBULATAN } from '@/shared/lib/kasir-hitung';
import { getPengaturan, hashPin, isValidPinFormat, publicPengaturan, ubahPasalSewa, ubahSakelarSewa } from '@/shared/lib/pengaturan';

// ============================================================
// API: /api/pengaturan — Pengaturan Perusahaan
// GET: semua pengguna login (tanpa hash PIN)
// PUT: hanya Direktur Utama
// ============================================================

export async function GET() {
  try {
    const authResult = await requireAuthRole();
    if (!authResult.authorized) return authResult.response;
    return NextResponse.json({ success: true, data: publicPengaturan(await getPengaturan()) });
  } catch (err) {
    return errorResponse(err, 'PENGATURAN_GET');
  }
}

export async function PUT(req: Request) {
  try {
    const authResult = await requireAuthRole(ROLES_COMPANY_SETTINGS);
    if (!authResult.authorized) return authResult.response;

    const body = await req.json();
    // Sakelar pajak Persewaan disimpan sendiri, tanpa menyentuh pengaturan PIN
    if (body?.sewaPpn !== undefined || body?.sewaPph23 !== undefined) {
      if (typeof body.sewaPpn !== 'boolean' || typeof body.sewaPph23 !== 'boolean') {
        return NextResponse.json({ success: false, message: 'Nilai sakelar tidak sah' }, { status: 400 });
      }
      const simpan = await db.transaction((tx) => ubahSakelarSewa(tx, body, authResult.user?.username || 'System'));
      return NextResponse.json({ success: true, data: publicPengaturan(simpan), message: 'Sakelar pajak disimpan' });
    }
    if (body?.sewaPasal !== undefined) {
      const pasal = typeof body.sewaPasal === 'string' ? body.sewaPasal.replace(/\r/g, '').trim() : null;
      if (pasal && pasal.length > 20_000) return NextResponse.json({ success: false, message: 'Pasal paling panjang 20.000 huruf' }, { status: 400 });
      const simpan = await db.transaction((tx) => ubahPasalSewa(tx, pasal || null, authResult.user?.username || 'System'));
      return NextResponse.json({ success: true, data: publicPengaturan(simpan), message: 'Pasal perjanjian disimpan' });
    }
    const wajibPin = Boolean(body?.wajibPin);
    const pinVoidCart = Boolean(body?.pinVoidCart);
    const pinHapusTransaksi = Boolean(body?.pinHapusTransaksi);
    const maxDiskonTanpaPin = Number(body?.maxDiskonTanpaPin);
    const pinBaru = body?.pinBaru ? String(body.pinBaru) : '';

    if (!Number.isInteger(maxDiskonTanpaPin) || maxDiskonTanpaPin < 0 || maxDiskonTanpaPin > 100) {
      return NextResponse.json({ success: false, message: 'Batas diskon tanpa PIN harus 0-100' }, { status: 400 });
    }
    if (pinBaru && !isValidPinFormat(pinBaru)) {
      return NextResponse.json({ success: false, message: 'PIN harus 4-6 digit angka' }, { status: 400 });
    }

    const current = await getPengaturan();
    // Kasir F&B: tidak dikirim = tetap
    const pajak = Number(body?.kasirPajakPersen ?? current.kasirPajakPersen);
    const layanan = Number(body?.kasirLayananPersen ?? current.kasirLayananPersen);
    const pembulatan = Number(body?.kasirPembulatan ?? current.kasirPembulatan);
    if (![pajak, layanan].every((n) => n >= 0 && n <= 100) || !(KELIPATAN_PEMBULATAN as readonly number[]).includes(pembulatan)) {
      return NextResponse.json({ success: false, message: 'Pajak/layanan harus 0-100 dan pembulatan 0, 100, 500, atau 1000' }, { status: 400 });
    }
    if (wajibPin && !pinBaru && !current.pinHash) {
      return NextResponse.json(
        { success: false, message: 'Isi PIN supervisor dulu sebelum mewajibkan PIN.' },
        { status: 400 }
      );
    }

    const actor = authResult.user?.username || 'System';
    const values = {
      wajibPin,
      maxDiskonTanpaPin,
      pinVoidCart,
      pinHapusTransaksi,
      ...(pinBaru && { pinHash: hashPin(pinBaru) }),
      kasirPajakPersen: String(pajak),
      kasirLayananPersen: String(layanan),
      kasirPembulatan: pembulatan,
      updatedBy: actor,
      updatedAt: new Date(),
    };

    const [saved] = await db
      .insert(pengaturanPerusahaan)
      .values({ id: 1, ...values })
      .onConflictDoUpdate({ target: pengaturanPerusahaan.id, set: values })
      .returning();

    await db.insert(logs).values({
      user: actor,
      aksi: 'UBAH_PENGATURAN_PIN',
      detail: `PIN supervisor ${wajibPin ? 'WAJIB' : 'TIDAK wajib'}; diskon tanpa PIN maks ${maxDiskonTanpaPin}%; void keranjang ${pinVoidCart ? 'pakai' : 'tanpa'} PIN; hapus transaksi ${pinHapusTransaksi ? 'pakai' : 'tanpa'} PIN${pinBaru ? '; PIN diganti' : ''}; kasir F&B pajak ${pajak}% layanan ${layanan}% pembulatan ${pembulatan}`,
    });

    return NextResponse.json({ success: true, data: publicPengaturan(saved), message: 'Pengaturan disimpan' });
  } catch (err) {
    return errorResponse(err, 'PENGATURAN_PUT');
  }
}

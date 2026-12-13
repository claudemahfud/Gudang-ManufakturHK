import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { identitasPerusahaan, logs } from '@/shared/lib/db/schema';
import { requireAuthRole, ROLES_COMPANY_SETTINGS, denganUmkm } from '@/shared/lib/auth/rbac';
import { BusinessError, errorResponse } from '@/shared/lib/stock';
import { keWebp } from '@/shared/lib/webp';
import {
  DEFAULT_IDENTITAS,
  normalizeDivisiPerusahaan,
  type DivisiPerusahaan,
} from '@/shared/lib/identitas-perusahaan';
import { ROLE_UMKM, modeDiizinkan } from '@/shared/lib/mode';
import { MODE_LABEL } from '@/shared/lib/langganan';
import { bolehDiUsaha } from '@/shared/lib/auth/roles';

// ============================================================
// API: /api/pengaturan/identitas
// Pengaturan Profil & KOP Perusahaan terpisah per mode (MANUFAKTUR vs FNB).
// ============================================================

function resolveAuthorizedDivisi(user: any, requestedRaw: unknown): DivisiPerusahaan {
  const assigned = String(user?.divisiAssigned || 'ALL').toUpperCase();
  // Hak atas profil usaha mengikuti hak atas Mode-nya
  const requested = modeDiizinkan(user, user?.role === ROLE_UMKM ? 'UMKM' : assigned === 'SEWA' ? 'SEWA' : normalizeDivisiPerusahaan(requestedRaw));
  if (!requested) throw new BusinessError('Akses ditolak. Mode usaha ini tidak tersedia untuk akun Anda.', 403);
  if (requested === 'UMKM' || requested === 'SEWA') return requested;
  if (assigned === 'MANUFAKTUR' || assigned === 'FNB') {
    if (requestedRaw && requested !== assigned) {
      throw new BusinessError(
        `Akses ditolak: akun Anda terkunci di mode ${assigned}. Login dengan mode ${requested} untuk mengatur perusahaan tersebut.`,
        403
      );
    }
    return assigned;
  }
  return requested;
}

export async function GET(req: Request) {
  try {
    const authResult = await requireAuthRole();
    if (!authResult.authorized) return authResult.response;

    const { searchParams } = new URL(req.url);
    const cookieHeader = req.headers.get('cookie') || '';
    const cookieDiv = cookieHeader.match(/app_active_division=([^;]+)/)?.[1];
    const divisi = resolveAuthorizedDivisi(
      authResult.user,
      searchParams.get('divisi') || cookieDiv || 'MANUFAKTUR'
    );

    const [row] = await db
      .select()
      .from(identitasPerusahaan)
      .where(eq(identitasPerusahaan.divisi, divisi))
      .limit(1);

    return NextResponse.json({
      success: true,
      data: row ?? DEFAULT_IDENTITAS[divisi],
    });
  } catch (err) {
    return errorResponse(err, 'IDENTITAS_GET');
  }
}

export async function PUT(req: Request) {
  try {
    const authResult = await requireAuthRole([...denganUmkm(ROLES_COMPANY_SETTINGS), 'Administrator']);
    if (!authResult.authorized) return authResult.response;

    const body = await req.json();
    const cookieHeader = req.headers.get('cookie') || '';
    const cookieDiv = cookieHeader.match(/app_active_division=([^;]+)/)?.[1];
    const divisi = resolveAuthorizedDivisi(authResult.user, body?.divisi || cookieDiv || 'MANUFAKTUR');
    if (!bolehDiUsaha(authResult.user, divisi, ROLES_COMPANY_SETTINGS)) {
      throw new BusinessError('Akses ditolak: profil perusahaan mode ini diatur Direktur Utama.', 403);
    }

    const namaPerusahaan = String(body?.namaPerusahaan ?? '').trim();
    const badanHukum = String(body?.badanHukum ?? '').trim();
    const tagline = String(body?.tagline ?? '').trim();
    const alamat = String(body?.alamat ?? '').trim();
    const telepon = String(body?.telepon ?? '').trim();
    const email = String(body?.email ?? '').trim();
    const website = String(body?.website ?? '').trim();
    const nib = String(body?.nib ?? '').trim();
    const npwp = String(body?.npwp ?? '').trim();
    const izinKemenkumham = String(body?.izinKemenkumham ?? '').trim();

    if (!namaPerusahaan || !badanHukum || !alamat) {
      return NextResponse.json(
        { success: false, message: 'Nama Perusahaan, Badan Hukum, dan Alamat wajib diisi.' },
        { status: 400 }
      );
    }

    let logo: string | null = null;
    if (typeof body?.logo === 'string' && body.logo.trim()) {
      const rawLogo = body.logo.trim();
      logo = rawLogo.startsWith('data:image/webp;base64,')
        ? rawLogo
        : await keWebp(rawLogo, { lebar: 256, tinggi: 256, fit: 'inside', mutu: 90 });
    }

    const actor = (authResult.user?.name || authResult.user?.username || 'System').slice(0, 50);
    const values = {
      namaPerusahaan: namaPerusahaan.slice(0, 150),
      badanHukum: badanHukum.slice(0, 200),
      tagline: (tagline || '-').slice(0, 250),
      alamat,
      telepon: (telepon || '-').slice(0, 60),
      email: (email || '-').slice(0, 120),
      website: (website || '-').slice(0, 120),
      nib: (nib || '-').slice(0, 60),
      npwp: (npwp || '-').slice(0, 60),
      izinKemenkumham: (izinKemenkumham || '-').slice(0, 100),
      logo,
      updatedBy: actor,
      updatedAt: new Date(),
    };

    const [saved] = await db
      .insert(identitasPerusahaan)
      .values({ divisi, ...values })
      .onConflictDoUpdate({ target: identitasPerusahaan.divisi, set: values })
      .returning();

    await db.insert(logs).values({
      user: actor,
      aksi: 'UBAH_IDENTITAS_PERUSAHAAN',
      detail: `Memperbarui profil & KOP perusahaan mode ${divisi}: ${values.namaPerusahaan}`,
    });

    return NextResponse.json({
      success: true,
      data: saved,
      message: `Pengaturan perusahaan mode ${MODE_LABEL[divisi]} disimpan.`,
    });
  } catch (err) {
    return errorResponse(err, 'IDENTITAS_PUT');
  }
}

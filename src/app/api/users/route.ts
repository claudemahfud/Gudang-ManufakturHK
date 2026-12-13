import { NextResponse } from 'next/server';
import { punyaRiwayatKas } from '@/shared/lib/setoran';
import { db } from '@/shared/lib/db';
import { users, logs } from '@/shared/lib/db/schema';
import { desc, eq } from 'drizzle-orm';
import { hashPassword } from '@/shared/lib/auth/password';
import { requireAuthRole } from '@/shared/lib/auth/rbac';
import { PENENTU_MULTI_ROLE } from '@/shared/lib/auth/roles';
import { ROLE_MEKANIK, ROLE_UMKM } from '@/shared/lib/mode';
import { galatRoleSewa } from '@/shared/lib/langganan';
import { kuotaPenuh } from '@/shared/lib/langganan-server';

// ============================================================
// API: /api/users
// GET (list pengguna) + POST (tambah pengguna baru)
// ============================================================

export async function GET() {
  try {
    // Direktur Utama ikut melihat daftar untuk menetapkan role tambahan (multi-role)
    const authResult = await requireAuthRole(['Administrator', PENENTU_MULTI_ROLE]);
    if (!authResult.authorized) return authResult.response;

    const list = await db
      .select({
        id: users.id,
        username: users.username,
        namaLengkap: users.namaLengkap,
        role: users.role,
        rolesTambahan: users.rolesTambahan,
        email: users.email,
        aktif: users.aktif,
        divisiAssigned: users.divisiAssigned,
        cabang: users.cabang,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    return NextResponse.json({ success: true, data: list });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    // Administrator sebagai role utama atau role tambahan (dibaca segar dari DB)
    const authResult = await requireAuthRole(['Administrator']);
    if (!authResult.authorized) return authResult.response;
    const session = { user: authResult.user };

    const body = await req.json();
    const { username, namaLengkap, role, email, password } = body;

    if (!username || !namaLengkap || !role || !password) {
      return NextResponse.json(
        { success: false, message: 'Username, Nama, Role, dan Password wajib diisi' },
        { status: 400 }
      );
    }

    if (role === 'Administrator') {
      return NextResponse.json({ success: false, message: 'Akun Administrator tidak dibuat dari sini' }, { status: 400 });
    }
    if (!/^[a-z0-9._-]{3,50}$/.test(String(username).trim().toLowerCase())) {
      return NextResponse.json({ success: false, message: 'Username 3-50 karakter: huruf kecil, angka, titik, minus, garis bawah' }, { status: 400 });
    }
    if (String(password).length < 6 || String(password).length > 128) {
      return NextResponse.json({ success: false, message: 'Password harus 6-128 karakter' }, { status: 400 });
    }
    const penuh = await kuotaPenuh();
    if (penuh) return NextResponse.json({ success: false, message: penuh }, { status: 409 });

    const pengelolaUmkm = role === ROLE_UMKM;
    if (!pengelolaUmkm && body.divisiAssigned === 'UMKM') {
      return NextResponse.json({ success: false, message: 'Divisi Gudang UMKM hanya untuk role Pengelola UMKM' }, { status: 400 });
    }
    const divisiAssigned = pengelolaUmkm ? 'UMKM' : body.divisiAssigned || (role === ROLE_MEKANIK ? 'SEWA' : ['Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting'].includes(role) ? 'ALL' : 'MANUFAKTUR');
    const galatSewa = galatRoleSewa(String(role), String(divisiAssigned));
    if (galatSewa) return NextResponse.json({ success: false, message: galatSewa }, { status: 400 });

    // Cek username unik
    const [exist] = await db
      .select()
      .from(users)
      .where(eq(users.username, username.trim().toLowerCase()))
      .limit(1);

    if (exist) {
      return NextResponse.json(
        { success: false, message: 'Username sudah digunakan, silakan pilih yang lain' },
        { status: 400 }
      );
    }

    if (await punyaRiwayatKas(db, username.trim().toLowerCase(), true)) {
      return NextResponse.json(
        { success: false, message: 'Username ini pernah dipakai dan masih punya riwayat kas. Pilih yang lain.' },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(String(password));
    const [newUser] = await db
      .insert(users)
      .values({
        username: username.trim().toLowerCase(),
        namaLengkap,
        role,
        email: email || null,
        passwordHash,
        // Pengelola UMKM selalu terkunci di Gudang UMKM tanpa cabang
        divisiAssigned,
        cabang: pengelolaUmkm ? 'Pusat' : body.cabang || 'Pusat',
        aktif: true,
      })
      .returning({
        id: users.id,
        username: users.username,
        namaLengkap: users.namaLengkap,
        role: users.role,
        email: users.email,
        divisiAssigned: users.divisiAssigned,
        cabang: users.cabang,
        aktif: users.aktif,
      });

    const admin = (session.user as any)?.name || 'Admin';
    await db.insert(logs).values({
      user: admin,
      aksi: 'TAMBAH_USER',
      detail: `Membuat user baru: ${username} (Role: ${role})`,
    });

    return NextResponse.json({ success: true, data: newUser }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

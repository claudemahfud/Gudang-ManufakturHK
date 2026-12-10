import { eq } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { users } from '@/shared/lib/db/schema';
import { requireAuthRole } from '@/shared/lib/auth/rbac';
import { roleUtamaDi } from '@/shared/lib/auth/roles';
import { NextResponse } from 'next/server';
import { verifyPassword } from '@/shared/lib/auth/password';
import { ambilJatah, kembalikanJatah } from '@/shared/lib/auth/percobaan';

// ============================================================
// Keamanan aksi Superuser (Administrator sebagai role utama).
// Percobaan gagal dicatat di logs; setelah BATAS_GAGAL kali dalam JENDELA_MS
// aksi dikunci sementara. Pesan galat tidak membedakan PIN salah / belum diatur
// lebih dari yang perlu.
// ============================================================

export const BATAS_GAGAL = 5;
export const JENDELA_MS = 15 * 60 * 1000;
export const POLA_PIN = /^\d{6}$/;

/** Hanya Administrator sebagai role UTAMA (role tambahan tidak cukup). */
export async function superuserSaja() {
  const r = await requireAuthRole(['Administrator']);
  if (!r.authorized) return { galat: r.response, user: null as null };
  if (!roleUtamaDi(r.user, ['Administrator'])) {
    return {
      galat: NextResponse.json({ success: false, message: 'Khusus akun Superuser (Administrator utama)' }, { status: 403 }),
      user: null as null,
    };
  }
  const username = (r.user as { username?: string })?.username;
  const [u] = username
    ? await db
        .select({ id: users.id, username: users.username, namaLengkap: users.namaLengkap, passwordHash: users.passwordHash, pinResetHash: users.pinResetHash })
        .from(users)
        .where(eq(users.username, username))
        .limit(1)
    : [];
  if (!u) {
    return { galat: NextResponse.json({ success: false, message: 'Akun tidak ditemukan' }, { status: 401 }), user: null as null };
  }
  return { galat: null, user: u };
}

export function terkunci() {
  return NextResponse.json(
    { success: false, message: `Terlalu banyak percobaan gagal. Coba lagi setelah ${JENDELA_MS / 60000} menit.` },
    { status: 429 }
  );
}

/**
 * Periksa PIN Superuser dengan batas percobaan. Null = PIN benar; selain itu respons penolakan.
 * `aksiGagal` dipakai sebagai kunci hitungan percobaan di logs.
 */
export async function periksaPin(user: { username: string; pinResetHash: string | null }, pin: unknown, aksiGagal: string, keterangan: string) {
  if (!user.pinResetHash) {
    return NextResponse.json({ success: false, message: 'PIN Superuser belum diatur. Atur di tab Keamanan.' }, { status: 400 });
  }
  const jatah = await ambilJatah(user.username, aksiGagal, BATAS_GAGAL, JENDELA_MS, keterangan);
  if (!jatah) return terkunci();
  const { ok } = await verifyPassword(typeof pin === 'string' ? pin : '', user.pinResetHash);
  if (!ok) return NextResponse.json({ success: false, message: `PIN salah. Sisa ${jatah.sisa} percobaan.` }, { status: 401 });
  await kembalikanJatah(jatah.id);
  return null;
}
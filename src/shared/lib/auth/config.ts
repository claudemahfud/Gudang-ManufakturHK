import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { authConfig } from './auth.config';
import { db } from '@/shared/lib/db';
import { users } from '@/shared/lib/db/schema';
import { eq } from 'drizzle-orm';
import { ambilJatah, kembalikanJatah } from './percobaan';
import { hashPassword, verifyPassword } from './password';
import { rolesOf } from './roles';
import { denganTenant, sahkanSlug } from '@/shared/lib/tenant';

// ============================================================
// FULL NEXTAUTH CONFIG (Node.js runtime only)
// Menggunakan database & password hashing
// ============================================================

const LOGIN_MAX_FAILS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

/** Periksa username + sandi di database yang sedang aktif (utama, atau member bila dipanggil di denganTenant). */
async function periksaLogin(credentials: Partial<Record<'username' | 'password', unknown>>, slug: string) {
  const username = String(credentials.username).trim().toLowerCase().slice(0, 50);
  const password = String(credentials.password);

  // Batasi tebakan password: maks LOGIN_MAX_FAILS gagal per username per 15 menit
  const jatah = await ambilJatah(username, 'LOGIN_GAGAL', LOGIN_MAX_FAILS, LOGIN_WINDOW_MS, 'Percobaan login gagal');
  if (!jatah) return null;

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.username, username))
    .limit(1);

  const { ok, needsRehash } = await verifyPassword(password, user?.passwordHash);

  if (!user || !ok || !user.aktif) return null;
  await kembalikanJatah(jatah.id);

  // Migrasi otomatis hash SHA-256 lama ke scrypt saat login berhasil
  if (needsRehash) {
    await db
      .update(users)
      .set({ passwordHash: await hashPassword(password) })
      .where(eq(users.id, user.id));
  }

  return {
    id: user.id,
    name: user.namaLengkap,
    email: user.email ?? '',
    username: user.username,
    role: user.role,
    roles: rolesOf({ role: user.role, roles: user.rolesTambahan }),
    divisiAssigned: user.divisiAssigned || 'ALL',
    cabang: user.cabang || 'Pusat',
    slug,
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: 'credentials',
      credentials: {
        username: { label: 'Username', type: 'text' },
        password: { label: 'Password', type: 'password' },
        slug: { label: 'Alamat usaha', type: 'text' },
      },
      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) return null;

        // Login lewat alamat member (/<slug>/login): akun dicari di database member itu saja
        const member = credentials.slug ? await sahkanSlug(credentials.slug) : null;
        if (credentials.slug && !member) return null;
        return member ? denganTenant(member.slug, () => periksaLogin(credentials, member.slug)) : periksaLogin(credentials, '');
      },
    }),
  ],
});
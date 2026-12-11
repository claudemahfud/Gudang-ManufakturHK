import type { NextAuthConfig } from 'next-auth';

// ============================================================
// EDGE-COMPATIBLE NEXTAUTH CONFIG
// Tidak mengimpor db/postgres/crypto agar bisa jalan di Edge runtime
// ============================================================

export const authConfig = {
  // Tanpa fallback: bila secret kosong, NextAuth menolak berjalan (MissingSecret)
  // alih-alih menandatangani sesi dengan kunci yang tertulis di repo publik.
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
  pages: {
    signIn: '/login',
    error: '/login',
  },
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      // Nama tampilan diperbarui lewat update({ name }) setelah profil/nama akun berubah.
      // Hanya nama tampilan; role & hak akses tetap dibaca dari DB di server (requireAuthRole).
      if (trigger === 'update' && typeof session?.name === 'string' && session.name.trim()) {
        token.name = session.name.trim().slice(0, 150);
      }
      if (user) {
        token.username = (user as any).username;
        token.role = (user as any).role;
        token.roles = (user as any).roles ?? [(user as any).role];
        token.divisiAssigned = (user as any).divisiAssigned || 'ALL';
        token.cabang = (user as any).cabang || 'Pusat';
        // Slug member: menentukan database & alamat URL; kosong = akun database utama
        token.slug = (user as { slug?: string }).slug || undefined;
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        (session.user as any).username = token.username;
        (session.user as any).role = token.role;
        (session.user as any).roles = token.roles ?? [token.role];
        (session.user as any).divisiAssigned = token.divisiAssigned || 'ALL';
        (session.user as any).cabang = token.cabang || 'Pusat';
        (session.user as { slug?: string }).slug = (token.slug as string | undefined) || '';
      }
      return session;
    },
  },
  session: {
    strategy: 'jwt',
    maxAge: 8 * 60 * 60, // 8 jam
  },
  providers: [],
} satisfies NextAuthConfig;

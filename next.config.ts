/** @type {import('next').NextConfig} */
const nextConfig = {
  // Skema database member dibaca dari berkas saat tombol Siapkan database dipakai
  outputFileTracingIncludes: {
    '/api/admin/membership/[id]/skema': ['./supabase/migrations/**/*', './supabase/skema-dasar.sql'],
    '/api/admin/membership': ['./supabase/migrations/**/*', './supabase/skema-dasar.sql'],
  },
  experimental: {
    serverActions: {
      allowedOrigins: ['localhost:3000'],
    },
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'urqnonszxdqzhdbfxzqf.supabase.co' },
    ],
  },
};

export default nextConfig;

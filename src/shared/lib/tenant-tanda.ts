// Tanda tangan slug untuk header x-tenant. Hanya Web Crypto: jalan di Edge (middleware) dan Node.
// Header ini dipasang middleware; nilai kiriman klien tidak dipercaya karena tanpa tanda tangan sah.

export const HEADER_TENANT = 'x-tenant';

const enc = new TextEncoder();

async function hmacHex(slug: string): Promise<string> {
  const rahasia = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '';
  if (!rahasia) throw new Error('AUTH_SECRET belum diatur di server');
  const kunci = await crypto.subtle.importKey('raw', enc.encode(rahasia), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const tanda = await crypto.subtle.sign('HMAC', kunci, enc.encode(`tenant:${slug}`));
  return Array.from(new Uint8Array(tanda), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function tandaiSlug(slug: string): Promise<string> {
  return `${slug}.${await hmacHex(slug)}`;
}

/** Slug dari header bertanda tangan sah, selain itu null. */
export async function bukaTanda(nilai: string | null | undefined): Promise<string | null> {
  if (!nilai) return null;
  const i = nilai.lastIndexOf('.');
  if (i < 1) return null;
  const slug = nilai.slice(0, i);
  const harapan = await hmacHex(slug);
  const ada = nilai.slice(i + 1);
  if (ada.length !== harapan.length) return null;
  let beda = 0;
  for (let k = 0; k < ada.length; k++) beda |= ada.charCodeAt(k) ^ harapan.charCodeAt(k);
  return beda === 0 ? slug : null;
}
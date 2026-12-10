import test from 'node:test';
import assert from 'node:assert/strict';
import { buatSlug, slugTerlarang } from '@/shared/lib/langganan';
import { buka, segel, uraiSambungan } from '@/shared/lib/member-db';

process.env.AUTH_SECRET ||= 'rahasia-uji';

test('slug: spasi dibuang, huruf kecil, simbol tak aman dibuang', () => {
  assert.equal(buatSlug('Toko Maju Jaya'), 'tokomajujaya');
  assert.equal(buatSlug('  Toko & Roti/Ibu #1  '), 'tokorotiibu1');
  assert.equal(buatSlug('Maju-Jaya_2.0'), 'maju-jaya_2.0');
  assert.equal(buatSlug('日本'), '');
});

test('slug: nama rute aplikasi tidak boleh dipakai', () => {
  for (const s of ['login', 'admin', 'api', 'dashboard', 'users', '', '..']) assert.equal(slugTerlarang(s), true, s);
  assert.equal(slugTerlarang('tokomajujaya'), false);
});

test('sambungan: hanya host Supabase, wajib user dan sandi', () => {
  const ok = uraiSambungan('postgresql://postgres.abc:s%40ndi@aws-0-ap.pooler.supabase.com:6543/postgres');
  assert.ok('opsi' in ok);
  if ('opsi' in ok) {
    assert.equal(ok.opsi.password, 's@ndi');
    assert.equal(ok.info, 'postgres.abc@aws-0-ap.pooler.supabase.com:6543');
  }
  for (const a of ['postgresql://u:p@evil.example.com/db', 'postgresql://u:p@127.0.0.1:5432/db', 'http://x.supabase.co', 'postgresql://x.supabase.co/db', 'bukan url']) {
    assert.ok('galat' in uraiSambungan(a), a);
  }
});

test('segel: bolak-balik, acak tiap kali, rusak ditolak', () => {
  const a = segel('rahasia');
  assert.equal(buka(a), 'rahasia');
  assert.notEqual(a, segel('rahasia'));
  assert.throws(() => buka(a.slice(0, -4) + 'AAAA'));
});
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { kunciMember, rapikanOwner, slugTerlarang, uraiJalur } from '@/shared/lib/langganan';
import { bukaTanda, tandaiSlug } from '@/shared/lib/tenant-tanda';

process.env.AUTH_SECRET ||= 'rahasia-uji-unit-123456789012345678901234';

test('uraiJalur memisah slug dari jalur halaman', () => {
  assert.deepEqual(uraiJalur('/tokomajujaya/dashboard'), { slug: 'tokomajujaya', rest: '/dashboard' });
  assert.deepEqual(uraiJalur('/tokomajujaya'), { slug: 'tokomajujaya', rest: '/' });
  assert.equal(uraiJalur('/dashboard').slug, null);
  assert.equal(uraiJalur('/api/users').slug, null);
  assert.equal(uraiJalur('/logo.png').slug, null);
  assert.equal(uraiJalur('/').slug, null);
});

test('daftar slug terlarang memuat setiap folder rute di src/app', () => {
  const abaikan = new Set(['api']);
  const rute = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      if (!e.isDirectory() || e.name.startsWith('_') || e.name.startsWith('@')) return [];
      const m = /^\((.+)\)$/.exec(e.name);
      return m ? rute(`${d}/${e.name}`) : [e.name];
    });
  for (const nama of rute('src/app')) {
    if (abaikan.has(nama) || nama.startsWith('[')) continue;
    assert.ok(slugTerlarang(nama), `folder rute "${nama}" harus ditolak sebagai slug`);
  }
});

test('tanda x-tenant: sah hanya bila slug dan tanda cocok', async () => {
  const nilai = await tandaiSlug('tokomajujaya');
  assert.equal(await bukaTanda(nilai), 'tokomajujaya');
  assert.equal(await bukaTanda(nilai.replace('tokomajujaya', 'lain')), null);
  assert.equal(await bukaTanda('tokomajujaya.deadbeef'), null);
  assert.equal(await bukaTanda('tanpa-titik'), null);
});

test('kunciMember: mode lain selalu terkunci, mode sendiri tidak', () => {
  const k = kunciMember({ mode: 'FNB', paket: 'tidak-ada', sampai: null }, {}, '2026-12-11');
  assert.ok(k.includes('MODE:MANUFAKTUR'));
  assert.ok(!k.includes('MODE:FNB'));
});
test('skema dasar menyebut nomor migrasi terakhir yang ada', () => {
  const dasar = readFileSync('supabase/skema-dasar.sql', 'utf8');
  const sampai = Number(/BASELINE-SAMPAI:\s*(\d+)/.exec(dasar)?.[1]);
  const terakhir = Math.max(...readdirSync('supabase/migrations').filter((f) => /^\d{3}_/.test(f)).map((f) => Number(f.slice(0, 3))));
  assert.ok(sampai > 0 && sampai <= terakhir);
  assert.ok(!/password|secret|postgresql:\/\//i.test(dasar.replace(/password_hash|pin_hash|pin_reset_hash/gi, '')), 'tidak boleh memuat rahasia');
});
test('akun Owner: kosong dilewati, isian salah ditolak, isian benar dirapikan', () => {
  assert.deepEqual(rapikanOwner({}, ''), { data: null });
  assert.ok('galat' in rapikanOwner({ ownerUsername: 'budi', ownerSandi: 'rahasia1' }, ''));
  assert.ok('galat' in rapikanOwner({ ownerUsername: 'bu di', ownerSandi: 'rahasia1' }, 'Budi'));
  assert.ok('galat' in rapikanOwner({ ownerUsername: 'budi', ownerSandi: '123' }, 'Budi'));
  assert.ok('galat' in rapikanOwner({ ownerUsername: 'budi', ownerSandi: 'rahasia1', ownerEmail: 'salah' }, 'Budi'));
  assert.deepEqual(rapikanOwner({ ownerUsername: ' Budi ', ownerSandi: 'rahasia1' }, 'Budi'), { data: { username: 'budi', sandi: 'rahasia1', email: null } });
});

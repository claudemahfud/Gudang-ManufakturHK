import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ditolakPaket, kunciEfektif, rapikanAktif, rapikanMember, rapikanPaket, rolePerMode, ruteAdminDiizinkan } from '@/shared/lib/langganan';
import { rapikanRoleTambahan, rolesOf } from '@/shared/lib/auth/roles';

test('Administrator hanya membuka pusat kendali', () => {
  for (const boleh of ['/admin', '/api/admin/backup', '/api/users/budi/password', '/api/profile', '/icon.png']) {
    assert.equal(ruteAdminDiizinkan(boleh), true, boleh);
  }
  for (const tolak of ['/dashboard', '/users', '/api/barang-keluar', '/api/inventory', '/api/pos/checkout', '/administrasi', '/api/laporan/rekap']) {
    assert.equal(ruteAdminDiizinkan(tolak), false, tolak);
  }
});

test('kunci paket dihitung per mode dan masa aktif', () => {
  const paket = { FNB: [{ id: 'basic', nama: 'Basic', fitur: ['laporan'] }] };
  assert.deepEqual(kunciEfektif(paket, {}), []);
  const k = kunciEfektif(paket, { FNB: { paket: 'basic', sampai: '2026-01-10' }, UMKM: { paket: 'TUTUP', sampai: null } }, '2026-01-08');
  for (const ada of ['FITUR:FNB:promo', 'FITUR:FNB:akuntansi', 'SEGERA:FNB:2', 'MODE:UMKM']) assert.ok(k.includes(ada), ada);
  assert.equal(k.includes('FITUR:FNB:laporan'), false);
  assert.equal(k.includes('FITUR:MANUFAKTUR:akuntansi'), false);
  assert.ok(kunciEfektif(paket, { FNB: { paket: '', sampai: '2026-01-10' } }, '2026-01-10').includes('SEGERA:FNB:0'));
  assert.deepEqual(kunciEfektif(paket, { FNB: { paket: '', sampai: '2026-01-10' } }, '2026-01-11'), ['BACA:FNB']);
});

test('kunci paket menolak fitur, mode, dan tulis saat masa habis', () => {
  const k = ['FITUR:FNB:akuntansi', 'BACA:FNB', 'MODE:UMKM'];
  assert.match(ditolakPaket(k, '/api/akuntansi/neraca', 'FNB')!, /Akuntansi/);
  assert.equal(ditolakPaket(k, '/api/akuntansi/neraca', 'MANUFAKTUR'), null);
  assert.equal(ditolakPaket(k, '/api/akuntansi/neraca', 'ALL', 'MANUFAKTUR'), null);
  assert.equal(ditolakPaket(k, '/api/akuntansi/neraca', 'ALL'), null);
  assert.equal(ditolakPaket(k, '/api/inventory', 'FNB'), null);
  assert.match(ditolakPaket(k, '/api/inventory', 'FNB', null, 'POST')!, /habis/);
  assert.equal(ditolakPaket(k, '/api/inventory', 'MANUFAKTUR', null, 'POST'), null);
  assert.equal(ditolakPaket(k, '/api/profile', 'FNB', null, 'PUT'), null);
  assert.match(ditolakPaket(k, '/api/inventory', 'ALL', 'UMKM')!, /UMKM/);
});

test('isian paket dan member divalidasi', () => {
  const p = rapikanPaket({ FNB: [{ id: 'a', nama: 'A', fitur: ['promo', 'balancing', 'x'] }] })!;
  assert.deepEqual(p.FNB![0].fitur, ['promo']);
  assert.equal(rapikanPaket({ FNB: [{ id: 'a', nama: 'A' }, { id: 'b', nama: 'a' }] }), null);
  assert.equal(rapikanAktif({ FNB: { paket: 'hilang', sampai: null } }, p), null);
  assert.equal(rapikanAktif({ FNB: { paket: 'a', sampai: '2026-02-31' } }, p), null);
  const dasar = { namaUsaha: 'Warung', mode: 'FNB', paket: 'a' };
  assert.ok('data' in rapikanMember(dasar, p));
  assert.ok('galat' in rapikanMember({ ...dasar, alamat: 'javascript:alert(1)' }, p));
  assert.ok('galat' in rapikanMember({ ...dasar, mode: 'UMKM' }, p));
  assert.ok('galat' in rapikanMember({ ...dasar, mulai: '2026-02-02', sampai: '2026-02-01' }, p));
});

test('Administrator bukan pilihan role dan tidak sah sebagai role tambahan', () => {
  for (const mode of ['ALL', 'MANUFAKTUR', 'FNB', 'UMKM'] as const) assert.equal(rolePerMode(mode).includes('Administrator'), false);
  assert.deepEqual(rolesOf({ role: 'Manager', roles: ['Manager', 'Administrator'] }), ['Manager']);
  assert.deepEqual(rapikanRoleTambahan(['Administrator', 'Salesman'], 'Manager'), ['Salesman']);
});

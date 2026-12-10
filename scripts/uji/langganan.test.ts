import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KUNCI_SAH, ditolakPaket, rolePerMode, ruteAdminDiizinkan } from '@/shared/lib/langganan';
import { rapikanRoleTambahan, rolesOf } from '@/shared/lib/auth/roles';

test('Administrator hanya membuka pusat kendali', () => {
  for (const boleh of ['/admin', '/api/admin/backup', '/api/users/budi/password', '/api/profile', '/icon.png']) {
    assert.equal(ruteAdminDiizinkan(boleh), true, boleh);
  }
  for (const tolak of ['/dashboard', '/users', '/api/barang-keluar', '/api/inventory', '/api/pos/checkout', '/administrasi', '/api/laporan/rekap']) {
    assert.equal(ruteAdminDiizinkan(tolak), false, tolak);
  }
});

test('kunci paket menolak fitur dan mode', () => {
  assert.equal(ditolakPaket([], '/api/fnb/promo', 'FNB'), null);
  assert.match(ditolakPaket(['FITUR:promo'], '/api/pos/promo', 'FNB')!, /Promo/);
  assert.equal(ditolakPaket(['FITUR:promo'], '/api/pos/checkout', 'FNB'), null);
  assert.match(ditolakPaket(['MODE:FNB'], '/api/inventory', 'FNB')!, /Food/);
  assert.match(ditolakPaket(['MODE:FNB'], '/api/inventory', 'ALL', 'FNB')!, /Food/);
  assert.equal(ditolakPaket(['MODE:FNB'], '/api/inventory', 'ALL', 'MANUFAKTUR'), null);
  assert.equal(ditolakPaket(['MODE:FNB'], '/api/profile', 'FNB'), null);
  assert.ok(KUNCI_SAH.includes('MODE:UMKM') && KUNCI_SAH.includes('FITUR:akuntansi'));
});

test('Administrator bukan pilihan role dan tidak sah sebagai role tambahan', () => {
  for (const mode of ['ALL', 'MANUFAKTUR', 'FNB', 'UMKM'] as const) assert.equal(rolePerMode(mode).includes('Administrator'), false);
  assert.deepEqual(rolesOf({ role: 'Manager', roles: ['Manager', 'Administrator'] }), ['Manager']);
  assert.deepEqual(rapikanRoleTambahan(['Administrator', 'Salesman'], 'Manager'), ['Salesman']);
});

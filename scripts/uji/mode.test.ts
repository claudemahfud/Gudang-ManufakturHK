import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bolehDiUsaha, punyaRole } from '@/shared/lib/auth/roles';
import { ROLE_UMKM, modeDari, modeDiizinkan, modeNonUmkm, modeSaringan, peranUmkmBerubah, ruteUmkmDiizinkan } from '@/shared/lib/mode';

const pengelola = { role: ROLE_UMKM };

test('modeDari mempertahankan perilaku lama untuk nilai kosong atau tak dikenal', () => {
  assert.equal(modeDari(''), 'MANUFAKTUR');
  assert.equal(modeDari(undefined), 'MANUFAKTUR');
  assert.equal(modeDari('SEMUA'), 'MANUFAKTUR');
  assert.equal(modeDari('FNB'), 'FNB');
  assert.equal(modeDari('UMKM'), 'UMKM');
});

test('Pengelola UMKM selalu UMKM dan ditolak bila meminta Mode lain', () => {
  assert.equal(modeDiizinkan(pengelola, undefined), 'UMKM');
  assert.equal(modeDiizinkan(pengelola, ''), 'UMKM');
  assert.equal(modeDiizinkan(pengelola, 'UMKM'), 'UMKM');
  assert.equal(modeDiizinkan(pengelola, 'MANUFAKTUR'), null);
  assert.equal(modeDiizinkan(pengelola, 'FNB'), null);
  assert.equal(modeDiizinkan(pengelola, 'SEMUA'), null);
});

test('Mode UMKM hanya untuk superuser, Direktur Utama, dan Pengelola UMKM', () => {
  assert.equal(modeDiizinkan({ role: 'Direktur Utama' }, 'UMKM'), 'UMKM');
  assert.equal(modeDiizinkan({ role: 'Manager' }, 'UMKM'), null);
  assert.equal(modeDiizinkan({ role: 'Administrator' }, 'UMKM'), 'UMKM');
  assert.equal(modeDiizinkan({ role: 'Manager', roles: ['Manager', 'Administrator'] }, 'UMKM'), null);
  // role tambahan tidak membuka Mode
  assert.equal(modeDiizinkan({ role: 'Manager', roles: ['Manager', 'Direktur Utama'] }, 'UMKM'), null);
  assert.equal(modeDiizinkan(null, 'UMKM'), null);
});

test('akun lain tetap seperti sekarang', () => {
  assert.equal(modeDiizinkan({ role: 'Salesman' }, undefined), 'MANUFAKTUR');
  assert.equal(modeDiizinkan({ role: 'Salesman' }, 'FNB'), 'FNB');
});

test('daftar izin Pengelola UMKM menolak secara bawaan', () => {
  for (const p of ['/api/keuangan', '/api/surat-jalan', '/api/logs', '/api/users', '/api/mutasi-barang', '/api/inventoryx', '/keuangan', '/api/profilex', '/api/rahasia.json', '/api/pengaturan', '/pos', '/users']) {
    assert.equal(ruteUmkmDiizinkan(p), false, p);
  }
  assert.equal(ruteUmkmDiizinkan('/api/profile'), true);
  assert.equal(ruteUmkmDiizinkan('/api/profile/foto'), true);
  assert.equal(ruteUmkmDiizinkan('/profile'), true);
  assert.equal(ruteUmkmDiizinkan('/api/profile/pin-reset'), true); // route-nya sendiri menolak selain superuser
});

test('saringan daftar tanpa pilihan Mode tidak pernah memuat UMKM', () => {
  for (const kosong of [undefined, null, '', 'SEMUA', 'ALL']) {
    assert.deepEqual(modeSaringan({ role: 'Manager' }, kosong), ['MANUFAKTUR', 'FNB']);
    assert.deepEqual(modeSaringan({ role: 'Direktur Utama' }, kosong), ['MANUFAKTUR', 'FNB']);
    assert.deepEqual(modeSaringan(pengelola, kosong), ['UMKM']);
  }
});

test('saringan daftar dengan Mode tertentu mengikuti hak akses', () => {
  assert.deepEqual(modeSaringan({ role: 'Manager' }, 'FNB'), ['FNB']);
  assert.deepEqual(modeSaringan({ role: 'Direktur Utama' }, 'UMKM'), ['UMKM']);
  assert.equal(modeSaringan({ role: 'Manager' }, 'UMKM'), null);
  assert.equal(modeSaringan(pengelola, 'MANUFAKTUR'), null);
});

test('Pengelola UMKM sebagai role tambahan tidak memberi hak apa pun', () => {
  const campuran = { role: 'Salesman', roles: ['Salesman', ROLE_UMKM] };
  assert.equal(punyaRole(campuran, [ROLE_UMKM]), false);
  assert.equal(punyaRole({ role: ROLE_UMKM }, [ROLE_UMKM]), true);
});

test('daftar izin memuat menu barang UMKM, bukan modul lain', () => {
  for (const p of ['/inventory', '/barang-masuk', '/suplier', '/kontak', '/api/inventory', '/api/inventory/UMKM-0001', '/api/barang-masuk/x', '/api/kontak', '/api/suppliers/x']) {
    assert.equal(ruteUmkmDiizinkan(p), true, p);
  }
  for (const p of ['/api/keuangan', '/api/mutasi-barang', '/api/users', '/api/po-loading', '/api/retur-barang']) {
    assert.equal(ruteUmkmDiizinkan(p), false, p);
  }
});

test('token lama wajib login ulang bila peran berpindah dari atau ke Pengelola UMKM', () => {
  assert.equal(peranUmkmBerubah('Staff Gudang', ROLE_UMKM), true);
  assert.equal(peranUmkmBerubah(ROLE_UMKM, 'Manager'), true);
  assert.equal(peranUmkmBerubah(ROLE_UMKM, ROLE_UMKM), false);
  assert.equal(peranUmkmBerubah('Staff Gudang', 'Manager'), false); // perilaku lama: langsung berlaku
});

test('modul di luar menu UMKM menolak UMKM', () => {
  assert.equal(modeNonUmkm('UMKM'), null);
  assert.equal(modeNonUmkm('FNB'), 'FNB');
  assert.equal(modeNonUmkm(undefined), 'MANUFAKTUR');
});

test('superuser boleh aksi khusus Direktur hanya di Mode UMKM', () => {
  const pimpinan = ['Direktur Utama', 'Manager'];
  assert.equal(bolehDiUsaha({ role: 'Administrator' }, 'UMKM', pimpinan), true);
  assert.equal(bolehDiUsaha({ role: 'Administrator' }, 'FNB', pimpinan), false);
  assert.equal(bolehDiUsaha({ role: 'Administrator' }, 'MANUFAKTUR', pimpinan), false);
  assert.equal(bolehDiUsaha({ role: ROLE_UMKM }, 'UMKM', pimpinan), true);
  assert.equal(bolehDiUsaha({ role: 'Salesman', roles: ['Salesman', 'Administrator'] }, 'UMKM', pimpinan), false);
  assert.equal(bolehDiUsaha({ role: 'Manager' }, 'FNB', pimpinan), true);
});

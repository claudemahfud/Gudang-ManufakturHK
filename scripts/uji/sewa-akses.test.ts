import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ruteSewaDiizinkan, sesiModeBerubah } from '@/shared/lib/mode';
import { ditolakPaket, PILIHAN_MODE, rolePerMode, slugTerlarang } from '@/shared/lib/langganan';
import { rapikanRoleTambahan } from '@/shared/lib/auth/roles';

test('akun Persewaan ditolak di luar daftar izin', () => {
  for (const r of ['/pos', '/api/pos/pesanan', '/api/fnb/hpp', '/api/franchise/order', '/api/uang-rahasia', '/api/logs', '/api/users', '/surat-jalan', '/api/po-loading', '/api/pengajuan-diskon', '/admin', '/api/rak-lain']) {
    assert.equal(ruteSewaDiizinkan(r, 'Salesman'), false, r);
  }
  for (const r of ['/', '/rak', '/api/rak', '/api/rak/G1-A-01-1-01', '/inventory', '/barang-masuk', '/barang-keluar', '/mutasi-barang', '/setoran', '/api/notifikasi', '/api/pengaturan/identitas', '/api/retur-pelanggan', '/api/material/jual', '/pengajuan-diskon', '/profile', '/ikon.png']) {
    assert.equal(ruteSewaDiizinkan(r, 'Kepala Gudang'), true, r);
  }
  for (const r of ['/piutang', '/uang', '/api/uang', '/hutang']) assert.equal(ruteSewaDiizinkan(r, 'Finance & Accounting'), true, r);
});

test('Mekanik hanya alat, servis, dan pindai', () => {
  for (const r of ['/dashboard', '/alat', '/alat/EXC-001', '/api/alat', '/api/sewa/beranda', '/servis', '/api/servis', '/api/servis/barang', '/api/sewa/foto/x', '/pindai/EXC-001', '/api/pindai/EXC-001', '/api/notifikasi', '/api/pengaturan/identitas', '/api/cabang', '/profile', '/api/profile']) {
    assert.equal(ruteSewaDiizinkan(r, 'Mekanik'), true, r);
  }
  for (const r of ['/uang', '/api/uang', '/hutang', '/inventory', '/api/inventory', '/jurnal', '/api/biaya-operasional', '/api/suppliers', '/api/pengaturan', '/api/material/barang', '/pengajuan-diskon', '/sewa', '/api/sewa', '/jadwal-kirim']) {
    assert.equal(ruteSewaDiizinkan(r, 'Mekanik'), false, r);
  }
});

test('token lama wajib login ulang bila Mode Persewaan berubah', () => {
  assert.equal(sesiModeBerubah('SEWA', 'MANUFAKTUR'), true);
  assert.equal(sesiModeBerubah('ALL', 'SEWA'), true);
  assert.equal(sesiModeBerubah('ALL', 'FNB'), false);
  assert.equal(sesiModeBerubah('SEWA', 'SEWA'), false);
});

test('nama halaman baru bukan slug member', () => {
  for (const s of ['sewa', 'alat', 'servis', 'rak', 'jadwal-kirim', 'templat', 'pindai', 'proyek']) assert.equal(slugTerlarang(s), true, s);
  assert.equal(slugTerlarang('tokomaju'), false);
});

test('Expedisi tidak masuk servis, gudang masuk', () => {
  assert.equal(ruteSewaDiizinkan('/servis', 'Staff Expedisi'), false);
  assert.equal(ruteSewaDiizinkan('/servis', 'Kepala Gudang'), true);
});

test('role Mekanik hanya di Mode Persewaan dan tidak bisa menjadi role tambahan', () => {
  assert.ok((PILIHAN_MODE as readonly string[]).includes('SEWA'));
  assert.ok(rolePerMode('SEWA').includes('Mekanik'));
  for (const m of ['ALL', 'MANUFAKTUR', 'FNB'] as const) assert.equal(rolePerMode(m).includes('Mekanik'), false);
  assert.deepEqual(rapikanRoleTambahan(['Mekanik', 'Salesman'], 'Kepala Gudang'), ['Salesman']);
});

test('kunci paket Persewaan', () => {
  assert.match(ditolakPaket(['FITUR:SEWA:alat'], '/api/alat', 'SEWA') ?? '', /belum aktif/);
  assert.match(ditolakPaket(['FITUR:SEWA:rak'], '/rak', 'ALL', 'SEWA') ?? '', /belum aktif/);
  assert.equal(ditolakPaket(['FITUR:SEWA:rak'], '/alat', 'SEWA'), null);
  for (const r of ['/servis', '/api/servis']) assert.match(ditolakPaket(['FITUR:SEWA:alat'], r, 'SEWA') ?? '', /belum aktif/, r);
  assert.equal(ditolakPaket(['FITUR:SEWA:sewa'], '/api/sewa/foto', 'SEWA'), null);
});
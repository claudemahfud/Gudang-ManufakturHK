import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hariTumpang, labaAlat, modalKembali, persen, utilisasiNilai } from '../../src/shared/lib/laporan-alat-hitung';

test('hari sewa dipotong periode, batas ikut dihitung', () => {
  assert.equal(hariTumpang('2026-01-01', '2026-01-10', '2026-01-01', '2026-12-31'), 10);
  assert.equal(hariTumpang('2025-12-25', '2026-01-05', '2026-01-01', '2026-12-31'), 5);
  assert.equal(hariTumpang('2026-03-01', '2026-03-01', '2026-01-01', '2026-12-31'), 1);
  assert.equal(hariTumpang('2025-01-01', '2025-02-01', '2026-01-01', '2026-12-31'), 0);
});

test('persen satu desimal, pembagi nol = kosong', () => {
  assert.equal(persen(1, 3), 33.3);
  assert.equal(persen(5, 0), null);
});

test('laba memakai penyusutan, modal kembali tidak', () => {
  const b = { servis: 10, bbm: 5, surat: 5, susut: 30, bunga: 10 };
  assert.equal(labaAlat(100, b), 40);
  assert.equal(modalKembali(100, b), 70);
});

test('utilisasi nilai disetahunkan', () => {
  // 50 juta dalam setengah tahun untuk alat 400 juta = 100 juta setahun = 25%
  assert.equal(utilisasiNilai(50e6, 182.5, 400e6), 25);
  assert.equal(utilisasiNilai(1, 0, 400e6), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alamatArea, bagiPengambilan, buatAlamat, galatPola, kodeDariPindaian } from '@/shared/lib/rak-aturan';

test('alamat rak', () => {
  const a = buatAlamat({ bangunan: 'G2', lorong: 'A', rakDari: 1, rakSampai: 10, tingkat: 4, posisi: 8 });
  assert.equal(a.length, 320);
  assert.equal(a[0].kode, 'G2-A-01-1-01');
  assert.equal(a.at(-1)!.kode, 'G2-A-10-4-08');
  assert.equal(alamatArea('G1', 'LAP', 1), 'G1-LAP-01');
});

test('pola rak di luar batas ditolak', () => {
  const p = { bangunan: 'G2', lorong: 'A', rakDari: 1, rakSampai: 10, tingkat: 4, posisi: 8 };
  assert.equal(galatPola(p), null);
  for (const buruk of [{ rakDari: 0 }, { rakSampai: 100 }, { rakDari: 5, rakSampai: 4 }, { tingkat: 0 }, { tingkat: 21 }, { posisi: 0 }, { posisi: 2.5 }, { lorong: 'a-b' }, { bangunan: '' }, { rakSampai: 99, tingkat: 10 }]) {
    assert.ok(galatPola({ ...p, ...buruk }), JSON.stringify(buruk));
  }
});

test('pengambilan: belum ditempatkan dulu, lalu yang paling lama', () => {
  const rak = [{ kode: 'B', qty: 5, masukPada: new Date('2026-12-02') }, { kode: 'A', qty: 5, masukPada: new Date('2026-12-01') }];
  assert.deepEqual(bagiPengambilan(3, 3, rak), []);
  assert.deepEqual(bagiPengambilan(10, 3, rak), [{ kode: 'A', qty: 5 }, { kode: 'B', qty: 2 }]);
});

test('kode dari pindaian', () => {
  for (const t of ['https://x.id/toko/pindai/G2-B-04-3-07', 'g2-b-04-3-07', ' G2-B-04-3-07 ', 'http://localhost:3000/pindai/G2-B-04-3-07?a=1']) assert.equal(kodeDariPindaian(t), 'G2-B-04-3-07', t);
  assert.equal(kodeDariPindaian('EXC-001'), 'EXC-001');
  for (const t of ['https://x.id/lain', 'javascript:alert(1)', 'A'.repeat(201), '', 'https://x.id/pindai/', '8991234567890']) assert.equal(kodeDariPindaian(t), null, t);
});
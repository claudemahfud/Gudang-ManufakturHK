import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hppBaris } from '@/shared/lib/hpp-baris';

test('HPP tercatat dipakai; data lama ditaksir dari harga beli', () => {
  assert.equal(hppBaris('4500.00', '0', 3), 4500); // menu saat dipesan: tanpa harga beli
  assert.equal(hppBaris('4500.00', '2000', 3), 4500);
  assert.equal(hppBaris('0.00', '2000', 3), 6000);
  assert.equal(hppBaris(null, null, 3), 0);
});
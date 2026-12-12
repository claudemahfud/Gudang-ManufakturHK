import test from 'node:test';
import assert from 'node:assert/strict';
import { grosirSah, persenEfektif } from '../../src/shared/lib/diskon-grosir';

test('grosirSah: dibatasi 0 sampai nilai baris', () => {
  assert.equal(grosirSah(20000, 200000), 20000);
  assert.equal(grosirSah(-5, 200000), 0);
  assert.equal(grosirSah('abc', 200000), 0);
  assert.equal(grosirSah(999999, 200000), 200000);
});

test('persenEfektif: tanpa grosir sama dengan diskon %, tanpa kelebihan desimal', () => {
  assert.equal(persenEfektif(200000, 0, 15), 15);
  assert.equal(persenEfektif(200000, 0, 0), 0);
});

test('persenEfektif: karton 200.000 dijual 180.000 = 10%', () => {
  assert.equal(persenEfektif(200000, 20000, 0), 10);
});

test('persenEfektif: grosir lalu diskon % menumpuk dari sisa', () => {
  // 10% grosir lalu 10% = 19%
  assert.equal(persenEfektif(200000, 20000, 10), 19);
});

test('persenEfektif: subtotal 0 tidak NaN', () => {
  assert.equal(persenEfektif(0, 0, 5), 5);
});

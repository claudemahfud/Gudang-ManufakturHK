import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bagiProporsi, barisBiaya, hitungTotalKasir, pisahKeranjang, TANPA_BIAYA } from '@/shared/lib/kasir-hitung';

test('tanpa aturan, total sama dengan netto', () => {
  assert.deepEqual(hitungTotalKasir(12500, TANPA_BIAYA), { layanan: 0, pajak: 0, pembulatan: 0, total: 12500 });
});

test('layanan dulu, pajak dari netto + layanan, lalu pembulatan', () => {
  assert.deepEqual(hitungTotalKasir(47000, { layananPersen: 5, pajakPersen: 10, pembulatan: 500 }), {
    layanan: 2350, pajak: 4935, pembulatan: 215, total: 54500,
  });
  assert.equal(hitungTotalKasir(10100, { ...TANPA_BIAYA, pembulatan: 1000 }).pembulatan, -100);
});

test('pembagian per baris selalu berjumlah tepat', () => {
  const b = bagiProporsi(1000, [1, 1, 1]);
  assert.deepEqual(b, [333.33, 333.33, 333.34]);
  assert.deepEqual(bagiProporsi(-100, [3000, 1000]), [-75, -25]);
  assert.deepEqual(bagiProporsi(500, [0, 0]), [0, 500]);
});

test('baris biaya nol tidak ditampilkan', () => {
  assert.deepEqual(barisBiaya({ layanan: 0, pajak: 100, pembulatan: -50 }), [['Pajak (PB1)', 100], ['Pembulatan', -50]]);
});
test('bayar terpisah: yang dibayar dan sisanya berjumlah sama dengan keranjang', () => {
  const cart = [{ sku: 'A', qty: 3 }, { sku: 'B', qty: 1 }];
  assert.deepEqual(pisahKeranjang(cart, { A: 2 }), { bayar: [{ sku: 'A', qty: 2 }], sisa: [{ sku: 'A', qty: 1 }, { sku: 'B', qty: 1 }] });
  assert.deepEqual(pisahKeranjang(cart, { A: 9, B: -1 }), { bayar: [{ sku: 'A', qty: 3 }], sisa: [{ sku: 'B', qty: 1 }] });
});
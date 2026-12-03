import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hitungPakaiBahan, kelompokMenu, pakaiPerPorsi, tambahanUntuk, tampilDiKasir } from '@/shared/lib/menu-fnb';

const m = (sku: string, lain: object = {}) => ({ sku, namaBarang: sku, hargaJual: '10000', stok: 0, ...lain });

test('tampil di kasir: otomatis dari harga jual, bisa dipaksa', () => {
  assert.equal(tampilDiKasir({ hargaJual: '5000' }), true);
  assert.equal(tampilDiKasir({ hargaJual: '0' }), false);
  assert.equal(tampilDiKasir({ hargaJual: '0', tampilKasir: true }), true);
  assert.equal(tampilDiKasir({ hargaJual: '5000', tampilKasir: false }), false);
});

test('varian digabung per grup, tambahan dan barang tersembunyi tidak jadi kartu', () => {
  const k = kelompokMenu([
    m('KOPI-L', { grupMenu: 'Kopi Susu', hargaJual: '18000' }),
    m('KOPI-S', { grupMenu: 'kopi susu ', hargaJual: '12000' }),
    m('ROTI'),
    m('SHOT', { tambahan: true }),
    m('TEPUNG', { hargaJual: '0' }),
  ]);
  assert.deepEqual(k.map((x) => x.varian.map((v) => v.sku)), [['KOPI-S', 'KOPI-L'], ['ROTI']]);
});

test('tambahan mengikuti kategori; tanpa kategori berlaku di semua', () => {
  const semua = [
    m('SHOT', { tambahan: true, kategori: 'Kopi' }),
    m('BUNGKUS', { tambahan: true }),
    m('KEJU', { tambahan: true, kategori: 'Roti' }),
  ];
  assert.deepEqual(tambahanUntuk(m('A', { kategori: 'kopi' }), semua).map((x) => x.sku), ['SHOT', 'BUNGKUS']);
  assert.deepEqual(tambahanUntuk(m('B'), semua).map((x) => x.sku), ['BUNGKUS']);
});

test('takaran per porsi wajib bulat', () => {
  assert.equal(pakaiPerPorsi(150, 10), 15);
  assert.equal(pakaiPerPorsi(0.3, 0.1), 3);
  assert.equal(pakaiPerPorsi(1, 10), null);
  assert.equal(pakaiPerPorsi(25, 10), null);
});

test('pemakaian bahan dan biaya untuk beberapa porsi', () => {
  const resep = { hasilQty: 10, bahan: [{ sku: 'SUSU', takaran: 1500, harga: 20 }], biayaLainBatch: 5000 };
  assert.deepEqual(hitungPakaiBahan(resep, 3), { bahan: [{ sku: 'SUSU', qty: 450 }], biayaBahan: 9000, biayaLain: 1500 });
  assert.equal(hitungPakaiBahan({ ...resep, hasilQty: 7 }, 1), null);
});

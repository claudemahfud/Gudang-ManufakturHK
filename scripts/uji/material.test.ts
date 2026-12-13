import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daftarSatuan, hargaBerlaku, hargaDasar, keDasar, tulisKemajuan, tulisSisa, type Khusus } from '@/shared/lib/material-hitung';

const tingkat = [{ nama: 'Grosir', minQty: 50, harga: 69500 }, { nama: 'Partai besar', minQty: 400, harga: 67000 }];
const dasar = { ecer: 72000, tingkat, khusus: [] as Khusus[], kontakId: null, proyekId: null, hari: '2026-12-13' };

test('harga bertingkat contoh PRD 10.2', () => {
  for (const [qty, harga] of [[1, 72000], [49, 72000], [50, 69500], [399, 69500], [400, 67000]]) assert.equal(hargaBerlaku({ ...dasar, qty }).harga, harga);
});

test('harga khusus: proyek, lalu pelanggan, hanya di masa berlakunya', () => {
  const khusus: Khusus[] = [
    { kontakId: 'a', proyekId: null, harga: 68000, mulai: '2026-01-01', sampai: null },
    { kontakId: 'a', proyekId: 'p', harga: 66000, mulai: '2026-12-01', sampai: '2026-12-13' },
  ];
  const h = (k: object) => hargaBerlaku({ ...dasar, khusus, qty: 1, ...k });
  assert.equal(h({ kontakId: 'a', proyekId: 'p' }).harga, 66000);
  assert.equal(h({ kontakId: 'a', proyekId: 'p', hari: '2026-12-14' }).harga, 68000);
  assert.equal(h({ kontakId: 'a', proyekId: 'lain' }).harga, 68000);
  assert.equal(h({ kontakId: 'b', proyekId: 'p' }).harga, 72000);
  assert.equal(h({ kontakId: 'a', hari: '2025-12-31' }).harga, 72000);
});

test('satuan ke satuan dasar harus bulat', () => {
  assert.equal(keDasar(2.5, 1000), 2500);
  assert.equal(keDasar(0.1 + 0.2, 10), 3);
  assert.equal(keDasar(4, 1.25), 5);
  for (const [q, i] of [[2.0005, 1000], [0, 1], [-1, 1], [NaN, 1], [1, 1.25], [3e9, 1]]) assert.equal(keDasar(q, i), null);
});

test('harga per satuan dasar tidak boleh kehilangan rupiah', () => {
  assert.equal(hargaDasar(185000, 1000), 185);
  assert.equal(hargaDasar(185010, 1000), 185.01);
  assert.equal(hargaDasar(185005, 1000), null);
  assert.equal(hargaDasar(100000, 1.25), 80000);
});

test('satuan utama di depan', () => {
  const b = { satuanDasar: 'liter', satuanUtama: 'm3', satuan: [{ nama: 'm3', isi: 1000 }, { nama: 'rit', isi: null }] };
  assert.deepEqual(daftarSatuan(b).map((s) => s.nama), ['m3', 'liter', 'rit']);
  assert.deepEqual(daftarSatuan({ satuanDasar: null, satuanUtama: null, satuan: [] }), [{ nama: 'pcs', isi: 1 }]);
});

test('sisa ditulis dengan satuan yang enak dibaca', () => {
  assert.equal(tulisSisa(15, 'palet', 40, 'sak'), '15 sak');
  assert.equal(tulisSisa(2500, 'm3', 1000, 'liter'), '2,5 m3');
  assert.equal(tulisSisa(80, 'palet', 40, 'sak'), '2 palet');
  assert.equal(tulisKemajuan(25, 40, 'palet', 40, 'sak'), '25 dari 40 sak');
  assert.equal(tulisKemajuan(0, 80, 'palet', 40, null), '0 dari 2 palet');
});

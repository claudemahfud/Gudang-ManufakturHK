import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saranRestok, pesanRestok } from '@/shared/lib/restok';

const dasar = { stok: 100, stokMinimum: 10, keluar30: 0, dalamPesanan: 0, isiKarton: 0 };

test('saran restok memakai kecepatan keluar 30 hari', () => {
  // 150 pcs / 30 hari = 5/hari; stok 20 habis 4 hari lagi walau masih di atas minimum
  assert.deepEqual(saranRestok({ ...dasar, stok: 20, keluar30: 150 }, 14), { status: 'segera', sisaHari: 4, saran: 60 });
  // barang dalam pesanan mengurangi saran, tidak pernah negatif
  assert.equal(saranRestok({ ...dasar, stok: 20, keluar30: 150, dalamPesanan: 50 }, 14).saran, 10);
  assert.equal(saranRestok({ ...dasar, stok: 20, keluar30: 150, dalamPesanan: 500 }, 14).saran, 0);
  // dibulatkan ke karton penuh
  assert.equal(saranRestok({ ...dasar, stok: 20, keluar30: 150, isiKarton: 24 }, 14).saran, 72);
});

test('status stok tanpa riwayat keluar', () => {
  assert.deepEqual(saranRestok(dasar, 14), { status: 'aman', sisaHari: null, saran: 0 });
  assert.deepEqual(saranRestok({ ...dasar, stok: 4 }, 14), { status: 'kritis', sisaHari: null, saran: 6 });
  assert.equal(saranRestok({ ...dasar, stok: 0, stokMinimum: null }, 14).status, 'habis');
  assert.equal(saranRestok({ ...dasar, stok: 0, stokMinimum: null }, 14).saran, 10);
});

test('pesan pesanan hanya memuat barang yang perlu dibeli, tanpa harga', () => {
  const pesan = pesanRestok('CV Sumber', [
    { namaBarang: 'Gula', sku: 'G1', saran: 48, isiKarton: 24 },
    { namaBarang: 'Teh', sku: 'T1', saran: 0, isiKarton: 0 },
    { namaBarang: 'Kopi', sku: 'K1', saran: 5, isiKarton: 0 },
  ]);
  assert.equal(pesan, 'Pesanan barang untuk CV Sumber:\n1. Gula (G1): 2 karton\n2. Kopi (K1): 5 pcs');
});

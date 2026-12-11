import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pesanTagih, nomorWa } from '@/shared/lib/tagih';

const dasar = { toko: 'Toko Maju', pelanggan: 'Bu Sari', noFaktur: 'INV-001', sisa: 1500000, tempo: '5 Des 2026' };

test('nada pesan mengikuti umur tagihan', () => {
  const terlambat = pesanTagih({ ...dasar, hariTerlambat: 12 });
  assert.match(terlambat, /terlambat 12 hari/);
  assert.match(terlambat, /1\.500\.000/);
  assert.match(terlambat, /INV-001/);
  assert.match(pesanTagih({ ...dasar, hariTerlambat: 0 }), /jatuh tempo hari ini/);
  assert.match(pesanTagih({ ...dasar, hariTerlambat: -3 }), /jatuh tempo 3 hari lagi/);
  assert.doesNotMatch(pesanTagih({ ...dasar, hariTerlambat: null, tempo: null }), /jatuh tempo/);
});

test('nomor WhatsApp: 08xx jadi 628xx, kosong tetap kosong', () => {
  assert.equal(nomorWa('0812-3456 789'), '628123456789');
  assert.equal(nomorWa('+62 812 3456'), '628123456');
  assert.equal(nomorWa(null), '');
});

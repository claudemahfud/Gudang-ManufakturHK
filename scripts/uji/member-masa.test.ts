import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amanCsv, golonganMasa, perpanjangTanggal, pesanIngatMember } from '@/shared/lib/langganan';

test('perpanjang: dari tanggal akhir bila masih berlaku, dari hari ini bila sudah habis', () => {
  assert.equal(perpanjangTanggal('2026-12-20', 1, '2026-12-12'), '2027-01-20');
  assert.equal(perpanjangTanggal('2026-11-01', 1, '2026-12-12'), '2027-01-12');
  assert.equal(perpanjangTanggal(null, 12, '2026-12-12'), '2027-12-12');
  assert.equal(perpanjangTanggal('2026-12-12', 3, '2026-12-12'), '2027-03-12');
});

test('perpanjang: akhir bulan tidak melompat ke bulan berikutnya', () => {
  assert.equal(perpanjangTanggal('2027-01-31', 1, '2026-12-12'), '2027-02-28');
  assert.equal(perpanjangTanggal('2028-01-31', 1, '2026-12-12'), '2028-02-29');
});

test('golongan masa: habis, segera (<=7 hari), aman, tanpa batas', () => {
  const kini = '2026-12-12';
  assert.equal(golonganMasa('2026-12-11', kini), 'habis');
  assert.equal(golonganMasa('2026-12-12', kini), 'segera');
  assert.equal(golonganMasa('2026-12-19', kini), 'segera');
  assert.equal(golonganMasa('2026-12-20', kini), 'aman');
  assert.equal(golonganMasa(null, kini), 'tanpa');
});

test('sel CSV: awalan rumus dilumpuhkan, teks biasa tetap', () => {
  assert.equal(amanCsv('=HYPERLINK("x")'), `'=HYPERLINK("x")`);
  assert.equal(amanCsv('+62812'), "'+62812");
  assert.equal(amanCsv('@cmd'), "'@cmd");
  assert.equal(amanCsv('Toko Maju'), 'Toko Maju');
  assert.equal(amanCsv(''), '');
});

test('pesan ingat member menyebut usaha, tanggal, dan keadaan masa', () => {
  const dasar = { pemilik: 'Pak Budi', namaUsaha: 'Toko Maju', sampai: '2026-12-15' };
  assert.match(pesanIngatMember({ ...dasar, sisa: 3 }), /3 hari lagi/);
  assert.match(pesanIngatMember({ ...dasar, sisa: 0 }), /berakhir hari ini/);
  assert.match(pesanIngatMember({ ...dasar, sisa: -5 }), /sudah berakhir 5 hari lalu/);
  assert.match(pesanIngatMember({ ...dasar, sisa: 3 }), /Toko Maju/);
});

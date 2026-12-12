import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AKSI_KENDALI, aksiKategori, kategoriAksi, labelAksi, rapikanFilterLog } from '@/shared/lib/log-admin';

test('tiap aksi kendali masuk tepat satu kategori', () => {
  assert.equal(new Set(AKSI_KENDALI).size, AKSI_KENDALI.length);
  for (const a of AKSI_KENDALI) assert.ok(kategoriAksi(a), a);
  assert.equal(kategoriAksi('PERPANJANG_MEMBER'), 'Member');
  assert.equal(kategoriAksi('LOGIN_GAGAL'), 'Keamanan');
  assert.equal(kategoriAksi('JUAL_BARANG'), null); // log usaha tidak pernah masuk
});

test('aksiKategori: kategori dikenal memilih aksinya, kosong = semua, asing ditolak', () => {
  assert.deepEqual(aksiKategori('Paket'), ['ATUR_PAKET']);
  assert.equal(aksiKategori('')?.length, AKSI_KENDALI.length);
  assert.equal(aksiKategori('Penjualan'), null);
});

test('labelAksi mengubah garis bawah jadi spasi', () => {
  assert.equal(labelAksi('PERPANJANG_MEMBER'), 'PERPANJANG MEMBER');
});

test('saringan log: bawaan, batas, dan isian salah', () => {
  const ok = (s: string) => rapikanFilterLog(new URLSearchParams(s));
  assert.deepEqual(ok(''), { data: { kategori: '', q: '', dari: null, sampai: null, limit: 50, offset: 0 } });
  const j = ok('kategori=Member&q=%20toko%20&dari=2026-12-01&sampai=2026-12-12&limit=9999&offset=100');
  assert.deepEqual('data' in j && j.data, { kategori: 'Member', q: 'toko', dari: '2026-12-01', sampai: '2026-12-12', limit: 5000, offset: 100 });
  assert.ok('galat' in ok('kategori=Penjualan'));
  assert.ok('galat' in ok('dari=2026-13-40'));
  assert.ok('galat' in ok('dari=2027-02-30'));
  assert.ok('galat' in ok('dari=2026-12-12&sampai=2026-12-01'));
  assert.ok('galat' in ok('offset=-1'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ringkasKasir } from '@/shared/lib/ringkas-kasir';

test('cara bayar memakai uang dibayar, kategori memakai nilai barang, transaksi dihitung sekali', () => {
  const dasar = { tanggal: '2026-12-10T09:15:00', metodeBayar: 'Tunai', biayaKasir: { layanan: 500, pajak: 1000, pembulatan: -100 } };
  const r = ringkasKasir([
    { ...dasar, trxId: 'A', total: '10000', kategori: 'Kopi' },
    { ...dasar, trxId: 'A', total: '5000', kategori: ' ' },
  ]);
  assert.deepEqual(r.caraBayar, [{ label: 'Tunai', nilai: 17800, transaksi: 1 }]);
  assert.deepEqual(r.kategori.map((k) => [k.label, k.nilai]), [['Kopi', 10000], ['Tanpa kategori', 5000]]);
  assert.deepEqual(r.jam, [{ label: '09.00', nilai: 15000, transaksi: 1 }]);
  assert.equal(r.shift[0].label, 'Tanpa shift');
  assert.deepEqual(r.promo, []);
  const hemat = { promo: 'Akhir Tahun', potonganPromo: 1500 };
  assert.deepEqual(ringkasKasir([{ ...dasar, trxId: 'B', total: '8500', promoKasir: hemat }]).promo, [{ label: 'Akhir Tahun', nilai: 1500, transaksi: 1 }]);
});

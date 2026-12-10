import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bagiBulat, hitungPromoPoin, type Promo } from '@/shared/lib/promo';

const p = (x: Partial<Promo>): Promo => ({ nama: 'P', kode: null, tipe: 'persen', nilai: 10, minBelanja: 0, mulai: null, selesai: null, aktif: true, ...x });
const dasar = { belanja: 100000, kode: '', hari: '2026-12-10', poinBelanja: 10000, poinNilai: 100, saldo: 0, tukar: 0, anggota: false };

test('satu promo terbesar; syarat tanggal, minimal belanja, aktif, dan kode kupon dihormati', () => {
  const promo = [
    p({ nama: 'Sepuluh' }),
    p({ nama: 'Kupon', kode: 'HEMAT', tipe: 'rupiah', nilai: 25000 }),
    p({ nama: 'Lewat', nilai: 90, selesai: '2026-12-09' }),
    p({ nama: 'Belum', nilai: 90, mulai: '2026-12-11' }),
    p({ nama: 'Besar', nilai: 90, minBelanja: 200000 }),
    p({ nama: 'Mati', nilai: 90, aktif: false }),
  ];
  assert.equal(hitungPromoPoin({ ...dasar, promo }).promo, 'Sepuluh');
  const k = hitungPromoPoin({ ...dasar, promo, kode: ' hemat ' });
  assert.deepEqual([k.promo, k.potonganPromo, k.netto, k.kuponDitolak], ['Kupon', 25000, 75000, false]);
  assert.equal(hitungPromoPoin({ ...dasar, promo, kode: 'SALAH' }).kuponDitolak, true);
  // potongan rupiah tidak melebihi belanja
  assert.equal(hitungPromoPoin({ ...dasar, belanja: 5000, promo: [p({ tipe: 'rupiah', nilai: 9000 })] }).netto, 0);
});

test('tukar poin dibatasi saldo dan sisa belanja; poin didapat dari nilai sesudah potongan', () => {
  const a = hitungPromoPoin({ ...dasar, promo: [], anggota: true, saldo: 50, tukar: 80 });
  assert.deepEqual([a.tukar, a.potonganPoin, a.netto, a.dapat], [50, 5000, 95000, 9]);
  assert.equal(hitungPromoPoin({ ...dasar, belanja: 250, promo: [], anggota: true, saldo: 50, tukar: 50 }).tukar, 2);
  const tamu = hitungPromoPoin({ ...dasar, promo: [], saldo: 50, tukar: 50 });
  assert.deepEqual([tamu.tukar, tamu.dapat], [0, 0]);
  assert.equal(hitungPromoPoin({ ...dasar, promo: [], anggota: true, saldo: -5, tukar: 3 }).tukar, 0);
});

test('poin dibagi per baris dalam bilangan bulat dengan jumlah tepat', () => {
  assert.deepEqual(bagiBulat(10, [1, 1, 1]), [3, 4, 3]);
  assert.deepEqual(bagiBulat(7, [0, 0]), [0, 7]);
});

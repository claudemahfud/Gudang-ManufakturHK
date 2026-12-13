import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bagiNilai, bulanTertunda, bulanWib, jadwalAngsuran, jatuhTempoKe, nilaiPenyusutan, simulasi } from '@/shared/lib/alat-hitung';

test('angsuran contoh PRD', () => {
  const j = jadwalAngsuran(720_000_000, 12, 36);
  assert.deepEqual([j[0].jumlah, j[0].bunga, j[0].pokok], [23_914_303, 7_200_000, 16_714_303]);
  assert.equal(j.at(-1)!.sisa, 0);
  assert.equal(j.reduce((s, b) => s + b.bunga, 0), 140_914_911);
  assert.equal(j.reduce((s, b) => s + b.pokok, 0), 720_000_000);
});
test('tanpa bunga dan satu bulan', () => {
  assert.deepEqual(jadwalAngsuran(100, 0, 3).map((b) => b.pokok), [33, 33, 34]);
  assert.deepEqual(jadwalAngsuran(1_000_000, 12, 1), [{ ke: 1, pokok: 1_000_000, bunga: 10_000, jumlah: 1_010_000, sisa: 0 }]);
});
test('pokok kecil tidak pernah menghasilkan angsuran minus', () => {
  for (const [p, n] of [[5, 9], [1, 3], [7, 12], [999, 240]]) {
    const j = jadwalAngsuran(p, 0, n);
    assert.ok(j.every((b) => b.pokok >= 0 && b.sisa >= 0));
    assert.equal(j.reduce((s, b) => s + b.pokok, 0), p);
  }
});
test('jatuh tempo akhir bulan', () => {
  assert.deepEqual([1, 2, 3, 12, 14].map((k) => jatuhTempoKe('2027-01-31', k)), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-12-31', '2028-02-29']);
});
test('tiga bulan tidak dibuka', () => {
  const siap = new Date('2026-12-15T05:00:00Z');
  assert.deepEqual(bulanTertunda(siap, null, 96, new Date('2027-04-01T03:00:00Z')), ['2027-01', '2027-02', '2027-03']);
  assert.deepEqual(bulanTertunda(siap, '2027-03', 93, new Date('2027-04-20T03:00:00Z')), []);
  assert.deepEqual(bulanTertunda(siap, null, 2, new Date('2027-12-01T03:00:00Z')), ['2027-01', '2027-02']);
  assert.equal(nilaiPenyusutan({ harga: 920_000_000, nilaiSisa: 320_000_000, akumulasi: 0, sisaBulan: 96 }), 6_250_000);
});
test('penyusutan bulan terakhir tepat habis', () => {
  let akumulasi = 0;
  for (let sisaBulan = 7; sisaBulan > 0; sisaBulan--) akumulasi += nilaiPenyusutan({ harga: 1000, nilaiSisa: 1, akumulasi, sisaBulan });
  assert.equal(akumulasi, 999);
  assert.equal(nilaiPenyusutan({ harga: 1000, nilaiSisa: 1, akumulasi, sisaBulan: 0 }), 0);
});
test('batas bulan memakai WIB', () => assert.equal(bulanWib(new Date('2027-01-31T16:30:00Z')), '2027-01')); // 23.30 WIB
test('biaya tambahan dibagi menurut harga, sisa ke yang terakhir', () => {
  assert.deepEqual(bagiNilai(4_000_000, [100e6, 300e6]), [1_000_000, 3_000_000]);
  assert.deepEqual(bagiNilai(100, [1, 1, 1]), [33, 33, 34]);
  assert.deepEqual(bagiNilai(0, [1, 1]), [0, 0]);
});
test('simulasi contoh PRD', () => {
  const p = { harga: 920e6, nilaiSisa: 320e6, umurBulan: 96, tarif: 500e3, biayaPerJam: 200e3, biayaTetap: 5e6, jamPerBulan: 80, uangMuka: 200e6, bungaPersenTahun: 12, lamaBulan: 36 };
  const s = simulasi(p);
  assert.deepEqual([s.lunas.jamLaba, s.lunas.jamKas, s.lunas.laba, s.lunas.kas], [38, 17, 12_750_000, 19_000_000]);
  assert.deepEqual([s.hutang.jamLaba, s.hutang.jamKas, s.hutang.laba, s.hutang.kas], [62, 97, 5_550_000, -4_914_303]);
  assert.equal(simulasi({ ...p, tarif: 200e3 }).lunas.jamLaba, null);
});
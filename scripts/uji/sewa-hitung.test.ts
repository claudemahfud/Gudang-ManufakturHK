import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jamBelumDicatat, hariAntara, kurangMinimum, lamaSewa, langkahBerikut, nilaiSewa, pajakSewa, pemakaian, perkiraan, puncakTerpakai, type UnitHitung } from '../../src/shared/lib/sewa-hitung';

const unit = (p: Partial<UnitHitung>): UnitHitung => ({ jumlah: 1, tarif: 500_000, satuan: 'jam', minimum: 50, tagihDari: '2026-12-01', hentiPada: null, kembali: [], jam: [], hujanDitagih: false, ...p });
const jam = (kerja: number, henti = 0, sebab: 'hujan' | 'rusak' | 'penyewa' | null = null, tanggal = '2026-12-02') => ({ tanggal, kerja, henti, sebab });

test('minimum 50 jam: 40 jam ditagih 25 juta, 62 jam ditagih 31 juta', () => {
  const a = unit({ jam: [jam(40)] }), b = unit({ jam: [jam(62)] });
  assert.equal(nilaiSewa(a, '2026-12-31') + kurangMinimum(a, '2026-12-31').nilai, 25_000_000);
  assert.equal(nilaiSewa(b, '2026-12-31') + kurangMinimum(b, '2026-12-31').nilai, 31_000_000);
  assert.equal(kurangMinimum(a, '2026-12-31').qty, 10);
  // pemakaian alat yang digantikannya ikut memenuhi minimum
  assert.deepEqual(kurangMinimum(a, '2026-12-31', { qty: 6, nilai: 3_000_000 }), { qty: 4, nilai: 2_000_000 });
  assert.equal(kurangMinimum(a, '2026-12-31', { qty: 30, nilai: 15_000_000 }).nilai, 0);
});

test('jam berhenti: karena penyewa ditagih, rusak tidak, hujan menurut kontrak', () => {
  const t = [jam(5, 2, 'penyewa'), jam(5, 3, 'rusak', '2026-12-03'), jam(5, 1, 'hujan', '2026-12-04')];
  assert.equal(pemakaian(unit({ jam: t }), '2026-12-31'), 17);
  assert.equal(pemakaian(unit({ jam: t, hujanDitagih: true }), '2026-12-31'), 18);
  assert.equal(pemakaian(unit({ jam: t }), '2026-12-03'), 12);
});

test('contoh PRD 5.5: pajak ON dan OFF', () => {
  const dasar = 34_000_000;
  assert.deepEqual(pajakSewa(dasar, { ppn: true, pph23: true }), { ppn: 3_740_000, pph23: 680_000 });
  assert.deepEqual(pajakSewa(dasar, { ppn: false, pph23: false }), { ppn: 0, pph23: 0 });
});

test('hari keluar dan hari kembali dihitung; kembali di hari yang sama = 1 hari', () => {
  assert.equal(hariAntara('2026-12-12', '2026-12-20'), 9);
  assert.equal(hariAntara('2026-12-12', '2026-12-12'), 1);
  assert.equal(hariAntara('2026-12-12', '2026-12-11'), 0);
});

test('sewa bulanan: bulan penuh tepat 1, tagihan tiap akhir bulan berjumlah sama dengan keseluruhannya', () => {
  assert.equal(lamaSewa('bulan', '2026-12-12', '2027-01-11'), 1);
  assert.equal(lamaSewa('bulan', '2026-12-12', '2027-03-11'), 3);
  assert.equal(lamaSewa('bulan', '2027-01-31', '2027-02-27'), 1); // 28 Februari = awal bulan sewa berikutnya
  assert.equal(lamaSewa('bulan', '2026-02-01', '2026-02-14'), 0.5);
  const u = unit({ satuan: 'bulan', tarif: 10_000_001, minimum: 0, tagihDari: '2026-12-12' });
  const tagih = ['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-11'];
  let sudah = 0;
  for (const t of tagih) sudah += nilaiSewa(u, t) - sudah;
  assert.equal(sudah, 30_000_003);
});

test('200 scaffolding keluar, 150 kembali: 50 yang masih ditagih', () => {
  const u = unit({ satuan: 'hari', tarif: 1_000, minimum: 0, jumlah: 200, kembali: [{ jumlah: 150, tanggal: '2026-12-10' }] });
  assert.equal(nilaiSewa(u, '2026-12-10'), 200 * 10 * 1_000);
  assert.equal(nilaiSewa(u, '2026-12-11') - nilaiSewa(u, '2026-12-10'), 50 * 1_000);
});

test('tagihan berhenti pada tanggal henti, walau alat tiba belakangan', () => {
  const u = unit({ satuan: 'hari', tarif: 100, minimum: 0, hentiPada: '2026-12-05', kembali: [{ jumlah: 1, tanggal: '2026-12-09' }] });
  assert.equal(nilaiSewa(u, '2026-12-31'), 500);
  assert.equal(nilaiSewa(unit({ satuan: 'hari', tarif: 100, minimum: 0, hentiPada: '2026-12-05', kembali: [{ jumlah: 1, tanggal: '2026-12-03' }] }), '2026-12-31'), 300);
});

test('alat rusak seharian tidak ditagih pada sewa harian; paket sekali bayar', () => {
  const u = unit({ satuan: 'hari', tarif: 100, minimum: 0, jam: [jam(0, 8, 'rusak')] });
  assert.equal(nilaiSewa(u, '2026-12-05'), 400);
  const p = unit({ satuan: 'paket', tarif: 700 });
  assert.equal(nilaiSewa(p, '2026-12-01'), 700);
  assert.equal(nilaiSewa(p, '2027-12-01'), 700);
  assert.equal(kurangMinimum(p, '2027-12-01').nilai, 0);
  assert.equal(nilaiSewa(p, '2026-11-30'), 0);
});

test('puncak pemakaian alat jumlahan dihitung per hari, bukan dijumlah semua', () => {
  const p = [{ mulai: '2026-12-01', selesai: '2026-12-05', jumlah: 100 }, { mulai: '2026-12-06', selesai: '2026-12-10', jumlah: 120 }];
  assert.equal(puncakTerpakai(p, '2026-12-01', '2026-12-10'), 120);
  assert.equal(puncakTerpakai([...p, { mulai: '2026-12-05', selesai: '2026-12-06', jumlah: 50 }], '2026-12-01', '2026-12-10'), 170);
  assert.equal(puncakTerpakai(p, '2026-12-11', '2026-12-12'), 0);
});

test('perkiraan nilai', () => {
  const d = { jumlah: 1, tarif: 100, minimum: 0, mobilisasi: 5, demobilisasi: 5 };
  assert.equal(perkiraan({ ...d, satuan: 'hari' }, '2026-12-01', '2026-12-10'), 1010);
  assert.equal(perkiraan({ ...d, satuan: 'jam', minimum: 50 }, '2026-12-01', '2026-12-10'), 5010);
});

test('satu langkah berikutnya pada tiap keadaan', () => {
  const d = { status: 'berjalan', hari: '2026-12-10', selesai: '2026-12-20', laporSelesai: null, kurangDeposit: 0, titipan: 0, belumLunas: 0, adaRancangan: false, jamKurang: false, unit: [] as Parameters<typeof langkahBerikut>[0]['unit'] };
  const u = { status: 'keluar', satuan: 'jam', timesheetHariIni: false, belumInspeksi: false };
  assert.equal(langkahBerikut({ ...d, status: 'penawaran' }), 'setujui');
  assert.equal(langkahBerikut({ ...d, kurangDeposit: 1, unit: [{ ...u, status: 'dipesan' }] }), 'terima-titipan');
  assert.equal(langkahBerikut({ ...d, unit: [{ ...u, status: 'dipesan' }] }), 'keluar');
  assert.equal(langkahBerikut({ ...d, unit: [u] }), 'timesheet');
  assert.equal(langkahBerikut({ ...d, unit: [{ ...u, timesheetHariIni: true }] }), 'masuk');
  assert.equal(langkahBerikut({ ...d, laporSelesai: '2026-12-10', unit: [u] }), 'masuk');
  assert.equal(langkahBerikut({ ...d, unit: [{ ...u, status: 'kembali', belumInspeksi: true }] }), 'inspeksi');
  assert.equal(langkahBerikut({ ...d, adaRancangan: true, unit: [{ ...u, status: 'kembali' }] }), 'tagihan');
  assert.equal(langkahBerikut({ ...d, titipan: 5, belumLunas: 5 }), 'pakai-titipan');
  assert.equal(langkahBerikut({ ...d, titipan: 5 }), 'kembalikan-titipan');
  assert.equal(langkahBerikut({ ...d, status: 'selesai' }), 'tidak-ada');
});

test('jam di hour meter yang belum dicatat di timesheet', () => {
  const catatan = [{ kerja: 30, henti: 2 }];
  assert.equal(jamBelumDicatat(100, 140, []), 40);
  assert.equal(jamBelumDicatat(100, 140, catatan), 8);
  assert.equal(jamBelumDicatat(100, 132.9, catatan), 0); // di bawah satu jam
  assert.equal(jamBelumDicatat(null, 140, []), 0);
});

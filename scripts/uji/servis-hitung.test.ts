import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bulanDimuka, bulanSurat, hitungServis, pemakaianBbm, terparah, tulisAturan } from '@/shared/lib/servis-hitung';

const tiap250 = { nama: 'Servis 250 jam', tiapJam: 250, tiapKm: null, tiapHari: null };
const pada = (jam: number | null, tanggal = '2026-12-14', km: number | null = null) => ({ jam, km, tanggal });

test('servis tiap 250 jam, terakhir 1.000: segera mulai 1.200, lewat sesudah 1.250', () => {
  const s = (jam: number) => hitungServis(tiap250, pada(1000), pada(jam));
  assert.equal(s(1199).status, 'aman');
  assert.equal(s(1200).status, 'segera');
  assert.equal(s(1250).status, 'segera');
  assert.equal(s(1250.1).status, 'lewat');
  assert.equal(s(1262).teks, 'lewat 12 jam');
  assert.equal(s(1210).teks, 'sisa 40 jam');
});

test('jam, km, atau tanggal: yang lebih dulu tercapai yang berlaku', () => {
  const j = { nama: 'Servis truk', tiapJam: null, tiapKm: 10_000, tiapHari: 180 };
  const awal = { jam: null, km: 50_000, tanggal: '2026-01-01' };
  assert.equal(hitungServis(j, awal, { jam: null, km: 52_000, tanggal: '2026-02-01' }).status, 'aman');
  assert.equal(hitungServis(j, awal, { jam: null, km: 60_001, tanggal: '2026-02-01' }).teks, 'lewat 1 km');
  assert.equal(hitungServis(j, awal, { jam: null, km: 52_000, tanggal: '2026-06-30' }).teks, 'sisa 0 hari');
  assert.equal(hitungServis(j, awal, { jam: null, km: 52_000, tanggal: '2026-07-01' }).status, 'lewat');
});

test('jarak pendek tidak selalu "segera"; tanpa meter tidak dianggap aman', () => {
  assert.equal(hitungServis({ ...tiap250, tiapJam: 20 }, pada(0), pada(5)).status, 'aman');
  assert.equal(hitungServis(tiap250, pada(null), pada(null)).status, 'tanpa-meter');
  assert.equal(hitungServis(tiap250, pada(null), pada(900)).teks, 'hour meter belum diisi');
  assert.equal(terparah(['aman', 'lewat', 'segera']), 'lewat');
  assert.equal(terparah([]), 'aman');
  assert.equal(tulisAturan({ nama: '', tiapJam: 1000, tiapKm: null, tiapHari: 365 }), 'Tiap 1.000 jam atau 365 hari');
});

test('lama surat dalam bulan', () => {
  assert.equal(bulanSurat('2026-01-01', '2026-12-31'), 12);
  assert.equal(bulanSurat('2026-12-14', '2027-12-14'), 12);
  assert.equal(bulanSurat('2026-12-14', '2027-12-13'), 12);
  assert.equal(bulanSurat('2026-12-14', '2027-12-15'), 13);
  assert.equal(bulanSurat('2026-12-14', '2026-12-20'), 1);
});

test('pembebanan surat: mulai bulan berlaku, berhenti tepat di bulan terakhir', () => {
  const kini = new Date('2027-03-10T05:00:00Z');
  assert.deepEqual(bulanDimuka('2026-12-14', '2026-12-10', null, 12, kini), ['2026-12', '2027-01', '2027-02']);
  assert.deepEqual(bulanDimuka('2026-12-14', '2026-12-10', '2027-02', 9, kini), []);
  assert.deepEqual(bulanDimuka('2026-12-14', '2027-02-01', null, 12, kini), ['2027-02']);
  assert.equal(bulanDimuka('2025-01-01', '2025-01-01', null, 12, kini).at(-1), '2025-12');
});

test('BBM: liter per jam, pengisian tanpa jam digabung, yang boros ditandai', () => {
  const h = pemakaianBbm([
    { id: 'a', liter: 100, jam: 1000 }, { id: 'b', liter: 100, jam: 1010 }, { id: 'c', liter: 60, jam: null }, { id: 'd', liter: 40, jam: 1020 },
    { id: 'e', liter: 110, jam: 1030 }, { id: 'f', liter: 200, jam: 1040 }, { id: 'g', liter: 100, jam: 1050 },
  ]);
  assert.equal(h.has('a'), false);
  assert.deepEqual(h.get('b'), { perJam: 10, boros: false });
  assert.equal(h.has('c'), false);
  assert.deepEqual(h.get('d'), { perJam: 10, boros: false });
  assert.deepEqual(h.get('f'), { perJam: 20, boros: true });
  assert.deepEqual(h.get('g'), { perJam: 10, boros: false });
});

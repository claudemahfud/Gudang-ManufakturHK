import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { buatZip, keCsv } from '@/shared/lib/backup-csv';

test('CSV membuang kolom rahasia dan menjinakkan rumus', () => {
  const csv = keCsv([{ nama: '=1+1', jumlah: -5, password_hash: 'x', info: { a: 'b;c' }, kosong: null }], /_hash/);
  assert.equal(csv, '﻿"nama";"jumlah";"info";"kosong"\r\n"\'=1+1";"-5";"{""a"":""b;c""}";""');
});

test('ZIP berisi berkas utuh', () => {
  const zip = buatZip([{ nama: 'a.csv', isi: 'halo' }, { nama: 'b.csv', isi: '' }]);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const padat = zip.readUInt32LE(18);
  assert.equal(inflateRawSync(zip.subarray(35, 35 + padat)).toString(), 'halo');
  assert.equal(zip.readUInt16LE(zip.length - 12), 2);
});

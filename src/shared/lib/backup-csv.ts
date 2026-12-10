// Backup CSV: satu berkas per tabel, dibungkus ZIP (dibuka langsung oleh Windows). Hanya server.
import { crc32, deflateRawSync } from 'node:zlib';

/** Sama dengan export.ts: pemisah ';' + BOM agar langsung rapi di Excel Indonesia. */
export function keCsv(baris: Record<string, unknown>[], buang: RegExp): string {
  if (!baris.length) return '﻿';
  const kolom = Object.keys(baris[0]).filter((k) => !buang.test(k));
  const sel = (v: unknown) => {
    let s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v);
    // teks berawalan = + - @ dijalankan Excel sebagai rumus; angka negatif dibiarkan
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return '﻿' + [kolom.map(sel).join(';'), ...baris.map((b) => kolom.map((k) => sel(b[k])).join(';'))].join('\r\n');
}

/** ZIP minimal (deflate, nama ASCII). shortcut: tanpa ZIP64; batas 4 GB / 65535 berkas. */
export function buatZip(berkas: { nama: string; isi: string }[]): Buffer {
  const bagian: Buffer[] = [];
  const daftar: Buffer[] = [];
  let posisi = 0;
  for (const { nama, isi } of berkas) {
    const n = Buffer.from(nama);
    const asli = Buffer.from(isi);
    const padat = deflateRawSync(asli);
    // versi 20, metode 8 (deflate), tanggal 1980-01-01, CRC, ukuran padat & asli, panjang nama
    const inti = Buffer.alloc(26);
    inti.writeUInt16LE(20, 0);
    inti.writeUInt16LE(8, 4);
    inti.writeUInt16LE(0x21, 8);
    inti.writeUInt32LE(crc32(asli), 10);
    inti.writeUInt32LE(padat.length, 14);
    inti.writeUInt32LE(asli.length, 18);
    inti.writeUInt16LE(n.length, 22);

    const lokal = Buffer.alloc(4);
    lokal.writeUInt32LE(0x04034b50);
    bagian.push(lokal, inti, n, padat);

    const pusat = Buffer.alloc(6);
    pusat.writeUInt32LE(0x02014b50);
    pusat.writeUInt16LE(20, 4);
    const ekor = Buffer.alloc(14);
    ekor.writeUInt32LE(posisi, 10);
    daftar.push(pusat, inti, ekor, n);

    posisi += 4 + inti.length + n.length + padat.length;
  }
  const isiDaftar = Buffer.concat(daftar);
  const akhir = Buffer.alloc(22);
  akhir.writeUInt32LE(0x06054b50, 0);
  akhir.writeUInt16LE(berkas.length, 8);
  akhir.writeUInt16LE(berkas.length, 10);
  akhir.writeUInt32LE(isiDaftar.length, 12);
  akhir.writeUInt32LE(posisi, 16);
  return Buffer.concat([...bagian, isiDaftar, akhir]);
}

# F3: Shift kasir dan laporannya (Mode F&B)

## Shift (menyempurnakan Cash Opname, bukan menu baru)
- Satu baris `cash_opname` = satu shift. Status `buka`, lalu `pas` / `lebih` / `kurang`.
- Satu akun hanya boleh punya satu shift terbuka.
- Buka: nama shift dan kas awal, dari layar Kasir atau Cash Opname.
- Penjualan kasir mencatat `shift_id` shift terbuka milik kasir itu dan `metode_bayar`.
- Tutup: kasir mengisi uang fisik dan kas keluar. Omset tunai dihitung sistem, tidak bisa diketik.
  Kas seharusnya = kas awal + tunai - kas keluar. Selisih dibukukan seperti sebelumnya.
- Pimpinan boleh menutup shift akun lain.
- Berjualan tanpa shift tetap boleh; di laporan tampil sebagai "Tanpa shift".
- Form opname manual lama dihapus.

## Laporan
Halaman Laporan Penjualan (Mode F&B) menambah ringkasan per kategori, cara bayar, jam, dan shift
dari data yang sedang disaring. Per cara bayar dan shift memakai uang yang dibayar
(barang + layanan + pajak + pembulatan); per kategori dan jam memakai nilai barang.

Sekaligus diperbaiki: HPP laporan memakai HPP aktual baris, sehingga menu yang dibuat saat dipesan
tidak lagi terhitung tanpa modal.

## Tidak dikerjakan
Kewajiban membuka shift, setoran per shift, hitung uang per pecahan.

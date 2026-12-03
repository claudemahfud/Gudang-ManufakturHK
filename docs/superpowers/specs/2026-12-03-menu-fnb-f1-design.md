# F1: Menu F&B (kategori, foto, varian, tambahan, metode stok)

Disetujui pemilik 03/12/2026: **cara A**.

## Tujuan
Kasir F&B menampilkan menu yang bisa dijual, dikelompokkan, tanpa jalur kedua untuk stok, HPP, laporan, jurnal, dan franchise.

## Pendekatan
- **A (dipilih):** menu tetap baris `inventory`. Varian = barang sendiri (resep sendiri) dengan nama grup sama. Tambahan = menu kecil dengan resep sendiri, tercatat sebagai baris penjualan terpisah.
- **B (ditolak):** tabel menu terpisah dengan opsi varian. Lebih ringan diisi bila kombinasi banyak, tetapi butuh jalur kedua di POS, laporan, dan franchise.

## Aturan
- `metode_stok`
  - `stok_jadi` (bawaan, perilaku lama): stok menu berkurang; diisi lewat Produksi Dapur.
  - `saat_dipesan`: saat dijual, bahan resep dipotong di cabang kasir. HPP = bahan + biaya lain resep per porsi.
- Stok berupa bilangan bulat, jadi `saat_dipesan` mensyaratkan `takaran / hasil per batch` bilangan bulat (pakai satuan gram/ml/pcs). Ditolak bila tidak.
- `saat_dipesan` hanya bila resep ada dan stok menu 0. Produksi Dapur menolak menu ini.
- Pemakaian bahan dicatat di `barang_keluar.pakai_bahan`, agar pembatalan mengembalikan bahan, bukan stok menu.
- Retur "layak masuk stok" ditolak untuk menu `saat_dipesan`.
- `tampil_kasir`: kosong = otomatis (tampil bila harga jual > 0), bisa dipaksa. Hanya Mode F&B.
- Tambahan muncul untuk menu sekategori; tambahan tanpa kategori muncul di semua menu.
- Foto: WebP 256 px di tabel `menu_foto`.
- Pengaturan ada di halaman Master Resep & HPP (tombol "Atur Menu"), hak tim Dapur Pusat.

## Tidak termasuk
Harga tambahan berbeda per ukuran, varian otomatis dari satu menu, pilihan wajib. Tipe pesanan, meja, pajak, bayar terpisah masuk F2.

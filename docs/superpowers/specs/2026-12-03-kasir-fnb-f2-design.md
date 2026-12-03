# F2: Kasir F&B

Disetujui pemilik 03/12/2026 ("lanjutkan"). Hanya Mode F&B; kasir Manufaktur tidak berubah.

## Isi
- **Pajak, layanan, pembulatan:** diatur Direktur di Pengaturan Perusahaan. Layanan dari nilai sesudah diskon; pajak (PB1) dari nilai sesudah diskon + layanan; total dibulatkan ke kelipatan terdekat (0/100/500/1000). Server menghitung sendiri.
- Jurnal: akun `2-1250` Pajak Restoran (PB1), `4-1500` Biaya Layanan, pembulatan ke `4-9000`. Porsi tiap baris disimpan di `barang_keluar.biaya_kasir`, agar batal per baris mengembalikan jumlah yang tepat. `barang_keluar.total` tetap nilai barang (laporan penjualan tidak berubah).
- **Tipe pesanan & meja:** Makan di tempat, Bawa pulang, Antar; nomor meja teks bebas; tercetak di struk.
- **Simpan pesanan:** tabel `pesanan_tahan` per cabang. Melanjutkan = diambil dan dihapus sekaligus, jadi dua kasir tidak bisa mengambil pesanan yang sama. Stok belum berkurang. Diskon tidak ikut disimpan.
- **Bayar terpisah:** pilih barang yang dibayar sekarang; sisanya otomatis jadi pesanan tersimpan.

## Pendekatan
- Bayar terpisah lewat simpan pesanan (dipilih): tiap bagian adalah penjualan biasa.
- Satu transaksi dengan banyak cara bayar (ditunda): mengubah jurnal, setoran, dan verifikasi transfer.

## Tidak termasuk
Daftar meja/denah, cetak ke dapur, banyak cara bayar dalam satu struk, laporan per tipe pesanan (F3).
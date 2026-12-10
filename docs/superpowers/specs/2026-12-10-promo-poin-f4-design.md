# F4: Promo dan poin pelanggan (kasir F&B)

## Aturan
- Satu promo per nota: yang potongannya terbesar di antara promo otomatis dan kupon yang diketik.
- Promo: persen atau rupiah, minimal belanja, tanggal berlaku (WIB), aktif/nonaktif.
- Urutan potongan: diskon manual (PIN tetap berlaku), lalu promo, lalu tukar poin. Layanan dan pajak dihitung sesudahnya.
- Pelanggan poin = kontak bertelepon. Kasir boleh mendaftarkan dari layar kasir.
- Dapat poin: 1 poin per Rp X belanja (sesudah potongan). Tukar: 1 poin = Rp Y. Nilai 0 = fitur mati (bawaan).
- Batal item mengembalikan poin baris itu. Saldo boleh negatif jika poin sudah terpakai.
- Potongan masuk akun Potongan Penjualan, sama seperti diskon.

## Menyatu dengan yang ada
Hitungan satu fungsi untuk layar dan server. Struk memakai baris biaya yang sudah ada.
Laporan Penjualan F&B mendapat ringkasan per promo; angka diskon laporan dihitung dari harga dikurangi nilai bayar.
Pengaturan di halaman baru "Promo & Poin" (pimpinan).

## Di luar cakupan
Promo per menu atau kategori, jam happy hour, kuota kupon, poin kedaluwarsa, pencatatan poin sebagai kewajiban di neraca.

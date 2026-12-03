# Rancangan: Mode ke-3 "Gudang UMKM"

Tanggal: 30/11/2026 (tanggal proyek). Status: **disetujui pemilik** (termasuk semua butir [usulan]).
Tanda **[pemilik]** = diputuskan pemilik. Tanda **[usulan]** = diisi penulis, boleh dikoreksi.

## Maksud
- [pemilik] Untuk UMKM (usaha rumahan kecil): pencatatan sederhana, tanpa karyawan, satu pengelola.
- [pemilik] Mengadopsi Manufaktur tetapi jauh lebih sederhana. Laporan margin, profit, dan hutang tetap ada.
- [pemilik] Hanya satu usaha UMKM, di dalam aplikasi yang sama.

## Tujuan
1. [pemilik] Menu utama: Barang Masuk, Barang Keluar, Barang Rusak, Penjualan, Laporan Penjualan; plus fitur umum akun dan kelancaran aplikasi.
2. [pemilik] Hutang ke suplier **dan** hutang pelanggan (piutang).
3. [pemilik] Satuan barang dan korelasinya (pcs/karton, isi per karton, harga beli per pcs dan per karton, satuan dasar) **100% sama dengan Manufaktur**, memakai kode yang sama (`src/shared/lib/satuan.ts`, `konversiKePcs`, `PilihSatuan`).
4. [pemilik] Pembelian boleh **tanpa suplier**, dari pasar. Suplier tidak wajib di Mode UMKM. **Tanpa suplier = pembayaran selalu lunas.**

## Bukan tujuan
[usulan] Tidak ada di Mode UMKM: cabang dan mutasi, PO, surat jalan, ekspedisi, setoran dan verifikasi transfer, persetujuan berjenjang, komisi dan salesman, pengajuan diskon, franchise, resep/produksi, cash opname, halaman jurnal/buku besar/neraca, dan retur pelanggan (salah input dibereskan dengan membatalkan transaksinya). Tidak ada pendaftaran akun mandiri dan tidak ada banyak pemilik UMKM.

## Yang dianggap gagal
- Transaksi, stok, uang, atau barang UMKM muncul di Manufaktur/F&B, atau sebaliknya.
- Perilaku satuan berbeda dengan Manufaktur.
- Pengelola harus mengerti akuntansi atau menunggu persetujuan siapa pun.
- Manufaktur atau F&B berubah perilaku.

## Cara membangun
| Cara | Kelebihan | Biaya |
|---|---|---|
| 1. Mode ke-3 di modul yang ada | logika satuan, stok, pembukuan satu; sesuai aturan anti-duplikasi | Manufaktur/F&B ikut tersentuh dan harus diuji ulang |
| 2. Halaman khusus `/umkm/*` | tampilan paling bebas | formulir ganda, satuan bisa menyimpang, melanggar anti-duplikasi |
| 3. Aplikasi dan database terpisah | data terisolasi penuh | semua perbaikan dua kali; bukan "Mode ke-3" |

**[pemilik] memilih Cara 1.**

## Menu dan perilaku

**Beranda** [usulan]: penjualan hari ini, laba kotor hari ini, uang masuk/keluar, total hutang suplier, total hutang pelanggan, stok menipis.

**Master Barang**: sama dengan Manufaktur termasuk satuan. [usulan] Bila SKU dikosongkan, dibuat otomatis berawalan `UMKM-`. SKU unik di seluruh aplikasi (aturan database sekarang): SKU yang sudah dipakai Mode lain ditolak dengan pesan jelas.

**Barang Masuk** (pembelian): pilihan **Beli dari**:
- *Pasar / tanpa suplier*: [usulan] nama pasar atau toko boleh diisi, tidak wajib, dengan saran dari isian sebelumnya. Skema selalu **lunas**; pilihan hutang dan jatuh tempo disembunyikan, dan **server menolak** hutang tanpa suplier.
- *Suplier*: pilih suplier; boleh lunas atau hutang (jatuh tempo bawaan 30 hari). Hutang masuk Hutang Suplier.

Pembelian dari pasar tidak membuat catatan suplier palsu. `barang_masuk.supplier` sekarang `NOT NULL`; bentuk penyimpanan asal pasar diserahkan ke pembangun, asalkan daftar dan laporan menampilkan "Pasar: <nama>" (atau "Pasar") dan bisa dibedakan dari suplier.

**Penjualan** [usulan]: satu formulir ringkas untuk semua penjualan: pilih barang (pcs/karton), jumlah, harga, diskon; bayar **Tunai**, **Transfer/QRIS**, atau **Ngebon** (boleh dengan uang muka; nama pelanggan wajib). Penjualan tunai tanpa nama dicatat sebagai "Umum". Cetak struk 58 mm dan bagikan lewat WhatsApp. Daftar riwayat dengan tombol batal. Memakai mesin Faktur Penjualan yang ada (`faktur-penjualan.ts`, yang sudah mendukung piutang dan karton), dengan tampilan disederhanakan. Kasir POS tidak dipakai karena tidak mendukung ngebon.

**Barang Keluar** [usulan]: khusus barang keluar **bukan penjualan** yang diketahui penyebabnya: dipakai sendiri atau bonus/sampel. Selisih hitungan masuk menu Stock Balancing. Stok berkurang, nilainya (HPP) masuk biaya di laporan laba, tanpa uang masuk. Ini perilaku baru. Alasannya: pemilik menyebut Barang Keluar dan Penjualan sebagai dua menu; tanpa pembagian ini keduanya tumpang tindih.

**Barang Rusak**: sama dengan sekarang (stok berkurang, kerugian dibukukan).

**Pengeluaran** [usulan]: biaya usaha (listrik, kemasan, transport, dll.) dicatat langsung, selalu lunas, tanpa persetujuan. Tanpa ini laba bersih tidak bisa dihitung.

**Laporan Penjualan** : per rentang tanggal: omset, potongan, HPP, **laba kotor dan margin %**, per produk, per cara bayar. [usulan] Lalu **laba bersih** = laba kotor − pengeluaran − barang keluar bukan penjualan − barang rusak. Ekspor Excel.

**Hutang Suplier** dan **Hutang Pelanggan**: daftar, jatuh tempo, bayar sebagian atau lunas, riwayat bayar. Memakai halaman Hutang dan Piutang yang ada.

**Fitur umum** [usulan]: profil akun dan ganti sandi, Profil Usaha (nama, alamat, telepon, logo untuk struk; memakai `identitas_perusahaan`), daftar Suplier dan Pelanggan, stok menipis, ekspor Excel, tampilan nyaman di ponsel.

## Keputusan tambahan sesudah tinjauan pembangun [usulan]
- **Suplier tidak wajib juga di Master Barang** (server dan formulir sekarang mewajibkannya, bahkan mewajibkan minimal satu suplier terdaftar). Pemeriksaan nama barang ganda dibatasi per Mode, agar pesan galat tidak membocorkan barang atau suplier Mode lain.
- **Daftar Suplier dan Pelanggan UMKM terpisah.** `kontak` belum punya `divisi`: perlu kolom baru, pengisian data lama, aturan nama ganda per Mode, dan penyaringan di API kontak/suplier serta total hutang per suplier.
- **Cara bayar:** Tunai, Transfer, dan QRIS dipisah (akunnya sudah terpisah). Berlaku untuk penjualan dan uang muka ngebon. Pembelian, pengeluaran, dan bayar hutang memilih Tunai atau Transfer. CHECK `faktur_penjualan.metode_bayar` perlu menerima QRIS.
- **Semua salah input bisa dibatalkan** tanpa jurnal manual: penjualan, barang masuk, barang keluar, barang rusak, pengeluaran, dan **setiap pembayaran** hutang suplier maupun pelanggan (pembatalan pembayaran belum ada, harus dibuat). Pembelian hutang yang sudah dicicil dibatalkan setelah pembayarannya dibatalkan. Pembatalan memakai jurnal pembalik; pembelian yang stoknya sudah terpakai ditolak seperti sekarang.
- **Stok fisik lebih banyak atau kurang dari catatan:** lewat menu **Stock Balancing** (lihat bagiannya).
- **Hutang dan Piutang** perlu perubahan server, bukan sekadar dipakai ulang: `/api/piutang` belum menyaring Mode, dan `/api/hutang` mengubah nilai selain FNB menjadi MANUFAKTUR.
- **Log aktivitas** tetap satu log audit bersama untuk akun yang sekarang sudah berhak melihatnya (pengecualian dari aturan pemisahan, karena usahanya milik perusahaan yang sama). Pengelola UMKM tidak membuka halaman log. Reset Total tetap menghapus data semua Mode, termasuk UMKM.

## Saldo Awal
[pemilik] Usahanya sudah berjalan, belum ada administrasi, dan catatannya kacau. Usulan halaman Saldo Awal disetujui.

[usulan] Saldo Awal harus toleran terhadap data yang belum lengkap:
- Empat bagian: **stok** (hasil hitung fisik per barang, dalam pcs/karton, dengan harga beli sebagai modal), **uang** yang ada sekarang (Tunai, Bank, QRIS), **hutang lama ke suplier**, dan **bon lama pelanggan**.
- Diisi bertahap, tidak perlu selesai sekaligus. Barang, hutang lama, atau bon lama yang baru diingat bisa ditambahkan kapan saja, ditandai "saldo awal".
- Setiap isian bisa dibatalkan lalu diisi ulang. Selisih stok yang ditemukan belakangan dibereskan lewat Stock Balancing.
- Saldo awal **bukan** penjualan, pembelian, biaya, atau laba: tidak memengaruhi laporan laba. Lawan pembukuannya modal.
- Hutang lama dan bon lama bisa dicicil seperti biasa. Harga beli yang tidak diketahui boleh diisi perkiraan, dengan peringatan bahwa margin barang itu ikut perkiraan.
- Beranda menampilkan panduan "Mulai dari sini" sampai pengelola menandai Saldo Awal selesai.

## Stock Balancing
[pemilik] Menu untuk menyamakan stok bila data aplikasi dan jumlah aktual berbeda. Mode UMKM **tidak terlalu ketat, tetapi semua wajib tercatat**.

[usulan]
- Pengelola memilih satu atau beberapa barang kapan saja (tidak harus semua), lalu mengisi **jumlah aktual** dalam pcs dan/atau karton (mis. 2 karton 5 pcs), memakai logika satuan yang sama.
- Aplikasi menampilkan stok tercatat, jumlah aktual, selisih, dan nilai selisih (HPP) sebelum disimpan. Setelah disimpan, stok mengikuti jumlah aktual.
- **Longgar:** tanpa persetujuan dan tanpa sesi yang mengunci transaksi. Alasan dipilih cepat (Belum tahu, Salah catat, Hilang, Lupa dicatat saat jual/beli, Lainnya), bawaannya "Belum tahu"; keterangan tidak wajib.
- **Semua tercatat:** setiap barang yang dihitung disimpan, termasuk yang selisihnya nol, dengan stok tercatat, jumlah aktual, selisih, nilai, alasan, waktu, dan akun. Riwayat tidak bisa diubah atau dihapus; salah hitung dibatalkan dengan catatan pembalik atau dihitung ulang.
- Selisih masuk laporan laba sebagai **Selisih Stok** (kurang mengurangi laba, lebih menambah), tanpa uang. Riwayat bisa difilter per tanggal dan barang, dan diekspor Excel.
- Stok tercatat dibaca saat menyimpan, di dalam transaksi yang sama, sehingga penjualan yang terjadi saat menghitung tidak tertimpa diam-diam: bila angkanya sudah berubah, tampilkan ulang sebelum disimpan.
- Penjualan melebihi stok tercatat **tetap ditolak** (agar stok dan modal tidak rusak), dengan tombol pintas "Sesuaikan stok" ke barang itu.
- Temuan: tabel `stok_fisik_sesi` dan `stok_fisik` sudah ada di skema, dan pada pencarian di `src` belum dipakai halaman atau API mana pun. Dipakai ulang (perlu kolom Mode dan nilai selisih), bukan membuat tabel baru. Menu ini hanya untuk Mode UMKM.

## Uang
[pemilik] Pengelola melihat sisa uang; **Tambah Modal**, **Ambil untuk Pribadi**, dan **Pindah Uang** disetujui.

- Saldo **Tunai, Bank, dan QRIS** tampil di Beranda, dengan riwayat uang masuk dan keluar per saldo.
- Tambah Modal, Ambil untuk Pribadi, dan Pindah Uang antar saldo bukan pendapatan atau biaya: tidak mengubah profit. Ketiganya bisa dibatalkan.
- [usulan] Bila transaksi membuat saldo minus, aplikasi **memperingatkan tetapi tidak menolak**, karena catatan awal pasti belum lengkap. Peringatan menyarankan Saldo Awal atau Tambah Modal.

## Akun dan akses
- [usulan] Role baru **Pengelola UMKM**, dibuat oleh Administrator, `divisi_assigned = 'UMKM'`. Ia memegang semua menu UMKM termasuk harga beli, margin, profit, dan hutang, serta tidak bisa pindah Mode.
- [pemilik, 03/12/2026] Superuser (role utama Administrator) juga boleh membuka Mode UMKM, termasuk Hutang Suplier dan Profil Usaha.
- [usulan] Direktur Utama boleh pindah ke Mode UMKM untuk melihat dan mengelola. Role lain tidak mendapat akses.
- Server yang menentukan: akun Pengelola UMKM **hanya** bisa membaca dan mengubah data `divisi = 'UMKM'`, apa pun yang dikirim browser; API di luar menu UMKM menolaknya. Akun lain tanpa hak tidak bisa membaca atau menulis data UMKM.
- Pemisahan tugas (setoran, "tidak boleh memproses milik sendiri") tidak berlaku di UMKM. Uang penjualan **langsung** masuk Kas/Bank/QRIS UMKM, tidak lewat akun "Kas di Tangan Sales".

## Pemisahan data dan pembukuan
- Nilai Mode baru: `'UMKM'` pada kolom `divisi` / `entitas` yang sudah ada. Pembukuan UMKM entitas tersendiri, dicatat otomatis di belakang layar.
- Temuan: ada sekitar 25 baris di 19 berkas yang menganggap nilai kosong atau bukan-F&B sebagai Manufaktur, `entitasDari` memetakan selain FNB ke MANUFAKTUR, dan `jurnal.entitas` dibatasi CHECK ke dua nilai. Ini **wajib** dibereskan di satu tempat sebelum menu UMKM dibuka. Sekitar 50 percabangan `isFnb`/`isManufaktur` di 11 berkas tampilan harus diperiksa.
- Fungsi stok (`stock.ts`) tidak memeriksa divisi. Semua jalur tulis yang menerima SKU harus menolak SKU milik Mode lain.
- Migrasi database: melonggarkan CHECK entitas dan menambah penyimpanan asal pasar. Migrasi disimpan di `supabase/migrations/`, diuji dalam rollback sebelum dijalankan.
- Cabang UMKM hanya "Pusat" dan tidak ditampilkan.

## Batasan proyek
Aturan `claude.md` berlaku: anti-duplikasi, env tidak pernah diunggah, TypeScript, WCAG AA, layout compact dan dinamis (ponsel 360 px ke atas), tanpa emoji di UI. Database produksi dipakai bersama; uji data dilakukan dalam transaksi rollback.

## Urutan pengerjaan [usulan]
1. Fondasi: tipe Mode di satu tempat, pemisahan di server (termasuk kontak), role, migrasi. Manufaktur/F&B diuji tidak berubah.
2. Master Barang dan Barang Masuk (termasuk pasar).
3. Penjualan dan Hutang Pelanggan (termasuk batal pembayaran).
4. Barang Keluar, Barang Rusak, Stock Balancing, Pengeluaran, Hutang Suplier (termasuk batal pembayaran).
5. Saldo Awal dan Uang.
6. Laporan, Beranda, Profil Usaha, rapikan menu.

Mode UMKM baru bisa dipilih pengguna setelah semua tahap selesai dan diuji.

## Diserahkan ke pembangun
Nama berkas dan fungsi, bentuk penyimpanan asal pasar, susunan komponen, dan cara menguji.

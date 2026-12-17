# Panduan Pengembang (Developer Guide) — Gudang Manufaktur HK

Dokumen ini adalah pedoman utama bagi developer dan asisten AI yang bekerja di repositori ini.

---

## 🔒 ATURAN ENV & RAHASIA (WAJIB, TANPA PENGECUALIAN)

> [!CAUTION]
> **ENV TIDAK BOLEH DIUNGGAH KE MANA PUN. JANGAN MELOLOSKAN SATU PUN.**
> Pernah terjadi: sandi database ditulis langsung di skrip, ter-push ke repo publik, dan tetap tersimpan di riwayat git setelah dihapus dari berkas. Satu-satunya perbaikan yang menutup kebocoran adalah mengganti sandinya.

**Yang termasuk rahasia:** semua berkas env (`.env`, `.env.local`, `.env.production`, `*.env`, `env.txt`, ekspor env dari Vercel), `DATABASE_URL`, sandi database, `AUTH_SECRET`, `APP_SECRET`, API key / token apa pun, `service_role` key, private key, sandi dan PIN akun, serta cadangan repo atau dump database yang memuat salah satunya. Satu-satunya berkas env yang boleh masuk git adalah `.env.example`, dan **isinya hanya nama variabel dengan nilai contoh palsu**.

**Dilarang** mengirim rahasia ke: commit, cabang, atau riwayat git (repo publik **maupun private**); isi atau judul PR, issue, komentar; chat, termasuk chat dengan asisten AI; tangkapan layar; log aplikasi, log build, dan keluaran terminal; Google Drive, email, paste site, atau layanan pihak ketiga lain; variabel berawalan `NEXT_PUBLIC_` (ikut terkirim ke browser).

**Aturan kode:**
* Semua rahasia dibaca dari `process.env`. Dilarang menulisnya di kode, skrip sekali pakai, migrasi, seed, tes, atau dokumentasi, juga sebagai nilai cadangan (`process.env.X || 'nilai-asli'`).
* Skrip yang butuh env dijalankan dengan `node --env-file=.env.local ...`.
* Asisten AI: jangan menampilkan isi berkas env atau mencetak nilai rahasia. Bila perlu memeriksa, cetak nama variabel atau hasil benar/salah saja.
* Rahasia produksi hanya disimpan di `.env.local` (komputer sendiri) dan di Environment Variables milik Vercel, ditandai **Sensitive**. Pemilik yang mengetik nilainya sendiri.

**Wajib sebelum setiap commit dan push:**
1. `git status` dan `git diff --cached --name-only`: tidak ada berkas env selain `.env.example`. Dilarang `git add -f` untuk berkas env.
2. Periksa isi diff: tidak ada URL database bersandi, token, atau kunci.
3. Dilarang melonggarkan pola env di `.gitignore` dan `.vercelignore`.
4. Ragu apakah sebuah nilai itu rahasia? Anggap rahasia dan **hentikan push**.

**Bila rahasia terlanjur lolos:** ganti (rotate) rahasia itu **lebih dulu**, baru bersihkan riwayat git, lalu minta GitHub Support membuang cache dan referensi PR. Menghapus berkas atau menulis ulang riwayat saja **tidak** menutup kebocoran.

### Pindah ke akun GitHub baru dan database Supabase baru

Daftar ini dipakai **saat pemindahan dilakukan**. Pemindahan belum dijadwalkan; jangan memulainya tanpa perintah pemilik.

1. **Rahasia baru semua.** Proyek Supabase baru memakai sandi database baru yang acak; buat `AUTH_SECRET`, `APP_SECRET`, dan API key baru. Dilarang menyalin rahasia lama.
2. **Jangan membawa riwayat lama mentah-mentah.** Sebelum push pertama ke repo baru, pindai **seluruh riwayat** untuk rahasia (mis. `gitleaks detect` atau GitHub secret scanning). Bila ragu, mulai repo baru dari satu commit awal yang bersih.
3. Jangan pernah push dari cadangan (`*.bundle`) atau salinan repo yang dibuat sebelum riwayat dibersihkan.
4. Repo baru dibuat **Private**. Aktifkan **Secret scanning** dan **Push protection** sebelum push pertama (bila paket akun menyediakannya).
5. `.gitignore` dan `.vercelignore` harus sudah ikut di commit pertama. Periksa `git ls-files` sebelum push: hanya `.env.example`.
6. Isi Environment Variables di Vercel lewat dashboard oleh pemilik, bukan lewat berkas yang diunggah atau ditempel di chat.
7. Data database dipindahkan lewat dump yang disimpan di luar folder repo, lalu dihapus setelah selesai.
8. Setelah pindah terbukti berjalan: matikan atau hapus proyek lama dan cabut semua kunci lama.

---

## ⚠️ PENTING: ATURAN ANTI-DUPLIKASI FITUR (WAJIB DIBACA)

> [!CAUTION]
> **JANGAN MEMBUAT FITUR / HALAMAN / API DUPLIKAT!**
> 
> Sebelum mengusulkan, merancang, atau membuat fitur baru:
> 1. **Periksa Daftar Modul & Rute yang Sudah Ada** di bagian katalog bawah atau di [src/router/routes.ts](file:///d:/SourceCode/Gudang-ManufakturHK/src/router/routes.ts).
> 2. **Periksa Controller API yang Sudah Ada** di folder `src/app/api/**`.
> 3. **Periksa Skema Database yang Sudah Ada** di [src/shared/lib/db/schema.ts](file:///d:/SourceCode/Gudang-ManufakturHK/src/shared/lib/db/schema.ts).
> 
> **Jika fungsi atau kemampuannya sudah ada di dalam sistem:**
> * **DILARANG** membuat halaman, rute, atau tabel baru yang fungsinya tumpang-tindih (redundant).
> * **Kembangkan, perluas, atau integrasikan** modul yang sudah ada alih-alih membuat rute/komponen baru.

---

## 📦 Katalog Fitur & Modul yang Sudah Ada

Aplikasi ini sudah memiliki **25+ modul lengkap** yang siap pakai:

### 1. Modul Penjualan & Point of Sales (POS)
* **Kasir POS Standalone Fullscreen** (`/pos`):
  * Layar penuh mandiri terpisah dari BackOffice (tanpa sidebar).
  * Optimasi smartphone, tablet, dan desktop.
  * Fitur **Setting POS Terpisah** (modal konfigurasi toko, printer, audio beep, footer nota, dan **Proteksi Anti-Fraud PIN Supervisor**).
  * **Proteksi PIN Supervisor (Anti-Fraud)** — opsional, diatur **Direktur Utama** di **Pengaturan Perusahaan** (`/pengaturan-perusahaan`, tabel `pengaturan_perusahaan`, API `/api/pengaturan`):
    * Direktur memilih wajib PIN atau tanpa PIN. Default: tanpa PIN.
    * Bila wajib: diskon di atas batas (default 15%), kosongkan keranjang (*Void Cart*), dan hapus transaksi barang keluar dapat diwajibkan PIN.
    * PIN disimpan ter-hash (scrypt) dan **diverifikasi di server** (`/api/pos/checkout`, `/api/barang-keluar/[id]`, `/api/pengaturan/verifikasi-pin`), maks 5 PIN salah / pengguna / 15 menit. Tidak ada lagi PIN di localStorage.
    * Dilengkapi On-Screen Numeric Keypad touch-friendly untuk mesin kasir touchscreen.
  * Cetak Nota Thermal **58mm** otomatis via `@media print`.
  * Multi-role: dapat digunakan oleh Direktur Utama, Manager, Admin, Gudang, Salesman, dan Agen.
* **Laporan Penjualan & Laba Bersih** (`/laporan-penjualan`):
  * Detail Omset Netto, HPP Modal Beli, Laba Kotor/Profit Bersih, Potongan Diskon, dan Margin Profit (%).
  * Filter rentang tanggal (Hari Ini, 7 Hari, Bulan Ini, Custom) & filter kasir/salesman.
* **Produk Detile Terjual** (`/produk-terjual`):
  * Rekapitulasi perputaran produk: Qty Terjual, Qty Terbuang/Rusak, dan Qty Retur Masuk.
  * Grafik transaksi 24 jam (**Peak Hour**) untuk deteksi jam-jam sibuk.
  * Filter per hari, **filter per jam transaksi** (misal: 08:00 - 12:00), dan filter brand.
* **Laporan Barang Rusak & Retur** (`/laporan-rusak-retur`):
  * Audit kerugian modal finansial (Rp) dari barang afkir/rusak berdasarkan HPP modal.
  * Tab Barang Rusak & Terbuang vs Tab Barang Retur Pelanggan.

### 2. Modul Utama & Gudang
* **Dashboard Utama** (`/dashboard`): Live monitor aset inventory, total master SKU, alert stok kritis, dan grafik stok brand.
* **Master Inventory** (`/inventory`): Master data SKU, nama barang, brand, gramasi, varian, harga beli, harga jual, setting karton/pcs, dan stok minimum.
* **Barang Masuk** (`/barang-masuk`): Penerimaan stok supplier & nomor faktur. Pencatatan per barang lewat `src/shared/lib/barang-masuk.ts` (`catatBarangMasuk` + `catatPembayaranPembelian`). Daftar **PO Dalam Proses** (status `dipesan` / `sebagian`): "Barang Datang" = Faktur Pembelian dari PO (`POST /api/po-loading/[id]/faktur`, logika di `src/shared/lib/po-faktur.ts`), qty bisa kurang dari pesanan (PO jadi `sebagian`), lalu pop-up barang cacat/rusak ke formulir Return di `/laporan-rusak-retur`.
  * **Jenis Barang Masuk**: (1) Purchasing dari suplier, (2) Retur dari Pelanggan (`barang_masuk.jenis = 'RETUR_PELANGGAN'`, logika `src/shared/lib/retur-pelanggan.ts`, migrasi 007). Retur dari faktur: qty dibatasi sisa yang belum diretur, nilai = harga baris × (grand total − ongkir) / subtotal; memotong sisa piutang dulu (`piutang_mutasi` jenis `retur`), kelebihannya refund (`refund` + kas keluar berreferensi faktur). Tanpa faktur: refund opsional. Kondisi layak = stok + barang masuk (HPP tetap); rusak = `barang_rusak`. Semua juga tercatat di `retur_barang`. Batalkan lewat hapus di Barang Masuk / Retur Barang (`batalkanReturPelanggan`, mutasi `batal_retur` / `batal_refund`). Faktur yang punya retur tidak bisa dibatalkan utuh.
* **Barang Keluar** (`/barang-keluar`): **Faktur Penjualan** grosir. Header di tabel `faktur_penjualan` (subtotal, diskon faktur, PPN, ongkir, grand total, metode bayar, dibayar, sisa piutang, status); baris barang di `barang_keluar` dengan `trx_id = no_faktur` (`FJ-…`). Perhitungan di `src/shared/lib/faktur-hitung.ts` (dipakai formulir & server); simpan/batal di `src/shared/lib/faktur-penjualan.ts` (pembayaran = kas masuk `Penjualan Grosir`; batal = stok kembali + kas dibalik). Menghapus satu baris faktur membatalkan seluruh faktur. Dilengkapi proteksi **PIN Supervisor Anti-Fraud** saat menghapus data riwayat transaksi penjualan/pengeluaran untuk melindungi integritas laporan omset tunai.
* **Mutasi Barang** (`/mutasi-barang`): Pemindahan stok antar **cabang** (stok cabang asal berkurang, cabang tujuan bertambah, atomik). Stok per cabang di tabel `stok_cabang`; `inventory.stok` = total semua cabang. Semua perubahan stok wajib lewat `src/shared/lib/stock.ts` (`decrementStock` / `incrementStock` dengan parameter cabang).
* **Stok Kritis** (`/stok-kritis`): Peringatan dini barang yang mendekati limit minimum.
* *(Catatan: Fitur Barang Rusak lama `/barang-rusak` telah digabungkan satu pintu ke `/laporan-rusak-retur` agar tidak duplikat).*

### 3. Modul Harmonisasi F&B & Manufaktur (Satu Plafon)
* **Dapur Pusat & Franchise** (PRD: `docs/PRD-dapur-pusat-franchise.md`). Dapur Pusat = cabang `Pusat`; outlet franchise = `master_cabang.tipe = 'FRANCHISE'`, akun outlet dikunci ke cabangnya (stok & POS sendiri).
  * **Master Resep & HPP** (`/kalkulator-hpp`, API `/api/fnb/hpp`): resep per batch (`resep_header` hasil, `resep_items` bahan, `resep_biaya` biaya lain-lain), HPP per unit, `inventory.harga_franchise`. Hitung di `src/shared/lib/resep-hitung.ts`, simpan di `src/shared/lib/dapur-pusat.ts`. Hanya tim pusat.
  * **Produksi Dapur** (`/produksi-dapur`, API `/api/fnb/produksi`): potong bahan & tambah produk jadi di stok Pusat, jejak HPP di `produksi` / `produksi_bahan`.
  * **Order Franchise** (`/order-franchise`, API `/api/franchise/order`, logika `src/shared/lib/order-franchise.ts`): diajukan, lalu dikirim (Faktur Penjualan tempo ke outlet, tagih di `/piutang`), lalu diterima (stok outlet + barang masuk outlet); atau ditolak / dibatalkan.
  * **Monitor Franchise** (`/monitor-franchise`, API `/api/franchise/monitor`): omset POS, stok, pembelian & tagihan per outlet.
* **Cash Opname Laci Kasir** (`/cash-opname`): Rekonsiliasi harian kas fisik di laci kasir POS vs perhitungan sistem untuk mendeteksi selisih lebih/kurang kasir.
* **Neraca Saldo Posisi Keuangan** (`/neraca`): Posisi aset lancar (kas, bank, persediaan gudang), kewajiban hutang supplier, dan ekuitas konsolidasi satu plafon.

### 3. Modul Dokumen & Logistik
* **Surat Jalan** (`/surat-jalan`): Pembuatan surat jalan pengiriman, ekspedisi, armada, dan item delivery.
* **PO Loading** (`/po-loading`): Purchase Order ke suplier (formulir, unduh PDF/PNG, kirim manual). PO **tidak mengubah stok**; status di `src/shared/lib/po-status.ts`. PO yang sudah ada barang diterima tidak bisa dihapus (hanya dibatalkan).
* **Retur Barang** (`/retur-barang`): Manajemen klaim retur barang dari pelanggan.

### 4. Modul Keuangan & Biaya
* **Keuangan** (`/keuangan`): Buku kas arus uang masuk & keluar.
* **Biaya Operasional** (`/biaya-operasional`): Pencatatan pengeluaran operasional (BBM, servis, logistik, dll.).

### 5. Modul Salesman & Agen
* **Pengajuan Diskon** (`/pengajuan-diskon`): Sales mengajukan diskon khusus pelanggan; Manajemen meng-approve/reject.
* **Monitor Salesman** (`/monitor-salesman`): Kinerja dan omset per salesman.
* **Target Komisi** (`/target-komisi`): Target omset dan komisi periodik salesman.

### 6. Modul Operasional & Administrasi
* **Expedisi / Armada** (`/expedisi`): Manajemen armada mobil/truk dan status servis.
* **Kontak Mitra** (`/kontak`): Buku alamat pelanggan dan supplier.
* **Pengguna** (`/users`): Manajemen akun user dan penugasan role (Admin only). Dilengkapi **Kartu Data Pengguna Collapsible / Minimized**: secara default kartu tertutup ciut (*collapsed*) guna menghemat ruang layar dan memuat cepat, serta dapat dibuka/diciutkan kembali melalui tombol *Buka Data User / Ciutkan (Minimize)*.
* **Ergonomi Interaksi Navigasi & Dokumen**: Seluruh kartu menu (Creative Mega Menu, Dashboard Quick Hub) dan tabel dokumen (`/surat-jalan`, `/po-loading`, `/barang-keluar`) dapat dibuka langsung dengan mengklik nama kartu atau nomor dokumen/pelanggan, tanpa keharusan mengklik tombol aksi kecil.
* **Setting Profil Akun & Ganti Mode** (`/profile`):
  * Pengaturan data diri pengguna (Nama Lengkap, Email, Username, Role, Cabang).
  * Pembaruan kata sandi akun aman dengan verifikasi password lama.
  * **Pusat Ganti Mode Operasional**: Menampung pemilihan domain (Manufaktur vs F&B) dengan aturan wajib logout terlebih dahulu untuk menjaga isolasi data.
  * Trigger cepat melalui dropdown avatar/nama akun di pojok kanan atas Header.
* **Log Aktivitas** (`/logs`): Audit trail jejak aksi pengguna di seluruh sistem.
* **Autentikasi & Reset Password** (`/login`, `/forgot-password`, OTP verification).
* **Floating AssistiveTouch Button**: Tombol mengambang elegan di kanan bawah dashboard untuk shortcut instan ke POS kasir.
* **Creative Mega Menu (`Header.tsx` / `CreativeMegaMenu.tsx`)**: Navigasi multi-kolom expanded di Header atas untuk akses kilat seluruh modul dalam 1-2 klik.

### 7. Mode Persewaan Alat & Material (`SEWA`)
Pembukuan, barang, kontak, dan akun terpisah dari Mode lain. Daftar halaman dan API yang boleh dibuka ada di `src/shared/lib/mode.ts`; rute yang tidak tercantum ditolak.
* **Alat** (`/alat`, `/alat/[kode]`): kartu per unit, rencana beli dengan simulasi lunas/hutang, pengajuan, persetujuan Direktur Utama, penerimaan, surat alat, lepas alat. Aturan di `alat.ts`, rumus murni di `alat-hitung.ts`, data tampil di `alat-lihat.ts` (harga hanya untuk pimpinan dan Finance).
* **Angsuran Alat** (`/hutang?tab=angsuran`): `angsuran-alat.ts`. **Penyusutan** dibukukan otomatis per bulan: `penyusutan-alat.ts`.
* **Rak** (`/rak`): bangunan, alamat rak, penempatan, opname. Jumlah di rak selalu bagian dari `stok_cabang`; perubahan stok tetap hanya lewat `stock.ts`, urutan kunci `stok_cabang` lalu `stok_rak`.
* **Pindai QR** (`/pindai`, `/pindai/[kode]`) dan **Label QR** 50 x 30 mm (`LabelQr.tsx`). **Templat Jenis Alat** (`/templat`). **Proyek pelanggan** lewat Kontak.
* **Material** (`src/shared/lib/material*.ts`, API `/api/material/*`, tampilan `src/views/material/`, migrasi 040): memakai halaman lama (Barang Keluar, Barang Masuk, Master Barang, Kontak, Stok Kritis, Pengajuan Diskon) yang menampilkan versi Persewaan.
  * Stok, HPP, dan harga disimpan per **satuan dasar** (bilangan bulat). Satuan lain menyimpan isinya; satuan tanpa isi tetap (rit) diketik setiap kiriman. Konversi dan harga dihitung di `material-hitung.ts`, server selalu menghitung ulang.
  * Urutan harga: khusus proyek, khusus pelanggan, tingkat jumlah, ecer. Harga di bawah itu perlu persetujuan sekali pakai (`diskon_request`) atau pimpinan. Selain pimpinan selalu memakai harga hari ini.
  * Pesanan mengunci harga tanpa menyentuh stok. Faktur dan surat jalan terbit per kiriman. Batas kredit diperiksa saat barang dikirim.
  * Kirim langsung dari pabrik mencatat pembelian dan penjualan sekaligus, tanpa mengubah stok dan HPP rata-rata. Returnya masuk gudang dengan harga pabriknya.
  * Retur Persewaan dibatalkan lewat Barang Masuk (layak) atau Barang Rusak (rusak), bukan menu Retur Barang.
* **Sewa** (`/sewa`, `/sewa/[id]`, `/jadwal-kirim`; API `/api/sewa/*`, tampilan `src/views/sewa/`, migrasi 041): satu kontrak satu halaman, dari penawaran sampai titipan kembali.
  * Rumus murni di `sewa-hitung.ts`; penawaran, adendum, operator di `sewa-kontrak.ts`; serah terima, inspeksi, timesheet, jadwal di `sewa-serah.ts`; tagihan dan titipan di `sewa-tagihan.ts`; bacaan di `sewa-lihat.ts`; hak dan pembaca isian di `sewa-isian.ts`.
  * Alat bernomor tidak bisa dipesan ganda: dijaga exclusion constraint di database, bukan hanya di kode.
  * Tagihan sewa adalah `faktur_penjualan` biasa, jadi dibayar lewat Piutang. Rancangan dibuat otomatis; jurnal baru ada setelah diterbitkan. Faktur sewa hanya dibatalkan dari halaman kontraknya.
  * Uang titipan dan sewa di muka adalah kewajiban, bukan pendapatan. PPN dan PPh 23 adalah sakelar di Pengaturan; bukti potong PPh 23 melunasi piutang tanpa kas.
  * Tarif, titipan, dan tagihan hanya dikirim bila `hakSewa(user).tarif`; gudang dan expedisi tidak menerimanya.
  * Foto dan tanda tangan diubah ke WebP sebelum transaksi dan hanya bisa dibuka setelah masuk.
* **Servis** (`/servis`, `/servis/[id]`, dan kartu alat; API `/api/servis/*`, tampilan `src/views/servis/`, migrasi 042): rumus di `servis-hitung.ts`, aturan di `servis.ts`, surat berbiaya dan klaim di `surat-alat.ts`, bacaan di `servis-lihat.ts`.
  * Status Servis hanya berubah lewat perintah kerja. Alat yang dikerjakan di tempat penyewa tetap Disewa.
  * Jatuh tempo dihitung dari umur total (meter sekarang ditambah meter yang sudah diganti), jadi ganti meter tidak mengubah jadwal. Salah ketik dibetulkan pimpinan lewat `koreksiMeter`, bukan ganti meter.
  * Suku cadang dan BBM dari stok lewat `stock.ts` dan langsung jadi beban. Surat berlaku lebih dari sebulan dibebankan bertahap per bulan (`dimuka_alat`).
  * Servis yang ditanggung penyewa masuk tagihan kontrak; kontrak tidak selesai sebelum Finance mengisi nilainya (0 = ditanggung sendiri).
  * Biaya tidak dikirim ke Mekanik dan gudang. Mekanik hanya bisa membuka foto perintah kerja dan klaim.
* **Laporan dan tutup bulan** (migrasi 043): Laporan Alat dan daftar titipan/bukti potong ada di tab Laporan Penjualan & Laba (`laporan-alat.ts`, API `/api/sewa/laporan`); tutup bulan ada di tab Jurnal (`kunci-buku.ts`, API `/api/sewa/tutup-bulan`).
  * `posting()` menolak jurnal bertanggal bulan yang sudah dikunci. Jurnal otomatis susulan (penyusutan, surat) memakai `tanggalTerbuka` agar pindah ke bulan terbuka pertama.
  * Bulan hanya bisa dikunci berurutan, sesudah tagihan bulan itu terbit dan semua akun cocok dengan rinciannya (`periksaBuku`). Membuka kunci hanya Direktur Utama, wajib beralasan.
  * Biaya per unit diambil dari jurnal lewat referensinya; bunga pinjaman dibagi sebanding harga beli. Modal kembali di kartu unit sama dengan di laporan.
  * Laba material (tab Material, `laba-material.ts`) dihitung dari `barang_keluar` dan `retur_barang` SEWA, dan jumlahnya wajib sama dengan jurnal penjualan barang dikurangi retur, potongan, dan HPP (diuji di `040-material.ts`).
* **Uang** (`/uang`): dipakai bersama Mode UMKM lewat `uang.ts`.
* Modul bersama di Mode ini memakai `modeModulUmum()`, bukan `modeNonUmkm()`.
* Harga beli yang dicatat akun gudang diambil server dari Master Barang (`hargaDariMaster`), karena harga modal tidak dikirim ke mereka.
* Tes transaksi: `scripts/uji-db/*.ts`, hanya untuk PostgreSQL lokal.

---

## 📐 Standar Desain Layout, Tipografi & Aksesibilitas (WCAG Compliant)

### 1. Struktur Layout Semantik (HTML5)
* Dilarang menggunakan generic `div` soup tanpa struktur. Gunakan tag semantik standar:
  * `<header>`: Topbar branding, title halaman, breadcrumb, atau header modal.
  * `<nav>`: Navigasi menu utama, tab switcher filter, mega menu dropdown.
  * `<main>`: Container konten utama halaman.
  * `<section>`: Kelompok blok konten terkait (misal: filter bar, data grid, form container).
  * `<article>`: Komponen independen yang dapat berdiri sendiri (kartu metrik KPI, kartu katalog produk POS, baris kartu aksi).
  * `<aside>`: Sidebar navigasi desktop/mobile, filter panel samping, atau drawer keranjang belanja POS.
  * `<footer>`: Informasi copyright, rangkuman hitungan tabel, audit trail, atau versi sistem.

### 2. Pedoman Tipografi Anti-Desak-Desakan (Title, Sub-Title, Sub-Sub-Title)
Teks tidak boleh bertumpuk padat tanpa napas (*kruntelan*). Setiap teks wajib mengikuti salah satu dari 5 pola penulisan:

1. **Single Line**:
   * Digunakan untuk: Chip badge, status transaksi, metric satu angka, action button label.
   * Format: `text-xs font-semibold text-slate-700 truncate`.
2. **Dual Line**:
   * Digunakan untuk: Header form sederhana, profil user ringkas, list item standar.
   * Line 1 (Title): `text-sm font-bold text-slate-900 leading-tight`.
   * Line 2 (Sub-title): `text-xs text-slate-600 mt-0.5 leading-normal`.
3. **Triple Line**:
   * Digunakan untuk: Header halaman utama, hero banner, card spotlight unggulan.
   * Line 1 (Overline / Eyebrow): `text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded`.
   * Line 2 (Title): `text-xl sm:text-2xl font-extrabold text-slate-950 tracking-tight leading-tight mt-1`.
   * Line 3 (Sub-title): `text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed max-w-2xl`.
4. **List Dual-Line**:
   * Digunakan untuk: Baris tabel data, menu list navigasi, dropdown option.
   * Top Line: `text-xs sm:text-sm font-bold text-slate-900 leading-tight`.
   * Bottom Line: `text-[11px] text-slate-600 font-medium leading-normal mt-0.5`.
5. **List Triple-Line**:
   * Digunakan untuk: Item keranjang POS, card barang kritis, audit log row.
   * Line 1 (Context): `text-[10px] font-semibold text-slate-500 uppercase tracking-wider`.
   * Line 2 (Entity): `text-xs sm:text-sm font-bold text-slate-900 leading-tight`.
   * Line 3 (Specs / Values): `text-[11px] text-slate-600 font-mono mt-0.5 flex items-center gap-2`.

### 3. Pedoman Aksesibilitas WCAG (Level AA Compliant)
* **Contrast Ratio**: Minimal rasio 4.5:1 untuk teks normal dan 3:1 untuk teks tebal/besar.
  * Teks utama: `text-slate-950` / `text-slate-900` (kontras 14:1+).
  * Teks sekunder/sub-title: `text-slate-600` / `text-slate-700` (kontras 7:1+). Dilarang memakai `text-gray-400` untuk teks deskripsi penting.
  * Background gelap (dark mode / header POS): teks utama `text-white`, teks sekunder `text-slate-200` / `text-slate-300`.
* **Line Height**: Gunakan `leading-tight` pada heading/title dan `leading-normal` atau `leading-relaxed` pada body copy untuk memastikan kenyamanan mata saat membaca (*breathing space*).
* **Keyboard & Screen Reader**: Berikan atribut `aria-label`, `aria-labelledby`, dan support tombol `Esc` untuk menutup popup/drawer/mega menu.

### 4. TypeScript & Layout Compact (WAJIB)
* **TypeScript**: kode aplikasi ditulis dalam `.ts` / `.tsx`. Berkas baru dan baris yang diubah tidak memakai `any` atau `@ts-ignore`; beri tipe yang jelas. `npx tsc --noEmit` wajib lolos sebelum commit.
* **WCAG**: setiap halaman dan komponen yang dibuat atau diubah memenuhi pedoman Level AA di atas, termasuk fokus keyboard yang terlihat, label pada setiap input, dan informasi yang tidak hanya dibedakan lewat warna.
* **Compact dan padat**: utamakan banyak informasi terbaca dalam satu layar tanpa ruang kosong berlebih. Padat tidak berarti berdesakan: pola tipografi di atas tetap berlaku, dan target sentuh minimal 24x24 px (44x44 px untuk kasir / layar sentuh).
* **Rapi, rata, terstruktur**: pakai grid dan skala jarak Tailwind yang konsisten; label, kolom, dan tombol sejajar; angka rata kanan dengan `tabular-nums`; blok halaman memakai tag semantik di atas.
* **Dinamis**: layout menyesuaikan lebar layar (ponsel 360 px sampai desktop) tanpa gulir horizontal halaman; tabel lebar bergulir di dalam wadahnya sendiri; teks panjang tidak merusak susunan.

---

## 🏛️ Konvensi Arsitektur & Struktur Proyek

1. **Routing App Router**:
   * Rute terpusat pada file [src/router/routes.ts](file:///d:/SourceCode/Gudang-ManufakturHK/src/router/routes.ts).
   * **1 Rute = 1 Folder Mandiri** di `src/views/{slug}/`:
     * Komponen halaman: `src/views/{slug}/{NamaKomponen}.tsx`
     * Barrel export: `src/views/{slug}/index.ts`
     * App Router wrapper: `src/app/(dashboard)/{slug}/page.tsx` (atau `src/app/{slug}/page.tsx` untuk standalone).
2. **Database & ORM**:
   * PostgreSQL via Supabase Connection Pooler (`DATABASE_URL`).
   * Schema Drizzle ORM terpusat di [src/shared/lib/db/schema.ts](file:///d:/SourceCode/Gudang-ManufakturHK/src/shared/lib/db/schema.ts).
   * Seluruh tabel di Supabase telah memiliki **Row Level Security (RLS) ENABLED**.
3. **Keamanan & Otorisasi (RBAC)**:
   * NextAuth v5 dengan proteksi Edge Middleware di [src/middleware.ts](file:///d:/SourceCode/Gudang-ManufakturHK/src/middleware.ts).
   * Server helper `requireAuthRole()` di [src/shared/lib/auth/rbac.ts](file:///d:/SourceCode/Gudang-ManufakturHK/src/shared/lib/auth/rbac.ts).
4. **Standar Desain UI/UX**:
   * Desain minimalis modern profesional (palet Slate/Neutral, aksen Emerald).
   * **Bebas Emoji**: Dilarang menggunakan emoji pada tampilan UI; gunakan icon monochrome vector dari `lucide-react`.
   * Favicon monochrome SVG di [public/favicon.svg](file:///d:/SourceCode/Gudang-ManufakturHK/public/favicon.svg).

---

## 🛡️ Standar Integritas Data & Proteksi Sistem (Audit Results & Rules)

Berdasarkan audit komprehensif sistem (20 November 2026), seluruh modul dan API mematuhi standar berikut:

1. **Proteksi Input Ganda (Anti Double-Submit Guard)**:
   * Seluruh formulir di views (`src/views/**/*.tsx`) dan proses kasir POS wajib memiliki guard `if (submitting) return;` / `if (isSubmitting) return;` di awal handler pengiriman data. Hal ini mencegah duplikasi pencatatan database akibat double-click pengguna.
2. **Otorisasi Ketat Operasi Destruktif (RBAC pada DELETE / PUT)**:
   * Seluruh endpoint `DELETE` pada API wajib menggunakan `requireAuthRole(...)` dari `src/shared/lib/auth/rbac.ts` dan mencatat `aksi` ke dalam tabel `logs` untuk pertanggungjawaban audit trail:
     * Keuangan, Biaya Operasional, Target Komisi, Kontak: `ROLES_FINANCE` / `ROLES_EXECUTIVE`.
     * Master Inventory, Barang Keluar: `ROLES_EXECUTIVE`.
     * Barang Masuk, Barang Rusak, Mutasi Barang, Retur, PO Loading: `ROLES_WAREHOUSE`.
     * Surat Jalan, Armada: `ROLES_EXPEDISI`.
   * **Multi-role** (migrasi 008, `src/shared/lib/auth/roles.ts`): `users.role` = role utama (diatur Administrator), `users.roles_tambahan` = role tambahan yang hanya bisa ditetapkan **Direktur Utama** (`PUT /api/users/[username]/roles`, bagian "Role Tambahan" di modal Edit). Sesi membawa `roles`.
   * **Rekap Penjualan Global** (Dashboard, `src/views/dashboard/RekapGlobal.tsx`, `GET /api/laporan/rekap?dari&sampai&divisi`): total + per hari, jalur (channel), metode bayar, salesman/kasir, produk, pelanggan; tanggal kalender WIB, tanpa batas baris. Hanya ROLES_PROFIT_MARGIN (403 = seksi disembunyikan). HPP = harga beli master x qty, sama dengan Laporan Penjualan.
   * **Nomor dokumen** (`nomorUrut` di `src/shared/lib/nomor-urut.ts`, migrasi 010 tabel `nomor_urut`, 011 kolom `no_mutasi`/`no_retur`): format `KODE+YYBBTTNNN` tanpa pemisah, mis. POS261124001 (tahun 2 digit agar tidak bentrok antar tahun). Kode: POS, FKTR (faktur jual), SJ, PO, PRD (produksi dapur), ORF (order franchise), MTS (mutasi), RTRN (retur); tiap kode punya seri sendiri, reset ke 001 tiap hari (WIB), diambil di dalam transaksi.
   * **Master Barang** (menu, dulu "Master Inventory"; tabel tetap `inventory`): harga beli per pcs = `harga_beli` (juga HPP rata-rata), harga beli per karton = `harga_beli_karton` (migrasi 009, diatur manual, tidak diubah otomatis). Form Barang Masuk mengisi harga dari kolom yang sesuai centang karton; tetap bisa diubah. `harga_beli_karton` ikut disembunyikan dari role tanpa hak lihat HPP.
   * **Satuan Barang Masuk** (`konversiKePcs` di `src/shared/lib/barang-masuk.ts`): stok & HPP selalu per pcs. Form memakai centang "Gunakan satuan Karton"; harga diketik per karton (harga karton dari suplier berbeda dengan harga pcs, tidak dikali otomatis). Input `karton` (alias ctn/dus/dos) dikali isi karton master (`pakai_karton` + `setting_pcs` > 1); bila master belum punya, isi dari form dipakai dan disimpan ke master. Harga dibagi isi = HPP per pcs; satuan lain ditolak. Baris `barang_masuk` disimpan dalam pcs, input asli tercatat di keterangan. Form menampilkan berat dari `gramasi` (g/kg/ml/liter).
   * **Edit Akun terpadu** (`src/views/users/EditAkunModal.tsx`, satu tombol "Edit" per baris `/users`): Administrator mengubah nama, username, email, role utama, divisi, cabang, aktif, password, dan menghapus akun; Direktur Utama mengatur role tambahan. Ganti username (`PUT /api/users/[username]` field `username`) memindahkan nilai username di kolom teks riwayat (`created_by`, `salesman`, dst., daftar `KOLOM_USERNAME`) dalam satu transaksi; `logs.user` tidak diubah. Username, role utama, dan status aktif akun sendiri dikunci.
     * Hak menu & fitur = gabungan semua role: cek dengan `punyaRole(user, DAFTAR)`, jangan `DAFTAR.includes(user.role)`. `requireAuthRole` membaca role terbaru dari DB (pencabutan & akun nonaktif langsung berlaku di API); menu/sidebar ikut setelah login ulang.
     * Ruang lingkup data (Mode Manufaktur/F&B, cabang, batas data sendiri sales) mengikuti **role utama** saja: `roleUtamaDi(user, DAFTAR)`. Role tambahan tidak membuka ganti Mode atau akses semua cabang.
3. **Pencegahan Stok Negatif & Validasi Stok Kritis**:
   * Setiap API pengeluaran barang (`/api/barang-keluar`), mutasi (`/api/mutasi-barang`), dan pencatatan rusak (`/api/barang-rusak`) wajib memverifikasi ketersediaan stok fisik di `inventory` (`inv.stok >= requestedQty`) sebelum eksekusi pemotongan dilakukan.
4. **Auto-Sinkronisasi Master SKU**:
   * Penerimaan barang masuk (`/api/barang-masuk`) otomatis membuat entri master `inventory` baru jika SKU belum terdaftar, mencegah hilangnya pelacakan stok masuk.
5. **Integritas Relasi Foreign Key (Cascade Deletion)**:
   * Penghapusan dokumen multi-item (seperti Surat Jalan & PO Loading) wajib menghapus baris item anak (`suratJalanItems` / `poLoadingItems`) terlebih dahulu sebelum menghapus dokumen induk untuk mencegah kegagalan relasi foreign key pada database PostgreSQL.
6. **Anti-Duplikasi Kode & Modul**:
   * Seluruh rute `/barang-rusak` otomatis dialihkan ke `/laporan-rusak-retur` (modul terpadu laporan rusak & retur). Komponen lama yang usang dipelihara sebagai lightweight redirect.
7. **Jaminan Transaksi Atomik (ACID `db.transaction`)**:
   * Seluruh mutasi multi-tabel atau proses yang melibatkan pengurangan stok bersamaan dengan pencatatan jurnal (seperti Kasir POS `/api/pos/checkout`, pengeluaran multi-item `/api/barang-keluar`, penerbitan Surat Jalan `/api/surat-jalan`, PO Loading `/api/po-loading`, dan rollback stok pada pembatalan barang) dibungkus dalam `await db.transaction(async (tx) => { ... })` sehingga jika salah satu query gagal, seluruh operasi di-rollback secara otomatis tanpa meninggalkan inkonsistensi data.
8. **Validasi Finansial & Input Numerik Positif**:
   * Seluruh input uang pada arus kas (`/api/keuangan`), biaya operasional (`/api/biaya-operasional`), dan kas opname (`/api/fnb/cash-opname`) divalidasi `Number(val) > 0` (non-negatif dan non-NaN) di tingkat server sebelum dicatat ke ledger.
9. **Ekspor Data Universal (Excel / CSV dengan UTF-8 BOM)**:
   * Fitur ekspor di [src/shared/lib/export.ts](file:///d:/SourceCode/Gudang-ManufakturHK/src/shared/lib/export.ts) menggunakan standar RFC 4180 dan prepend prefix `\uFEFF` (Byte Order Mark) agar format angka, tanggal Indonesia, dan karakter khusus langsung dikenali otomatis oleh Microsoft Excel, LibreOffice, dan Google Sheets tanpa encoding yang rusak.
10. **Integrasi Barcode Scanner Ganda (Hardware & Kamera)**:
    * Dukungan perangkat barcode scanner hardware (USB / Bluetooth HID) melalui hook [src/shared/hooks/useBarcodeScanner.ts](file:///d:/SourceCode/Gudang-ManufakturHK/src/shared/hooks/useBarcodeScanner.ts) yang mendeteksi keystroke burst cepat (< 50ms per key) berakhiran Enter.
    * Dukungan kamera smartphone/tablet melalui komponen [src/shared/components/ui/CameraBarcodeScanner.tsx](file:///d:/SourceCode/Gudang-ManufakturHK/src/shared/components/ui/CameraBarcodeScanner.tsx) memanfaatkan native browser `BarcodeDetector` API tanpa dependensi library eksternal, dilengkapi animasi reticle laser, saklar senter (torch), dan respon audio-haptic.
11. **PWA & Ketahanan Offline Kasir (Offline Resilience)**:
    * Web App Manifest terdaftar di [public/manifest.json](file:///d:/SourceCode/Gudang-ManufakturHK/public/manifest.json) untuk kemampuan "Add to Home Screen" standalone pada layar tablet/smartphone kasir.
    * Keranjang belanja kasir POS otomatis dicadangkan ke `localStorage` (`pos_active_cart`) dan dipulihkan kembali saat browser dimuat ulang, mencegah hilangnya antrean belanjaan jika terjadi gangguan jaringan atau ketidaksengajaan reload.




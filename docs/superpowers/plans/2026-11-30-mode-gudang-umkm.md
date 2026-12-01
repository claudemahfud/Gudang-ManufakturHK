# Mode Gudang UMKM: Rencana Kerja

> **Untuk agen pelaksana:** SUB-SKILL: superpowers:executing-plans. Centang langkah saat selesai.

**Tujuan:** Mode ke-3 `UMKM` untuk satu usaha rumahan, terpisah penuh dari Manufaktur dan F&B.

**Arsitektur:** Nilai Mode `UMKM` pada kolom `divisi`/`entitas` yang ada. Satu modul `src/shared/lib/mode.ts` menjadi satu-satunya penentu Mode di server. Role `Pengelola UMKM` ditolak secara bawaan oleh middleware di luar daftar rute yang diizinkan.

**Tech stack:** Next.js 16 (baca `node_modules/next/dist/docs/` sebelum memakai API Next), TypeScript, Drizzle, Postgres, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-11-30-mode-gudang-umkm-design.md`

## Batasan global
- Aturan `claude.md`: anti-duplikasi, env tidak pernah diunggah atau dicetak, TypeScript tanpa `any` baru, WCAG AA, layout compact dinamis dari 360 px, tanpa emoji.
- Satuan: hanya `src/shared/lib/satuan.ts`, `konversiKePcs`, `PilihSatuan`. Tidak ada logika satuan baru.
- Perilaku Manufaktur dan F&B tidak berubah.
- Database prod dipakai bersama: uji data dalam `db.transaction` yang di-rollback. Migrasi di `supabase/migrations/`, aman diulang, diuji rollback dulu.
- Tes fungsi murni: `scripts/uji/*.test.ts`, dijalankan `npx tsx --tsconfig tsconfig.json --test scripts/uji/*.test.ts`. Uji database memakai skrip sementara di `uji-tmp/` yang dihapus setelahnya.
- Tiap tahap: cabang sendiri, tsc, build, `/verify`, PR, merge. **UMKM tidak bisa dipilih pengguna sampai Tugas 6** (role tidak ditawarkan di formulir akun dan kartu Mode belum ada).

## Fokus tinjauan
1. Pengelola UMKM mengirim `divisi=MANUFAKTUR` atau id catatan milik Mode lain: harus 403/404, tidak ada data terbaca atau berubah.
2. SKU milik Mode lain diketik di formulir UMKM: ditolak, stok Mode lain tetap.
3. Permintaan tanpa `divisi` dari akun lama: tetap MANUFAKTUR seperti sekarang.
4. Pembelian tanpa suplier dengan `skemaBayar=hutang` dikirim langsung ke API: ditolak.
5. Stok berubah antara menghitung dan menyimpan Stock Balancing: tidak tertimpa diam-diam.

---

## Tugas 1: Fondasi pemisahan Mode
**Berkas:** buat `src/shared/lib/mode.ts`, `scripts/uji/mode.test.ts`, `supabase/migrations/022_mode_umkm.sql`; ubah `src/shared/lib/jurnal.ts` (`Entitas`, `entitasDari`), `src/shared/types/index.ts` (`UserRole`), `src/middleware.ts`, rute API yang membaca `divisi`, `app/api/users/route.ts`, `app/api/users/[username]/route.ts`, `app/api/akuntansi/jurnal/route.ts`, `shared/lib/identitas-perusahaan.ts`.

**Antarmuka yang dihasilkan** (`mode.ts`, tanpa impor server agar bisa dipakai middleware dan klien):
```ts
export const MODE = ['MANUFAKTUR', 'FNB', 'UMKM'] as const;
export type ModeUsaha = (typeof MODE)[number];
export const ROLE_UMKM = 'Pengelola UMKM';
export function modeDari(nilai: unknown): ModeUsaha;               // kosong/tak dikenal -> 'MANUFAKTUR' (perilaku lama)
export function modeDiizinkan(user: PemilikRole | null | undefined, diminta: unknown): ModeUsaha | null; // null = ditolak
export function ruteUmkmDiizinkan(pathname: string, metode: string): boolean; // daftar izin Pengelola UMKM
```
Aturan `modeDiizinkan`: role utama `Pengelola UMKM` -> selalu `UMKM`, kecuali `diminta` menyebut Mode lain (ditolak). `diminta === 'UMKM'` hanya untuk `Direktur Utama` atau `Pengelola UMKM`. Selain itu `modeDari(diminta)`.

Keputusan saat pengerjaan Tugas 1:
- `SEMUA` / `ALL` / tanpa pilihan berarti MANUFAKTUR + FNB untuk **semua** akun (termasuk Direktur Utama); Pengelola UMKM berarti UMKM. Fungsinya `modeSaringan`.
- Modul di luar menu UMKM (POS, mutasi, faktur PO, setoran, verifikasi transfer, retur pelanggan) menolak `UMKM` lewat `modeNonUmkm`.
- `ruteUmkmDiizinkan(pathname)` tanpa parameter metode (belum ada yang memerlukannya).
- Profil perusahaan (`pengaturan/identitas`) dan daftar divisi akun (`users`) dipindah ke Tugas 6, bersama Profil Usaha dan pembukaan role.
- Akses catatan lewat id milik Mode lain (hapus / bayar per id) ditangani tugas pemilik modulnya; Pengelola UMKM sudah tertolak middleware.

- [x] Temuan saat pengerjaan: `app/api/inventory` dan `app/api/dashboard` menerima `divisi=SEMUA` (tanpa saringan), sehingga data UMKM ikut terbaca. Untuk selain pemilik Mode UMKM, `SEMUA` wajib berarti MANUFAKTUR + FNB saja. Periksa juga daftar API yang tidak menyaring divisi sama sekali (mis. `/api/piutang`). `pengaturan/identitas` punya pemeriksaan sendiri (`resolveAuthorizedDivisi`) yang harus memakai `modeDiizinkan`.
- [x] Pemanggil `penerimaKas`: `fnb/cash-opname`, `pos/checkout`, `faktur-penjualan.ts`, `piutang.ts`.
- [x] Tulis `scripts/uji/mode.test.ts`: `modeDari('')==='MANUFAKTUR'`; `modeDari('UMKM')==='UMKM'`; Pengelola + `undefined` -> `'UMKM'`; Pengelola + `'MANUFAKTUR'` -> `null`; Manager + `'UMKM'` -> `null`; Direktur Utama + `'UMKM'` -> `'UMKM'`; Salesman + `undefined` -> `'MANUFAKTUR'`; `ruteUmkmDiizinkan('/api/keuangan','GET')===false`; `ruteUmkmDiizinkan('/api/surat-jalan','GET')===false`; `ruteUmkmDiizinkan('/api/profile','PUT')===true`. Jalankan: gagal.
- [x] Buat `mode.ts` (5/5 tes lulus, belum di-commit); daftar izin awal hanya profil, auth, dan halaman profil. Rute menu ditambahkan oleh tugas yang menyiapkannya. Tes lulus.
- [x] `entitasDari` memakai `modeDari`; `Entitas = ModeUsaha`; jurnal manual menerima ketiganya sesuai `modeDiizinkan`.
- [x] Middleware: role utama `Pengelola UMKM` yang membuka rute di luar daftar izin mendapat 403 (API) atau dialihkan ke `/profile` (halaman).
- [x] Ganti setiap pemetaan Mode di API (daftar dari `git grep -n "'MANUFAKTUR'" -- src/app/api`) dengan `modeDiizinkan`; `null` -> 403. `requireAuthRole` tidak berubah.
- [x] `penerimaKas`: Mode UMKM selalu langsung ke akun kas, tanpa `1-1350`. Tambah parameter `divisi` dan ubah semua pemanggil (`faktur-penjualan.ts`, POS checkout, piutang).
- [x] Migrasi 022: CHECK `jurnal.entitas` menerima `UMKM`. Uji rollback: insert jurnal UMKM gagal sebelum, lolos sesudah; jalankan dua kali aman.
- [x] Uji rollback: faktur divisi UMKM menghasilkan jurnal entitas `UMKM` ke Kas, bukan `1-1350`; saldo akun MANUFAKTUR tidak berubah.
- [ ] tsc, build, `/verify`, PR, merge.

## Tugas 2: Master Barang, kontak terpisah, Barang Masuk dengan pasar
**Berkas:** migrasi `023`; `app/api/inventory/**`, `app/api/barang-masuk/**`, `app/api/kontak/**`, `app/api/suppliers/**`, `shared/lib/barang-masuk.ts`, `shared/lib/stock.ts`, `views/inventory`, `views/barang-masuk`.

**Antarmuka:** `wajibSkuMode(ex, sku: string, mode: ModeUsaha): Promise<void>` di `stock.ts` (SKU ada tetapi milik Mode lain -> `BusinessError` 400). `BarangMasukInput` mendapat `namaPasar: string | null`; `supplier` boleh kosong hanya untuk UMKM. `skuUmkmBaru(tx): Promise<string>` menghasilkan `UMKM-0001` dan seterusnya.

- [x] Migrasi 023: `kontak.divisi varchar(30) NOT NULL DEFAULT 'SEMUA'` (data lama tetap terlihat Manufaktur/F&B; UMKM hanya `UMKM`), `barang_masuk.nama_pasar varchar(150)`, `barang_masuk.sumber_beli varchar(10) NOT NULL DEFAULT 'suplier'` CHECK (`suplier`,`pasar`).
- [x] Uji rollback: pasar + hutang ditolak; pasar + lunas membuat kas keluar tanpa baris `hutang_supplier`; SKU milik MANUFAKTUR ditolak dan stoknya tetap; 1 karton isi 12 menambah 12 pcs dengan HPP per pcs benar.
- [x] `wajibSkuMode` dipasang di semua jalur tulis yang menerima SKU (barang masuk, faktur, barang keluar, barang rusak, mutasi, retur, POS, PO).
- [x] Suplier tidak wajib untuk UMKM di Master Barang; cek nama ganda per Mode.
- [x] Hapus barang masuk, master barang, kontak: catatan Mode lain -> 404 untuk yang tak berhak.
- [x] Formulir: pilihan "Beli dari: Pasar / Suplier"; pasar menyembunyikan hutang dan jatuh tempo; daftar menampilkan "Pasar: <nama>".
- [x] Tambah rute ke daftar izin; tsc, build, `/verify`, PR, merge.

## Tugas 3: Penjualan dan Hutang Pelanggan
**Berkas:** migrasi `024` (`metode_bayar` menerima `qris`); `shared/lib/faktur-hitung.ts`, `faktur-penjualan.ts`, `app/api/barang-keluar/**`, `app/api/piutang/**`, `views/barang-keluar/FormFakturPenjualan.tsx` (mode ringkas), `views/piutang`, rute halaman `/penjualan` yang memakai komponen yang sama.

**Antarmuka:** `MetodeBayar` mendapat `'qris'`. `batalBayarPiutang(tx, noFaktur: string, mutasiId: string, user: Pelaku): Promise<void>` (jurnal pembalik, sisa piutang pulih, mutasi pembalik).

- [x] Uji rollback: ngebon dengan uang muka QRIS; cicil; batal cicilan mengembalikan sisa dan saldo; batal faktur sesudahnya mengembalikan stok; pelanggan kosong tunai menjadi "Umum"; ngebon tanpa nama ditolak.
- [x] `/api/piutang` menyaring Mode; batal faktur dan pembayaran memeriksa Mode catatan.
- [x] Formulir ringkas: tanpa salesman, PPN, ongkir; struk 58 mm dan WhatsApp memakai komponen yang ada; tombol "Sesuaikan stok" saat stok kurang (aktif setelah Tugas 4).
- [x] Daftar izin, tsc, build, `/verify`, PR, merge.

## Tugas 4: Barang Keluar, Barang Rusak, Stock Balancing, Pengeluaran, Hutang Suplier
**Berkas:** migrasi `025`; buat `shared/lib/barang-keluar-umkm.ts`, `shared/lib/stock-balancing.ts`, `app/api/stock-balancing/**`, `views/stock-balancing/`; ubah `app/api/barang-rusak/**`, `app/api/hutang/**`, `views/hutang`, halaman pengeluaran yang memakai komponen Biaya Operasional.

**Antarmuka:**
```ts
catatPemakaian(tx, p: { sku: string; qtyPcs: number; jenis: 'dipakai' | 'bonus'; tanggal: Date; keterangan: string | null; user: Pelaku }): Promise<{ id: string }>;
simpanBalancing(tx, p: { items: { sku: string; stokTercatat: number; aktualPcs: number; alasan: AlasanSelisih; keterangan: string | null }[]; user: Pelaku }): Promise<{ sesiId: string }>; // stokTercatat berbeda dari stok sekarang -> BusinessError 409
batalBalancing(tx, sesiId: string, user: Pelaku): Promise<void>; // sesi pembalik; riwayat tidak dihapus
batalBayarHutang(tx, bayarId: string, user: Pelaku): Promise<void>;
type AlasanSelisih = 'belum_tahu' | 'salah_catat' | 'hilang' | 'lupa_catat' | 'lainnya';
```
Sumber jurnal baru: `PAKAI_SENDIRI`, `BALANCING` (selisih lewat akun `5-1200`), tanpa kas. Pengeluaran UMKM: lunas, langsung dibukukan, bisa dibatalkan.

- [x] Migrasi 025: `stok_fisik_sesi.divisi`, `stok_fisik_sesi.pembalik_dari`, `stok_fisik.nilai numeric(15,2)`, `stok_fisik.alasan varchar(20)`; trigger menolak UPDATE/DELETE baris hitungan.
- [x] Uji rollback: kurang dan lebih mengubah stok dan jurnal seimbang; selisih nol tetap tercatat; `stokTercatat` basi -> 409 tanpa perubahan; batal mengembalikan stok dan menambah sesi pembalik; batal bayar hutang memulihkan sisa; saldo kas tidak berubah oleh balancing.
- [x] Input aktual memakai `isiKartonOf` (karton + pcs).
- [x] Daftar izin, tsc, build, `/verify`, PR, merge.

## Tugas 5: Saldo Awal dan Uang
**Berkas:** buat `shared/lib/uang-umkm.ts`, `app/api/uang/**`, `app/api/saldo-awal/**`, `views/uang/`, `views/saldo-awal/`; migrasi `026` bila perlu penanda selesai.

**Antarmuka:** `saldoUang(ex): Promise<{ tunai: number; bank: number; qris: number }>` (dari `jurnal_baris` entitas UMKM); `catatMutasiUang(tx, p: { jenis: 'modal' | 'prive' | 'pindah'; dari?: AkunUang; ke?: AkunUang; jumlah: number; tanggal: Date; keterangan: string | null; user: Pelaku })`; `type AkunUang = 'tunai' | 'transfer' | 'qris'`. Saldo awal: `saldoAwalStok`, `saldoAwalUang`, `saldoAwalHutang`, `saldoAwalBon`, masing-masing dengan pasangan batalnya; lawan jurnal akun Modal `3-1000`; sumber `SALDO_AWAL`.

- [x] Uji rollback: keempat saldo awal tidak mengubah laba; hutang dan bon lama bisa dicicil; modal, prive, pindah tidak mengubah laba; saldo minus menghasilkan peringatan, bukan penolakan.
- [x] Daftar izin, tsc, build, `/verify`, PR, merge.

## Tugas 6: Laporan, Beranda, Profil Usaha, dan buka Mode
**Berkas:** `app/api/laporan/penjualan`, `views/laporan-penjualan`, `app/api/dashboard`, `views/dashboard`, `app/api/pengaturan/identitas`, `Sidebar.tsx`, `CreativeMegaMenu.tsx`, `DivisionContext.tsx`, `SelectMode.tsx`, `Login.tsx`, formulir akun, 11 berkas bercabang `isFnb`/`isManufaktur`.

**Antarmuka:** `labaUmkm(ex, dari: Date, sampai: Date): Promise<{ omset; potongan; hpp; labaKotor; marginPersen; pengeluaran; pemakaian; rusak; selisihStok; labaBersih }>` dihitung dari jurnal entitas UMKM. `DivisionMode = ModeUsaha`; `isUmkm`.

- [x] Uji rollback satu skenario lengkap: saldo awal, beli pasar, jual tunai dan ngebon, pakai sendiri, rusak, balancing, pengeluaran; angka laba cocok hitungan tangan; laporan Manufaktur tidak berubah.
- [x] Menu UMKM sesuai spec; panduan "Mulai dari sini"; Profil Usaha dan struk; ekspor Excel.
- [x] Periksa setiap `isFnb`/`isManufaktur`: UMKM tidak boleh jatuh ke cabang Manufaktur.
- [x] Tawarkan role `Pengelola UMKM` di formulir akun (`divisi_assigned='UMKM'` dikunci) dan kartu Mode untuk Direktur Utama.
- **BELUM:** uji tampilan di browser pada 360 px dan desktop. Perlu login; dilakukan sesudah pemilik membuat akun.
- [x] tsc, build, `/verify`, PR, merge.

---

## Hasil tinjauan akhir (peninjau baru, sebelum Tugas 6 di-merge)
Tidak ada temuan Kritis. Diperbaiki:
1. SKU bekas satu usaha tidak bisa didaftarkan ulang di seberang batas UMKM (`wajibSkuBebasRiwayat`).
2. Peran yang berpindah dari/ke Pengelola UMKM memaksa login ulang (`peranUmkmBerubah`).
3. Kas & Bank menolak UMKM, termasuk hapus lewat id.
4. Resep F&B tidak bisa memuat barang UMKM.
5. Cookie Mode diselaraskan; daftar barang UMKM mengabaikan saringan cabang.
7. Urutan kunci Stock Balancing sama dengan penjualan.

Tidak diubah: 6 (`stok_fisik_sesi.divisi` bawaan 'UMKM'), karena prod tidak punya baris hitungan lama.

import { pgTable, char, text, integer, boolean, timestamp, decimal, uuid, varchar, serial, primaryKey, jsonb, date, numeric, unique, customType } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import type { SatuanTarif, Perlengkapan, Golongan, SebabHenti } from '@/shared/lib/sewa-hitung';
import type { AsalBbm, JenisWo, StatusKlaim, StatusWo } from '@/shared/lib/servis-hitung';

// ============================================================
// USERS
// ============================================================
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  username: varchar('username', { length: 50 }).notNull().unique(),
  namaLengkap: varchar('nama_lengkap', { length: 100 }).notNull(),
  role: varchar('role', { length: 50 }).notNull(), // role utama
  rolesTambahan: text('roles_tambahan').array().notNull().default([]), // ditetapkan Direktur Utama (migrasi 008)
  email: varchar('email', { length: 100 }),
  passwordHash: text('password_hash').notNull(),
  foto: text('foto'), // data URL 256px (migrasi 013)
  pinResetHash: text('pin_reset_hash'), // PIN Reset Total Superuser, scrypt (migrasi 014); jangan pernah dikirim ke browser
  aktif: boolean('aktif').notNull().default(true),
  divisiAssigned: varchar('divisi_assigned', { length: 30 }).notNull().default('ALL'), // 'ALL' (Pimpinan) | 'MANUFAKTUR' | 'FNB' (Bawahan)
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================
// INVENTORY (Master Barang)
// ============================================================
export const inventory = pgTable('inventory', {
  id: uuid('id').primaryKey().defaultRandom(),
  sku: varchar('sku', { length: 50 }).notNull().unique(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  brand: varchar('brand', { length: 100 }),
  gramasi: varchar('gramasi', { length: 50 }),
  varian: varchar('varian', { length: 100 }),
  stok: integer('stok').notNull().default(0),
  hargaBeli: decimal('harga_beli', { precision: 15, scale: 2 }).default('0'), // Harga yang dibayar ke Supplier
  hargaBeliKarton: decimal('harga_beli_karton', { precision: 15, scale: 2 }).notNull().default('0'), // Harga beli 1 karton dari Supplier (beda dari harga pcs)
  hargaJual: decimal('harga_jual', { precision: 15, scale: 2 }).default('0'), // Harga jual kembali ke Customer
  supplier: varchar('supplier', { length: 150 }), // Pemasok / Asal Barang
  settingPcs: integer('setting_pcs').notNull().default(1),
  pakaiKarton: boolean('pakai_karton').notNull().default(true),
  stokMinimum: integer('stok_minimum').default(10),
  keterangan: text('keterangan'),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'), // MANUFAKTUR | FNB
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  tipeItem: varchar('tipe_item', { length: 30 }).notNull().default('barang_jadi'), // barang_jadi | bahan_baku | kemasan | menu_olahan
  hargaFranchise: decimal('harga_franchise', { precision: 15, scale: 2 }).notNull().default('0'), // harga Dapur Pusat ke franchise
  // Menu F&B (migrasi 027)
  kategori: varchar('kategori', { length: 50 }),
  grupMenu: varchar('grup_menu', { length: 100 }), // nama kelompok varian
  metodeStok: varchar('metode_stok', { length: 15 }).notNull().default('stok_jadi'), // stok_jadi | saat_dipesan
  tambahan: boolean('tambahan').notNull().default(false),
  tampilKasir: boolean('tampil_kasir'), // null = otomatis
  fotoVersi: integer('foto_versi').notNull().default(0),
  beratGram: integer('berat_gram'), // per satuan dasar, untuk batas beban rak (migrasi 037)
  // Material Persewaan (migrasi 040)
  satuanDasar: varchar('satuan_dasar', { length: 20 }), // label satuan stok, mis. sak / liter; null = pcs
  satuanUtama: varchar('satuan_utama', { length: 20 }), // satuan yang dipilih lebih dulu di formulir
  umurMaksHari: integer('umur_maks_hari'),
  tumpukanMaks: integer('tumpukan_maks'), // isi terbanyak per alamat rak, satuan dasar
  wajibSertifikat: boolean('wajib_sertifikat').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const pesananTahan = pgTable('pesanan_tahan', {
  id: uuid('id').primaryKey().defaultRandom(),
  cabang: varchar('cabang', { length: 50 }).notNull(),
  tipe: varchar('tipe', { length: 20 }).notNull(),
  meja: varchar('meja', { length: 30 }),
  pelanggan: varchar('pelanggan', { length: 150 }),
  catatan: varchar('catatan', { length: 250 }),
  isi: jsonb('isi').notNull(),
  dibuatOleh: varchar('dibuat_oleh', { length: 50 }),
  dibuatPada: timestamp('dibuat_pada').notNull().defaultNow(),
});

export const menuFoto = pgTable('menu_foto', {
  sku: varchar('sku', { length: 50 }).primaryKey(),
  foto: text('foto').notNull(),
});

// ============================================================
// BARANG MASUK
// ============================================================
export const barangMasuk = pgTable('barang_masuk', {
  id: uuid('id').primaryKey().defaultRandom(),
  tanggal: timestamp('tanggal').notNull(),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  qty: integer('qty').notNull(),
  satuan: varchar('satuan', { length: 20 }).notNull().default('pcs'),
  hargaBeli: decimal('harga_beli', { precision: 15, scale: 2 }).default('0'),
  totalBeli: decimal('total_beli', { precision: 15, scale: 2 }).default('0'),
  supplier: varchar('supplier', { length: 150 }).notNull(), // Wajib ada suplier, kecuali pembelian pasar UMKM ('')
  sumberBeli: varchar('sumber_beli', { length: 10 }).notNull().default('suplier'), // 'suplier' | 'pasar' (migrasi 023)
  namaPasar: varchar('nama_pasar', { length: 150 }),
  metodeBayar: varchar('metode_bayar', { length: 10 }).notNull().default('tunai'), // kas keluar pembelian lunas
  noFaktur: varchar('no_faktur', { length: 100 }),
  skemaBayar: varchar('skema_bayar', { length: 30 }).notNull().default('lunas'), // 'lunas' | 'hutang' | 'retur'
  jenis: varchar('jenis', { length: 30 }).notNull().default('PEMBELIAN'), // PEMBELIAN | RETUR_PELANGGAN
  jatuhTempo: timestamp('jatuh_tempo'),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  keterangan: text('keterangan'),
  diterimaOleh: varchar('diterima_oleh', { length: 100 }),
  fotoPenerimaan: text('foto_penerimaan'),
  satuanInput: varchar('satuan_input', { length: 20 }), // satuan saat dicatat (migrasi 040)
  qtyInput: numeric('qty_input', { precision: 14, scale: 4, mode: 'number' }),
  ppn: numeric('ppn', { precision: 15, scale: 2, mode: 'number' }).notNull().default(0), // PPN masukan di luar total_beli
  langsung: boolean('langsung').notNull().default(false), // dikirim pabrik ke proyek, tidak menambah stok
  fakturJual: varchar('faktur_jual', { length: 100 }), // faktur penjualan pasangan kiriman langsung
  poItemId: uuid('po_item_id'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// BARANG KELUAR
// ============================================================
export const barangKeluar = pgTable('barang_keluar', {
  id: uuid('id').primaryKey().defaultRandom(),
  trxId: varchar('trx_id', { length: 100 }).notNull(),
  tanggal: timestamp('tanggal').notNull(),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  qty: integer('qty').notNull(),
  satuan: varchar('satuan', { length: 20 }).notNull().default('pcs'),
  hargaJual: decimal('harga_jual', { precision: 15, scale: 2 }).default('0'),
  total: decimal('total', { precision: 15, scale: 2 }).default('0'),
  pelanggan: varchar('pelanggan', { length: 150 }),
  salesman: varchar('salesman', { length: 100 }),
  diskon: decimal('diskon', { precision: 5, scale: 2 }).default('0'),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  channel: varchar('channel', { length: 30 }).notNull().default('GROSIR'), // GROSIR | POS | INTERNAL
  hpp: decimal('hpp', { precision: 15, scale: 2 }).notNull().default('0'), // HPP aktual baris (migrasi 012)
  pakaiBahan: jsonb('pakai_bahan'), // PakaiBahan; hanya menu 'saat_dipesan' (migrasi 027)
  tipePesanan: varchar('tipe_pesanan', { length: 20 }), // kasir F&B (migrasi 028)
  meja: varchar('meja', { length: 30 }),
  biayaKasir: jsonb('biaya_kasir'), // BiayaKasir porsi baris ini
  metodeBayar: varchar('metode_bayar', { length: 15 }), // kasir (migrasi 029)
  shiftId: uuid('shift_id'), // cash_opname.id
  promoKasir: jsonb('promo_kasir'), // promo dan poin porsi baris ini (migrasi 030)
  keterangan: text('keterangan'),
  satuanInput: varchar('satuan_input', { length: 20 }), // satuan di faktur (migrasi 040)
  qtyInput: numeric('qty_input', { precision: 14, scale: 4, mode: 'number' }),
  tingkatHarga: varchar('tingkat_harga', { length: 50 }),
  langsung: boolean('langsung').notNull().default(false), // dikirim pabrik ke proyek, stok tidak berkurang
  pesananBarisId: uuid('pesanan_baris_id'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// FAKTUR PENJUALAN (header; baris barang = barang_keluar dengan trx_id = no_faktur)
// ============================================================
export const fakturPenjualan = pgTable('faktur_penjualan', {
  id: uuid('id').primaryKey().defaultRandom(),
  noFaktur: varchar('no_faktur', { length: 100 }).notNull().unique(),
  tanggal: timestamp('tanggal').notNull(),
  jatuhTempo: timestamp('jatuh_tempo'),
  pelanggan: varchar('pelanggan', { length: 150 }).notNull(),
  pelangganId: uuid('pelanggan_id').references(() => kontak.id, { onDelete: 'set null' }),
  telepon: varchar('telepon', { length: 30 }),
  alamat: text('alamat'),
  salesman: varchar('salesman', { length: 100 }),
  subtotal: decimal('subtotal', { precision: 15, scale: 2 }).notNull().default('0'),
  diskonFaktur: decimal('diskon_faktur', { precision: 15, scale: 2 }).notNull().default('0'),
  ppnPersen: decimal('ppn_persen', { precision: 5, scale: 2 }).notNull().default('0'),
  ppn: decimal('ppn', { precision: 15, scale: 2 }).notNull().default('0'),
  ongkir: decimal('ongkir', { precision: 15, scale: 2 }).notNull().default('0'),
  grandTotal: decimal('grand_total', { precision: 15, scale: 2 }).notNull().default('0'),
  metodeBayar: varchar('metode_bayar', { length: 20 }).notNull().default('tunai'), // tunai | transfer | tempo
  dibayar: decimal('dibayar', { precision: 15, scale: 2 }).notNull().default('0'),
  sisaPiutang: decimal('sisa_piutang', { precision: 15, scale: 2 }).notNull().default('0'),
  status: varchar('status', { length: 20 }).notNull().default('lunas'), // lunas | sebagian | belum_lunas
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  catatan: text('catatan'),
  pesananId: uuid('pesanan_id'), // migrasi 040
  proyekId: uuid('proyek_id'),
  noSj: varchar('no_sj', { length: 50 }),
  pph23: numeric('pph23', { precision: 15, scale: 2, mode: 'number' }).notNull().default(0), // yang akan dipotong penyewa (migrasi 041)
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// Riwayat piutang per faktur: pembayaran (cicilan/pelunasan) & mundur jatuh tempo.
// Tanpa FK ke faktur agar jejak audit tetap ada walau faktur dibatalkan.
export const piutangMutasi = pgTable('piutang_mutasi', {
  id: uuid('id').primaryKey().defaultRandom(),
  noFaktur: varchar('no_faktur', { length: 100 }).notNull(),
  jenis: varchar('jenis', { length: 20 }).notNull(), // bayar | ubah_tempo | retur | refund | batal_retur | batal_refund
  tanggal: timestamp('tanggal').notNull().defaultNow(),
  jumlah: decimal('jumlah', { precision: 15, scale: 2 }).notNull().default('0'),
  metode: varchar('metode', { length: 20 }), // tunai | transfer | qris
  jurnalId: uuid('jurnal_id'), // jurnal pembayaran ini (migrasi 024)
  pembalikDari: uuid('pembalik_dari'), // batal_bayar: mutasi yang dibatalkan
  jatuhTempoLama: timestamp('jatuh_tempo_lama'),
  jatuhTempoBaru: timestamp('jatuh_tempo_baru'),
  sisaSetelah: decimal('sisa_setelah', { precision: 15, scale: 2 }).notNull().default('0'),
  pph23: numeric('pph23', { precision: 15, scale: 2, mode: 'number' }).notNull().default(0), // bagian jumlah yang dipotong penyewa, bukan uang masuk (migrasi 041)
  buktiPotong: varchar('bukti_potong', { length: 100 }),
  catatan: text('catatan'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// SURAT JALAN
// ============================================================
export const suratJalan = pgTable('surat_jalan', {
  id: uuid('id').primaryKey().defaultRandom(),
  noSj: varchar('no_sj', { length: 100 }).notNull().unique(),
  tanggal: timestamp('tanggal').notNull(),
  pelanggan: varchar('pelanggan', { length: 150 }).notNull(),
  alamat: text('alamat'),
  ekspedisi: varchar('ekspedisi', { length: 100 }),
  armada: varchar('armada', { length: 50 }),
  status: varchar('status', { length: 30 }).notNull().default('draft'),
  catatan: text('catatan'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const suratJalanItems = pgTable('surat_jalan_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  suratJalanId: uuid('surat_jalan_id').notNull().references(() => suratJalan.id, { onDelete: 'cascade' }),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  qty: integer('qty').notNull(),
  satuan: varchar('satuan', { length: 20 }).notNull().default('pcs'),
  keterangan: text('keterangan'),
});

// ============================================================
// PO LOADING
// ============================================================
export const poLoading = pgTable('po_loading', {
  id: uuid('id').primaryKey().defaultRandom(),
  noPo: varchar('no_po', { length: 100 }).notNull().unique(),
  tanggal: timestamp('tanggal').notNull(),
  supplier: varchar('supplier', { length: 150 }),
  armada: varchar('armada', { length: 50 }),
  status: varchar('status', { length: 30 }).notNull().default('draft'),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'), // cabang penerima barang
  catatan: text('catatan'),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'), // migrasi 040
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const poLoadingItems = pgTable('po_loading_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  poLoadingId: uuid('po_loading_id').notNull().references(() => poLoading.id, { onDelete: 'cascade' }),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  qtyOrder: integer('qty_order').notNull().default(0),
  qtyTerima: integer('qty_terima').notNull().default(0),
  satuan: varchar('satuan', { length: 20 }).notNull().default('pcs'),
  satuanInput: varchar('satuan_input', { length: 20 }), // Persewaan: qty_order dalam satuan dasar (migrasi 040)
  isi: numeric('isi', { precision: 14, scale: 4, mode: 'number' }),
  harga: numeric('harga', { precision: 15, scale: 2, mode: 'number' }), // per satuan_input
});

// ============================================================
// RETUR BARANG
// ============================================================
export const returBarang = pgTable('retur_barang', {
  id: uuid('id').primaryKey().defaultRandom(),
  noRetur: varchar('no_retur', { length: 30 }), // RTRNBBTTNNN (migrasi 011)
  tanggal: timestamp('tanggal').notNull(),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  qty: integer('qty').notNull(),
  alasan: text('alasan'),
  pelanggan: varchar('pelanggan', { length: 150 }),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'),
  status: varchar('status', { length: 30 }).notNull().default('pending'),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  // Retur pelanggan lewat Barang Masuk (migrasi 007). Baris lama: semua bawaan.
  noFaktur: varchar('no_faktur', { length: 100 }),
  kondisi: varchar('kondisi', { length: 20 }).notNull().default('layak'), // layak (masuk stok) | rusak (barang rusak)
  nilai: decimal('nilai', { precision: 15, scale: 2 }).notNull().default('0'),
  potongPiutang: decimal('potong_piutang', { precision: 15, scale: 2 }).notNull().default('0'),
  refund: decimal('refund', { precision: 15, scale: 2 }).notNull().default('0'),
  metodeRefund: varchar('metode_refund', { length: 20 }),
  barangMasukId: uuid('barang_masuk_id'),
  barangRusakId: uuid('barang_rusak_id'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// BARANG RUSAK
// ============================================================
export const barangRusak = pgTable('barang_rusak', {
  id: uuid('id').primaryKey().defaultRandom(),
  tanggal: timestamp('tanggal').notNull(),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  qty: integer('qty').notNull(),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  keterangan: text('keterangan'),
  diterimaOleh: varchar('diterima_oleh', { length: 100 }),
  fotoPenerimaan: text('foto_penerimaan'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// MUTASI BARANG
// ============================================================
export const mutasiBarang = pgTable('mutasi_barang', {
  id: uuid('id').primaryKey().defaultRandom(),
  noMutasi: varchar('no_mutasi', { length: 30 }), // MTSBBTTNNN (migrasi 011)
  tanggal: timestamp('tanggal').notNull(),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  qty: integer('qty').notNull(),
  dari: varchar('dari', { length: 100 }).notNull(),
  ke: varchar('ke', { length: 100 }).notNull(),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  keterangan: text('keterangan'),
  diterimaOleh: varchar('diterima_oleh', { length: 100 }),
  fotoPenerimaan: text('foto_penerimaan'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// KONTAK (Pelanggan / Supplier)
// ============================================================
// Promo dan poin pelanggan kasir F&B (migrasi 030)
export const promo = pgTable('promo', {
  id: uuid('id').primaryKey().defaultRandom(),
  nama: varchar('nama', { length: 80 }).notNull(),
  kode: varchar('kode', { length: 30 }), // null = otomatis
  tipe: varchar('tipe', { length: 10 }).notNull(), // persen | rupiah
  nilai: decimal('nilai', { precision: 15, scale: 2 }).notNull(),
  minBelanja: decimal('min_belanja', { precision: 15, scale: 2 }).notNull().default('0'),
  mulai: date('mulai'),
  selesai: date('selesai'),
  aktif: boolean('aktif').notNull().default(true),
  dibuatPada: timestamp('dibuat_pada').notNull().defaultNow(),
});

export const poinMutasi = pgTable('poin_mutasi', {
  id: uuid('id').primaryKey().defaultRandom(),
  kontakId: uuid('kontak_id').notNull(),
  trxId: varchar('trx_id', { length: 50 }),
  poin: integer('poin').notNull(),
  keterangan: varchar('keterangan', { length: 150 }),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const kontak = pgTable('kontak', {
  id: uuid('id').primaryKey().defaultRandom(),
  nama: varchar('nama', { length: 150 }).notNull(),
  tipe: varchar('tipe', { length: 20 }).notNull().default('pelanggan'), // pelanggan | supplier | keduanya
  divisi: varchar('divisi', { length: 30 }).notNull().default('SEMUA'), // 'UMKM' = daftar terpisah (migrasi 023)
  telepon: varchar('telepon', { length: 30 }),
  alamat: text('alamat'),
  email: varchar('email', { length: 100 }),
  keterangan: text('keterangan'),
  aktif: boolean('aktif').notNull().default(true),
  batasPiutang: numeric('batas_piutang', { precision: 15, scale: 2, mode: 'number' }), // null = tanpa batas (migrasi 040)
  statusKredit: varchar('status_kredit', { length: 10 }).notNull().default('normal'), // normal | tahan | hitam
  catatanKredit: text('catatan_kredit'),
  bebasPph23: boolean('bebas_pph23').notNull().default(false), // penyewa perorangan tidak memotong PPh 23 (migrasi 041)
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================
// ARMADA (Kendaraan Expedisi)
// ============================================================
export const armada = pgTable('armada', {
  id: uuid('id').primaryKey().defaultRandom(),
  nopol: varchar('nopol', { length: 20 }).notNull().unique(),
  jenis: varchar('jenis', { length: 50 }),
  kapasitas: varchar('kapasitas', { length: 50 }),
  status: varchar('status', { length: 20 }).notNull().default('aktif'),
  keterangan: text('keterangan'),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// KEUANGAN
// ============================================================
export const keuangan = pgTable('keuangan', {
  id: uuid('id').primaryKey().defaultRandom(),
  tanggal: timestamp('tanggal').notNull(),
  jenis: varchar('jenis', { length: 20 }).notNull(), // masuk | keluar
  kategori: varchar('kategori', { length: 100 }).notNull(),
  jumlah: decimal('jumlah', { precision: 15, scale: 2 }).notNull(),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'), // MANUFAKTUR | FNB | HOLDING
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  keterangan: text('keterangan'),
  referensi: varchar('referensi', { length: 100 }), // no faktur asal kas (audit)
  akunKode: varchar('akun_kode', { length: 10 }), // akun lawan kas manual; null = dicatat otomatis (migrasi 012)
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// BIAYA OPERASIONAL
// ============================================================
export const biayaOperasional = pgTable('biaya_operasional', {
  id: uuid('id').primaryKey().defaultRandom(),
  tanggal: timestamp('tanggal').notNull(),
  kategori: varchar('kategori', { length: 100 }).notNull(),
  jumlah: decimal('jumlah', { precision: 15, scale: 2 }).notNull(),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'), // MANUFAKTUR | FNB | HOLDING
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  keterangan: text('keterangan'),
  akunKode: varchar('akun_kode', { length: 10 }), // akun beban (migrasi 012)
  metode: varchar('metode', { length: 20 }).notNull().default('tunai'), // tunai | transfer
  keuanganId: uuid('keuangan_id'), // baris kas keluar terkait
  noBiaya: varchar('no_biaya', { length: 30 }), // migrasi 020
  username: varchar('username', { length: 50 }), // pengaju
  sumber: varchar('sumber', { length: 20 }).notNull().default('kantor'), // penjualan | kantor | pribadi
  status: varchar('status', { length: 20 }).notNull().default('disetujui'), // menunggu | disetujui | ditolak | dibatalkan | dibayar
  notaFisik: boolean('nota_fisik').notNull().default(false),
  diprosesOleh: varchar('diproses_oleh', { length: 50 }),
  diprosesAt: timestamp('diproses_at'),
  alasanTolak: text('alasan_tolak'),
  reimburseOleh: varchar('reimburse_oleh', { length: 50 }),
  reimburseAt: timestamp('reimburse_at'),
  reimburseMetode: varchar('reimburse_metode', { length: 20 }),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// Foto nota / invoice biaya (migrasi 020)
export const biayaLampiran = pgTable('biaya_lampiran', {
  id: uuid('id').primaryKey().defaultRandom(),
  biayaId: uuid('biaya_id').notNull().references(() => biayaOperasional.id, { onDelete: 'cascade' }),
  jenis: varchar('jenis', { length: 10 }).notNull().default('nota'), // nota | bayar
  data: text('data').notNull(), // data URL. shortcut: disimpan di DB, pindahkan ke object storage bila foto sudah ribuan
  oleh: varchar('oleh', { length: 50 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================
// DISKON REQUEST
// ============================================================
export const diskonRequest = pgTable('diskon_request', {
  id: uuid('id').primaryKey().defaultRandom(),
  tanggal: timestamp('tanggal').notNull(),
  salesman: varchar('salesman', { length: 100 }).notNull(),
  pelanggan: varchar('pelanggan', { length: 150 }).notNull(),
  sku: varchar('sku', { length: 50 }),
  namaBarang: varchar('nama_barang', { length: 150 }),
  qty: integer('qty'),
  diskonPct: decimal('diskon_pct', { precision: 5, scale: 2 }),
  alasan: text('alasan'),
  status: varchar('status', { length: 20 }).notNull().default('pending'), // pending | approved | rejected
  approvedBy: varchar('approved_by', { length: 50 }),
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'), // migrasi 040
  kontakId: uuid('kontak_id'),
  harga: numeric('harga', { precision: 18, scale: 6, mode: 'number' }), // Persewaan: harga nego per satuan dasar
  dipakai: varchar('dipakai', { length: 100 }), // nomor faktur / pesanan yang memakai persetujuan ini
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================
// TARGET KOMISI
// ============================================================
export const targetKomisi = pgTable('target_komisi', {
  id: uuid('id').primaryKey().defaultRandom(),
  salesman: varchar('salesman', { length: 100 }).notNull(),
  periode: varchar('periode', { length: 10 }).notNull(), // YYYY-MM
  target: decimal('target', { precision: 15, scale: 2 }).notNull().default('0'),
  realisasi: decimal('realisasi', { precision: 15, scale: 2 }).notNull().default('0'),
  pctKomisi: decimal('pct_komisi', { precision: 5, scale: 2 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================
// LOGS (Audit Trail)
// ============================================================
export const logs = pgTable('logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  tanggal: timestamp('tanggal').defaultNow(),
  user: varchar('user', { length: 50 }),
  aksi: varchar('aksi', { length: 100 }).notNull(),
  detail: text('detail'),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// OTP CODES
// ============================================================
export const otpCodes = pgTable('otp_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 100 }).notNull(),
  otpHash: text('otp_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  used: boolean('used').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// NOTIF SISTEM
// ============================================================
export const notifSistem = pgTable('notif_sistem', {
  id: uuid('id').primaryKey().defaultRandom(),
  judul: varchar('judul', { length: 200 }).notNull(),
  pesan: text('pesan').notNull(),
  tipe: varchar('tipe', { length: 30 }).notNull().default('info'), // info | warning | error | success
  isRead: boolean('is_read').notNull().default(false),
  userId: uuid('user_id'),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// STOK FISIK
// ============================================================
export const stokFisikSesi = pgTable('stok_fisik_sesi', {
  id: uuid('id').primaryKey().defaultRandom(),
  tanggal: timestamp('tanggal').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('open'), // open | closed
  createdBy: varchar('created_by', { length: 50 }),
  closedAt: timestamp('closed_at'),
  divisi: varchar('divisi', { length: 30 }).notNull().default('UMKM'), // migrasi 025
  pembalikDari: uuid('pembalik_dari'), // hitungan yang dibatalkan oleh catatan ini
  lokasiKode: varchar('lokasi_kode', { length: 30 }), // opname per rak (migrasi 037)
});

export const stokFisik = pgTable('stok_fisik', {
  id: uuid('id').primaryKey().defaultRandom(),
  sesiId: uuid('sesi_id').notNull().references(() => stokFisikSesi.id, { onDelete: 'cascade' }),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  stokSistem: integer('stok_sistem').notNull().default(0),
  stokFisikAktual: integer('stok_fisik_aktual').notNull().default(0),
  selisih: integer('selisih').notNull().default(0),
  keterangan: text('keterangan'),
  nilai: decimal('nilai', { precision: 15, scale: 2 }).notNull().default('0'),
  alasan: varchar('alasan', { length: 20 }).notNull().default('belum_tahu'),
});

// ============================================================
// RESEP / BILL OF MATERIALS (BOM) — F&B & Olahan Manufaktur
// ============================================================
export const resepItems = pgTable('resep_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  menuSku: varchar('menu_sku', { length: 50 }).notNull(),
  bahanSku: varchar('bahan_sku', { length: 50 }).notNull(),
  namaBahan: varchar('nama_bahan', { length: 150 }).notNull(),
  takaran: decimal('takaran', { precision: 10, scale: 2 }).notNull().default('1'),
  satuan: varchar('satuan', { length: 20 }).notNull().default('gram'),
  jenis: varchar('jenis', { length: 20 }).notNull().default('bahan'), // bahan | kemasan
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// CASH OPNAME — Rekonsiliasi Kasir Laci Harian
// ============================================================
export const cashOpname = pgTable('cash_opname', {
  id: uuid('id').primaryKey().defaultRandom(),
  tanggal: timestamp('tanggal').notNull().defaultNow(),
  shift: varchar('shift', { length: 50 }).notNull().default('Shift 1'),
  kasir: varchar('kasir', { length: 100 }).notNull(),
  kasAwal: decimal('kas_awal', { precision: 15, scale: 2 }).notNull().default('0'),
  omsetTunai: decimal('omset_tunai', { precision: 15, scale: 2 }).notNull().default('0'),
  kasKeluar: decimal('kas_keluar', { precision: 15, scale: 2 }).notNull().default('0'),
  kasSeharusnya: decimal('kas_seharusnya', { precision: 15, scale: 2 }).notNull().default('0'),
  kasFisik: decimal('kas_fisik', { precision: 15, scale: 2 }).notNull().default('0'),
  selisih: decimal('selisih', { precision: 15, scale: 2 }).notNull().default('0'),
  status: varchar('status', { length: 30 }).notNull().default('pas'), // buka | pas | lebih | kurang
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  ditutupPada: timestamp('ditutup_pada'),
  catatan: text('catatan'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// HUTANG SUPPLIER (Accounts Payable)
// ============================================================
export const hutangSupplier = pgTable('hutang_supplier', {
  id: uuid('id').primaryKey().defaultRandom(),
  supplier: varchar('supplier', { length: 150 }).notNull(),
  noFaktur: varchar('no_faktur', { length: 100 }),
  tanggal: timestamp('tanggal').notNull().defaultNow(),
  jatuhTempo: timestamp('jatuh_tempo'),
  totalHutang: decimal('total_hutang', { precision: 15, scale: 2 }).notNull().default('0'),
  sisaHutang: decimal('sisa_hutang', { precision: 15, scale: 2 }).notNull().default('0'),
  status: varchar('status', { length: 30 }).notNull().default('belum_lunas'), // belum_lunas | lunas
  divisi: varchar('divisi', { length: 30 }).notNull().default('MANUFAKTUR'), // MANUFAKTUR | FNB
  catatan: text('catatan'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================
// MASTER CABANG
// ============================================================
export const masterCabang = pgTable('master_cabang', {
  id: serial('id').primaryKey(),
  kodeCabang: varchar('kode_cabang', { length: 20 }).notNull().unique(),
  namaCabang: varchar('nama_cabang', { length: 100 }).notNull().unique(),
  divisi: varchar('divisi', { length: 30 }).notNull().default('ALL'),
  alamat: text('alamat'),
  telepon: varchar('telepon', { length: 50 }),
  isPusat: boolean('is_pusat').notNull().default(false),
  tipe: varchar('tipe', { length: 20 }).notNull().default('CABANG'), // PUSAT (Dapur Pusat) | CABANG | FRANCHISE
  status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================
// PENGATURAN PERUSAHAAN (1 baris, id = 1) — diatur Direktur Utama
// ============================================================
export const pengaturanPerusahaan = pgTable('pengaturan_perusahaan', {
  id: integer('id').primaryKey().default(1),
  wajibPin: boolean('wajib_pin').notNull().default(false), // false = semua aksi tanpa PIN supervisor
  maxDiskonTanpaPin: integer('max_diskon_tanpa_pin').notNull().default(15),
  pinVoidCart: boolean('pin_void_cart').notNull().default(true),
  pinHapusTransaksi: boolean('pin_hapus_transaksi').notNull().default(true),
  pinHash: text('pin_hash'), // scrypt; PIN asli tidak pernah disimpan
  // Kasir F&B (migrasi 028)
  kasirPajakPersen: decimal('kasir_pajak_persen', { precision: 5, scale: 2 }).notNull().default('0'),
  kasirLayananPersen: decimal('kasir_layanan_persen', { precision: 5, scale: 2 }).notNull().default('0'),
  kasirPembulatan: integer('kasir_pembulatan').notNull().default(0),
  // Poin pelanggan (migrasi 030); 0 = mati
  poinBelanja: integer('poin_belanja').notNull().default(0),
  poinNilai: integer('poin_nilai').notNull().default(0),
  // Sakelar pajak Mode Persewaan (migrasi 036); hanya memengaruhi transaksi baru
  sewaPpn: boolean('sewa_ppn').notNull().default(false),
  sewaPph23: boolean('sewa_pph23').notNull().default(false),
  sewaPasal: text('sewa_pasal'), // pasal perjanjian sewa; null = templat bawaan (migrasi 041)
  updatedBy: varchar('updated_by', { length: 50 }),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================
// IDENTITAS & KOP PERUSAHAAN PER DIVISI (MANUFAKTUR vs FNB terpisah)
// ============================================================
export const identitasPerusahaan = pgTable('identitas_perusahaan', {
  divisi: varchar('divisi', { length: 30 }).primaryKey(), // 'MANUFAKTUR' | 'FNB'
  namaPerusahaan: varchar('nama_perusahaan', { length: 150 }).notNull(),
  badanHukum: varchar('badan_hukum', { length: 200 }).notNull(),
  tagline: varchar('tagline', { length: 250 }).notNull(),
  alamat: text('alamat').notNull(),
  telepon: varchar('telepon', { length: 60 }).notNull(),
  email: varchar('email', { length: 120 }).notNull(),
  website: varchar('website', { length: 120 }).notNull(),
  nib: varchar('nib', { length: 60 }).notNull(),
  npwp: varchar('npwp', { length: 60 }).notNull(),
  izinKemenkumham: varchar('izin_kemenkumham', { length: 100 }).notNull(),
  logo: text('logo'),
  updatedBy: varchar('updated_by', { length: 50 }),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================
// STOK PER CABANG — sumber stok tiap cabang.
// inventory.stok = jumlah stok semua cabang (dijaga oleh src/shared/lib/stock.ts).
// ============================================================
export const stokCabang = pgTable(
  'stok_cabang',
  {
    sku: varchar('sku', { length: 50 }).notNull(),
    cabang: varchar('cabang', { length: 50 }).notNull(),
    stok: integer('stok').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.sku, t.cabang] })]
);

// ============================================================
// DAPUR PUSAT & FRANCHISE (docs/PRD-dapur-pusat-franchise.md)
// ============================================================

// Resep per batch: jumlah hasil; bahan di resep_items, biaya lain di resep_biaya.
export const resepHeader = pgTable('resep_header', {
  menuSku: varchar('menu_sku', { length: 50 }).primaryKey(),
  hasilQty: integer('hasil_qty').notNull().default(1),
  catatan: text('catatan'),
  updatedBy: varchar('updated_by', { length: 50 }),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const resepBiaya = pgTable('resep_biaya', {
  id: uuid('id').primaryKey().defaultRandom(),
  menuSku: varchar('menu_sku', { length: 50 }).notNull(),
  nama: varchar('nama', { length: 100 }).notNull(),
  jumlah: decimal('jumlah', { precision: 15, scale: 2 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const produksi = pgTable('produksi', {
  id: uuid('id').primaryKey().defaultRandom(),
  noProduksi: varchar('no_produksi', { length: 100 }).notNull().unique(),
  tanggal: timestamp('tanggal').notNull().defaultNow(),
  menuSku: varchar('menu_sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  jumlahBatch: integer('jumlah_batch').notNull(),
  hasilQty: integer('hasil_qty').notNull(),
  biayaBahan: decimal('biaya_bahan', { precision: 15, scale: 2 }).notNull().default('0'),
  biayaLain: decimal('biaya_lain', { precision: 15, scale: 2 }).notNull().default('0'),
  hppTotal: decimal('hpp_total', { precision: 15, scale: 2 }).notNull().default('0'),
  hppPerUnit: decimal('hpp_per_unit', { precision: 15, scale: 2 }).notNull().default('0'),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  catatan: text('catatan'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow(),
});

export const produksiBahan = pgTable('produksi_bahan', {
  id: uuid('id').primaryKey().defaultRandom(),
  produksiId: uuid('produksi_id').notNull().references(() => produksi.id, { onDelete: 'cascade' }),
  bahanSku: varchar('bahan_sku', { length: 50 }).notNull(),
  namaBahan: varchar('nama_bahan', { length: 150 }).notNull(),
  qty: integer('qty').notNull(),
  harga: decimal('harga', { precision: 15, scale: 2 }).notNull().default('0'),
  subtotal: decimal('subtotal', { precision: 15, scale: 2 }).notNull().default('0'),
});

export const orderFranchise = pgTable('order_franchise', {
  id: uuid('id').primaryKey().defaultRandom(),
  noOrder: varchar('no_order', { length: 100 }).notNull().unique(),
  tanggal: timestamp('tanggal').notNull().defaultNow(),
  franchise: varchar('franchise', { length: 50 }).notNull(), // nama cabang franchise
  status: varchar('status', { length: 20 }).notNull().default('diajukan'), // diajukan | dikirim | diterima | ditolak | dibatalkan
  total: decimal('total', { precision: 15, scale: 2 }).notNull().default('0'),
  noFaktur: varchar('no_faktur', { length: 100 }),
  catatan: text('catatan'),
  alasan: text('alasan'),
  createdBy: varchar('created_by', { length: 50 }),
  dikirimBy: varchar('dikirim_by', { length: 50 }),
  dikirimAt: timestamp('dikirim_at'),
  diterimaBy: varchar('diterima_by', { length: 50 }),
  diterimaAt: timestamp('diterima_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const orderFranchiseItems = pgTable('order_franchise_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => orderFranchise.id, { onDelete: 'cascade' }),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  qty: integer('qty').notNull(),
  harga: decimal('harga', { precision: 15, scale: 2 }).notNull().default('0'),
  subtotal: decimal('subtotal', { precision: 15, scale: 2 }).notNull().default('0'),
});

// ============================================================
// AKUNTANSI BERPASANGAN (migrasi 012). Entitas MANUFAKTUR & FNB terpisah.
// Jurnal & barisnya tidak bisa diubah/dihapus (trigger DB); koreksi = jurnal pembalik.
// ============================================================
export const akun = pgTable('akun', {
  kode: varchar('kode', { length: 10 }).primaryKey(),
  nama: varchar('nama', { length: 120 }).notNull(),
  tipe: varchar('tipe', { length: 12 }).notNull(), // ASET | KEWAJIBAN | EKUITAS | PENDAPATAN | BEBAN
  saldoNormal: varchar('saldo_normal', { length: 1 }).notNull(), // D | K
  induk: varchar('induk', { length: 10 }),
  kelompok: varchar('kelompok', { length: 40 }).notNull(),
  arusKas: varchar('arus_kas', { length: 10 }), // KAS | OPERASI | INVESTASI | PENDANAAN
  posting: boolean('posting').notNull().default(true),
  urutan: integer('urutan').notNull().default(0),
  aktif: boolean('aktif').notNull().default(true),
});

export const jurnal = pgTable('jurnal', {
  id: uuid('id').primaryKey().defaultRandom(),
  noJurnal: varchar('no_jurnal', { length: 30 }).notNull().unique(),
  tanggal: timestamp('tanggal').notNull(),
  entitas: varchar('entitas', { length: 20 }).notNull(), // MANUFAKTUR | FNB
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  sumber: varchar('sumber', { length: 30 }).notNull(),
  referensi: varchar('referensi', { length: 100 }),
  keterangan: text('keterangan').notNull(),
  pembalikDari: uuid('pembalik_dari'),
  dibuatOleh: varchar('dibuat_oleh', { length: 100 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const jurnalBaris = pgTable('jurnal_baris', {
  id: uuid('id').primaryKey().defaultRandom(),
  jurnalId: uuid('jurnal_id').notNull().references(() => jurnal.id),
  akunKode: varchar('akun_kode', { length: 10 }).notNull(),
  debit: decimal('debit', { precision: 15, scale: 2 }).notNull().default('0'),
  kredit: decimal('kredit', { precision: 15, scale: 2 }).notNull().default('0'),
  keterangan: text('keterangan'),
  sales: varchar('sales', { length: 50 }), // username sales pada baris Kas di Tangan Sales 1-1350 (migrasi 016)
});

// Pembayaran hutang suplier (cicilan / pelunasan)
export const hutangBayar = pgTable('hutang_bayar', {
  jurnalId: uuid('jurnal_id'), // jurnal pembayaran ini (migrasi 025)
  dibatalkanPada: timestamp('dibatalkan_pada'),
  dibatalkanOleh: varchar('dibatalkan_oleh', { length: 50 }),
  id: uuid('id').primaryKey().defaultRandom(),
  hutangId: uuid('hutang_id').notNull().references(() => hutangSupplier.id),
  tanggal: timestamp('tanggal').notNull(),
  jumlah: decimal('jumlah', { precision: 15, scale: 2 }).notNull(),
  metode: varchar('metode', { length: 20 }).notNull().default('tunai'),
  catatan: text('catatan'),
  createdBy: varchar('created_by', { length: 50 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// Setoran sales ke Finance (migrasi 016): sales menyetor kas yang dipegang; Finance konfirmasi -> jurnal
export const setoranSales = pgTable('setoran_sales', {
  id: uuid('id').primaryKey().defaultRandom(),
  noSetoran: varchar('no_setoran', { length: 30 }).notNull().unique(),
  tanggal: timestamp('tanggal').notNull(),
  sales: varchar('sales', { length: 50 }).notNull(),
  namaSales: varchar('nama_sales', { length: 100 }).notNull(),
  divisi: varchar('divisi', { length: 30 }).notNull(),
  jumlah: decimal('jumlah', { precision: 15, scale: 2 }).notNull(),
  metode: varchar('metode', { length: 20 }).notNull().default('tunai'), // tunai | transfer
  catatan: text('catatan'),
  status: varchar('status', { length: 20 }).notNull().default('menunggu'), // menunggu | dikonfirmasi | ditolak | dibatalkan
  jumlahDiterima: decimal('jumlah_diterima', { precision: 15, scale: 2 }),
  diprosesOleh: varchar('diproses_oleh', { length: 50 }),
  diprosesAt: timestamp('diproses_at'),
  alasanTolak: text('alasan_tolak'),
  jurnalId: uuid('jurnal_id'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// Saldo Awal Mode UMKM (migrasi 026)
export const saldoAwal = pgTable('saldo_awal', {
  id: uuid('id').primaryKey().defaultRandom(),
  jenis: varchar('jenis', { length: 10 }).notNull(), // stok | uang | hutang | bon | selesai
  uraian: varchar('uraian', { length: 250 }).notNull(),
  sku: varchar('sku', { length: 50 }),
  qty: integer('qty'),
  jumlah: decimal('jumlah', { precision: 15, scale: 2 }).notNull().default('0'),
  rujukan: varchar('rujukan', { length: 100 }),
  jurnalId: uuid('jurnal_id'),
  dibuatOleh: varchar('dibuat_oleh', { length: 50 }),
  dibuatPada: timestamp('dibuat_pada').notNull().defaultNow(),
  dibatalkanPada: timestamp('dibatalkan_pada'),
  dibatalkanOleh: varchar('dibatalkan_oleh', { length: 50 }),
});

// ============================================================
// PERSEWAAN ALAT & MATERIAL (migrasi 037-039)
// ============================================================
const rupiahKolom = (nama: string) => numeric(nama, { precision: 15, scale: 2, mode: 'number' });

export const bangunan = pgTable('bangunan', {
  id: serial('id').primaryKey(),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  kode: varchar('kode', { length: 10 }).notNull().unique(),
  nama: varchar('nama', { length: 100 }).notNull(),
  aktif: boolean('aktif').notNull().default(true),
});

export const lokasiRak = pgTable('lokasi_rak', {
  kode: varchar('kode', { length: 30 }).primaryKey(),
  bangunanId: integer('bangunan_id').notNull().references(() => bangunan.id),
  lorong: varchar('lorong', { length: 5 }).notNull(),
  rak: varchar('rak', { length: 3 }).notNull(),
  tingkat: integer('tingkat').notNull().default(0), // 0 = area lantai
  posisi: varchar('posisi', { length: 3 }).notNull().default(''),
  bebanMaksKg: integer('beban_maks_kg'), // batas satu tingkat, sama di semua posisinya
  terakhirOpname: timestamp('terakhir_opname'),
});

export const stokRak = pgTable('stok_rak', {
  sku: varchar('sku', { length: 50 }).notNull(),
  lokasiKode: varchar('lokasi_kode', { length: 30 }).notNull().references(() => lokasiRak.kode),
  qty: integer('qty').notNull(),
  masukPada: timestamp('masuk_pada').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.sku, t.lokasiKode] })]);

export const jenisAlat = pgTable('jenis_alat', {
  id: serial('id').primaryKey(),
  nama: varchar('nama', { length: 100 }).notNull().unique(),
  awalan: varchar('awalan', { length: 5 }).notNull().unique(),
  pola: varchar('pola', { length: 10 }).notNull().default('unit'), // unit | jumlah
  wajibK3: boolean('wajib_k3').notNull().default(false),
  wajibLisensi: boolean('wajib_lisensi').notNull().default(false),
  umurBulan: integer('umur_bulan'),
  // Nilai awal formulir sewa (migrasi 041)
  tarif: rupiahKolom('tarif'),
  tarifSatuan: varchar('tarif_satuan', { length: 10 }).$type<SatuanTarif>().notNull().default('hari'),
  minPakai: numeric('min_pakai', { precision: 8, scale: 2, mode: 'number' }).notNull().default(0),
  denganOperator: boolean('dengan_operator').notNull().default(false),
  periksa: jsonb('periksa').$type<string[]>().notNull().default([]),
  perlengkapan: jsonb('perlengkapan').$type<Perlengkapan[]>().notNull().default([]),
});

export const rencanaBeli = pgTable('rencana_beli', {
  id: uuid('id').primaryKey().defaultRandom(),
  jenisId: integer('jenis_id').notNull().references(() => jenisAlat.id),
  spesifikasi: varchar('spesifikasi', { length: 200 }).notNull().default(''),
  kondisi: varchar('kondisi', { length: 10 }).notNull().default('bekas'),
  prioritas: integer('prioritas').notNull().default(2),
  alasan: text('alasan').notNull().default(''),
  permintaanDitolak: integer('permintaan_ditolak').notNull().default(0),
  simulasi: jsonb('simulasi'),
  status: varchar('status', { length: 10 }).notNull().default('rencana'), // rencana | dibeli | batal
  dibuatOleh: varchar('dibuat_oleh', { length: 100 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const pembelianAlat = pgTable('pembelian_alat', {
  id: uuid('id').primaryKey().defaultRandom(),
  nomor: varchar('nomor', { length: 30 }).notNull().unique(),
  rencanaId: uuid('rencana_id').unique(),
  penjual: varchar('penjual', { length: 150 }).notNull(),
  tanggal: timestamp('tanggal').notNull(),
  ongkos: rupiahKolom('ongkos').notNull().default(0),
  biayaLain: rupiahKolom('biaya_lain').notNull().default(0),
  ppn: rupiahKolom('ppn').notNull().default(0),
  total: rupiahKolom('total').notNull(),
  dibayar: rupiahKolom('dibayar').notNull(),
  metode: varchar('metode', { length: 10 }).notNull(),
  sumberDana: varchar('sumber_dana', { length: 10 }).notNull(), // sendiri | modal | bank | leasing | penjual
  status: varchar('status', { length: 10 }).notNull().default('diajukan'), // diajukan | dibukukan | ditolak | dibatalkan
  pinjaman: jsonb('pinjaman'), // syarat pinjaman yang diajukan; menjadi pinjaman_alat saat dibukukan
  alasanTolak: varchar('alasan_tolak', { length: 250 }),
  diajukanOleh: varchar('diajukan_oleh', { length: 100 }),
  disetujuiOleh: varchar('disetujui_oleh', { length: 100 }),
  disetujuiPada: timestamp('disetujui_pada'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const pembelianAlatBaris = pgTable('pembelian_alat_baris', {
  id: uuid('id').primaryKey().defaultRandom(),
  pembelianId: uuid('pembelian_id').notNull().references(() => pembelianAlat.id),
  urut: integer('urut').notNull(),
  jenisId: integer('jenis_id').notNull().references(() => jenisAlat.id),
  merek: varchar('merek', { length: 100 }).notNull().default(''),
  tipe: varchar('tipe', { length: 100 }).notNull().default(''),
  harga: rupiahKolom('harga').notNull(), // per unit
  jumlah: integer('jumlah').notNull(),
  perolehan: rupiahKolom('perolehan'), // seluruh baris, termasuk bagian ongkos; diisi saat dibukukan
});

export const alat = pgTable('alat', {
  id: uuid('id').primaryKey().defaultRandom(),
  kode: varchar('kode', { length: 20 }).notNull().unique(),
  barisId: uuid('baris_id').notNull().references(() => pembelianAlatBaris.id),
  urutan: integer('urutan').notNull(),
  jenisId: integer('jenis_id').notNull().references(() => jenisAlat.id),
  merek: varchar('merek', { length: 100 }).notNull().default(''),
  tipe: varchar('tipe', { length: 100 }).notNull().default(''),
  noSeri: varchar('no_seri', { length: 100 }),
  noMesin: varchar('no_mesin', { length: 100 }),
  tahun: integer('tahun'),
  kondisi: varchar('kondisi', { length: 10 }).notNull().default('bekas'),
  jumlah: integer('jumlah').notNull(),
  perolehan: rupiahKolom('perolehan').notNull(),
  nilaiSisa: rupiahKolom('nilai_sisa').notNull().default(0),
  akumulasi: rupiahKolom('akumulasi').notNull().default(0),
  umurBulan: integer('umur_bulan').notNull(),
  sisaBulan: integer('sisa_bulan').notNull(),
  siapPakaiPada: timestamp('siap_pakai_pada'),
  hourMeter: numeric('hour_meter', { precision: 10, scale: 1, mode: 'number' }),
  kilometer: integer('kilometer'),
  // Titik awal jadwal servis, dan jam / km pada meter yang sudah diganti. Umur total = meter + tambahan
  hmAwal: numeric('hm_awal', { precision: 10, scale: 1, mode: 'number' }),
  kmAwal: integer('km_awal'),
  hmTambah: numeric('hm_tambah', { precision: 10, scale: 1, mode: 'number' }).notNull().default(0),
  kmTambah: integer('km_tambah').notNull().default(0),
  meterPada: date('meter_pada'),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  lokasiKode: varchar('lokasi_kode', { length: 30 }),
  status: varchar('status', { length: 15 }).notNull().default('disiapkan'), // disiapkan | tersedia | disewa | inspeksi | servis | dijual | rusak | hilang
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => [unique().on(t.barisId, t.urutan)]);

export const pinjamanAlat = pgTable('pinjaman_alat', {
  id: uuid('id').primaryKey().defaultRandom(),
  pembelianId: uuid('pembelian_id').notNull().unique().references(() => pembelianAlat.id),
  pemberi: varchar('pemberi', { length: 150 }).notNull(),
  noKontrak: varchar('no_kontrak', { length: 100 }),
  akunHutang: varchar('akun_hutang', { length: 10 }).notNull(),
  pokok: rupiahKolom('pokok').notNull(),
  bungaPersen: numeric('bunga_persen', { precision: 6, scale: 3, mode: 'number' }).notNull().default(0),
  lamaBulan: integer('lama_bulan').notNull(),
  jaminan: varchar('jaminan', { length: 200 }),
  /** Sisa jadwal sebelum pelunasan, dikembalikan bila pelunasan dibatalkan. */
  jadwalLama: jsonb('jadwal_lama').$type<{ ke: number; jatuhTempo: string; pokok: number; bunga: number }[]>(),
  status: varchar('status', { length: 10 }).notNull().default('berjalan'), // berjalan | lunas
});

export const angsuranAlat = pgTable('angsuran_alat', {
  id: uuid('id').primaryKey().defaultRandom(),
  pinjamanId: uuid('pinjaman_id').notNull().references(() => pinjamanAlat.id),
  ke: integer('ke').notNull(),
  jatuhTempo: date('jatuh_tempo').notNull(),
  pokok: rupiahKolom('pokok').notNull(),
  bunga: rupiahKolom('bunga').notNull().default(0),
  denda: rupiahKolom('denda').notNull().default(0),
  dibayarPada: timestamp('dibayar_pada'),
  jurnalId: uuid('jurnal_id'),
}, (t) => [unique().on(t.pinjamanId, t.ke)]);

export const penyusutanAlat = pgTable('penyusutan_alat', {
  alatId: uuid('alat_id').notNull().references(() => alat.id),
  bulan: varchar('bulan', { length: 7 }).notNull(), // 'YYYY-MM' WIB
  nilai: rupiahKolom('nilai').notNull(),
  jurnalId: uuid('jurnal_id'),
}, (t) => [primaryKey({ columns: [t.alatId, t.bulan] })]);

export const dokumenAlat = pgTable('dokumen_alat', {
  id: uuid('id').primaryKey().defaultRandom(),
  alatId: uuid('alat_id').notNull().references(() => alat.id),
  jenis: varchar('jenis', { length: 50 }).notNull(),
  nomor: varchar('nomor', { length: 100 }).notNull().default(''),
  berlakuSampai: date('berlaku_sampai'),
  penerbit: varchar('penerbit', { length: 150 }).notNull().default(''),
  cakupan: varchar('cakupan', { length: 500 }).notNull().default(''),
  mulai: date('mulai'),
  biaya: rupiahKolom('biaya').notNull().default(0),
  bulan: integer('bulan').notNull().default(0), // lama pembebanan; 0 atau 1 = langsung jadi beban
  dibayarPada: timestamp('dibayar_pada'),
  jurnalId: uuid('jurnal_id'),
});

/** Biaya surat yang sudah dibebankan per bulan. */
export const dimukaAlat = pgTable('dimuka_alat', {
  dokumenId: uuid('dokumen_id').notNull().references(() => dokumenAlat.id, { onDelete: 'cascade' }),
  bulan: varchar('bulan', { length: 7 }).notNull(), // 'YYYY-MM' WIB
  nilai: rupiahKolom('nilai').notNull(),
  jurnalId: uuid('jurnal_id'),
}, (t) => [primaryKey({ columns: [t.dokumenId, t.bulan] })]);

export const proyek = pgTable('proyek', {
  id: uuid('id').primaryKey().defaultRandom(),
  kontakId: uuid('kontak_id').notNull().references(() => kontak.id),
  nama: varchar('nama', { length: 150 }).notNull(),
  alamat: text('alamat').notNull().default(''),
  aktif: boolean('aktif').notNull().default(true),
}, (t) => [unique().on(t.kontakId, t.nama)]);

export const pindaiAlat = pgTable('pindai_alat', {
  id: uuid('id').primaryKey().defaultRandom(),
  alatId: uuid('alat_id').notNull().references(() => alat.id),
  kejadian: varchar('kejadian', { length: 10 }).notNull(), // keluar | tiba | pindah | servis | kembali
  lokasiKode: varchar('lokasi_kode', { length: 30 }),
  proyekId: uuid('proyek_id').references(() => proyek.id),
  tempat: varchar('tempat', { length: 200 }),
  lat: numeric('lat', { precision: 9, scale: 6, mode: 'number' }),
  lng: numeric('lng', { precision: 9, scale: 6, mode: 'number' }),
  akurasiM: integer('akurasi_m'),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  pada: timestamp('pada').notNull().defaultNow(),
});

// ============================================================
// MATERIAL (Mode Persewaan, migrasi 040)
// Stok, harga jual, dan jumlah selalu per satuan dasar; satuan lain hanya cara mengisi.
// ============================================================
export const satuanBarang = pgTable('satuan_barang', {
  id: uuid('id').primaryKey().defaultRandom(),
  sku: varchar('sku', { length: 50 }).notNull().references(() => inventory.sku, { onDelete: 'cascade' }),
  nama: varchar('nama', { length: 20 }).notNull(),
  isi: numeric('isi', { precision: 14, scale: 4, mode: 'number' }), // null = diisi per kiriman, mis. rit
}, (t) => [unique().on(t.sku, t.nama)]);

export const hargaTingkat = pgTable('harga_tingkat', {
  id: uuid('id').primaryKey().defaultRandom(),
  sku: varchar('sku', { length: 50 }).notNull().references(() => inventory.sku, { onDelete: 'cascade' }),
  nama: varchar('nama', { length: 30 }).notNull(),
  minQty: integer('min_qty').notNull(),
  harga: numeric('harga', { precision: 15, scale: 2, mode: 'number' }).notNull(),
}, (t) => [unique().on(t.sku, t.minQty)]);

export const hargaKhusus = pgTable('harga_khusus', {
  id: uuid('id').primaryKey().defaultRandom(),
  sku: varchar('sku', { length: 50 }).notNull().references(() => inventory.sku, { onDelete: 'cascade' }),
  kontakId: uuid('kontak_id').notNull().references(() => kontak.id, { onDelete: 'cascade' }),
  proyekId: uuid('proyek_id').references(() => proyek.id, { onDelete: 'cascade' }),
  harga: numeric('harga', { precision: 15, scale: 2, mode: 'number' }).notNull(),
  mulai: date('mulai').notNull(),
  sampai: date('sampai'),
  createdBy: varchar('created_by', { length: 50 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const hargaPabrik = pgTable('harga_pabrik', {
  id: uuid('id').primaryKey().defaultRandom(),
  sku: varchar('sku', { length: 50 }).notNull().references(() => inventory.sku, { onDelete: 'cascade' }),
  supplier: varchar('supplier', { length: 150 }).notNull(),
  harga: numeric('harga', { precision: 15, scale: 2, mode: 'number' }).notNull(), // per satuan
  satuan: varchar('satuan', { length: 20 }).notNull(),
  isi: numeric('isi', { precision: 14, scale: 4, mode: 'number' }).notNull(),
  waktuKirimHari: integer('waktu_kirim_hari'),
  berlakuSejak: date('berlaku_sejak').notNull(),
  createdBy: varchar('created_by', { length: 50 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const pesananJual = pgTable('pesanan_jual', {
  id: uuid('id').primaryKey().defaultRandom(),
  noPesanan: varchar('no_pesanan', { length: 50 }).notNull().unique(),
  tanggal: timestamp('tanggal').notNull(),
  kontakId: uuid('kontak_id').notNull().references(() => kontak.id),
  pelanggan: varchar('pelanggan', { length: 150 }).notNull(),
  proyekId: uuid('proyek_id').references(() => proyek.id),
  alamat: text('alamat').notNull().default(''),
  salesman: varchar('salesman', { length: 100 }),
  cabang: varchar('cabang', { length: 50 }).notNull().default('Pusat'),
  catatan: text('catatan'),
  batalPada: timestamp('batal_pada'),
  createdBy: varchar('created_by', { length: 50 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const pesananJualBaris = pgTable('pesanan_jual_baris', {
  id: uuid('id').primaryKey().defaultRandom(),
  pesananId: uuid('pesanan_id').notNull().references(() => pesananJual.id, { onDelete: 'cascade' }),
  sku: varchar('sku', { length: 50 }).notNull(),
  namaBarang: varchar('nama_barang', { length: 150 }).notNull(),
  qty: integer('qty').notNull(), // satuan dasar; yang terkirim dihitung dari barang_keluar.pesanan_baris_id
  satuan: varchar('satuan', { length: 20 }).notNull(),
  isi: numeric('isi', { precision: 14, scale: 4, mode: 'number' }).notNull(),
  harga: numeric('harga', { precision: 18, scale: 6, mode: 'number' }).notNull(), // per satuan dasar, terkunci saat dipesan
  tingkat: varchar('tingkat', { length: 50 }).notNull().default(''),
});

export const sertifikatMaterial = pgTable('sertifikat_material', {
  id: uuid('id').primaryKey().defaultRandom(),
  barangMasukId: uuid('barang_masuk_id').notNull().references(() => barangMasuk.id, { onDelete: 'cascade' }),
  nama: varchar('nama', { length: 150 }).notNull(),
  data: text('data').notNull(), // data URL. shortcut: disimpan di DB seperti nota biaya, pindahkan bila sudah ribuan
  oleh: varchar('oleh', { length: 50 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================
// TRANSAKSI SEWA ALAT (migrasi 041)
// ============================================================
const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

export const operatorAlat = pgTable('operator_alat', {
  id: uuid('id').primaryKey().defaultRandom(),
  nama: varchar('nama', { length: 100 }).notNull().unique(),
  telepon: varchar('telepon', { length: 30 }).notNull().default(''),
  lisensi: varchar('lisensi', { length: 100 }).notNull().default(''),
  lisensiSampai: date('lisensi_sampai'),
  aktif: boolean('aktif').notNull().default(true),
});

/** Penawaran dan kontrak adalah satu catatan; nomor kontrak lahir saat disetujui. */
export const kontrakSewa = pgTable('kontrak_sewa', {
  id: uuid('id').primaryKey().defaultRandom(),
  noPenawaran: varchar('no_penawaran', { length: 30 }).notNull().unique(),
  noKontrak: varchar('no_kontrak', { length: 30 }).unique(),
  noTimesheet: varchar('no_timesheet', { length: 30 }).unique(),
  status: varchar('status', { length: 12 }).notNull().default('penawaran'), // penawaran | dipesan | berjalan | selesai | ditolak | batal
  tanggal: timestamp('tanggal').notNull().defaultNow(),
  berlakuSampai: date('berlaku_sampai'),
  kontakId: uuid('kontak_id').notNull().references(() => kontak.id),
  pelanggan: varchar('pelanggan', { length: 150 }).notNull(),
  proyekId: uuid('proyek_id').references(() => proyek.id),
  alamat: text('alamat').notNull().default(''),
  mulai: date('mulai').notNull(),
  selesai: date('selesai').notNull(),
  deposit: rupiahKolom('deposit').notNull().default(0),
  tempoHari: integer('tempo_hari').notNull().default(14),
  bbm: varchar('bbm', { length: 10 }).notNull().default('penyewa'), // penyewa | pemilik
  hujanDitagih: boolean('hujan_ditagih').notNull().default(false),
  hentiTagih: varchar('henti_tagih', { length: 10 }).notNull().default('tiba'), // tiba | lapor
  dendaPerHari: rupiahKolom('denda_per_hari').notNull().default(0),
  laporSelesai: date('lapor_selesai'),
  material: jsonb('material').$type<{ sku: string; namaBarang: string; qty: number; satuan: string; isi: number | null; harga: number | null }[]>().notNull().default([]),
  pesananId: uuid('pesanan_id').references(() => pesananJual.id),
  pasal: text('pasal').notNull().default(''),
  catatan: text('catatan').notNull().default(''),
  alasan: text('alasan'),
  disetujuiPada: timestamp('disetujui_pada'),
  createdBy: varchar('created_by', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const kontrakUnit = pgTable('kontrak_unit', {
  id: uuid('id').primaryKey().defaultRandom(),
  kontrakId: uuid('kontrak_id').notNull().references(() => kontrakSewa.id),
  alatId: uuid('alat_id').notNull().references(() => alat.id),
  tunggal: boolean('tunggal').notNull(), // true: tanggalnya dijaga aturan database kontrak_unit_tidak_ganda
  jumlah: integer('jumlah').notNull(),
  tarif: rupiahKolom('tarif').notNull(),
  satuan: varchar('satuan', { length: 10 }).$type<SatuanTarif>().notNull(),
  minimum: numeric('minimum', { precision: 8, scale: 2, mode: 'number' }).notNull().default(0),
  mobilisasi: rupiahKolom('mobilisasi').notNull().default(0),
  demobilisasi: rupiahKolom('demobilisasi').notNull().default(0),
  denganOperator: boolean('dengan_operator').notNull().default(false),
  operatorId: uuid('operator_id').references(() => operatorAlat.id),
  perlengkapan: jsonb('perlengkapan').$type<Perlengkapan[]>().notNull().default([]),
  mulai: date('mulai').notNull(),
  selesai: date('selesai').notNull(),
  status: varchar('status', { length: 10 }).notNull().default('tawar'), // tawar | dipesan | keluar | kembali | batal
  keluarPada: date('keluar_pada'),
  tagihDari: date('tagih_dari'),
  hentiPada: date('henti_pada'),
  penggantiDari: uuid('pengganti_dari'),
});

export const adendumSewa = pgTable('adendum_sewa', {
  id: uuid('id').primaryKey().defaultRandom(),
  kontrakId: uuid('kontrak_id').notNull().references(() => kontrakSewa.id),
  urut: integer('urut').notNull(),
  jenis: varchar('jenis', { length: 12 }).notNull(), // perpanjang | ganti | pindah | batal
  uraian: text('uraian').notNull(),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  pada: timestamp('pada').notNull().defaultNow(),
}, (t) => [unique().on(t.kontrakId, t.urut)]);

export const serahTerima = pgTable('serah_terima', {
  id: uuid('id').primaryKey().defaultRandom(),
  nomor: varchar('nomor', { length: 30 }).notNull().unique(),
  kontrakId: uuid('kontrak_id').notNull().references(() => kontrakSewa.id),
  arah: varchar('arah', { length: 6 }).$type<'keluar' | 'masuk'>().notNull(),
  tanggal: date('tanggal').notNull(),
  petugas: varchar('petugas', { length: 100 }).notNull(),
  penerima: varchar('penerima', { length: 100 }).notNull(),
  catatan: text('catatan').notNull().default(''),
  pada: timestamp('pada').notNull().defaultNow(),
});

export const serahUnit = pgTable('serah_unit', {
  id: uuid('id').primaryKey().defaultRandom(),
  serahId: uuid('serah_id').notNull().references(() => serahTerima.id),
  kontrakUnitId: uuid('kontrak_unit_id').notNull().references(() => kontrakUnit.id),
  jumlah: integer('jumlah').notNull(),
  hourMeter: numeric('hour_meter', { precision: 10, scale: 1, mode: 'number' }),
  kilometer: integer('kilometer'),
  bbm: integer('bbm'), // persen
  periksa: jsonb('periksa').$type<{ nama: string; baik: boolean }[]>().notNull().default([]),
  perlengkapan: jsonb('perlengkapan').$type<{ nama: string; jumlah: number; ada: number }[]>().notNull().default([]),
  catatan: text('catatan').notNull().default(''),
  inspeksiPada: timestamp('inspeksi_pada'),
  inspeksiOleh: varchar('inspeksi_oleh', { length: 100 }),
  jumlahHilang: integer('jumlah_hilang').notNull().default(0),
  noBar: varchar('no_bar', { length: 30 }).unique(),
});

export const temuanSewa = pgTable('temuan_sewa', {
  id: uuid('id').primaryKey().defaultRandom(),
  serahUnitId: uuid('serah_unit_id').notNull().references(() => serahUnit.id),
  uraian: varchar('uraian', { length: 250 }).notNull(),
  golongan: varchar('golongan', { length: 8 }).$type<Golongan>().notNull(),
  biaya: rupiahKolom('biaya').notNull().default(0),
});

/** shortcut: foto disimpan di database (WebP kecil); pindah ke penyimpanan berkas bila tabel ini melewati sekitar 300 MB. */
export const fotoSewa = pgTable('foto_sewa', {
  id: uuid('id').primaryKey().defaultRandom(),
  refId: uuid('ref_id').notNull(), // serah_terima, serah_unit, temuan_sewa, jadwal_kirim, perintah_kerja, atau klaim_alat
  jenis: varchar('jenis', { length: 12 }).$type<'foto' | 'ttd_petugas' | 'ttd_penyewa'>().notNull(),
  data: bytea('data').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const timesheetSewa = pgTable('timesheet_sewa', {
  id: uuid('id').primaryKey().defaultRandom(),
  kontrakUnitId: uuid('kontrak_unit_id').notNull().references(() => kontrakUnit.id),
  tanggal: date('tanggal').notNull(),
  hmAwal: numeric('hm_awal', { precision: 10, scale: 1, mode: 'number' }),
  hmAkhir: numeric('hm_akhir', { precision: 10, scale: 1, mode: 'number' }),
  jamKerja: numeric('jam_kerja', { precision: 5, scale: 2, mode: 'number' }).notNull().default(0),
  jamHenti: numeric('jam_henti', { precision: 5, scale: 2, mode: 'number' }).notNull().default(0),
  sebab: varchar('sebab', { length: 10 }).$type<SebabHenti>(),
  operator: varchar('operator', { length: 100 }).notNull().default(''),
  paraf: varchar('paraf', { length: 100 }).notNull().default(''),
  catatan: varchar('catatan', { length: 250 }).notNull().default(''),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  pada: timestamp('pada').notNull().defaultNow(),
}, (t) => [unique().on(t.kontrakUnitId, t.tanggal)]);

/** Rancangan hanya menyimpan batas tanggal dan baris tambahan; baris otomatis dibekukan saat terbit menjadi faktur. */
export const tagihanSewa = pgTable('tagihan_sewa', {
  id: uuid('id').primaryKey().defaultRandom(),
  kontrakId: uuid('kontrak_id').notNull().references(() => kontrakSewa.id),
  sampai: date('sampai').notNull(),
  akhir: boolean('akhir').notNull().default(false),
  status: varchar('status', { length: 10 }).notNull().default('rancangan'), // rancangan | terbit
  noFaktur: varchar('no_faktur', { length: 100 }).unique(),
  terbitPada: timestamp('terbit_pada'),
  createdBy: varchar('created_by', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const tagihanSewaBaris = pgTable('tagihan_sewa_baris', {
  id: uuid('id').primaryKey().defaultRandom(),
  tagihanId: uuid('tagihan_id').notNull().references(() => tagihanSewa.id, { onDelete: 'cascade' }),
  urut: integer('urut').notNull().default(0),
  kontrakUnitId: uuid('kontrak_unit_id').references(() => kontrakUnit.id),
  jenis: varchar('jenis', { length: 12 }).notNull(), // sewa | minimum | mobilisasi | demobilisasi | denda | ganti | hilang | lain
  uraian: varchar('uraian', { length: 250 }).notNull(),
  qty: numeric('qty', { precision: 12, scale: 2, mode: 'number' }).notNull(),
  satuan: varchar('satuan', { length: 20 }).notNull().default(''),
  harga: rupiahKolom('harga').notNull(),
  total: rupiahKolom('total').notNull(),
  manual: boolean('manual').notNull().default(false),
});

/** Uang titipan (deposit) dan sewa dibayar di muka. Saldo = masuk - pakai - kembali yang tidak dibatalkan. */
export const titipanSewa = pgTable('titipan_sewa', {
  id: uuid('id').primaryKey().defaultRandom(),
  nomor: varchar('nomor', { length: 30 }).notNull().unique(),
  kontrakId: uuid('kontrak_id').notNull().references(() => kontrakSewa.id),
  jenis: varchar('jenis', { length: 8 }).$type<'deposit' | 'dimuka'>().notNull(),
  arah: varchar('arah', { length: 8 }).$type<'masuk' | 'pakai' | 'kembali'>().notNull(),
  jumlah: rupiahKolom('jumlah').notNull(),
  metode: varchar('metode', { length: 10 }),
  tanggal: timestamp('tanggal').notNull(),
  noFaktur: varchar('no_faktur', { length: 100 }),
  mutasiId: uuid('mutasi_id').unique(),
  jurnalId: uuid('jurnal_id'),
  batalPada: timestamp('batal_pada'),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const jadwalKirim = pgTable('jadwal_kirim', {
  id: uuid('id').primaryKey().defaultRandom(),
  noSj: varchar('no_sj', { length: 30 }).notNull().unique(),
  jenis: varchar('jenis', { length: 8 }).$type<'kirim' | 'jemput'>().notNull(),
  mulai: timestamp('mulai').notNull(),
  selesai: timestamp('selesai').notNull(),
  kontrakId: uuid('kontrak_id').references(() => kontrakSewa.id),
  tujuan: varchar('tujuan', { length: 250 }).notNull(),
  muatan: varchar('muatan', { length: 500 }).notNull(),
  truk: varchar('truk', { length: 30 }).notNull(),
  sopir: varchar('sopir', { length: 100 }).notNull(),
  status: varchar('status', { length: 10 }).notNull().default('terjadwal'), // terjadwal | selesai | batal
  penerima: varchar('penerima', { length: 100 }),
  selesaiPada: timestamp('selesai_pada'),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================
// SERVIS ALAT (Mode Persewaan, migrasi 042)
// Jam dan km "total" = meter + tambahan dari meter yang sudah diganti.
// ============================================================
const jamKolom = (nama: string) => numeric(nama, { precision: 10, scale: 1, mode: 'number' });

export const jadwalServis = pgTable('jadwal_servis', {
  id: uuid('id').primaryKey().defaultRandom(),
  jenisId: integer('jenis_id').notNull().references(() => jenisAlat.id, { onDelete: 'cascade' }),
  nama: varchar('nama', { length: 100 }).notNull(),
  tiapJam: integer('tiap_jam'),
  tiapKm: integer('tiap_km'),
  tiapHari: integer('tiap_hari'),
}, (t) => [unique().on(t.jenisId, t.nama)]);

/** Satu-satunya sumber status Servis. Database menjaga satu perintah kerja terbuka per alat. */
export const perintahKerja = pgTable('perintah_kerja', {
  id: uuid('id').primaryKey().defaultRandom(),
  nomor: varchar('nomor', { length: 30 }).notNull().unique(),
  alatId: uuid('alat_id').notNull().references(() => alat.id),
  jenis: varchar('jenis', { length: 12 }).$type<JenisWo>().notNull(),
  status: varchar('status', { length: 8 }).$type<StatusWo>().notNull().default('buka'),
  keluhan: varchar('keluhan', { length: 500 }).notNull().default(''),
  tindakan: varchar('tindakan', { length: 1000 }).notNull().default(''),
  mekanik: varchar('mekanik', { length: 100 }).notNull().default(''),
  mulai: date('mulai').notNull(),
  selesai: date('selesai'),
  hourMeter: jamKolom('hour_meter'),
  kilometer: integer('kilometer'),
  jamTotal: jamKolom('jam_total'),
  kmTotal: integer('km_total'),
  penanggung: varchar('penanggung', { length: 8 }).$type<'pemilik' | 'penyewa'>().notNull().default('pemilik'),
  kontrakUnitId: uuid('kontrak_unit_id').references(() => kontrakUnit.id),
  dariInspeksi: boolean('dari_inspeksi').notNull().default(false),
  ditagih: rupiahKolom('ditagih').notNull().default(0), // ikut tagihan kontrak sebagai ganti rugi
  oleh: varchar('oleh', { length: 100 }).notNull(),
  ditutupOleh: varchar('ditutup_oleh', { length: 100 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const woJadwal = pgTable('wo_jadwal', {
  woId: uuid('wo_id').notNull().references(() => perintahKerja.id, { onDelete: 'cascade' }),
  jadwalId: uuid('jadwal_id').notNull().references(() => jadwalServis.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.woId, t.jadwalId] })]);

export const woSuku = pgTable('wo_suku', {
  id: uuid('id').primaryKey().defaultRandom(),
  woId: uuid('wo_id').notNull().references(() => perintahKerja.id),
  sku: varchar('sku', { length: 50 }).notNull(),
  nama: varchar('nama', { length: 200 }).notNull(),
  qty: numeric('qty', { precision: 14, scale: 4, mode: 'number' }).notNull(),
  satuan: varchar('satuan', { length: 20 }).notNull(),
  qtyDasar: integer('qty_dasar').notNull(),
  nilai: rupiahKolom('nilai').notNull(),
  cabang: varchar('cabang', { length: 50 }).notNull(),
  jurnalId: uuid('jurnal_id'),
  batalPada: timestamp('batal_pada'),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const woJasa = pgTable('wo_jasa', {
  id: uuid('id').primaryKey().defaultRandom(),
  woId: uuid('wo_id').notNull().references(() => perintahKerja.id),
  bengkel: varchar('bengkel', { length: 150 }).notNull(),
  uraian: varchar('uraian', { length: 250 }).notNull().default(''),
  jumlah: rupiahKolom('jumlah').notNull(),
  tanggal: timestamp('tanggal').notNull(),
  metode: varchar('metode', { length: 10 }).$type<'tunai' | 'transfer' | 'hutang'>().notNull(),
  hutangId: uuid('hutang_id'),
  jurnalId: uuid('jurnal_id'),
  batalPada: timestamp('batal_pada'),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const gantiMeter = pgTable('ganti_meter', {
  id: uuid('id').primaryKey().defaultRandom(),
  alatId: uuid('alat_id').notNull().references(() => alat.id),
  jenis: varchar('jenis', { length: 3 }).$type<'jam' | 'km'>().notNull(),
  lama: jamKolom('lama').notNull(),
  baru: jamKolom('baru').notNull(),
  alasan: varchar('alasan', { length: 250 }).notNull(),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  pada: timestamp('pada').notNull().defaultNow(),
});

export const bbmAlat = pgTable('bbm_alat', {
  id: uuid('id').primaryKey().defaultRandom(),
  alatId: uuid('alat_id').notNull().references(() => alat.id),
  tanggal: date('tanggal').notNull(),
  liter: numeric('liter', { precision: 8, scale: 2, mode: 'number' }).notNull(),
  jamTotal: jamKolom('jam_total'),
  asal: varchar('asal', { length: 8 }).$type<AsalBbm>().notNull(),
  sku: varchar('sku', { length: 50 }),
  qtyDasar: integer('qty_dasar'),
  cabang: varchar('cabang', { length: 50 }),
  nilai: rupiahKolom('nilai').notNull().default(0),
  metode: varchar('metode', { length: 10 }),
  jurnalId: uuid('jurnal_id'),
  batalPada: timestamp('batal_pada'),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const klaimAlat = pgTable('klaim_alat', {
  id: uuid('id').primaryKey().defaultRandom(),
  nomor: varchar('nomor', { length: 30 }).notNull().unique(),
  alatId: uuid('alat_id').notNull().references(() => alat.id),
  dokumenId: uuid('dokumen_id').notNull().references(() => dokumenAlat.id),
  tanggal: date('tanggal').notNull(),
  kronologi: varchar('kronologi', { length: 1000 }).notNull(),
  status: varchar('status', { length: 10 }).$type<StatusKlaim>().notNull().default('diajukan'),
  jumlah: rupiahKolom('jumlah').notNull().default(0),
  catatan: varchar('catatan', { length: 250 }).notNull().default(''),
  jurnalId: uuid('jurnal_id'),
  oleh: varchar('oleh', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// Kunci bulan per Mode (migrasi 043): jurnal bertanggal sampai bulan ini ditolak
export const kunciBuku = pgTable('kunci_buku', {
  entitas: varchar('entitas', { length: 12 }).primaryKey(),
  sampai: char('sampai', { length: 7 }), // 'YYYY-MM' WIB
  diubahOleh: varchar('diubah_oleh', { length: 100 }),
  diubahPada: timestamp('diubah_pada'),
});

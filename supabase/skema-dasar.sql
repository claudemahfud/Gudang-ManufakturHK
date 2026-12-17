-- Skema dasar aplikasi (dibuat otomatis oleh scripts/skema-dasar.mjs; jangan diubah tangan).
-- BASELINE-SAMPAI: 043

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";
CREATE SEQUENCE IF NOT EXISTS "bangunan_id_seq" AS integer INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS "jenis_alat_id_seq" AS integer INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS "master_cabang_id_seq" AS integer INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS "membership_id_seq" AS integer INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1;

CREATE TABLE IF NOT EXISTS "adendum_sewa" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "kontrak_id" uuid NOT NULL,
  "urut" integer NOT NULL,
  "jenis" character varying(12) NOT NULL,
  "uraian" text NOT NULL,
  "oleh" character varying(100) NOT NULL,
  "pada" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "akun" (
  "kode" character varying(10) NOT NULL,
  "nama" character varying(120) NOT NULL,
  "tipe" character varying(12) NOT NULL,
  "saldo_normal" character(1) NOT NULL,
  "induk" character varying(10),
  "kelompok" character varying(40) NOT NULL,
  "arus_kas" character varying(10),
  "posting" boolean DEFAULT true NOT NULL,
  "urutan" integer DEFAULT 0 NOT NULL,
  "aktif" boolean DEFAULT true NOT NULL
);

CREATE TABLE IF NOT EXISTS "alat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "kode" character varying(20) NOT NULL,
  "baris_id" uuid NOT NULL,
  "urutan" integer NOT NULL,
  "jenis_id" integer NOT NULL,
  "merek" character varying(100) DEFAULT ''::character varying NOT NULL,
  "tipe" character varying(100) DEFAULT ''::character varying NOT NULL,
  "no_seri" character varying(100),
  "no_mesin" character varying(100),
  "tahun" integer,
  "kondisi" character varying(10) DEFAULT 'bekas'::character varying NOT NULL,
  "jumlah" integer NOT NULL,
  "perolehan" numeric(15,2) NOT NULL,
  "nilai_sisa" numeric(15,2) DEFAULT 0 NOT NULL,
  "akumulasi" numeric(15,2) DEFAULT 0 NOT NULL,
  "umur_bulan" integer NOT NULL,
  "sisa_bulan" integer NOT NULL,
  "siap_pakai_pada" timestamp without time zone,
  "hour_meter" numeric(10,1),
  "kilometer" integer,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "lokasi_kode" character varying(30),
  "status" character varying(15) DEFAULT 'disiapkan'::character varying NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "hm_awal" numeric(10,1),
  "km_awal" integer,
  "hm_tambah" numeric(10,1) DEFAULT 0 NOT NULL,
  "km_tambah" integer DEFAULT 0 NOT NULL,
  "meter_pada" date
);

CREATE TABLE IF NOT EXISTS "angsuran_alat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "pinjaman_id" uuid NOT NULL,
  "ke" integer NOT NULL,
  "jatuh_tempo" date NOT NULL,
  "pokok" numeric(15,2) NOT NULL,
  "bunga" numeric(15,2) DEFAULT 0 NOT NULL,
  "denda" numeric(15,2) DEFAULT 0 NOT NULL,
  "dibayar_pada" timestamp without time zone,
  "jurnal_id" uuid
);

CREATE TABLE IF NOT EXISTS "armada" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "nopol" character varying(20) NOT NULL,
  "jenis" character varying(50),
  "kapasitas" character varying(50),
  "status" character varying(20) DEFAULT 'aktif'::character varying NOT NULL,
  "keterangan" text,
  "created_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "bangunan" (
  "id" integer DEFAULT nextval('bangunan_id_seq'::regclass) NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "kode" character varying(10) NOT NULL,
  "nama" character varying(100) NOT NULL,
  "aktif" boolean DEFAULT true NOT NULL
);

CREATE TABLE IF NOT EXISTS "barang_keluar" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "trx_id" character varying(100) NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "qty" integer NOT NULL,
  "satuan" character varying(20) DEFAULT 'pcs'::character varying NOT NULL,
  "harga_jual" numeric(15,2) DEFAULT 0,
  "total" numeric(15,2) DEFAULT 0,
  "pelanggan" character varying(150),
  "salesman" character varying(100),
  "diskon" numeric(5,2) DEFAULT 0,
  "keterangan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "channel" character varying(30) DEFAULT 'GROSIR'::character varying NOT NULL,
  "hpp" numeric(15,2) DEFAULT 0 NOT NULL,
  "pakai_bahan" jsonb,
  "tipe_pesanan" character varying(20),
  "meja" character varying(30),
  "biaya_kasir" jsonb,
  "metode_bayar" character varying(15),
  "shift_id" uuid,
  "promo_kasir" jsonb,
  "satuan_input" character varying(20),
  "qty_input" numeric(14,4),
  "tingkat_harga" character varying(50),
  "langsung" boolean DEFAULT false NOT NULL,
  "pesanan_baris_id" uuid
);

CREATE TABLE IF NOT EXISTS "barang_masuk" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "qty" integer NOT NULL,
  "satuan" character varying(20) DEFAULT 'pcs'::character varying NOT NULL,
  "harga_beli" numeric(15,2) DEFAULT 0,
  "supplier" character varying(150),
  "no_faktur" character varying(100),
  "keterangan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "skema_bayar" character varying(30) DEFAULT 'lunas'::character varying,
  "jatuh_tempo" timestamp without time zone,
  "total_beli" numeric(15,2) DEFAULT 0,
  "jenis" character varying(30) DEFAULT 'PEMBELIAN'::character varying NOT NULL,
  "diterima_oleh" character varying(100),
  "foto_penerimaan" text,
  "nama_pasar" character varying(150),
  "sumber_beli" character varying(10) DEFAULT 'suplier'::character varying NOT NULL,
  "metode_bayar" character varying(10) DEFAULT 'tunai'::character varying NOT NULL,
  "satuan_input" character varying(20),
  "qty_input" numeric(14,4),
  "ppn" numeric(15,2) DEFAULT 0 NOT NULL,
  "langsung" boolean DEFAULT false NOT NULL,
  "faktur_jual" character varying(100),
  "po_item_id" uuid
);

CREATE TABLE IF NOT EXISTS "barang_rusak" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "qty" integer NOT NULL,
  "keterangan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "diterima_oleh" character varying(100),
  "foto_penerimaan" text
);

CREATE TABLE IF NOT EXISTS "bbm_alat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "alat_id" uuid NOT NULL,
  "tanggal" date NOT NULL,
  "liter" numeric(8,2) NOT NULL,
  "jam_total" numeric(10,1),
  "asal" character varying(8) NOT NULL,
  "sku" character varying(50),
  "qty_dasar" integer,
  "cabang" character varying(50),
  "nilai" numeric(15,2) DEFAULT 0 NOT NULL,
  "metode" character varying(10),
  "jurnal_id" uuid,
  "batal_pada" timestamp without time zone,
  "oleh" character varying(100) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "biaya_lampiran" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "biaya_id" uuid NOT NULL,
  "jenis" character varying(10) DEFAULT 'nota'::character varying NOT NULL,
  "data" text NOT NULL,
  "oleh" character varying(50) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "biaya_operasional" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "kategori" character varying(100) NOT NULL,
  "jumlah" numeric(15,2) NOT NULL,
  "keterangan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "akun_kode" character varying(10),
  "metode" character varying(20) DEFAULT 'tunai'::character varying NOT NULL,
  "keuangan_id" uuid,
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "setoran_id" uuid,
  "no_biaya" character varying(30),
  "username" character varying(50),
  "sumber" character varying(20) DEFAULT 'kantor'::character varying NOT NULL,
  "status" character varying(20) DEFAULT 'disetujui'::character varying NOT NULL,
  "nota_fisik" boolean DEFAULT false NOT NULL,
  "diproses_oleh" character varying(50),
  "diproses_at" timestamp without time zone,
  "alasan_tolak" text,
  "reimburse_oleh" character varying(50),
  "reimburse_at" timestamp without time zone,
  "reimburse_metode" character varying(20)
);

CREATE TABLE IF NOT EXISTS "cash_opname" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "shift" character varying(50) DEFAULT 'Shift 1'::character varying NOT NULL,
  "kasir" character varying(100) NOT NULL,
  "kas_awal" numeric(15,2) DEFAULT 0 NOT NULL,
  "omset_tunai" numeric(15,2) DEFAULT 0 NOT NULL,
  "kas_keluar" numeric(15,2) DEFAULT 0 NOT NULL,
  "kas_seharusnya" numeric(15,2) DEFAULT 0 NOT NULL,
  "kas_fisik" numeric(15,2) DEFAULT 0 NOT NULL,
  "selisih" numeric(15,2) DEFAULT 0 NOT NULL,
  "status" character varying(30) DEFAULT 'pas'::character varying NOT NULL,
  "catatan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "ditutup_pada" timestamp without time zone
);

CREATE TABLE IF NOT EXISTS "dimuka_alat" (
  "dokumen_id" uuid NOT NULL,
  "bulan" character varying(7) NOT NULL,
  "nilai" numeric(15,0) NOT NULL,
  "jurnal_id" uuid
);

CREATE TABLE IF NOT EXISTS "diskon_request" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "salesman" character varying(100) NOT NULL,
  "pelanggan" character varying(150) NOT NULL,
  "sku" character varying(50),
  "nama_barang" character varying(150),
  "qty" integer,
  "diskon_pct" numeric(5,2),
  "alasan" text,
  "status" character varying(20) DEFAULT 'pending'::character varying NOT NULL,
  "approved_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now(),
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "kontak_id" uuid,
  "harga" numeric(18,6),
  "dipakai" character varying(100)
);

CREATE TABLE IF NOT EXISTS "dokumen_alat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "alat_id" uuid NOT NULL,
  "jenis" character varying(50) NOT NULL,
  "nomor" character varying(100) DEFAULT ''::character varying NOT NULL,
  "berlaku_sampai" date,
  "penerbit" character varying(150) DEFAULT ''::character varying NOT NULL,
  "cakupan" character varying(500) DEFAULT ''::character varying NOT NULL,
  "mulai" date,
  "biaya" numeric(15,0) DEFAULT 0 NOT NULL,
  "bulan" integer DEFAULT 0 NOT NULL,
  "dibayar_pada" timestamp without time zone,
  "jurnal_id" uuid
);

CREATE TABLE IF NOT EXISTS "faktur_penjualan" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_faktur" character varying(100) NOT NULL,
  "tanggal" timestamp without time zone NOT NULL,
  "jatuh_tempo" timestamp without time zone,
  "pelanggan" character varying(150) NOT NULL,
  "pelanggan_id" uuid,
  "telepon" character varying(30),
  "alamat" text,
  "salesman" character varying(100),
  "subtotal" numeric(15,2) DEFAULT 0 NOT NULL,
  "diskon_faktur" numeric(15,2) DEFAULT 0 NOT NULL,
  "ppn_persen" numeric(5,2) DEFAULT 0 NOT NULL,
  "ppn" numeric(15,2) DEFAULT 0 NOT NULL,
  "ongkir" numeric(15,2) DEFAULT 0 NOT NULL,
  "grand_total" numeric(15,2) DEFAULT 0 NOT NULL,
  "metode_bayar" character varying(20) DEFAULT 'tunai'::character varying NOT NULL,
  "dibayar" numeric(15,2) DEFAULT 0 NOT NULL,
  "sisa_piutang" numeric(15,2) DEFAULT 0 NOT NULL,
  "status" character varying(20) DEFAULT 'lunas'::character varying NOT NULL,
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "catatan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "pesanan_id" uuid,
  "proyek_id" uuid,
  "no_sj" character varying(50),
  "pph23" numeric(15,2) DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS "foto_sewa" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "ref_id" uuid NOT NULL,
  "jenis" character varying(12) NOT NULL,
  "data" bytea NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "ganti_meter" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "alat_id" uuid NOT NULL,
  "jenis" character varying(3) NOT NULL,
  "lama" numeric(10,1) NOT NULL,
  "baru" numeric(10,1) NOT NULL,
  "alasan" character varying(250) NOT NULL,
  "oleh" character varying(100) NOT NULL,
  "pada" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "harga_khusus" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "kontak_id" uuid NOT NULL,
  "proyek_id" uuid,
  "harga" numeric(15,2) NOT NULL,
  "mulai" date NOT NULL,
  "sampai" date,
  "created_by" character varying(50) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "harga_pabrik" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "supplier" character varying(150) NOT NULL,
  "harga" numeric(15,2) NOT NULL,
  "satuan" character varying(20) NOT NULL,
  "isi" numeric(14,4) NOT NULL,
  "waktu_kirim_hari" integer,
  "berlaku_sejak" date NOT NULL,
  "created_by" character varying(50) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "harga_tingkat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama" character varying(30) NOT NULL,
  "min_qty" integer NOT NULL,
  "harga" numeric(15,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS "hutang_bayar" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "hutang_id" uuid NOT NULL,
  "tanggal" timestamp without time zone NOT NULL,
  "jumlah" numeric(15,2) NOT NULL,
  "metode" character varying(20) DEFAULT 'tunai'::character varying NOT NULL,
  "catatan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "jurnal_id" uuid,
  "dibatalkan_pada" timestamp without time zone,
  "dibatalkan_oleh" character varying(50)
);

CREATE TABLE IF NOT EXISTS "hutang_supplier" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "supplier" character varying(150) NOT NULL,
  "no_faktur" character varying(100),
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "jatuh_tempo" timestamp without time zone,
  "total_hutang" numeric(15,2) DEFAULT 0 NOT NULL,
  "sisa_hutang" numeric(15,2) DEFAULT 0 NOT NULL,
  "status" character varying(30) DEFAULT 'belum_lunas'::character varying NOT NULL,
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "catatan" text,
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "identitas_perusahaan" (
  "divisi" character varying(30) NOT NULL,
  "nama_perusahaan" character varying(150) NOT NULL,
  "badan_hukum" character varying(200) NOT NULL,
  "tagline" character varying(250) NOT NULL,
  "alamat" text NOT NULL,
  "telepon" character varying(60) NOT NULL,
  "email" character varying(120) NOT NULL,
  "website" character varying(120) NOT NULL,
  "nib" character varying(60) NOT NULL,
  "npwp" character varying(60) NOT NULL,
  "izin_kemenkumham" character varying(100) NOT NULL,
  "logo" text,
  "updated_by" character varying(50),
  "updated_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "inventory" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "brand" character varying(100),
  "gramasi" character varying(50),
  "varian" character varying(100),
  "stok" integer DEFAULT 0 NOT NULL,
  "harga_beli" numeric(15,2) DEFAULT 0,
  "harga_jual" numeric(15,2) DEFAULT 0,
  "setting_pcs" integer DEFAULT 1 NOT NULL,
  "pakai_karton" boolean DEFAULT true NOT NULL,
  "stok_minimum" integer DEFAULT 10,
  "keterangan" text,
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now(),
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "tipe_item" character varying(30) DEFAULT 'barang_jadi'::character varying NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "supplier" character varying(150),
  "harga_franchise" numeric(15,2) DEFAULT 0 NOT NULL,
  "harga_beli_karton" numeric(15,2) DEFAULT 0 NOT NULL,
  "kategori" character varying(50),
  "grup_menu" character varying(100),
  "metode_stok" character varying(15) DEFAULT 'stok_jadi'::character varying NOT NULL,
  "tambahan" boolean DEFAULT false NOT NULL,
  "tampil_kasir" boolean,
  "foto_versi" integer DEFAULT 0 NOT NULL,
  "berat_gram" integer,
  "satuan_dasar" character varying(20),
  "satuan_utama" character varying(20),
  "umur_maks_hari" integer,
  "tumpukan_maks" integer,
  "wajib_sertifikat" boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS "jadwal_kirim" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_sj" character varying(30) NOT NULL,
  "jenis" character varying(8) NOT NULL,
  "mulai" timestamp without time zone NOT NULL,
  "selesai" timestamp without time zone NOT NULL,
  "kontrak_id" uuid,
  "tujuan" character varying(250) NOT NULL,
  "muatan" character varying(500) NOT NULL,
  "truk" character varying(30) NOT NULL,
  "sopir" character varying(100) NOT NULL,
  "status" character varying(10) DEFAULT 'terjadwal'::character varying NOT NULL,
  "penerima" character varying(100),
  "selesai_pada" timestamp without time zone,
  "oleh" character varying(100) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "jadwal_servis" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "jenis_id" integer NOT NULL,
  "nama" character varying(100) NOT NULL,
  "tiap_jam" integer,
  "tiap_km" integer,
  "tiap_hari" integer
);

CREATE TABLE IF NOT EXISTS "jenis_alat" (
  "id" integer DEFAULT nextval('jenis_alat_id_seq'::regclass) NOT NULL,
  "nama" character varying(100) NOT NULL,
  "awalan" character varying(5) NOT NULL,
  "pola" character varying(10) DEFAULT 'unit'::character varying NOT NULL,
  "wajib_k3" boolean DEFAULT false NOT NULL,
  "wajib_lisensi" boolean DEFAULT false NOT NULL,
  "umur_bulan" integer,
  "tarif" numeric(15,2),
  "tarif_satuan" character varying(10) DEFAULT 'hari'::character varying NOT NULL,
  "min_pakai" numeric(8,2) DEFAULT 0 NOT NULL,
  "dengan_operator" boolean DEFAULT false NOT NULL,
  "periksa" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "perlengkapan" jsonb DEFAULT '[]'::jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS "jurnal" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_jurnal" character varying(30) NOT NULL,
  "tanggal" timestamp without time zone NOT NULL,
  "entitas" character varying(20) NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "sumber" character varying(30) NOT NULL,
  "referensi" character varying(100),
  "keterangan" text NOT NULL,
  "pembalik_dari" uuid,
  "dibuat_oleh" character varying(100),
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "jurnal_baris" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "jurnal_id" uuid NOT NULL,
  "akun_kode" character varying(10) NOT NULL,
  "debit" numeric(15,2) DEFAULT 0 NOT NULL,
  "kredit" numeric(15,2) DEFAULT 0 NOT NULL,
  "keterangan" text,
  "sales" character varying(50)
);

CREATE TABLE IF NOT EXISTS "keuangan" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "jenis" character varying(20) NOT NULL,
  "kategori" character varying(100) NOT NULL,
  "jumlah" numeric(15,2) NOT NULL,
  "keterangan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "referensi" character varying(100),
  "akun_kode" character varying(10)
);

CREATE TABLE IF NOT EXISTS "klaim_alat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "nomor" character varying(30) NOT NULL,
  "alat_id" uuid NOT NULL,
  "dokumen_id" uuid NOT NULL,
  "tanggal" date NOT NULL,
  "kronologi" character varying(1000) NOT NULL,
  "status" character varying(10) DEFAULT 'diajukan'::character varying NOT NULL,
  "jumlah" numeric(15,0) DEFAULT 0 NOT NULL,
  "catatan" character varying(250) DEFAULT ''::character varying NOT NULL,
  "jurnal_id" uuid,
  "oleh" character varying(100) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "kontak" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "nama" character varying(150) NOT NULL,
  "tipe" character varying(20) DEFAULT 'pelanggan'::character varying NOT NULL,
  "telepon" character varying(30),
  "alamat" text,
  "email" character varying(100),
  "keterangan" text,
  "aktif" boolean DEFAULT true NOT NULL,
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now(),
  "divisi" character varying(30) DEFAULT 'SEMUA'::character varying NOT NULL,
  "batas_piutang" numeric(15,2),
  "status_kredit" character varying(10) DEFAULT 'normal'::character varying NOT NULL,
  "catatan_kredit" text,
  "bebas_pph23" boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS "kontrak_sewa" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_penawaran" character varying(30) NOT NULL,
  "no_kontrak" character varying(30),
  "no_timesheet" character varying(30),
  "status" character varying(12) DEFAULT 'penawaran'::character varying NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "berlaku_sampai" date,
  "kontak_id" uuid NOT NULL,
  "pelanggan" character varying(150) NOT NULL,
  "proyek_id" uuid,
  "alamat" text DEFAULT ''::text NOT NULL,
  "mulai" date NOT NULL,
  "selesai" date NOT NULL,
  "deposit" numeric(15,2) DEFAULT 0 NOT NULL,
  "tempo_hari" integer DEFAULT 14 NOT NULL,
  "bbm" character varying(10) DEFAULT 'penyewa'::character varying NOT NULL,
  "hujan_ditagih" boolean DEFAULT false NOT NULL,
  "henti_tagih" character varying(10) DEFAULT 'tiba'::character varying NOT NULL,
  "denda_per_hari" numeric(15,2) DEFAULT 0 NOT NULL,
  "lapor_selesai" date,
  "material" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "pesanan_id" uuid,
  "pasal" text DEFAULT ''::text NOT NULL,
  "catatan" text DEFAULT ''::text NOT NULL,
  "alasan" text,
  "disetujui_pada" timestamp without time zone,
  "created_by" character varying(100) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "kontrak_unit" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "kontrak_id" uuid NOT NULL,
  "alat_id" uuid NOT NULL,
  "tunggal" boolean NOT NULL,
  "jumlah" integer NOT NULL,
  "tarif" numeric(15,2) NOT NULL,
  "satuan" character varying(10) NOT NULL,
  "minimum" numeric(8,2) DEFAULT 0 NOT NULL,
  "mobilisasi" numeric(15,2) DEFAULT 0 NOT NULL,
  "demobilisasi" numeric(15,2) DEFAULT 0 NOT NULL,
  "dengan_operator" boolean DEFAULT false NOT NULL,
  "operator_id" uuid,
  "perlengkapan" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "mulai" date NOT NULL,
  "selesai" date NOT NULL,
  "status" character varying(10) DEFAULT 'tawar'::character varying NOT NULL,
  "keluar_pada" date,
  "tagih_dari" date,
  "henti_pada" date,
  "pengganti_dari" uuid
);

CREATE TABLE IF NOT EXISTS "kunci_buku" (
  "entitas" character varying(12) NOT NULL,
  "sampai" character(7),
  "diubah_oleh" character varying(100),
  "diubah_pada" timestamp without time zone
);

CREATE TABLE IF NOT EXISTS "langganan" (
  "id" integer DEFAULT 1 NOT NULL,
  "batas_akun" integer,
  "kunci" text[] DEFAULT '{}'::text[] NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "paket" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "aktif" jsonb DEFAULT '{}'::jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS "logs" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now(),
  "user" character varying(50),
  "aksi" character varying(100) NOT NULL,
  "detail" text,
  "created_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "lokasi_rak" (
  "kode" character varying(30) NOT NULL,
  "bangunan_id" integer NOT NULL,
  "lorong" character varying(5) NOT NULL,
  "rak" character varying(3) NOT NULL,
  "tingkat" integer DEFAULT 0 NOT NULL,
  "posisi" character varying(3) DEFAULT ''::character varying NOT NULL,
  "beban_maks_kg" integer,
  "terakhir_opname" timestamp without time zone
);

CREATE TABLE IF NOT EXISTS "master_cabang" (
  "id" integer DEFAULT nextval('master_cabang_id_seq'::regclass) NOT NULL,
  "kode_cabang" character varying(20) NOT NULL,
  "nama_cabang" character varying(100) NOT NULL,
  "divisi" character varying(30) DEFAULT 'ALL'::character varying NOT NULL,
  "alamat" text,
  "telepon" character varying(50),
  "is_pusat" boolean DEFAULT false NOT NULL,
  "status" character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  "tipe" character varying(20) DEFAULT 'CABANG'::character varying NOT NULL
);

CREATE TABLE IF NOT EXISTS "menu_foto" (
  "sku" character varying(50) NOT NULL,
  "foto" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "mutasi_barang" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "qty" integer NOT NULL,
  "dari" character varying(100) NOT NULL,
  "ke" character varying(100) NOT NULL,
  "keterangan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "no_mutasi" character varying(30),
  "diterima_oleh" character varying(100),
  "foto_penerimaan" text
);

CREATE TABLE IF NOT EXISTS "nomor_urut" (
  "prefix" character varying(10) NOT NULL,
  "tanggal" date NOT NULL,
  "terakhir" integer DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS "notif_sistem" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "judul" character varying(200) NOT NULL,
  "pesan" text NOT NULL,
  "tipe" character varying(30) DEFAULT 'info'::character varying NOT NULL,
  "is_read" boolean DEFAULT false NOT NULL,
  "user_id" uuid,
  "created_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "operator_alat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "nama" character varying(100) NOT NULL,
  "telepon" character varying(30) DEFAULT ''::character varying NOT NULL,
  "lisensi" character varying(100) DEFAULT ''::character varying NOT NULL,
  "lisensi_sampai" date,
  "aktif" boolean DEFAULT true NOT NULL
);

CREATE TABLE IF NOT EXISTS "order_franchise" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_order" character varying(100) NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "franchise" character varying(50) NOT NULL,
  "status" character varying(20) DEFAULT 'diajukan'::character varying NOT NULL,
  "total" numeric(15,2) DEFAULT 0 NOT NULL,
  "no_faktur" character varying(100),
  "catatan" text,
  "alasan" text,
  "created_by" character varying(50),
  "dikirim_by" character varying(50),
  "dikirim_at" timestamp without time zone,
  "diterima_by" character varying(50),
  "diterima_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "order_franchise_items" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "order_id" uuid NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "qty" integer NOT NULL,
  "harga" numeric(15,2) DEFAULT 0 NOT NULL,
  "subtotal" numeric(15,2) DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS "otp_codes" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "email" character varying(100) NOT NULL,
  "otp_hash" text NOT NULL,
  "expires_at" timestamp without time zone NOT NULL,
  "used" boolean DEFAULT false NOT NULL,
  "created_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "pembelian_alat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "nomor" character varying(30) NOT NULL,
  "rencana_id" uuid,
  "penjual" character varying(150) NOT NULL,
  "tanggal" timestamp without time zone NOT NULL,
  "ongkos" numeric(15,2) DEFAULT 0 NOT NULL,
  "biaya_lain" numeric(15,2) DEFAULT 0 NOT NULL,
  "ppn" numeric(15,2) DEFAULT 0 NOT NULL,
  "total" numeric(15,2) NOT NULL,
  "dibayar" numeric(15,2) NOT NULL,
  "metode" character varying(10) NOT NULL,
  "sumber_dana" character varying(10) NOT NULL,
  "status" character varying(10) DEFAULT 'diajukan'::character varying NOT NULL,
  "pinjaman" jsonb,
  "alasan_tolak" character varying(250),
  "diajukan_oleh" character varying(100),
  "disetujui_oleh" character varying(100),
  "disetujui_pada" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "pembelian_alat_baris" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "pembelian_id" uuid NOT NULL,
  "urut" integer NOT NULL,
  "jenis_id" integer NOT NULL,
  "merek" character varying(100) DEFAULT ''::character varying NOT NULL,
  "tipe" character varying(100) DEFAULT ''::character varying NOT NULL,
  "harga" numeric(15,2) NOT NULL,
  "jumlah" integer NOT NULL,
  "perolehan" numeric(15,2)
);

CREATE TABLE IF NOT EXISTS "pengaturan_perusahaan" (
  "id" integer DEFAULT 1 NOT NULL,
  "wajib_pin" boolean DEFAULT false NOT NULL,
  "max_diskon_tanpa_pin" integer DEFAULT 15 NOT NULL,
  "pin_void_cart" boolean DEFAULT true NOT NULL,
  "pin_hapus_transaksi" boolean DEFAULT true NOT NULL,
  "pin_hash" text,
  "updated_by" character varying(50),
  "updated_at" timestamp without time zone DEFAULT now(),
  "kasir_pajak_persen" numeric(5,2) DEFAULT 0 NOT NULL,
  "kasir_layanan_persen" numeric(5,2) DEFAULT 0 NOT NULL,
  "kasir_pembulatan" integer DEFAULT 0 NOT NULL,
  "poin_belanja" integer DEFAULT 0 NOT NULL,
  "poin_nilai" integer DEFAULT 0 NOT NULL,
  "sewa_ppn" boolean DEFAULT false NOT NULL,
  "sewa_pph23" boolean DEFAULT false NOT NULL,
  "sewa_pasal" text
);

CREATE TABLE IF NOT EXISTS "penyusutan_alat" (
  "alat_id" uuid NOT NULL,
  "bulan" character(7) NOT NULL,
  "nilai" numeric(15,2) NOT NULL,
  "jurnal_id" uuid
);

CREATE TABLE IF NOT EXISTS "perintah_kerja" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "nomor" character varying(30) NOT NULL,
  "alat_id" uuid NOT NULL,
  "jenis" character varying(12) NOT NULL,
  "status" character varying(8) DEFAULT 'buka'::character varying NOT NULL,
  "keluhan" character varying(500) DEFAULT ''::character varying NOT NULL,
  "tindakan" character varying(1000) DEFAULT ''::character varying NOT NULL,
  "mekanik" character varying(100) DEFAULT ''::character varying NOT NULL,
  "mulai" date NOT NULL,
  "selesai" date,
  "hour_meter" numeric(10,1),
  "kilometer" integer,
  "jam_total" numeric(10,1),
  "km_total" integer,
  "penanggung" character varying(8) DEFAULT 'pemilik'::character varying NOT NULL,
  "kontrak_unit_id" uuid,
  "dari_inspeksi" boolean DEFAULT false NOT NULL,
  "ditagih" numeric(15,0) DEFAULT 0 NOT NULL,
  "oleh" character varying(100) NOT NULL,
  "ditutup_oleh" character varying(100),
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "pesanan_jual" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_pesanan" character varying(50) NOT NULL,
  "tanggal" timestamp without time zone NOT NULL,
  "kontak_id" uuid NOT NULL,
  "pelanggan" character varying(150) NOT NULL,
  "proyek_id" uuid,
  "alamat" text DEFAULT ''::text NOT NULL,
  "salesman" character varying(100),
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "catatan" text,
  "batal_pada" timestamp without time zone,
  "created_by" character varying(50) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "pesanan_jual_baris" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "pesanan_id" uuid NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "qty" integer NOT NULL,
  "satuan" character varying(20) NOT NULL,
  "isi" numeric(14,4) NOT NULL,
  "harga" numeric(18,6) NOT NULL,
  "tingkat" character varying(50) DEFAULT ''::character varying NOT NULL
);

CREATE TABLE IF NOT EXISTS "pesanan_tahan" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "cabang" character varying(50) NOT NULL,
  "tipe" character varying(20) NOT NULL,
  "meja" character varying(30),
  "pelanggan" character varying(150),
  "catatan" character varying(250),
  "isi" jsonb NOT NULL,
  "dibuat_oleh" character varying(50),
  "dibuat_pada" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "pindai_alat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "alat_id" uuid NOT NULL,
  "kejadian" character varying(10) NOT NULL,
  "lokasi_kode" character varying(30),
  "proyek_id" uuid,
  "tempat" character varying(200),
  "lat" numeric(9,6),
  "lng" numeric(9,6),
  "akurasi_m" integer,
  "oleh" character varying(100) NOT NULL,
  "pada" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "pinjaman_alat" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "pembelian_id" uuid NOT NULL,
  "pemberi" character varying(150) NOT NULL,
  "no_kontrak" character varying(100),
  "akun_hutang" character varying(10) NOT NULL,
  "pokok" numeric(15,2) NOT NULL,
  "bunga_persen" numeric(6,3) DEFAULT 0 NOT NULL,
  "lama_bulan" integer NOT NULL,
  "jaminan" character varying(200),
  "jadwal_lama" jsonb,
  "status" character varying(10) DEFAULT 'berjalan'::character varying NOT NULL
);

CREATE TABLE IF NOT EXISTS "piutang_mutasi" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_faktur" character varying(100) NOT NULL,
  "jenis" character varying(20) NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "jumlah" numeric(15,2) DEFAULT 0 NOT NULL,
  "metode" character varying(20),
  "jatuh_tempo_lama" timestamp without time zone,
  "jatuh_tempo_baru" timestamp without time zone,
  "sisa_setelah" numeric(15,2) DEFAULT 0 NOT NULL,
  "catatan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "jurnal_id" uuid,
  "pembalik_dari" uuid,
  "pph23" numeric(15,2) DEFAULT 0 NOT NULL,
  "bukti_potong" character varying(100)
);

CREATE TABLE IF NOT EXISTS "po_loading" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_po" character varying(100) NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "supplier" character varying(150),
  "armada" character varying(50),
  "status" character varying(30) DEFAULT 'draft'::character varying NOT NULL,
  "catatan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now(),
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL
);

CREATE TABLE IF NOT EXISTS "po_loading_items" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "po_loading_id" uuid NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "qty_order" integer DEFAULT 0 NOT NULL,
  "qty_terima" integer DEFAULT 0 NOT NULL,
  "satuan" character varying(20) DEFAULT 'pcs'::character varying NOT NULL,
  "satuan_input" character varying(20),
  "isi" numeric(14,4),
  "harga" numeric(15,2)
);

CREATE TABLE IF NOT EXISTS "poin_mutasi" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "kontak_id" uuid NOT NULL,
  "trx_id" character varying(50),
  "poin" integer NOT NULL,
  "keterangan" character varying(150),
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "produksi" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_produksi" character varying(100) NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "menu_sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "jumlah_batch" integer NOT NULL,
  "hasil_qty" integer NOT NULL,
  "biaya_bahan" numeric(15,2) DEFAULT 0 NOT NULL,
  "biaya_lain" numeric(15,2) DEFAULT 0 NOT NULL,
  "hpp_total" numeric(15,2) DEFAULT 0 NOT NULL,
  "hpp_per_unit" numeric(15,2) DEFAULT 0 NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "catatan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "produksi_bahan" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "produksi_id" uuid NOT NULL,
  "bahan_sku" character varying(50) NOT NULL,
  "nama_bahan" character varying(150) NOT NULL,
  "qty" integer NOT NULL,
  "harga" numeric(15,2) DEFAULT 0 NOT NULL,
  "subtotal" numeric(15,2) DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS "promo" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "nama" character varying(80) NOT NULL,
  "kode" character varying(30),
  "tipe" character varying(10) NOT NULL,
  "nilai" numeric(15,2) NOT NULL,
  "min_belanja" numeric(15,2) DEFAULT 0 NOT NULL,
  "mulai" date,
  "selesai" date,
  "aktif" boolean DEFAULT true NOT NULL,
  "dibuat_pada" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "proyek" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "kontak_id" uuid NOT NULL,
  "nama" character varying(150) NOT NULL,
  "alamat" text DEFAULT ''::text NOT NULL,
  "aktif" boolean DEFAULT true NOT NULL
);

CREATE TABLE IF NOT EXISTS "rencana_beli" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "jenis_id" integer NOT NULL,
  "spesifikasi" character varying(200) DEFAULT ''::character varying NOT NULL,
  "kondisi" character varying(10) DEFAULT 'bekas'::character varying NOT NULL,
  "prioritas" integer DEFAULT 2 NOT NULL,
  "alasan" text DEFAULT ''::text NOT NULL,
  "permintaan_ditolak" integer DEFAULT 0 NOT NULL,
  "simulasi" jsonb,
  "status" character varying(10) DEFAULT 'rencana'::character varying NOT NULL,
  "dibuat_oleh" character varying(100),
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "resep_biaya" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "menu_sku" character varying(50) NOT NULL,
  "nama" character varying(100) NOT NULL,
  "jumlah" numeric(15,2) DEFAULT 0 NOT NULL,
  "created_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "resep_header" (
  "menu_sku" character varying(50) NOT NULL,
  "hasil_qty" integer DEFAULT 1 NOT NULL,
  "catatan" text,
  "updated_by" character varying(50),
  "updated_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "resep_items" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "menu_sku" character varying(50) NOT NULL,
  "bahan_sku" character varying(50) NOT NULL,
  "nama_bahan" character varying(150) NOT NULL,
  "takaran" numeric(10,2) DEFAULT 1 NOT NULL,
  "satuan" character varying(20) DEFAULT 'gram'::character varying NOT NULL,
  "jenis" character varying(20) DEFAULT 'bahan'::character varying NOT NULL,
  "created_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "retur_barang" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "qty" integer NOT NULL,
  "alasan" text,
  "pelanggan" character varying(150),
  "status" character varying(30) DEFAULT 'pending'::character varying NOT NULL,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "divisi" character varying(30) DEFAULT 'MANUFAKTUR'::character varying NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "no_faktur" character varying(100),
  "kondisi" character varying(20) DEFAULT 'layak'::character varying NOT NULL,
  "nilai" numeric(15,2) DEFAULT 0 NOT NULL,
  "potong_piutang" numeric(15,2) DEFAULT 0 NOT NULL,
  "refund" numeric(15,2) DEFAULT 0 NOT NULL,
  "metode_refund" character varying(20),
  "barang_masuk_id" uuid,
  "barang_rusak_id" uuid,
  "no_retur" character varying(30)
);

CREATE TABLE IF NOT EXISTS "saldo_awal" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "jenis" character varying(10) NOT NULL,
  "uraian" character varying(250) NOT NULL,
  "sku" character varying(50),
  "qty" integer,
  "jumlah" numeric(15,2) DEFAULT 0 NOT NULL,
  "rujukan" character varying(100),
  "jurnal_id" uuid,
  "dibuat_oleh" character varying(50),
  "dibuat_pada" timestamp without time zone DEFAULT now() NOT NULL,
  "dibatalkan_pada" timestamp without time zone,
  "dibatalkan_oleh" character varying(50)
);

CREATE TABLE IF NOT EXISTS "satuan_barang" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama" character varying(20) NOT NULL,
  "isi" numeric(14,4)
);

CREATE TABLE IF NOT EXISTS "serah_terima" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "nomor" character varying(30) NOT NULL,
  "kontrak_id" uuid NOT NULL,
  "arah" character varying(6) NOT NULL,
  "tanggal" date NOT NULL,
  "petugas" character varying(100) NOT NULL,
  "penerima" character varying(100) NOT NULL,
  "catatan" text DEFAULT ''::text NOT NULL,
  "pada" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "serah_unit" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "serah_id" uuid NOT NULL,
  "kontrak_unit_id" uuid NOT NULL,
  "jumlah" integer NOT NULL,
  "hour_meter" numeric(10,1),
  "kilometer" integer,
  "bbm" integer,
  "periksa" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "perlengkapan" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "catatan" text DEFAULT ''::text NOT NULL,
  "inspeksi_pada" timestamp without time zone,
  "inspeksi_oleh" character varying(100),
  "jumlah_hilang" integer DEFAULT 0 NOT NULL,
  "no_bar" character varying(30)
);

CREATE TABLE IF NOT EXISTS "sertifikat_material" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "barang_masuk_id" uuid NOT NULL,
  "nama" character varying(150) NOT NULL,
  "data" text NOT NULL,
  "oleh" character varying(50) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "setoran_sales" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_setoran" character varying(30) NOT NULL,
  "tanggal" timestamp without time zone NOT NULL,
  "sales" character varying(50) NOT NULL,
  "nama_sales" character varying(100) NOT NULL,
  "divisi" character varying(30) NOT NULL,
  "jumlah" numeric(15,2) NOT NULL,
  "metode" character varying(20) DEFAULT 'tunai'::character varying NOT NULL,
  "catatan" text,
  "status" character varying(20) DEFAULT 'menunggu'::character varying NOT NULL,
  "jumlah_diterima" numeric(15,2),
  "diproses_oleh" character varying(50),
  "diproses_at" timestamp without time zone,
  "alasan_tolak" text,
  "jurnal_id" uuid,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "biaya" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "total_biaya" numeric(15,2) DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS "stok_cabang" (
  "sku" character varying(50) NOT NULL,
  "cabang" character varying(50) NOT NULL,
  "stok" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "stok_fisik" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "sesi_id" uuid NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "stok_sistem" integer DEFAULT 0 NOT NULL,
  "stok_fisik_aktual" integer DEFAULT 0 NOT NULL,
  "selisih" integer DEFAULT 0 NOT NULL,
  "keterangan" text,
  "nilai" numeric(15,2) DEFAULT 0 NOT NULL,
  "alasan" character varying(20) DEFAULT 'belum_tahu'::character varying NOT NULL
);

CREATE TABLE IF NOT EXISTS "stok_fisik_sesi" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "status" character varying(20) DEFAULT 'open'::character varying NOT NULL,
  "created_by" character varying(50),
  "closed_at" timestamp without time zone,
  "divisi" character varying(30) DEFAULT 'UMKM'::character varying NOT NULL,
  "pembalik_dari" uuid,
  "lokasi_kode" character varying(30)
);

CREATE TABLE IF NOT EXISTS "stok_rak" (
  "sku" character varying(50) NOT NULL,
  "lokasi_kode" character varying(30) NOT NULL,
  "qty" integer NOT NULL,
  "masuk_pada" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "surat_jalan" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "no_sj" character varying(100) NOT NULL,
  "tanggal" timestamp without time zone DEFAULT now() NOT NULL,
  "pelanggan" character varying(150) NOT NULL,
  "alamat" text,
  "ekspedisi" character varying(100),
  "armada" character varying(50),
  "status" character varying(30) DEFAULT 'draft'::character varying NOT NULL,
  "catatan" text,
  "created_by" character varying(50),
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "surat_jalan_items" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "surat_jalan_id" uuid NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama_barang" character varying(150) NOT NULL,
  "qty" integer NOT NULL,
  "satuan" character varying(20) DEFAULT 'pcs'::character varying NOT NULL,
  "keterangan" text
);

CREATE TABLE IF NOT EXISTS "tagihan_sewa" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "kontrak_id" uuid NOT NULL,
  "sampai" date NOT NULL,
  "akhir" boolean DEFAULT false NOT NULL,
  "status" character varying(10) DEFAULT 'rancangan'::character varying NOT NULL,
  "no_faktur" character varying(100),
  "terbit_pada" timestamp without time zone,
  "created_by" character varying(100) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "tagihan_sewa_baris" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "tagihan_id" uuid NOT NULL,
  "urut" integer DEFAULT 0 NOT NULL,
  "kontrak_unit_id" uuid,
  "jenis" character varying(12) NOT NULL,
  "uraian" character varying(250) NOT NULL,
  "qty" numeric(12,2) NOT NULL,
  "satuan" character varying(20) DEFAULT ''::character varying NOT NULL,
  "harga" numeric(15,2) NOT NULL,
  "total" numeric(15,2) NOT NULL,
  "manual" boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS "target_komisi" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "salesman" character varying(100) NOT NULL,
  "periode" character varying(10) NOT NULL,
  "target" numeric(15,2) DEFAULT 0 NOT NULL,
  "realisasi" numeric(15,2) DEFAULT 0 NOT NULL,
  "pct_komisi" numeric(5,2) DEFAULT 0 NOT NULL,
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "temuan_sewa" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "serah_unit_id" uuid NOT NULL,
  "uraian" character varying(250) NOT NULL,
  "golongan" character varying(8) NOT NULL,
  "biaya" numeric(15,2) DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS "timesheet_sewa" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "kontrak_unit_id" uuid NOT NULL,
  "tanggal" date NOT NULL,
  "hm_awal" numeric(10,1),
  "hm_akhir" numeric(10,1),
  "jam_kerja" numeric(5,2) DEFAULT 0 NOT NULL,
  "jam_henti" numeric(5,2) DEFAULT 0 NOT NULL,
  "sebab" character varying(10),
  "operator" character varying(100) DEFAULT ''::character varying NOT NULL,
  "paraf" character varying(100) DEFAULT ''::character varying NOT NULL,
  "catatan" character varying(250) DEFAULT ''::character varying NOT NULL,
  "oleh" character varying(100) NOT NULL,
  "pada" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "titipan_sewa" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "nomor" character varying(30) NOT NULL,
  "kontrak_id" uuid NOT NULL,
  "jenis" character varying(8) NOT NULL,
  "arah" character varying(8) NOT NULL,
  "jumlah" numeric(15,2) NOT NULL,
  "metode" character varying(10),
  "tanggal" timestamp without time zone NOT NULL,
  "no_faktur" character varying(100),
  "mutasi_id" uuid,
  "jurnal_id" uuid,
  "batal_pada" timestamp without time zone,
  "oleh" character varying(100) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "username" character varying(50) NOT NULL,
  "nama_lengkap" character varying(100) NOT NULL,
  "role" character varying(50) NOT NULL,
  "email" character varying(100),
  "password_hash" text NOT NULL,
  "aktif" boolean DEFAULT true NOT NULL,
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now(),
  "divisi_assigned" character varying(30) DEFAULT 'ALL'::character varying NOT NULL,
  "cabang" character varying(50) DEFAULT 'Pusat'::character varying NOT NULL,
  "roles_tambahan" text[] DEFAULT '{}'::text[] NOT NULL,
  "foto" text,
  "pin_reset_hash" text
);

CREATE TABLE IF NOT EXISTS "verifikasi_transfer" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "referensi" character varying(100) NOT NULL,
  "akun_kode" character varying(10) NOT NULL,
  "sales" character varying(50) NOT NULL,
  "divisi" character varying(30) NOT NULL,
  "jumlah" numeric(15,2) NOT NULL,
  "status" character varying(20) NOT NULL,
  "catatan" text,
  "diverifikasi_oleh" character varying(50) NOT NULL,
  "diverifikasi_at" timestamp without time zone DEFAULT now() NOT NULL,
  "jurnal_id" uuid
);

CREATE TABLE IF NOT EXISTS "wo_jadwal" (
  "wo_id" uuid NOT NULL,
  "jadwal_id" uuid NOT NULL
);

CREATE TABLE IF NOT EXISTS "wo_jasa" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "wo_id" uuid NOT NULL,
  "bengkel" character varying(150) NOT NULL,
  "uraian" character varying(250) DEFAULT ''::character varying NOT NULL,
  "jumlah" numeric(15,0) NOT NULL,
  "tanggal" timestamp without time zone NOT NULL,
  "metode" character varying(10) NOT NULL,
  "hutang_id" uuid,
  "jurnal_id" uuid,
  "batal_pada" timestamp without time zone,
  "oleh" character varying(100) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "wo_suku" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "wo_id" uuid NOT NULL,
  "sku" character varying(50) NOT NULL,
  "nama" character varying(200) NOT NULL,
  "qty" numeric(14,4) NOT NULL,
  "satuan" character varying(20) NOT NULL,
  "qty_dasar" integer NOT NULL,
  "nilai" numeric(15,2) NOT NULL,
  "cabang" character varying(50) NOT NULL,
  "jurnal_id" uuid,
  "batal_pada" timestamp without time zone,
  "oleh" character varying(100) NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);
ALTER SEQUENCE "bangunan_id_seq" OWNED BY "bangunan"."id";
ALTER SEQUENCE "jenis_alat_id_seq" OWNED BY "jenis_alat"."id";
ALTER SEQUENCE "master_cabang_id_seq" OWNED BY "master_cabang"."id";

ALTER TABLE "users" ADD CONSTRAINT "users_pkey" PRIMARY KEY (id);
ALTER TABLE "users" ADD CONSTRAINT "users_username_key" UNIQUE (username);
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_metode_stok_check" CHECK (((metode_stok)::text = ANY ((ARRAY['stok_jadi'::character varying, 'saat_dipesan'::character varying])::text[])));
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_pkey" PRIMARY KEY (id);
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_sku_key" UNIQUE (sku);
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_tumpukan_maks_check" CHECK ((tumpukan_maks > 0));
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_umur_maks_hari_check" CHECK ((umur_maks_hari > 0));
ALTER TABLE "barang_masuk" ADD CONSTRAINT "barang_masuk_metode_bayar_check" CHECK (((metode_bayar)::text = ANY ((ARRAY['tunai'::character varying, 'transfer'::character varying])::text[])));
ALTER TABLE "barang_masuk" ADD CONSTRAINT "barang_masuk_pkey" PRIMARY KEY (id);
ALTER TABLE "barang_masuk" ADD CONSTRAINT "barang_masuk_sumber_beli_check" CHECK (((sumber_beli)::text = ANY ((ARRAY['suplier'::character varying, 'pasar'::character varying])::text[])));
ALTER TABLE "barang_keluar" ADD CONSTRAINT "barang_keluar_pkey" PRIMARY KEY (id);
ALTER TABLE "surat_jalan" ADD CONSTRAINT "surat_jalan_no_sj_key" UNIQUE (no_sj);
ALTER TABLE "surat_jalan" ADD CONSTRAINT "surat_jalan_pkey" PRIMARY KEY (id);
ALTER TABLE "surat_jalan_items" ADD CONSTRAINT "surat_jalan_items_pkey" PRIMARY KEY (id);
ALTER TABLE "po_loading" ADD CONSTRAINT "po_loading_no_po_key" UNIQUE (no_po);
ALTER TABLE "po_loading" ADD CONSTRAINT "po_loading_pkey" PRIMARY KEY (id);
ALTER TABLE "po_loading_items" ADD CONSTRAINT "po_loading_items_pkey" PRIMARY KEY (id);
ALTER TABLE "retur_barang" ADD CONSTRAINT "retur_barang_pkey" PRIMARY KEY (id);
ALTER TABLE "barang_rusak" ADD CONSTRAINT "barang_rusak_pkey" PRIMARY KEY (id);
ALTER TABLE "mutasi_barang" ADD CONSTRAINT "mutasi_barang_pkey" PRIMARY KEY (id);
ALTER TABLE "kontak" ADD CONSTRAINT "kontak_batas_piutang_check" CHECK ((batas_piutang >= (0)::numeric));
ALTER TABLE "kontak" ADD CONSTRAINT "kontak_pkey" PRIMARY KEY (id);
ALTER TABLE "kontak" ADD CONSTRAINT "kontak_status_kredit_check" CHECK (((status_kredit)::text = ANY ((ARRAY['normal'::character varying, 'tahan'::character varying, 'hitam'::character varying])::text[])));
ALTER TABLE "armada" ADD CONSTRAINT "armada_nopol_key" UNIQUE (nopol);
ALTER TABLE "armada" ADD CONSTRAINT "armada_pkey" PRIMARY KEY (id);
ALTER TABLE "keuangan" ADD CONSTRAINT "keuangan_pkey" PRIMARY KEY (id);
ALTER TABLE "biaya_operasional" ADD CONSTRAINT "biaya_operasional_pkey" PRIMARY KEY (id);
ALTER TABLE "biaya_operasional" ADD CONSTRAINT "biaya_operasional_status_check" CHECK (((status)::text = ANY ((ARRAY['menunggu'::character varying, 'disetujui'::character varying, 'ditolak'::character varying, 'dibatalkan'::character varying, 'dibayar'::character varying])::text[])));
ALTER TABLE "biaya_operasional" ADD CONSTRAINT "biaya_operasional_sumber_check" CHECK (((sumber)::text = ANY ((ARRAY['penjualan'::character varying, 'kantor'::character varying, 'pribadi'::character varying])::text[])));
ALTER TABLE "diskon_request" ADD CONSTRAINT "diskon_request_harga_check" CHECK ((harga > (0)::numeric));
ALTER TABLE "diskon_request" ADD CONSTRAINT "diskon_request_pkey" PRIMARY KEY (id);
ALTER TABLE "target_komisi" ADD CONSTRAINT "target_komisi_pkey" PRIMARY KEY (id);
ALTER TABLE "logs" ADD CONSTRAINT "logs_pkey" PRIMARY KEY (id);
ALTER TABLE "otp_codes" ADD CONSTRAINT "otp_codes_pkey" PRIMARY KEY (id);
ALTER TABLE "notif_sistem" ADD CONSTRAINT "notif_sistem_pkey" PRIMARY KEY (id);
ALTER TABLE "stok_fisik_sesi" ADD CONSTRAINT "stok_fisik_sesi_pkey" PRIMARY KEY (id);
ALTER TABLE "stok_fisik" ADD CONSTRAINT "stok_fisik_pkey" PRIMARY KEY (id);
ALTER TABLE "resep_items" ADD CONSTRAINT "resep_items_pkey" PRIMARY KEY (id);
ALTER TABLE "cash_opname" ADD CONSTRAINT "cash_opname_pkey" PRIMARY KEY (id);
ALTER TABLE "hutang_supplier" ADD CONSTRAINT "hutang_supplier_pkey" PRIMARY KEY (id);
ALTER TABLE "master_cabang" ADD CONSTRAINT "master_cabang_kode_cabang_key" UNIQUE (kode_cabang);
ALTER TABLE "master_cabang" ADD CONSTRAINT "master_cabang_nama_cabang_key" UNIQUE (nama_cabang);
ALTER TABLE "master_cabang" ADD CONSTRAINT "master_cabang_pkey" PRIMARY KEY (id);
ALTER TABLE "master_cabang" ADD CONSTRAINT "master_cabang_tipe_chk" CHECK (((tipe)::text = ANY ((ARRAY['PUSAT'::character varying, 'CABANG'::character varying, 'FRANCHISE'::character varying])::text[])));
ALTER TABLE "pengaturan_perusahaan" ADD CONSTRAINT "pengaturan_perusahaan_id_check" CHECK ((id = 1));
ALTER TABLE "pengaturan_perusahaan" ADD CONSTRAINT "pengaturan_perusahaan_kasir_layanan_persen_check" CHECK (((kasir_layanan_persen >= (0)::numeric) AND (kasir_layanan_persen <= (100)::numeric)));
ALTER TABLE "pengaturan_perusahaan" ADD CONSTRAINT "pengaturan_perusahaan_kasir_pajak_persen_check" CHECK (((kasir_pajak_persen >= (0)::numeric) AND (kasir_pajak_persen <= (100)::numeric)));
ALTER TABLE "pengaturan_perusahaan" ADD CONSTRAINT "pengaturan_perusahaan_kasir_pembulatan_check" CHECK ((kasir_pembulatan = ANY (ARRAY[0, 100, 500, 1000])));
ALTER TABLE "pengaturan_perusahaan" ADD CONSTRAINT "pengaturan_perusahaan_max_diskon_tanpa_pin_check" CHECK (((max_diskon_tanpa_pin >= 0) AND (max_diskon_tanpa_pin <= 100)));
ALTER TABLE "pengaturan_perusahaan" ADD CONSTRAINT "pengaturan_perusahaan_pkey" PRIMARY KEY (id);
ALTER TABLE "pengaturan_perusahaan" ADD CONSTRAINT "pengaturan_perusahaan_poin_belanja_check" CHECK ((poin_belanja >= 0));
ALTER TABLE "pengaturan_perusahaan" ADD CONSTRAINT "pengaturan_perusahaan_poin_nilai_check" CHECK ((poin_nilai >= 0));
ALTER TABLE "stok_cabang" ADD CONSTRAINT "stok_cabang_pkey" PRIMARY KEY (sku, cabang);
ALTER TABLE "stok_cabang" ADD CONSTRAINT "stok_cabang_stok_check" CHECK ((stok >= 0));
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_dibayar_check" CHECK ((dibayar >= (0)::numeric));
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_diskon_faktur_check" CHECK ((diskon_faktur >= (0)::numeric));
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_metode_bayar_check" CHECK (((metode_bayar)::text = ANY ((ARRAY['tunai'::character varying, 'transfer'::character varying, 'qris'::character varying, 'tempo'::character varying])::text[])));
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_no_faktur_key" UNIQUE (no_faktur);
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_ongkir_check" CHECK ((ongkir >= (0)::numeric));
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_pkey" PRIMARY KEY (id);
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_pph23_check" CHECK ((pph23 >= (0)::numeric));
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_ppn_persen_check" CHECK (((ppn_persen >= (0)::numeric) AND (ppn_persen <= (100)::numeric)));
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_sisa_piutang_check" CHECK ((sisa_piutang >= (0)::numeric));
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_status_check" CHECK (((status)::text = ANY ((ARRAY['lunas'::character varying, 'sebagian'::character varying, 'belum_lunas'::character varying])::text[])));
ALTER TABLE "piutang_mutasi" ADD CONSTRAINT "piutang_mutasi_check" CHECK (((((jenis)::text = 'bayar'::text) AND (jumlah > (0)::numeric) AND (metode IS NOT NULL)) OR (((jenis)::text = 'ubah_tempo'::text) AND (jumlah = (0)::numeric) AND (jatuh_tempo_baru IS NOT NULL)) OR (((jenis)::text = ANY ((ARRAY['retur'::character varying, 'batal_retur'::character varying])::text[])) AND (jumlah > (0)::numeric)) OR (((jenis)::text = ANY ((ARRAY['refund'::character varying, 'batal_refund'::character varying])::text[])) AND (jumlah > (0)::numeric) AND (metode IS NOT NULL)) OR (((jenis)::text = 'batal_bayar'::text) AND (jumlah > (0)::numeric) AND (metode IS NOT NULL) AND (pembalik_dari IS NOT NULL))));
ALTER TABLE "piutang_mutasi" ADD CONSTRAINT "piutang_mutasi_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['bayar'::character varying, 'ubah_tempo'::character varying, 'retur'::character varying, 'refund'::character varying, 'batal_retur'::character varying, 'batal_refund'::character varying, 'batal_bayar'::character varying])::text[])));
ALTER TABLE "piutang_mutasi" ADD CONSTRAINT "piutang_mutasi_jumlah_check" CHECK ((jumlah >= (0)::numeric));
ALTER TABLE "piutang_mutasi" ADD CONSTRAINT "piutang_mutasi_metode_check" CHECK (((metode)::text = ANY ((ARRAY['tunai'::character varying, 'transfer'::character varying, 'qris'::character varying, 'titipan'::character varying, 'dimuka'::character varying])::text[])));
ALTER TABLE "piutang_mutasi" ADD CONSTRAINT "piutang_mutasi_pkey" PRIMARY KEY (id);
ALTER TABLE "piutang_mutasi" ADD CONSTRAINT "piutang_mutasi_pph23_check" CHECK ((pph23 >= (0)::numeric));
ALTER TABLE "piutang_mutasi" ADD CONSTRAINT "piutang_mutasi_sisa_setelah_check" CHECK ((sisa_setelah >= (0)::numeric));
ALTER TABLE "resep_header" ADD CONSTRAINT "resep_header_hasil_qty_check" CHECK ((hasil_qty > 0));
ALTER TABLE "resep_header" ADD CONSTRAINT "resep_header_pkey" PRIMARY KEY (menu_sku);
ALTER TABLE "resep_biaya" ADD CONSTRAINT "resep_biaya_jumlah_check" CHECK ((jumlah >= (0)::numeric));
ALTER TABLE "resep_biaya" ADD CONSTRAINT "resep_biaya_pkey" PRIMARY KEY (id);
ALTER TABLE "produksi" ADD CONSTRAINT "produksi_hasil_qty_check" CHECK ((hasil_qty > 0));
ALTER TABLE "produksi" ADD CONSTRAINT "produksi_jumlah_batch_check" CHECK ((jumlah_batch > 0));
ALTER TABLE "produksi" ADD CONSTRAINT "produksi_no_produksi_key" UNIQUE (no_produksi);
ALTER TABLE "produksi" ADD CONSTRAINT "produksi_pkey" PRIMARY KEY (id);
ALTER TABLE "produksi_bahan" ADD CONSTRAINT "produksi_bahan_pkey" PRIMARY KEY (id);
ALTER TABLE "produksi_bahan" ADD CONSTRAINT "produksi_bahan_qty_check" CHECK ((qty > 0));
ALTER TABLE "order_franchise" ADD CONSTRAINT "order_franchise_no_order_key" UNIQUE (no_order);
ALTER TABLE "order_franchise" ADD CONSTRAINT "order_franchise_pkey" PRIMARY KEY (id);
ALTER TABLE "order_franchise" ADD CONSTRAINT "order_franchise_status_check" CHECK (((status)::text = ANY ((ARRAY['diajukan'::character varying, 'dikirim'::character varying, 'diterima'::character varying, 'ditolak'::character varying, 'dibatalkan'::character varying])::text[])));
ALTER TABLE "order_franchise_items" ADD CONSTRAINT "order_franchise_items_pkey" PRIMARY KEY (id);
ALTER TABLE "order_franchise_items" ADD CONSTRAINT "order_franchise_items_qty_check" CHECK ((qty > 0));
ALTER TABLE "nomor_urut" ADD CONSTRAINT "nomor_urut_pkey" PRIMARY KEY (prefix, tanggal);
ALTER TABLE "akun" ADD CONSTRAINT "akun_arus_kas_check" CHECK (((arus_kas)::text = ANY ((ARRAY['KAS'::character varying, 'OPERASI'::character varying, 'INVESTASI'::character varying, 'PENDANAAN'::character varying])::text[])));
ALTER TABLE "akun" ADD CONSTRAINT "akun_pkey" PRIMARY KEY (kode);
ALTER TABLE "akun" ADD CONSTRAINT "akun_saldo_normal_check" CHECK ((saldo_normal = ANY (ARRAY['D'::bpchar, 'K'::bpchar])));
ALTER TABLE "akun" ADD CONSTRAINT "akun_tipe_check" CHECK (((tipe)::text = ANY ((ARRAY['ASET'::character varying, 'KEWAJIBAN'::character varying, 'EKUITAS'::character varying, 'PENDAPATAN'::character varying, 'BEBAN'::character varying])::text[])));
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_entitas_check" CHECK (((entitas)::text = ANY ((ARRAY['MANUFAKTUR'::character varying, 'FNB'::character varying, 'UMKM'::character varying, 'SEWA'::character varying])::text[])));
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_no_jurnal_key" UNIQUE (no_jurnal);
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_pembalik_dari_key" UNIQUE (pembalik_dari);
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_pkey" PRIMARY KEY (id);
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_check" CHECK (((debit = (0)::numeric) OR (kredit = (0)::numeric)));
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_check1" CHECK (((debit > (0)::numeric) OR (kredit > (0)::numeric)));
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_debit_check" CHECK ((debit >= (0)::numeric));
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_kredit_check" CHECK ((kredit >= (0)::numeric));
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_pkey" PRIMARY KEY (id);
ALTER TABLE "hutang_bayar" ADD CONSTRAINT "hutang_bayar_jumlah_check" CHECK ((jumlah > (0)::numeric));
ALTER TABLE "hutang_bayar" ADD CONSTRAINT "hutang_bayar_pkey" PRIMARY KEY (id);
ALTER TABLE "setoran_sales" ADD CONSTRAINT "setoran_sales_jumlah_check" CHECK (((jumlah >= (0)::numeric) AND (total_biaya >= (0)::numeric) AND ((jumlah + total_biaya) > (0)::numeric)));
ALTER TABLE "setoran_sales" ADD CONSTRAINT "setoran_sales_metode_check" CHECK (((metode)::text = ANY ((ARRAY['tunai'::character varying, 'transfer'::character varying])::text[])));
ALTER TABLE "setoran_sales" ADD CONSTRAINT "setoran_sales_no_setoran_key" UNIQUE (no_setoran);
ALTER TABLE "setoran_sales" ADD CONSTRAINT "setoran_sales_pkey" PRIMARY KEY (id);
ALTER TABLE "setoran_sales" ADD CONSTRAINT "setoran_sales_status_check" CHECK (((status)::text = ANY ((ARRAY['menunggu'::character varying, 'dikonfirmasi'::character varying, 'ditolak'::character varying, 'dibatalkan'::character varying])::text[])));
ALTER TABLE "verifikasi_transfer" ADD CONSTRAINT "verifikasi_transfer_pkey" PRIMARY KEY (id);
ALTER TABLE "verifikasi_transfer" ADD CONSTRAINT "verifikasi_transfer_referensi_akun_kode_sales_divisi_key" UNIQUE (referensi, akun_kode, sales, divisi);
ALTER TABLE "verifikasi_transfer" ADD CONSTRAINT "verifikasi_transfer_status_check" CHECK (((status)::text = ANY ((ARRAY['cocok'::character varying, 'dipindahkan'::character varying])::text[])));
ALTER TABLE "biaya_lampiran" ADD CONSTRAINT "biaya_lampiran_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['nota'::character varying, 'bayar'::character varying])::text[])));
ALTER TABLE "biaya_lampiran" ADD CONSTRAINT "biaya_lampiran_pkey" PRIMARY KEY (id);
ALTER TABLE "identitas_perusahaan" ADD CONSTRAINT "identitas_perusahaan_pkey" PRIMARY KEY (divisi);
ALTER TABLE "saldo_awal" ADD CONSTRAINT "saldo_awal_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['stok'::character varying, 'uang'::character varying, 'hutang'::character varying, 'bon'::character varying, 'selesai'::character varying])::text[])));
ALTER TABLE "saldo_awal" ADD CONSTRAINT "saldo_awal_jumlah_check" CHECK ((jumlah >= (0)::numeric));
ALTER TABLE "saldo_awal" ADD CONSTRAINT "saldo_awal_pkey" PRIMARY KEY (id);
ALTER TABLE "menu_foto" ADD CONSTRAINT "menu_foto_pkey" PRIMARY KEY (sku);
ALTER TABLE "pesanan_tahan" ADD CONSTRAINT "pesanan_tahan_pkey" PRIMARY KEY (id);
ALTER TABLE "promo" ADD CONSTRAINT "promo_check" CHECK (((nilai > (0)::numeric) AND (((tipe)::text <> 'persen'::text) OR (nilai <= (100)::numeric))));
ALTER TABLE "promo" ADD CONSTRAINT "promo_min_belanja_check" CHECK ((min_belanja >= (0)::numeric));
ALTER TABLE "promo" ADD CONSTRAINT "promo_pkey" PRIMARY KEY (id);
ALTER TABLE "promo" ADD CONSTRAINT "promo_tipe_check" CHECK (((tipe)::text = ANY ((ARRAY['persen'::character varying, 'rupiah'::character varying])::text[])));
ALTER TABLE "poin_mutasi" ADD CONSTRAINT "poin_mutasi_pkey" PRIMARY KEY (id);
ALTER TABLE "langganan" ADD CONSTRAINT "langganan_batas_akun_check" CHECK (((batas_akun IS NULL) OR (batas_akun > 0)));
ALTER TABLE "langganan" ADD CONSTRAINT "langganan_id_check" CHECK ((id = 1));
ALTER TABLE "langganan" ADD CONSTRAINT "langganan_pkey" PRIMARY KEY (id);
ALTER TABLE "bangunan" ADD CONSTRAINT "bangunan_kode_key" UNIQUE (kode);
ALTER TABLE "bangunan" ADD CONSTRAINT "bangunan_pkey" PRIMARY KEY (id);
ALTER TABLE "lokasi_rak" ADD CONSTRAINT "lokasi_rak_beban_maks_kg_check" CHECK ((beban_maks_kg > 0));
ALTER TABLE "lokasi_rak" ADD CONSTRAINT "lokasi_rak_pkey" PRIMARY KEY (kode);
ALTER TABLE "stok_rak" ADD CONSTRAINT "stok_rak_pkey" PRIMARY KEY (sku, lokasi_kode);
ALTER TABLE "stok_rak" ADD CONSTRAINT "stok_rak_qty_check" CHECK ((qty > 0));
ALTER TABLE "jenis_alat" ADD CONSTRAINT "jenis_alat_awalan_key" UNIQUE (awalan);
ALTER TABLE "jenis_alat" ADD CONSTRAINT "jenis_alat_min_pakai_check" CHECK ((min_pakai >= (0)::numeric));
ALTER TABLE "jenis_alat" ADD CONSTRAINT "jenis_alat_nama_key" UNIQUE (nama);
ALTER TABLE "jenis_alat" ADD CONSTRAINT "jenis_alat_pkey" PRIMARY KEY (id);
ALTER TABLE "jenis_alat" ADD CONSTRAINT "jenis_alat_pola_check" CHECK (((pola)::text = ANY ((ARRAY['unit'::character varying, 'jumlah'::character varying])::text[])));
ALTER TABLE "jenis_alat" ADD CONSTRAINT "jenis_alat_tarif_check" CHECK ((tarif > (0)::numeric));
ALTER TABLE "jenis_alat" ADD CONSTRAINT "jenis_alat_tarif_satuan_check" CHECK (((tarif_satuan)::text = ANY ((ARRAY['jam'::character varying, 'hari'::character varying, 'minggu'::character varying, 'bulan'::character varying, 'paket'::character varying])::text[])));
ALTER TABLE "jenis_alat" ADD CONSTRAINT "jenis_alat_umur_bulan_check" CHECK (((umur_bulan >= 1) AND (umur_bulan <= 600)));
ALTER TABLE "rencana_beli" ADD CONSTRAINT "rencana_beli_kondisi_check" CHECK (((kondisi)::text = ANY ((ARRAY['baru'::character varying, 'bekas'::character varying])::text[])));
ALTER TABLE "rencana_beli" ADD CONSTRAINT "rencana_beli_permintaan_ditolak_check" CHECK ((permintaan_ditolak >= 0));
ALTER TABLE "rencana_beli" ADD CONSTRAINT "rencana_beli_pkey" PRIMARY KEY (id);
ALTER TABLE "rencana_beli" ADD CONSTRAINT "rencana_beli_prioritas_check" CHECK (((prioritas >= 1) AND (prioritas <= 3)));
ALTER TABLE "rencana_beli" ADD CONSTRAINT "rencana_beli_status_check" CHECK (((status)::text = ANY ((ARRAY['rencana'::character varying, 'dibeli'::character varying, 'batal'::character varying])::text[])));
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_biaya_lain_check" CHECK ((biaya_lain >= (0)::numeric));
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_check" CHECK (((dibayar >= (0)::numeric) AND (dibayar <= total)));
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_metode_check" CHECK (((metode)::text = ANY ((ARRAY['tunai'::character varying, 'transfer'::character varying])::text[])));
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_nomor_key" UNIQUE (nomor);
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_ongkos_check" CHECK ((ongkos >= (0)::numeric));
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_pkey" PRIMARY KEY (id);
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_ppn_check" CHECK ((ppn >= (0)::numeric));
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_rencana_id_key" UNIQUE (rencana_id);
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_status_check" CHECK (((status)::text = ANY ((ARRAY['diajukan'::character varying, 'dibukukan'::character varying, 'ditolak'::character varying, 'dibatalkan'::character varying])::text[])));
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_sumber_dana_check" CHECK (((sumber_dana)::text = ANY ((ARRAY['sendiri'::character varying, 'modal'::character varying, 'bank'::character varying, 'leasing'::character varying, 'penjual'::character varying])::text[])));
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_total_check" CHECK ((total > (0)::numeric));
ALTER TABLE "pembelian_alat_baris" ADD CONSTRAINT "pembelian_alat_baris_harga_check" CHECK ((harga > (0)::numeric));
ALTER TABLE "pembelian_alat_baris" ADD CONSTRAINT "pembelian_alat_baris_jumlah_check" CHECK ((jumlah > 0));
ALTER TABLE "pembelian_alat_baris" ADD CONSTRAINT "pembelian_alat_baris_pkey" PRIMARY KEY (id);
ALTER TABLE "alat" ADD CONSTRAINT "alat_akumulasi_check" CHECK ((akumulasi >= (0)::numeric));
ALTER TABLE "alat" ADD CONSTRAINT "alat_baris_id_urutan_key" UNIQUE (baris_id, urutan);
ALTER TABLE "alat" ADD CONSTRAINT "alat_hour_meter_check" CHECK ((hour_meter >= (0)::numeric));
ALTER TABLE "alat" ADD CONSTRAINT "alat_jumlah_check" CHECK ((jumlah >= 0));
ALTER TABLE "alat" ADD CONSTRAINT "alat_kilometer_check" CHECK ((kilometer >= 0));
ALTER TABLE "alat" ADD CONSTRAINT "alat_kode_key" UNIQUE (kode);
ALTER TABLE "alat" ADD CONSTRAINT "alat_kondisi_check" CHECK (((kondisi)::text = ANY ((ARRAY['baru'::character varying, 'bekas'::character varying])::text[])));
ALTER TABLE "alat" ADD CONSTRAINT "alat_nilai_sisa_check" CHECK ((nilai_sisa >= (0)::numeric));
ALTER TABLE "alat" ADD CONSTRAINT "alat_perolehan_check" CHECK ((perolehan >= (0)::numeric));
ALTER TABLE "alat" ADD CONSTRAINT "alat_pkey" PRIMARY KEY (id);
ALTER TABLE "alat" ADD CONSTRAINT "alat_sisa_bulan_check" CHECK ((sisa_bulan >= 0));
ALTER TABLE "alat" ADD CONSTRAINT "alat_status_check" CHECK (((status)::text = ANY ((ARRAY['disiapkan'::character varying, 'tersedia'::character varying, 'disewa'::character varying, 'inspeksi'::character varying, 'servis'::character varying, 'dijual'::character varying, 'rusak'::character varying, 'hilang'::character varying])::text[])));
ALTER TABLE "alat" ADD CONSTRAINT "alat_umur_bulan_check" CHECK ((umur_bulan > 0));
ALTER TABLE "pinjaman_alat" ADD CONSTRAINT "pinjaman_alat_akun_hutang_check" CHECK (((akun_hutang)::text = ANY ((ARRAY['2-2100'::character varying, '2-2200'::character varying])::text[])));
ALTER TABLE "pinjaman_alat" ADD CONSTRAINT "pinjaman_alat_bunga_persen_check" CHECK ((bunga_persen >= (0)::numeric));
ALTER TABLE "pinjaman_alat" ADD CONSTRAINT "pinjaman_alat_lama_bulan_check" CHECK ((lama_bulan > 0));
ALTER TABLE "pinjaman_alat" ADD CONSTRAINT "pinjaman_alat_pembelian_id_key" UNIQUE (pembelian_id);
ALTER TABLE "pinjaman_alat" ADD CONSTRAINT "pinjaman_alat_pkey" PRIMARY KEY (id);
ALTER TABLE "pinjaman_alat" ADD CONSTRAINT "pinjaman_alat_pokok_check" CHECK ((pokok > (0)::numeric));
ALTER TABLE "pinjaman_alat" ADD CONSTRAINT "pinjaman_alat_status_check" CHECK (((status)::text = ANY ((ARRAY['berjalan'::character varying, 'lunas'::character varying])::text[])));
ALTER TABLE "angsuran_alat" ADD CONSTRAINT "angsuran_alat_bunga_check" CHECK ((bunga >= (0)::numeric));
ALTER TABLE "angsuran_alat" ADD CONSTRAINT "angsuran_alat_denda_check" CHECK ((denda >= (0)::numeric));
ALTER TABLE "angsuran_alat" ADD CONSTRAINT "angsuran_alat_ke_check" CHECK ((ke > 0));
ALTER TABLE "angsuran_alat" ADD CONSTRAINT "angsuran_alat_pinjaman_id_ke_key" UNIQUE (pinjaman_id, ke);
ALTER TABLE "angsuran_alat" ADD CONSTRAINT "angsuran_alat_pkey" PRIMARY KEY (id);
ALTER TABLE "angsuran_alat" ADD CONSTRAINT "angsuran_alat_pokok_check" CHECK ((pokok >= (0)::numeric));
ALTER TABLE "penyusutan_alat" ADD CONSTRAINT "penyusutan_alat_pkey" PRIMARY KEY (alat_id, bulan);
ALTER TABLE "dokumen_alat" ADD CONSTRAINT "dokumen_alat_biaya_check" CHECK ((biaya >= (0)::numeric));
ALTER TABLE "dokumen_alat" ADD CONSTRAINT "dokumen_alat_bulan_check" CHECK ((bulan >= 0));
ALTER TABLE "dokumen_alat" ADD CONSTRAINT "dokumen_alat_pkey" PRIMARY KEY (id);
ALTER TABLE "proyek" ADD CONSTRAINT "proyek_kontak_id_nama_key" UNIQUE (kontak_id, nama);
ALTER TABLE "proyek" ADD CONSTRAINT "proyek_pkey" PRIMARY KEY (id);
ALTER TABLE "pindai_alat" ADD CONSTRAINT "pindai_alat_kejadian_check" CHECK (((kejadian)::text = ANY ((ARRAY['keluar'::character varying, 'tiba'::character varying, 'pindah'::character varying, 'servis'::character varying, 'kembali'::character varying])::text[])));
ALTER TABLE "pindai_alat" ADD CONSTRAINT "pindai_alat_lat_check" CHECK (((lat >= ('-90'::integer)::numeric) AND (lat <= (90)::numeric)));
ALTER TABLE "pindai_alat" ADD CONSTRAINT "pindai_alat_lng_check" CHECK (((lng >= ('-180'::integer)::numeric) AND (lng <= (180)::numeric)));
ALTER TABLE "pindai_alat" ADD CONSTRAINT "pindai_alat_pkey" PRIMARY KEY (id);
ALTER TABLE "satuan_barang" ADD CONSTRAINT "satuan_barang_isi_check" CHECK ((isi > (0)::numeric));
ALTER TABLE "satuan_barang" ADD CONSTRAINT "satuan_barang_pkey" PRIMARY KEY (id);
ALTER TABLE "satuan_barang" ADD CONSTRAINT "satuan_barang_sku_nama_key" UNIQUE (sku, nama);
ALTER TABLE "harga_tingkat" ADD CONSTRAINT "harga_tingkat_harga_check" CHECK ((harga > (0)::numeric));
ALTER TABLE "harga_tingkat" ADD CONSTRAINT "harga_tingkat_min_qty_check" CHECK ((min_qty > 1));
ALTER TABLE "harga_tingkat" ADD CONSTRAINT "harga_tingkat_pkey" PRIMARY KEY (id);
ALTER TABLE "harga_tingkat" ADD CONSTRAINT "harga_tingkat_sku_min_qty_key" UNIQUE (sku, min_qty);
ALTER TABLE "harga_khusus" ADD CONSTRAINT "harga_khusus_check" CHECK ((sampai >= mulai));
ALTER TABLE "harga_khusus" ADD CONSTRAINT "harga_khusus_harga_check" CHECK ((harga > (0)::numeric));
ALTER TABLE "harga_khusus" ADD CONSTRAINT "harga_khusus_pkey" PRIMARY KEY (id);
ALTER TABLE "harga_pabrik" ADD CONSTRAINT "harga_pabrik_harga_check" CHECK ((harga > (0)::numeric));
ALTER TABLE "harga_pabrik" ADD CONSTRAINT "harga_pabrik_isi_check" CHECK ((isi > (0)::numeric));
ALTER TABLE "harga_pabrik" ADD CONSTRAINT "harga_pabrik_pkey" PRIMARY KEY (id);
ALTER TABLE "harga_pabrik" ADD CONSTRAINT "harga_pabrik_waktu_kirim_hari_check" CHECK ((waktu_kirim_hari >= 0));
ALTER TABLE "pesanan_jual" ADD CONSTRAINT "pesanan_jual_no_pesanan_key" UNIQUE (no_pesanan);
ALTER TABLE "pesanan_jual" ADD CONSTRAINT "pesanan_jual_pkey" PRIMARY KEY (id);
ALTER TABLE "pesanan_jual_baris" ADD CONSTRAINT "pesanan_jual_baris_harga_check" CHECK ((harga >= (0)::numeric));
ALTER TABLE "pesanan_jual_baris" ADD CONSTRAINT "pesanan_jual_baris_isi_check" CHECK ((isi > (0)::numeric));
ALTER TABLE "pesanan_jual_baris" ADD CONSTRAINT "pesanan_jual_baris_pkey" PRIMARY KEY (id);
ALTER TABLE "pesanan_jual_baris" ADD CONSTRAINT "pesanan_jual_baris_qty_check" CHECK ((qty > 0));
ALTER TABLE "sertifikat_material" ADD CONSTRAINT "sertifikat_material_pkey" PRIMARY KEY (id);
ALTER TABLE "operator_alat" ADD CONSTRAINT "operator_alat_nama_key" UNIQUE (nama);
ALTER TABLE "operator_alat" ADD CONSTRAINT "operator_alat_pkey" PRIMARY KEY (id);
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_bbm_check" CHECK (((bbm)::text = ANY ((ARRAY['penyewa'::character varying, 'pemilik'::character varying])::text[])));
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_check" CHECK ((selesai >= mulai));
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_denda_per_hari_check" CHECK ((denda_per_hari >= (0)::numeric));
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_deposit_check" CHECK ((deposit >= (0)::numeric));
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_henti_tagih_check" CHECK (((henti_tagih)::text = ANY ((ARRAY['tiba'::character varying, 'lapor'::character varying])::text[])));
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_no_kontrak_key" UNIQUE (no_kontrak);
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_no_penawaran_key" UNIQUE (no_penawaran);
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_no_timesheet_key" UNIQUE (no_timesheet);
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_pkey" PRIMARY KEY (id);
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_status_check" CHECK (((status)::text = ANY ((ARRAY['penawaran'::character varying, 'dipesan'::character varying, 'berjalan'::character varying, 'selesai'::character varying, 'ditolak'::character varying, 'batal'::character varying])::text[])));
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_tempo_hari_check" CHECK (((tempo_hari >= 0) AND (tempo_hari <= 365)));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_check" CHECK ((selesai >= mulai));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_demobilisasi_check" CHECK ((demobilisasi >= (0)::numeric));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_jumlah_check" CHECK ((jumlah > 0));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_minimum_check" CHECK ((minimum >= (0)::numeric));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_mobilisasi_check" CHECK ((mobilisasi >= (0)::numeric));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_operator_tidak_ganda" EXCLUDE USING gist (operator_id WITH =, daterange(mulai, selesai, '[]'::text) WITH &&) WHERE (((operator_id IS NOT NULL) AND ((status)::text = ANY ((ARRAY['dipesan'::character varying, 'keluar'::character varying])::text[]))));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_pkey" PRIMARY KEY (id);
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_satuan_check" CHECK (((satuan)::text = ANY ((ARRAY['jam'::character varying, 'hari'::character varying, 'minggu'::character varying, 'bulan'::character varying, 'paket'::character varying])::text[])));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_status_check" CHECK (((status)::text = ANY ((ARRAY['tawar'::character varying, 'dipesan'::character varying, 'keluar'::character varying, 'kembali'::character varying, 'batal'::character varying])::text[])));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_tarif_check" CHECK ((tarif >= (0)::numeric));
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_tidak_ganda" EXCLUDE USING gist (alat_id WITH =, daterange(mulai, selesai, '[]'::text) WITH &&) WHERE ((tunggal AND ((status)::text = ANY ((ARRAY['dipesan'::character varying, 'keluar'::character varying])::text[]))));
ALTER TABLE "adendum_sewa" ADD CONSTRAINT "adendum_sewa_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['perpanjang'::character varying, 'ganti'::character varying, 'pindah'::character varying, 'batal'::character varying])::text[])));
ALTER TABLE "adendum_sewa" ADD CONSTRAINT "adendum_sewa_kontrak_id_urut_key" UNIQUE (kontrak_id, urut);
ALTER TABLE "adendum_sewa" ADD CONSTRAINT "adendum_sewa_pkey" PRIMARY KEY (id);
ALTER TABLE "serah_terima" ADD CONSTRAINT "serah_terima_arah_check" CHECK (((arah)::text = ANY ((ARRAY['keluar'::character varying, 'masuk'::character varying])::text[])));
ALTER TABLE "serah_terima" ADD CONSTRAINT "serah_terima_nomor_key" UNIQUE (nomor);
ALTER TABLE "serah_terima" ADD CONSTRAINT "serah_terima_pkey" PRIMARY KEY (id);
ALTER TABLE "serah_unit" ADD CONSTRAINT "serah_unit_bbm_check" CHECK (((bbm >= 0) AND (bbm <= 100)));
ALTER TABLE "serah_unit" ADD CONSTRAINT "serah_unit_check" CHECK (((jumlah_hilang >= 0) AND (jumlah_hilang <= jumlah)));
ALTER TABLE "serah_unit" ADD CONSTRAINT "serah_unit_jumlah_check" CHECK ((jumlah > 0));
ALTER TABLE "serah_unit" ADD CONSTRAINT "serah_unit_no_bar_key" UNIQUE (no_bar);
ALTER TABLE "serah_unit" ADD CONSTRAINT "serah_unit_pkey" PRIMARY KEY (id);
ALTER TABLE "temuan_sewa" ADD CONSTRAINT "temuan_sewa_biaya_check" CHECK ((biaya >= (0)::numeric));
ALTER TABLE "temuan_sewa" ADD CONSTRAINT "temuan_sewa_golongan_check" CHECK (((golongan)::text = ANY ((ARRAY['lama'::character varying, 'aus'::character varying, 'baru'::character varying, 'hilang'::character varying])::text[])));
ALTER TABLE "temuan_sewa" ADD CONSTRAINT "temuan_sewa_pkey" PRIMARY KEY (id);
ALTER TABLE "foto_sewa" ADD CONSTRAINT "foto_sewa_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['foto'::character varying, 'ttd_petugas'::character varying, 'ttd_penyewa'::character varying])::text[])));
ALTER TABLE "foto_sewa" ADD CONSTRAINT "foto_sewa_pkey" PRIMARY KEY (id);
ALTER TABLE "timesheet_sewa" ADD CONSTRAINT "timesheet_sewa_check" CHECK (((jam_kerja + jam_henti) <= (24)::numeric));
ALTER TABLE "timesheet_sewa" ADD CONSTRAINT "timesheet_sewa_check1" CHECK ((hm_akhir >= hm_awal));
ALTER TABLE "timesheet_sewa" ADD CONSTRAINT "timesheet_sewa_check2" CHECK (((jam_henti = (0)::numeric) OR (sebab IS NOT NULL)));
ALTER TABLE "timesheet_sewa" ADD CONSTRAINT "timesheet_sewa_jam_henti_check" CHECK ((jam_henti >= (0)::numeric));
ALTER TABLE "timesheet_sewa" ADD CONSTRAINT "timesheet_sewa_jam_kerja_check" CHECK ((jam_kerja >= (0)::numeric));
ALTER TABLE "timesheet_sewa" ADD CONSTRAINT "timesheet_sewa_kontrak_unit_id_tanggal_key" UNIQUE (kontrak_unit_id, tanggal);
ALTER TABLE "timesheet_sewa" ADD CONSTRAINT "timesheet_sewa_pkey" PRIMARY KEY (id);
ALTER TABLE "timesheet_sewa" ADD CONSTRAINT "timesheet_sewa_sebab_check" CHECK (((sebab)::text = ANY ((ARRAY['hujan'::character varying, 'rusak'::character varying, 'penyewa'::character varying])::text[])));
ALTER TABLE "tagihan_sewa" ADD CONSTRAINT "tagihan_sewa_check" CHECK ((((status)::text = 'terbit'::text) = (no_faktur IS NOT NULL)));
ALTER TABLE "tagihan_sewa" ADD CONSTRAINT "tagihan_sewa_no_faktur_key" UNIQUE (no_faktur);
ALTER TABLE "tagihan_sewa" ADD CONSTRAINT "tagihan_sewa_pkey" PRIMARY KEY (id);
ALTER TABLE "tagihan_sewa" ADD CONSTRAINT "tagihan_sewa_status_check" CHECK (((status)::text = ANY ((ARRAY['rancangan'::character varying, 'terbit'::character varying])::text[])));
ALTER TABLE "tagihan_sewa_baris" ADD CONSTRAINT "tagihan_sewa_baris_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['sewa'::character varying, 'minimum'::character varying, 'mobilisasi'::character varying, 'demobilisasi'::character varying, 'denda'::character varying, 'ganti'::character varying, 'hilang'::character varying, 'lain'::character varying])::text[])));
ALTER TABLE "tagihan_sewa_baris" ADD CONSTRAINT "tagihan_sewa_baris_pkey" PRIMARY KEY (id);
ALTER TABLE "titipan_sewa" ADD CONSTRAINT "titipan_sewa_arah_check" CHECK (((arah)::text = ANY ((ARRAY['masuk'::character varying, 'pakai'::character varying, 'kembali'::character varying])::text[])));
ALTER TABLE "titipan_sewa" ADD CONSTRAINT "titipan_sewa_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['deposit'::character varying, 'dimuka'::character varying])::text[])));
ALTER TABLE "titipan_sewa" ADD CONSTRAINT "titipan_sewa_jumlah_check" CHECK ((jumlah > (0)::numeric));
ALTER TABLE "titipan_sewa" ADD CONSTRAINT "titipan_sewa_mutasi_id_key" UNIQUE (mutasi_id);
ALTER TABLE "titipan_sewa" ADD CONSTRAINT "titipan_sewa_nomor_key" UNIQUE (nomor);
ALTER TABLE "titipan_sewa" ADD CONSTRAINT "titipan_sewa_pkey" PRIMARY KEY (id);
ALTER TABLE "jadwal_kirim" ADD CONSTRAINT "jadwal_kirim_check" CHECK ((selesai > mulai));
ALTER TABLE "jadwal_kirim" ADD CONSTRAINT "jadwal_kirim_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['kirim'::character varying, 'jemput'::character varying])::text[])));
ALTER TABLE "jadwal_kirim" ADD CONSTRAINT "jadwal_kirim_no_sj_key" UNIQUE (no_sj);
ALTER TABLE "jadwal_kirim" ADD CONSTRAINT "jadwal_kirim_pkey" PRIMARY KEY (id);
ALTER TABLE "jadwal_kirim" ADD CONSTRAINT "jadwal_kirim_status_check" CHECK (((status)::text = ANY ((ARRAY['terjadwal'::character varying, 'selesai'::character varying, 'batal'::character varying])::text[])));
ALTER TABLE "jadwal_kirim" ADD CONSTRAINT "jadwal_kirim_truk_bentrok" EXCLUDE USING gist (truk WITH =, tsrange(mulai, selesai) WITH &&) WHERE (((status)::text <> 'batal'::text));
ALTER TABLE "jadwal_servis" ADD CONSTRAINT "jadwal_servis_check" CHECK (((tiap_jam IS NOT NULL) OR (tiap_km IS NOT NULL) OR (tiap_hari IS NOT NULL)));
ALTER TABLE "jadwal_servis" ADD CONSTRAINT "jadwal_servis_jenis_id_nama_key" UNIQUE (jenis_id, nama);
ALTER TABLE "jadwal_servis" ADD CONSTRAINT "jadwal_servis_pkey" PRIMARY KEY (id);
ALTER TABLE "jadwal_servis" ADD CONSTRAINT "jadwal_servis_tiap_hari_check" CHECK ((tiap_hari > 0));
ALTER TABLE "jadwal_servis" ADD CONSTRAINT "jadwal_servis_tiap_jam_check" CHECK ((tiap_jam > 0));
ALTER TABLE "jadwal_servis" ADD CONSTRAINT "jadwal_servis_tiap_km_check" CHECK ((tiap_km > 0));
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_check" CHECK ((((status)::text = 'selesai'::text) = (selesai IS NOT NULL)));
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_check1" CHECK (((selesai IS NULL) OR (selesai >= mulai)));
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_check2" CHECK (((ditagih = (0)::numeric) OR (((penanggung)::text = 'penyewa'::text) AND (kontrak_unit_id IS NOT NULL) AND (NOT dari_inspeksi) AND ((status)::text <> 'batal'::text))));
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_ditagih_check" CHECK ((ditagih >= (0)::numeric));
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_hour_meter_check" CHECK ((hour_meter >= (0)::numeric));
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['rutin'::character varying, 'perbaikan'::character varying, 'pemeriksaan'::character varying])::text[])));
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_kilometer_check" CHECK ((kilometer >= 0));
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_nomor_key" UNIQUE (nomor);
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_penanggung_check" CHECK (((penanggung)::text = ANY ((ARRAY['pemilik'::character varying, 'penyewa'::character varying])::text[])));
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_pkey" PRIMARY KEY (id);
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_status_check" CHECK (((status)::text = ANY ((ARRAY['buka'::character varying, 'selesai'::character varying, 'batal'::character varying])::text[])));
ALTER TABLE "wo_jadwal" ADD CONSTRAINT "wo_jadwal_pkey" PRIMARY KEY (wo_id, jadwal_id);
ALTER TABLE "wo_suku" ADD CONSTRAINT "wo_suku_nilai_check" CHECK ((nilai >= (0)::numeric));
ALTER TABLE "wo_suku" ADD CONSTRAINT "wo_suku_pkey" PRIMARY KEY (id);
ALTER TABLE "wo_suku" ADD CONSTRAINT "wo_suku_qty_check" CHECK ((qty > (0)::numeric));
ALTER TABLE "wo_suku" ADD CONSTRAINT "wo_suku_qty_dasar_check" CHECK ((qty_dasar > 0));
ALTER TABLE "wo_jasa" ADD CONSTRAINT "wo_jasa_jumlah_check" CHECK ((jumlah > (0)::numeric));
ALTER TABLE "wo_jasa" ADD CONSTRAINT "wo_jasa_metode_check" CHECK (((metode)::text = ANY ((ARRAY['tunai'::character varying, 'transfer'::character varying, 'hutang'::character varying])::text[])));
ALTER TABLE "wo_jasa" ADD CONSTRAINT "wo_jasa_pkey" PRIMARY KEY (id);
ALTER TABLE "ganti_meter" ADD CONSTRAINT "ganti_meter_baru_check" CHECK ((baru >= (0)::numeric));
ALTER TABLE "ganti_meter" ADD CONSTRAINT "ganti_meter_jenis_check" CHECK (((jenis)::text = ANY ((ARRAY['jam'::character varying, 'km'::character varying])::text[])));
ALTER TABLE "ganti_meter" ADD CONSTRAINT "ganti_meter_lama_check" CHECK ((lama >= (0)::numeric));
ALTER TABLE "ganti_meter" ADD CONSTRAINT "ganti_meter_pkey" PRIMARY KEY (id);
ALTER TABLE "bbm_alat" ADD CONSTRAINT "bbm_alat_asal_check" CHECK (((asal)::text = ANY ((ARRAY['penyewa'::character varying, 'stok'::character varying, 'beli'::character varying])::text[])));
ALTER TABLE "bbm_alat" ADD CONSTRAINT "bbm_alat_check" CHECK ((((asal)::text = 'stok'::text) = ((sku IS NOT NULL) AND (qty_dasar IS NOT NULL) AND (cabang IS NOT NULL))));
ALTER TABLE "bbm_alat" ADD CONSTRAINT "bbm_alat_check1" CHECK ((((asal)::text <> 'beli'::text) OR ((nilai > (0)::numeric) AND (metode IS NOT NULL))));
ALTER TABLE "bbm_alat" ADD CONSTRAINT "bbm_alat_liter_check" CHECK ((liter > (0)::numeric));
ALTER TABLE "bbm_alat" ADD CONSTRAINT "bbm_alat_nilai_check" CHECK ((nilai >= (0)::numeric));
ALTER TABLE "bbm_alat" ADD CONSTRAINT "bbm_alat_pkey" PRIMARY KEY (id);
ALTER TABLE "bbm_alat" ADD CONSTRAINT "bbm_alat_qty_dasar_check" CHECK ((qty_dasar > 0));
ALTER TABLE "dimuka_alat" ADD CONSTRAINT "dimuka_alat_nilai_check" CHECK ((nilai >= (0)::numeric));
ALTER TABLE "dimuka_alat" ADD CONSTRAINT "dimuka_alat_pkey" PRIMARY KEY (dokumen_id, bulan);
ALTER TABLE "klaim_alat" ADD CONSTRAINT "klaim_alat_check" CHECK ((((status)::text = 'dibayar'::text) = (jumlah > (0)::numeric)));
ALTER TABLE "klaim_alat" ADD CONSTRAINT "klaim_alat_jumlah_check" CHECK ((jumlah >= (0)::numeric));
ALTER TABLE "klaim_alat" ADD CONSTRAINT "klaim_alat_nomor_key" UNIQUE (nomor);
ALTER TABLE "klaim_alat" ADD CONSTRAINT "klaim_alat_pkey" PRIMARY KEY (id);
ALTER TABLE "klaim_alat" ADD CONSTRAINT "klaim_alat_status_check" CHECK (((status)::text = ANY ((ARRAY['diajukan'::character varying, 'disetujui'::character varying, 'ditolak'::character varying, 'dibayar'::character varying])::text[])));
ALTER TABLE "kunci_buku" ADD CONSTRAINT "kunci_buku_pkey" PRIMARY KEY (entitas);
ALTER TABLE "kunci_buku" ADD CONSTRAINT "kunci_buku_sampai_check" CHECK ((sampai ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text));
ALTER TABLE "barang_masuk" ADD CONSTRAINT "barang_masuk_po_item_id_fkey" FOREIGN KEY (po_item_id) REFERENCES po_loading_items(id) ON DELETE SET NULL;
ALTER TABLE "barang_keluar" ADD CONSTRAINT "barang_keluar_pesanan_baris_id_fkey" FOREIGN KEY (pesanan_baris_id) REFERENCES pesanan_jual_baris(id);
ALTER TABLE "barang_keluar" ADD CONSTRAINT "barang_keluar_shift_id_fkey" FOREIGN KEY (shift_id) REFERENCES cash_opname(id) ON DELETE SET NULL;
ALTER TABLE "surat_jalan_items" ADD CONSTRAINT "surat_jalan_items_surat_jalan_id_fkey" FOREIGN KEY (surat_jalan_id) REFERENCES surat_jalan(id) ON DELETE CASCADE;
ALTER TABLE "po_loading_items" ADD CONSTRAINT "po_loading_items_po_loading_id_fkey" FOREIGN KEY (po_loading_id) REFERENCES po_loading(id) ON DELETE CASCADE;
ALTER TABLE "keuangan" ADD CONSTRAINT "keuangan_akun_kode_fkey" FOREIGN KEY (akun_kode) REFERENCES akun(kode);
ALTER TABLE "biaya_operasional" ADD CONSTRAINT "biaya_operasional_akun_kode_fkey" FOREIGN KEY (akun_kode) REFERENCES akun(kode);
ALTER TABLE "biaya_operasional" ADD CONSTRAINT "biaya_operasional_setoran_id_fkey" FOREIGN KEY (setoran_id) REFERENCES setoran_sales(id);
ALTER TABLE "diskon_request" ADD CONSTRAINT "diskon_request_kontak_id_fkey" FOREIGN KEY (kontak_id) REFERENCES kontak(id) ON DELETE CASCADE;
ALTER TABLE "stok_fisik" ADD CONSTRAINT "stok_fisik_sesi_id_fkey" FOREIGN KEY (sesi_id) REFERENCES stok_fisik_sesi(id) ON DELETE CASCADE;
ALTER TABLE "stok_cabang" ADD CONSTRAINT "stok_cabang_sku_fkey" FOREIGN KEY (sku) REFERENCES inventory(sku) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_pelanggan_id_fkey" FOREIGN KEY (pelanggan_id) REFERENCES kontak(id) ON DELETE SET NULL;
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_pesanan_id_fkey" FOREIGN KEY (pesanan_id) REFERENCES pesanan_jual(id);
ALTER TABLE "faktur_penjualan" ADD CONSTRAINT "faktur_penjualan_proyek_id_fkey" FOREIGN KEY (proyek_id) REFERENCES proyek(id);
ALTER TABLE "produksi_bahan" ADD CONSTRAINT "produksi_bahan_produksi_id_fkey" FOREIGN KEY (produksi_id) REFERENCES produksi(id) ON DELETE CASCADE;
ALTER TABLE "order_franchise_items" ADD CONSTRAINT "order_franchise_items_order_id_fkey" FOREIGN KEY (order_id) REFERENCES order_franchise(id) ON DELETE CASCADE;
ALTER TABLE "akun" ADD CONSTRAINT "akun_induk_fkey" FOREIGN KEY (induk) REFERENCES akun(kode);
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_pembalik_dari_fkey" FOREIGN KEY (pembalik_dari) REFERENCES jurnal(id);
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_akun_kode_fkey" FOREIGN KEY (akun_kode) REFERENCES akun(kode);
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_jurnal_id_fkey" FOREIGN KEY (jurnal_id) REFERENCES jurnal(id);
ALTER TABLE "hutang_bayar" ADD CONSTRAINT "hutang_bayar_hutang_id_fkey" FOREIGN KEY (hutang_id) REFERENCES hutang_supplier(id);
ALTER TABLE "setoran_sales" ADD CONSTRAINT "setoran_sales_jurnal_id_fkey" FOREIGN KEY (jurnal_id) REFERENCES jurnal(id);
ALTER TABLE "verifikasi_transfer" ADD CONSTRAINT "verifikasi_transfer_akun_kode_fkey" FOREIGN KEY (akun_kode) REFERENCES akun(kode);
ALTER TABLE "verifikasi_transfer" ADD CONSTRAINT "verifikasi_transfer_jurnal_id_fkey" FOREIGN KEY (jurnal_id) REFERENCES jurnal(id);
ALTER TABLE "biaya_lampiran" ADD CONSTRAINT "biaya_lampiran_biaya_id_fkey" FOREIGN KEY (biaya_id) REFERENCES biaya_operasional(id) ON DELETE CASCADE;
ALTER TABLE "menu_foto" ADD CONSTRAINT "menu_foto_sku_fkey" FOREIGN KEY (sku) REFERENCES inventory(sku) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "poin_mutasi" ADD CONSTRAINT "poin_mutasi_kontak_id_fkey" FOREIGN KEY (kontak_id) REFERENCES kontak(id) ON DELETE CASCADE;
ALTER TABLE "lokasi_rak" ADD CONSTRAINT "lokasi_rak_bangunan_id_fkey" FOREIGN KEY (bangunan_id) REFERENCES bangunan(id);
ALTER TABLE "stok_rak" ADD CONSTRAINT "stok_rak_lokasi_kode_fkey" FOREIGN KEY (lokasi_kode) REFERENCES lokasi_rak(kode);
ALTER TABLE "rencana_beli" ADD CONSTRAINT "rencana_beli_jenis_id_fkey" FOREIGN KEY (jenis_id) REFERENCES jenis_alat(id);
ALTER TABLE "pembelian_alat" ADD CONSTRAINT "pembelian_alat_rencana_id_fkey" FOREIGN KEY (rencana_id) REFERENCES rencana_beli(id);
ALTER TABLE "pembelian_alat_baris" ADD CONSTRAINT "pembelian_alat_baris_jenis_id_fkey" FOREIGN KEY (jenis_id) REFERENCES jenis_alat(id);
ALTER TABLE "pembelian_alat_baris" ADD CONSTRAINT "pembelian_alat_baris_pembelian_id_fkey" FOREIGN KEY (pembelian_id) REFERENCES pembelian_alat(id);
ALTER TABLE "alat" ADD CONSTRAINT "alat_baris_id_fkey" FOREIGN KEY (baris_id) REFERENCES pembelian_alat_baris(id);
ALTER TABLE "alat" ADD CONSTRAINT "alat_jenis_id_fkey" FOREIGN KEY (jenis_id) REFERENCES jenis_alat(id);
ALTER TABLE "pinjaman_alat" ADD CONSTRAINT "pinjaman_alat_pembelian_id_fkey" FOREIGN KEY (pembelian_id) REFERENCES pembelian_alat(id);
ALTER TABLE "angsuran_alat" ADD CONSTRAINT "angsuran_alat_pinjaman_id_fkey" FOREIGN KEY (pinjaman_id) REFERENCES pinjaman_alat(id);
ALTER TABLE "penyusutan_alat" ADD CONSTRAINT "penyusutan_alat_alat_id_fkey" FOREIGN KEY (alat_id) REFERENCES alat(id);
ALTER TABLE "dokumen_alat" ADD CONSTRAINT "dokumen_alat_alat_id_fkey" FOREIGN KEY (alat_id) REFERENCES alat(id);
ALTER TABLE "proyek" ADD CONSTRAINT "proyek_kontak_id_fkey" FOREIGN KEY (kontak_id) REFERENCES kontak(id);
ALTER TABLE "pindai_alat" ADD CONSTRAINT "pindai_alat_alat_id_fkey" FOREIGN KEY (alat_id) REFERENCES alat(id);
ALTER TABLE "pindai_alat" ADD CONSTRAINT "pindai_alat_proyek_id_fkey" FOREIGN KEY (proyek_id) REFERENCES proyek(id);
ALTER TABLE "satuan_barang" ADD CONSTRAINT "satuan_barang_sku_fkey" FOREIGN KEY (sku) REFERENCES inventory(sku) ON DELETE CASCADE;
ALTER TABLE "harga_tingkat" ADD CONSTRAINT "harga_tingkat_sku_fkey" FOREIGN KEY (sku) REFERENCES inventory(sku) ON DELETE CASCADE;
ALTER TABLE "harga_khusus" ADD CONSTRAINT "harga_khusus_kontak_id_fkey" FOREIGN KEY (kontak_id) REFERENCES kontak(id) ON DELETE CASCADE;
ALTER TABLE "harga_khusus" ADD CONSTRAINT "harga_khusus_proyek_id_fkey" FOREIGN KEY (proyek_id) REFERENCES proyek(id) ON DELETE CASCADE;
ALTER TABLE "harga_khusus" ADD CONSTRAINT "harga_khusus_sku_fkey" FOREIGN KEY (sku) REFERENCES inventory(sku) ON DELETE CASCADE;
ALTER TABLE "harga_pabrik" ADD CONSTRAINT "harga_pabrik_sku_fkey" FOREIGN KEY (sku) REFERENCES inventory(sku) ON DELETE CASCADE;
ALTER TABLE "pesanan_jual" ADD CONSTRAINT "pesanan_jual_kontak_id_fkey" FOREIGN KEY (kontak_id) REFERENCES kontak(id);
ALTER TABLE "pesanan_jual" ADD CONSTRAINT "pesanan_jual_proyek_id_fkey" FOREIGN KEY (proyek_id) REFERENCES proyek(id);
ALTER TABLE "pesanan_jual_baris" ADD CONSTRAINT "pesanan_jual_baris_pesanan_id_fkey" FOREIGN KEY (pesanan_id) REFERENCES pesanan_jual(id) ON DELETE CASCADE;
ALTER TABLE "sertifikat_material" ADD CONSTRAINT "sertifikat_material_barang_masuk_id_fkey" FOREIGN KEY (barang_masuk_id) REFERENCES barang_masuk(id) ON DELETE CASCADE;
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_kontak_id_fkey" FOREIGN KEY (kontak_id) REFERENCES kontak(id);
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_pesanan_id_fkey" FOREIGN KEY (pesanan_id) REFERENCES pesanan_jual(id);
ALTER TABLE "kontrak_sewa" ADD CONSTRAINT "kontrak_sewa_proyek_id_fkey" FOREIGN KEY (proyek_id) REFERENCES proyek(id);
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_alat_id_fkey" FOREIGN KEY (alat_id) REFERENCES alat(id);
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_kontrak_id_fkey" FOREIGN KEY (kontrak_id) REFERENCES kontrak_sewa(id);
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_operator_id_fkey" FOREIGN KEY (operator_id) REFERENCES operator_alat(id);
ALTER TABLE "kontrak_unit" ADD CONSTRAINT "kontrak_unit_pengganti_dari_fkey" FOREIGN KEY (pengganti_dari) REFERENCES kontrak_unit(id);
ALTER TABLE "adendum_sewa" ADD CONSTRAINT "adendum_sewa_kontrak_id_fkey" FOREIGN KEY (kontrak_id) REFERENCES kontrak_sewa(id);
ALTER TABLE "serah_terima" ADD CONSTRAINT "serah_terima_kontrak_id_fkey" FOREIGN KEY (kontrak_id) REFERENCES kontrak_sewa(id);
ALTER TABLE "serah_unit" ADD CONSTRAINT "serah_unit_kontrak_unit_id_fkey" FOREIGN KEY (kontrak_unit_id) REFERENCES kontrak_unit(id);
ALTER TABLE "serah_unit" ADD CONSTRAINT "serah_unit_serah_id_fkey" FOREIGN KEY (serah_id) REFERENCES serah_terima(id);
ALTER TABLE "temuan_sewa" ADD CONSTRAINT "temuan_sewa_serah_unit_id_fkey" FOREIGN KEY (serah_unit_id) REFERENCES serah_unit(id);
ALTER TABLE "timesheet_sewa" ADD CONSTRAINT "timesheet_sewa_kontrak_unit_id_fkey" FOREIGN KEY (kontrak_unit_id) REFERENCES kontrak_unit(id);
ALTER TABLE "tagihan_sewa" ADD CONSTRAINT "tagihan_sewa_kontrak_id_fkey" FOREIGN KEY (kontrak_id) REFERENCES kontrak_sewa(id);
ALTER TABLE "tagihan_sewa_baris" ADD CONSTRAINT "tagihan_sewa_baris_kontrak_unit_id_fkey" FOREIGN KEY (kontrak_unit_id) REFERENCES kontrak_unit(id);
ALTER TABLE "tagihan_sewa_baris" ADD CONSTRAINT "tagihan_sewa_baris_tagihan_id_fkey" FOREIGN KEY (tagihan_id) REFERENCES tagihan_sewa(id) ON DELETE CASCADE;
ALTER TABLE "titipan_sewa" ADD CONSTRAINT "titipan_sewa_kontrak_id_fkey" FOREIGN KEY (kontrak_id) REFERENCES kontrak_sewa(id);
ALTER TABLE "jadwal_kirim" ADD CONSTRAINT "jadwal_kirim_kontrak_id_fkey" FOREIGN KEY (kontrak_id) REFERENCES kontrak_sewa(id);
ALTER TABLE "jadwal_servis" ADD CONSTRAINT "jadwal_servis_jenis_id_fkey" FOREIGN KEY (jenis_id) REFERENCES jenis_alat(id) ON DELETE CASCADE;
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_alat_id_fkey" FOREIGN KEY (alat_id) REFERENCES alat(id);
ALTER TABLE "perintah_kerja" ADD CONSTRAINT "perintah_kerja_kontrak_unit_id_fkey" FOREIGN KEY (kontrak_unit_id) REFERENCES kontrak_unit(id);
ALTER TABLE "wo_jadwal" ADD CONSTRAINT "wo_jadwal_jadwal_id_fkey" FOREIGN KEY (jadwal_id) REFERENCES jadwal_servis(id) ON DELETE CASCADE;
ALTER TABLE "wo_jadwal" ADD CONSTRAINT "wo_jadwal_wo_id_fkey" FOREIGN KEY (wo_id) REFERENCES perintah_kerja(id) ON DELETE CASCADE;
ALTER TABLE "wo_suku" ADD CONSTRAINT "wo_suku_wo_id_fkey" FOREIGN KEY (wo_id) REFERENCES perintah_kerja(id);
ALTER TABLE "wo_jasa" ADD CONSTRAINT "wo_jasa_wo_id_fkey" FOREIGN KEY (wo_id) REFERENCES perintah_kerja(id);
ALTER TABLE "ganti_meter" ADD CONSTRAINT "ganti_meter_alat_id_fkey" FOREIGN KEY (alat_id) REFERENCES alat(id);
ALTER TABLE "bbm_alat" ADD CONSTRAINT "bbm_alat_alat_id_fkey" FOREIGN KEY (alat_id) REFERENCES alat(id);
ALTER TABLE "dimuka_alat" ADD CONSTRAINT "dimuka_alat_dokumen_id_fkey" FOREIGN KEY (dokumen_id) REFERENCES dokumen_alat(id) ON DELETE CASCADE;
ALTER TABLE "klaim_alat" ADD CONSTRAINT "klaim_alat_alat_id_fkey" FOREIGN KEY (alat_id) REFERENCES alat(id);
ALTER TABLE "klaim_alat" ADD CONSTRAINT "klaim_alat_dokumen_id_fkey" FOREIGN KEY (dokumen_id) REFERENCES dokumen_alat(id);

CREATE INDEX IF NOT EXISTS angsuran_alat_tempo_idx ON angsuran_alat USING btree (jatuh_tempo) WHERE (dibayar_pada IS NULL);
CREATE INDEX IF NOT EXISTS barang_keluar_pesanan_idx ON barang_keluar USING btree (pesanan_baris_id) WHERE (pesanan_baris_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS barang_keluar_shift_idx ON barang_keluar USING btree (shift_id) WHERE (shift_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS barang_keluar_trx_id_idx ON barang_keluar USING btree (trx_id);
CREATE INDEX IF NOT EXISTS barang_masuk_faktur_jual_idx ON barang_masuk USING btree (faktur_jual) WHERE (faktur_jual IS NOT NULL);
CREATE INDEX IF NOT EXISTS bbm_alat_alat_idx ON bbm_alat USING btree (alat_id, tanggal);
CREATE INDEX IF NOT EXISTS biaya_lampiran_biaya_idx ON biaya_lampiran USING btree (biaya_id);
CREATE UNIQUE INDEX IF NOT EXISTS biaya_operasional_no_biaya_key ON biaya_operasional USING btree (no_biaya) WHERE (no_biaya IS NOT NULL);
CREATE INDEX IF NOT EXISTS biaya_operasional_username_idx ON biaya_operasional USING btree (username, status);
CREATE UNIQUE INDEX IF NOT EXISTS cash_opname_satu_shift_buka ON cash_opname USING btree (created_by) WHERE ((status)::text = 'buka'::text);
CREATE INDEX IF NOT EXISTS dokumen_alat_alat_idx ON dokumen_alat USING btree (alat_id);
CREATE INDEX IF NOT EXISTS faktur_penjualan_status_idx ON faktur_penjualan USING btree (status) WHERE ((status)::text <> 'lunas'::text);
CREATE INDEX IF NOT EXISTS faktur_penjualan_tanggal_idx ON faktur_penjualan USING btree (tanggal DESC);
CREATE INDEX IF NOT EXISTS foto_sewa_ref_idx ON foto_sewa USING btree (ref_id);
CREATE INDEX IF NOT EXISTS ganti_meter_alat_idx ON ganti_meter USING btree (alat_id);
CREATE INDEX IF NOT EXISTS harga_khusus_sku_idx ON harga_khusus USING btree (sku, kontak_id);
CREATE INDEX IF NOT EXISTS harga_pabrik_sku_idx ON harga_pabrik USING btree (sku, supplier, berlaku_sejak DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS hutang_bayar_hutang_idx ON hutang_bayar USING btree (hutang_id);
CREATE INDEX IF NOT EXISTS jadwal_kirim_mulai_idx ON jadwal_kirim USING btree (mulai);
CREATE INDEX IF NOT EXISTS jurnal_entitas_tanggal_idx ON jurnal USING btree (entitas, tanggal);
CREATE INDEX IF NOT EXISTS jurnal_referensi_idx ON jurnal USING btree (referensi);
CREATE INDEX IF NOT EXISTS jurnal_baris_akun_idx ON jurnal_baris USING btree (akun_kode);
CREATE INDEX IF NOT EXISTS jurnal_baris_jurnal_idx ON jurnal_baris USING btree (jurnal_id);
CREATE INDEX IF NOT EXISTS jurnal_baris_sales_idx ON jurnal_baris USING btree (sales) WHERE (sales IS NOT NULL);
CREATE INDEX IF NOT EXISTS keuangan_referensi_idx ON keuangan USING btree (referensi) WHERE (referensi IS NOT NULL);
CREATE INDEX IF NOT EXISTS klaim_alat_alat_idx ON klaim_alat USING btree (alat_id);
CREATE INDEX IF NOT EXISTS kontrak_sewa_kontak_idx ON kontrak_sewa USING btree (kontak_id);
CREATE INDEX IF NOT EXISTS kontrak_sewa_status_idx ON kontrak_sewa USING btree (status, mulai);
CREATE INDEX IF NOT EXISTS kontrak_unit_alat_idx ON kontrak_unit USING btree (alat_id, mulai);
CREATE INDEX IF NOT EXISTS kontrak_unit_kontrak_idx ON kontrak_unit USING btree (kontrak_id);
CREATE INDEX IF NOT EXISTS lokasi_rak_bangunan_idx ON lokasi_rak USING btree (bangunan_id, lorong, rak, tingkat);
CREATE INDEX IF NOT EXISTS order_franchise_franchise_idx ON order_franchise USING btree (franchise, tanggal DESC);
CREATE INDEX IF NOT EXISTS order_franchise_status_idx ON order_franchise USING btree (status);
CREATE INDEX IF NOT EXISTS order_franchise_items_order_idx ON order_franchise_items USING btree (order_id);
CREATE INDEX IF NOT EXISTS pembelian_alat_baris_idx ON pembelian_alat_baris USING btree (pembelian_id);
CREATE INDEX IF NOT EXISTS perintah_kerja_alat_idx ON perintah_kerja USING btree (alat_id, mulai DESC);
CREATE INDEX IF NOT EXISTS perintah_kerja_kontrak_idx ON perintah_kerja USING btree (kontrak_unit_id) WHERE (kontrak_unit_id IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS perintah_kerja_satu_terbuka ON perintah_kerja USING btree (alat_id) WHERE ((status)::text = 'buka'::text);
CREATE INDEX IF NOT EXISTS pesanan_jual_baris_idx ON pesanan_jual_baris USING btree (pesanan_id);
CREATE INDEX IF NOT EXISTS pesanan_tahan_cabang_idx ON pesanan_tahan USING btree (cabang, dibuat_pada);
CREATE INDEX IF NOT EXISTS pindai_alat_terakhir_idx ON pindai_alat USING btree (alat_id, pada DESC);
CREATE INDEX IF NOT EXISTS piutang_mutasi_faktur_idx ON piutang_mutasi USING btree (no_faktur, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS piutang_mutasi_pembalik_dari_key ON piutang_mutasi USING btree (pembalik_dari) WHERE (pembalik_dari IS NOT NULL);
CREATE INDEX IF NOT EXISTS poin_mutasi_kontak_idx ON poin_mutasi USING btree (kontak_id);
CREATE INDEX IF NOT EXISTS produksi_tanggal_idx ON produksi USING btree (tanggal DESC);
CREATE INDEX IF NOT EXISTS produksi_bahan_produksi_idx ON produksi_bahan USING btree (produksi_id);
CREATE UNIQUE INDEX IF NOT EXISTS promo_kode_unik ON promo USING btree (upper((kode)::text)) WHERE (kode IS NOT NULL);
CREATE INDEX IF NOT EXISTS resep_biaya_menu_idx ON resep_biaya USING btree (menu_sku);
CREATE INDEX IF NOT EXISTS resep_items_menu_idx ON resep_items USING btree (menu_sku);
CREATE INDEX IF NOT EXISTS retur_barang_no_faktur_idx ON retur_barang USING btree (no_faktur);
CREATE INDEX IF NOT EXISTS saldo_awal_jenis_idx ON saldo_awal USING btree (jenis, dibuat_pada DESC);
CREATE INDEX IF NOT EXISTS serah_terima_kontrak_idx ON serah_terima USING btree (kontrak_id);
CREATE INDEX IF NOT EXISTS serah_unit_kontrak_unit_idx ON serah_unit USING btree (kontrak_unit_id);
CREATE INDEX IF NOT EXISTS serah_unit_serah_idx ON serah_unit USING btree (serah_id);
CREATE INDEX IF NOT EXISTS sertifikat_material_masuk_idx ON sertifikat_material USING btree (barang_masuk_id);
CREATE INDEX IF NOT EXISTS setoran_sales_sales_idx ON setoran_sales USING btree (sales);
CREATE INDEX IF NOT EXISTS setoran_sales_status_idx ON setoran_sales USING btree (divisi, status);
CREATE UNIQUE INDEX IF NOT EXISTS stok_fisik_sesi_pembalik_dari_key ON stok_fisik_sesi USING btree (pembalik_dari) WHERE (pembalik_dari IS NOT NULL);
CREATE INDEX IF NOT EXISTS stok_rak_lokasi_idx ON stok_rak USING btree (lokasi_kode);
CREATE INDEX IF NOT EXISTS tagihan_sewa_kontrak_idx ON tagihan_sewa USING btree (kontrak_id, sampai);
CREATE UNIQUE INDEX IF NOT EXISTS tagihan_sewa_satu_rancangan ON tagihan_sewa USING btree (kontrak_id) WHERE ((status)::text = 'rancangan'::text);
CREATE INDEX IF NOT EXISTS tagihan_sewa_baris_tagihan_idx ON tagihan_sewa_baris USING btree (tagihan_id);
CREATE INDEX IF NOT EXISTS tagihan_sewa_baris_unit_idx ON tagihan_sewa_baris USING btree (kontrak_unit_id);
CREATE INDEX IF NOT EXISTS temuan_sewa_serah_idx ON temuan_sewa USING btree (serah_unit_id);
CREATE INDEX IF NOT EXISTS titipan_sewa_faktur_idx ON titipan_sewa USING btree (no_faktur) WHERE (no_faktur IS NOT NULL);
CREATE INDEX IF NOT EXISTS titipan_sewa_kontrak_idx ON titipan_sewa USING btree (kontrak_id);
CREATE INDEX IF NOT EXISTS wo_jadwal_jadwal_idx ON wo_jadwal USING btree (jadwal_id);
CREATE INDEX IF NOT EXISTS wo_jasa_wo_idx ON wo_jasa USING btree (wo_id);
CREATE INDEX IF NOT EXISTS wo_suku_wo_idx ON wo_suku USING btree (wo_id);

CREATE OR REPLACE FUNCTION cek_akun_posting()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM akun WHERE kode = NEW.akun_kode AND posting AND aktif) THEN
    RAISE EXCEPTION 'Akun % bukan akun posting aktif', NEW.akun_kode;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION cek_jurnal_seimbang()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  d numeric; k numeric; n int;
BEGIN
  SELECT COALESCE(SUM(debit),0), COALESCE(SUM(kredit),0), COUNT(*) INTO d, k, n
  FROM jurnal_baris WHERE jurnal_id = NEW.id;
  IF n < 2 THEN
    RAISE EXCEPTION 'Jurnal % harus punya minimal 2 baris', NEW.no_jurnal;
  END IF;
  IF d <> k THEN
    RAISE EXCEPTION 'Jurnal % tidak seimbang: debit % <> kredit %', NEW.no_jurnal, d, k;
  END IF;
  RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION stok_fisik_tak_boleh_diubah()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  RAISE EXCEPTION 'Riwayat Stock Balancing tidak bisa diubah atau dihapus. Batalkan dengan catatan pembalik.';
END
$function$
;
CREATE OR REPLACE FUNCTION tolak_ubah_jurnal()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Jurnal tidak boleh diubah atau dihapus. Gunakan jurnal pembalik.';
END $function$
;
CREATE CONSTRAINT TRIGGER jurnal_seimbang AFTER INSERT ON jurnal DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cek_jurnal_seimbang();
CREATE OR REPLACE TRIGGER jurnal_tetap BEFORE DELETE OR UPDATE ON jurnal FOR EACH ROW EXECUTE FUNCTION tolak_ubah_jurnal();
CREATE OR REPLACE TRIGGER jurnal_baris_akun_posting BEFORE INSERT ON jurnal_baris FOR EACH ROW EXECUTE FUNCTION cek_akun_posting();
CREATE OR REPLACE TRIGGER jurnal_baris_tetap BEFORE DELETE OR UPDATE ON jurnal_baris FOR EACH ROW EXECUTE FUNCTION tolak_ubah_jurnal();
CREATE OR REPLACE TRIGGER stok_fisik_jaga BEFORE DELETE OR UPDATE ON stok_fisik FOR EACH ROW EXECUTE FUNCTION stok_fisik_tak_boleh_diubah();

ALTER TABLE "adendum_sewa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "akun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "angsuran_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "armada" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bangunan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "barang_keluar" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "barang_masuk" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "barang_rusak" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bbm_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "biaya_lampiran" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "biaya_operasional" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cash_opname" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dimuka_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "diskon_request" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dokumen_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "faktur_penjualan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "foto_sewa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ganti_meter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "harga_khusus" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "harga_pabrik" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "harga_tingkat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hutang_bayar" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hutang_supplier" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "identitas_perusahaan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "jadwal_kirim" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "jadwal_servis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "jenis_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "jurnal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "jurnal_baris" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "keuangan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "klaim_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kontak" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kontrak_sewa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kontrak_unit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kunci_buku" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "langganan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lokasi_rak" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "master_cabang" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "menu_foto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mutasi_barang" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "nomor_urut" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notif_sistem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "operator_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_franchise" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_franchise_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "otp_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pembelian_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pembelian_alat_baris" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pengaturan_perusahaan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "penyusutan_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "perintah_kerja" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pesanan_jual" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pesanan_jual_baris" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pesanan_tahan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pindai_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pinjaman_alat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "piutang_mutasi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "po_loading" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "po_loading_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "poin_mutasi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "produksi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "produksi_bahan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "promo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "proyek" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rencana_beli" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "resep_biaya" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "resep_header" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "resep_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "retur_barang" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saldo_awal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "satuan_barang" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "serah_terima" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "serah_unit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sertifikat_material" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "setoran_sales" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stok_cabang" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stok_fisik" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stok_fisik_sesi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stok_rak" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "surat_jalan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "surat_jalan_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tagihan_sewa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tagihan_sewa_baris" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "target_komisi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "temuan_sewa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "timesheet_sewa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "titipan_sewa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "verifikasi_transfer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wo_jadwal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wo_jasa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wo_suku" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow read master_cabang" ON "master_cabang" AS PERMISSIVE FOR SELECT TO public USING (true);

-- Data acuan
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-0000', 'ASET', 'ASET', 'D', NULL, 'Aset', NULL, false, 100, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1000', 'Kas & Setara Kas', 'ASET', 'D', '1-0000', 'Aset Lancar', 'KAS', false, 110, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1100', 'Kas Tunai', 'ASET', 'D', '1-1000', 'Aset Lancar', 'KAS', true, 111, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1200', 'Bank', 'ASET', 'D', '1-1000', 'Aset Lancar', 'KAS', true, 112, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1300', 'Kas QRIS / E-Wallet', 'ASET', 'D', '1-1000', 'Aset Lancar', 'KAS', true, 113, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1350', 'Kas Belum Disetor (Penjual)', 'ASET', 'D', '1-0000', 'Aset Lancar', 'KAS', true, 114, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1400', 'Piutang Usaha', 'ASET', 'D', '1-0000', 'Aset Lancar', 'OPERASI', true, 120, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1500', 'Persediaan Barang', 'ASET', 'D', '1-0000', 'Aset Lancar', 'OPERASI', true, 130, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1510', 'Persediaan Bahan Baku', 'ASET', 'D', '1-0000', 'Aset Lancar', 'OPERASI', true, 131, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1600', 'PPN Masukan', 'ASET', 'D', '1-0000', 'Aset Lancar', 'OPERASI', true, 140, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1700', 'Uang Muka & Biaya Dibayar Dimuka', 'ASET', 'D', '1-0000', 'Aset Lancar', 'OPERASI', true, 150, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-1750', 'PPh 23 Dibayar Dimuka', 'ASET', 'D', '1-0000', 'Aset Lancar', 'OPERASI', true, 155, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-2100', 'Peralatan & Mesin', 'ASET', 'D', '1-0000', 'Aset Tetap', 'INVESTASI', true, 210, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-2150', 'Alat Disewakan', 'ASET', 'D', '1-0000', 'Aset Tetap', 'INVESTASI', true, 215, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-2200', 'Kendaraan', 'ASET', 'D', '1-0000', 'Aset Tetap', 'INVESTASI', true, 220, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('1-2900', 'Akumulasi Penyusutan', 'ASET', 'K', '1-0000', 'Aset Tetap', 'INVESTASI', true, 290, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-0000', 'KEWAJIBAN', 'KEWAJIBAN', 'K', NULL, 'Kewajiban', NULL, false, 300, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-1100', 'Hutang Usaha', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 310, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-1200', 'PPN Keluaran', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 320, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-1250', 'Pajak Restoran (PB1)', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 325, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-1300', 'Hutang Refund Pelanggan', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 330, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-1400', 'Hutang Gaji & Beban', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 340, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-1500', 'Hutang Reimburse Karyawan', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 341, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-1600', 'Uang Titipan Penyewa', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 345, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-1650', 'Sewa Diterima Dimuka', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Lancar', 'OPERASI', true, 346, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-2100', 'Pinjaman Bank', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Jangka Panjang', 'PENDANAAN', true, 410, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('2-2200', 'Hutang Pembelian Alat', 'KEWAJIBAN', 'K', '2-0000', 'Kewajiban Jangka Panjang', 'PENDANAAN', true, 420, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('3-0000', 'EKUITAS', 'EKUITAS', 'K', NULL, 'Ekuitas', NULL, false, 500, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('3-1000', 'Modal Pemilik', 'EKUITAS', 'K', '3-0000', 'Ekuitas', 'PENDANAAN', true, 510, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('3-2000', 'Prive Pemilik', 'EKUITAS', 'D', '3-0000', 'Ekuitas', 'PENDANAAN', true, 520, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('3-3000', 'Laba Ditahan', 'EKUITAS', 'K', '3-0000', 'Ekuitas', 'PENDANAAN', true, 530, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-0000', 'PENDAPATAN', 'PENDAPATAN', 'K', NULL, 'Pendapatan', NULL, false, 600, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-1100', 'Penjualan Kasir (POS)', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 610, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-1200', 'Penjualan Faktur (Grosir)', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 620, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-1300', 'Penjualan Franchise', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 630, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-1400', 'Pendapatan Ongkos Kirim', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 640, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-1500', 'Pendapatan Biaya Layanan', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 645, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-1600', 'Pendapatan Sewa Alat', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 646, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-1650', 'Pendapatan Mobilisasi & Operator', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 647, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-1700', 'Pendapatan Denda & Ganti Rugi', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Usaha', 'OPERASI', true, 648, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-2100', 'Retur Penjualan', 'PENDAPATAN', 'D', '4-0000', 'Pengurang Pendapatan', 'OPERASI', true, 650, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-2200', 'Potongan Penjualan', 'PENDAPATAN', 'D', '4-0000', 'Pengurang Pendapatan', 'OPERASI', true, 660, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-9000', 'Pendapatan Lain-lain', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Lain', 'OPERASI', true, 690, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('4-9100', 'Laba atau Rugi Pelepasan Alat', 'PENDAPATAN', 'K', '4-0000', 'Pendapatan Lain', 'INVESTASI', true, 695, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('5-0000', 'BEBAN', 'BEBAN', 'D', NULL, 'Beban', NULL, false, 700, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('5-1100', 'Harga Pokok Penjualan', 'BEBAN', 'D', '5-0000', 'Harga Pokok Penjualan', 'OPERASI', true, 710, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('5-1200', 'Selisih Persediaan', 'BEBAN', 'D', '5-0000', 'Harga Pokok Penjualan', 'OPERASI', true, 720, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('5-1300', 'Kerugian Barang Rusak', 'BEBAN', 'D', '5-0000', 'Harga Pokok Penjualan', 'OPERASI', true, 730, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('5-1500', 'Barang Dipakai Sendiri & Bonus', 'BEBAN', 'D', '5-0000', 'Harga Pokok Penjualan', 'OPERASI', true, 735, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('5-1400', 'Overhead Produksi Dibebankan', 'BEBAN', 'K', '5-0000', 'Harga Pokok Penjualan', 'OPERASI', true, 740, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-1100', 'Beban Gaji & Upah', 'BEBAN', 'D', '5-0000', 'Beban Operasional', 'OPERASI', true, 810, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-1200', 'Beban Sewa', 'BEBAN', 'D', '5-0000', 'Beban Operasional', 'OPERASI', true, 820, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-1300', 'Beban Listrik, Air & Internet', 'BEBAN', 'D', '5-0000', 'Beban Operasional', 'OPERASI', true, 830, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-1400', 'Beban Transportasi & Pengiriman', 'BEBAN', 'D', '5-0000', 'Beban Operasional', 'OPERASI', true, 840, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-1500', 'Beban Pemasaran', 'BEBAN', 'D', '5-0000', 'Beban Operasional', 'OPERASI', true, 850, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-1600', 'Beban Perlengkapan & ATK', 'BEBAN', 'D', '5-0000', 'Beban Operasional', 'OPERASI', true, 860, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-1700', 'Beban Pemeliharaan', 'BEBAN', 'D', '5-0000', 'Beban Operasional', 'OPERASI', true, 870, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-1800', 'Beban Penyusutan', 'BEBAN', 'D', '5-0000', 'Beban Operasional', 'OPERASI', true, 880, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-1900', 'Beban Operasional Lain', 'BEBAN', 'D', '5-0000', 'Beban Operasional', 'OPERASI', true, 890, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-2100', 'Selisih Kas', 'BEBAN', 'D', '5-0000', 'Beban Lain', 'OPERASI', true, 910, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-2200', 'Beban Administrasi Bank', 'BEBAN', 'D', '5-0000', 'Beban Lain', 'OPERASI', true, 920, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO akun (kode, nama, tipe, saldo_normal, induk, kelompok, arus_kas, posting, urutan, aktif) VALUES ('6-2300', 'Beban Bunga', 'BEBAN', 'D', '5-0000', 'Beban Lain', 'OPERASI', true, 930, true) ON CONFLICT (kode) DO NOTHING;
INSERT INTO pengaturan_perusahaan (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
INSERT INTO langganan (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
INSERT INTO jenis_alat (nama, awalan, pola, wajib_k3, wajib_lisensi) VALUES
  ('Excavator', 'EXC', 'unit', true, true),
  ('Dump Truck', 'DTR', 'unit', true, true),
  ('Forklift', 'FKL', 'unit', true, true),
  ('Molen', 'MLN', 'unit', false, false),
  ('Genset', 'GST', 'unit', false, false),
  ('Jack Hammer', 'JHM', 'unit', false, false),
  ('Bor', 'BOR', 'unit', false, false),
  ('Truk Kargo', 'TRK', 'unit', false, false),
  ('Scaffolding', 'SCF', 'jumlah', false, false)
ON CONFLICT DO NOTHING;
UPDATE jenis_alat SET tarif_satuan = 'jam', dengan_operator = true WHERE wajib_k3 AND pola = 'unit' AND tarif IS NULL AND tarif_satuan = 'hari';
INSERT INTO jadwal_servis (jenis_id, nama, tiap_jam) SELECT j.id, 'Servis ' || t.jam || ' jam', t.jam FROM jenis_alat j CROSS JOIN (VALUES (250), (500), (1000), (2000)) AS t(jam) WHERE j.awalan IN ('EXC', 'GST') AND j.pola = 'unit' AND NOT EXISTS (SELECT 1 FROM jadwal_servis);

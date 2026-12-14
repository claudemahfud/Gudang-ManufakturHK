// ============================================================
// PAKET LANGGANAN & BATAS ADMINISTRATOR — tanpa impor server,
// dipakai middleware (Edge), API, dan tampilan.
// ============================================================
import { ROLE_MEKANIK, type ModeUsaha } from './mode';

export const MODE_LABEL: Record<ModeUsaha, string> = {
  MANUFAKTUR: 'Manufaktur',
  FNB: 'Food & Beverages',
  UMKM: 'Gudang UMKM',
  SEWA: 'Persewaan Alat & Material',
};

export const MODES = Object.keys(MODE_LABEL) as ModeUsaha[];

export interface Fitur {
  id: string;
  label: string;
  mode: ModeUsaha[];
  /** Awalan halaman dan API milik fitur ini. */
  jalur: string[];
}

const M: ModeUsaha = 'MANUFAKTUR';
const F: ModeUsaha = 'FNB';
const U: ModeUsaha = 'UMKM';
const S: ModeUsaha = 'SEWA';

export const FITUR: Fitur[] = [
  { id: 'promo', label: 'Promo, Kupon & Poin', mode: [F], jalur: ['/promo', '/api/fnb/promo', '/api/pos/promo'] },
  { id: 'resep', label: 'Resep & Kalkulator HPP', mode: [F], jalur: ['/kalkulator-hpp', '/api/fnb/hpp'] },
  { id: 'produksi', label: 'Produksi Dapur', mode: [F], jalur: ['/produksi-dapur', '/api/fnb/produksi'] },
  { id: 'franchise', label: 'Franchise (Order & Monitor)', mode: [F], jalur: ['/order-franchise', '/monitor-franchise', '/api/franchise'] },
  { id: 'po-loading', label: 'PO Loading', mode: [M], jalur: ['/po-loading', '/api/po-loading'] },
  { id: 'ekspedisi', label: 'Ekspedisi & Surat Jalan', mode: [M], jalur: ['/expedisi', '/surat-jalan', '/api/armada', '/api/surat-jalan'] },
  {
    id: 'salesman', label: 'Salesman (Diskon, Monitor, Target)', mode: [M],
    jalur: ['/pengajuan-diskon', '/monitor-salesman', '/target-komisi', '/api/pengajuan-diskon', '/api/target-komisi'],
  },
  { id: 'alat', label: 'Alat Sewa (Unit, Servis, Rencana Beli, Angsuran)', mode: [S], jalur: ['/alat', '/servis', '/templat', '/api/alat', '/api/servis', '/api/templat'] },
  // /api/sewa/beranda dan /api/sewa/foto tidak termasuk: Beranda dan foto servis tetap terbuka tanpa fitur ini
  { id: 'sewa', label: 'Sewa Alat (Kontrak, Tagihan, Pengiriman)', mode: [S], jalur: ['/sewa', '/jadwal-kirim', '/api/sewa/kontrak', '/api/sewa/kalender', '/api/sewa/pilihan', '/api/sewa/operator', '/api/sewa/jadwal', '/api/sewa/tagihan', '/api/sewa/rekap'] },
  { id: 'rak', label: 'Rak, Opname Rak & QR', mode: [S], jalur: ['/rak', '/api/rak'] },
  { id: 'mutasi', label: 'Mutasi Antar Cabang', mode: [M, F, S], jalur: ['/mutasi-barang', '/api/mutasi-barang'] },
  { id: 'akuntansi', label: 'Akuntansi (Jurnal, Neraca, Laporan)', mode: [M, F, S], jalur: ['/jurnal', '/neraca', '/laporan-keuangan', '/api/akuntansi'] },
  { id: 'hutang-piutang', label: 'Hutang & Piutang', mode: [M, F, U, S], jalur: ['/hutang', '/piutang', '/api/hutang', '/api/piutang'] },
  { id: 'laporan', label: 'Laporan Penjualan', mode: [M, F, U, S], jalur: ['/laporan-penjualan', '/api/laporan/penjualan', '/api/laporan-umkm'] },
  { id: 'kas', label: 'Uang & Pengeluaran', mode: [U, S], jalur: ['/uang', '/pengeluaran', '/api/uang', '/api/pengeluaran'] },
  { id: 'balancing', label: 'Stock Balancing', mode: [U], jalur: ['/stock-balancing', '/api/stock-balancing'] },
];

export const fiturMode = (mode: ModeUsaha) => FITUR.filter((f) => f.mode.includes(mode));

const berawalan = (jalur: string, awalan: string) => jalur === awalan || jalur.startsWith(`${awalan}/`);

export function fiturDariJalur(jalur: string): Fitur | undefined {
  return FITUR.find((f) => f.jalur.some((a) => berawalan(jalur, a)));
}

// ---------- Paket & masa aktif ----------

export interface Paket {
  id: string;
  nama: string;
  /** Fitur yang AKTIF di paket ini; fitur lain milik mode itu terkunci. */
  fitur: string[];
}
export type DaftarPaket = Partial<Record<ModeUsaha, Paket[]>>;
/** paket: id paket, '' = tanpa paket (semua terbuka), 'TUTUP' = mode tidak dilanggan. sampai: hari terakhir berlaku. */
export type PaketAktif = Partial<Record<ModeUsaha, { paket: string; sampai: string | null }>>;

export const HARI_PERINGATAN = 7;

/** Tanggal hari ini (YYYY-MM-DD) waktu Indonesia Barat. */
export const hariIni = (sekarang = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(sekarang);

export const sisaHari = (sampai: string, kini = hariIni()) => Math.round((Date.parse(sampai) - Date.parse(kini)) / 86_400_000);

/**
 * Daftar kunci yang berlaku hari ini:
 * MODE:m (ditutup), FITUR:m:id (di luar paket), BACA:m (masa habis, baca saja), SEGERA:m:n (sisa n hari).
 */
export function kunciEfektif(paket: DaftarPaket, aktif: PaketAktif, kini = hariIni()): string[] {
  const kunci: string[] = [];
  for (const m of MODES) {
    const a = aktif[m];
    if (!a) continue;
    if (a.paket === 'TUTUP') {
      kunci.push(`MODE:${m}`);
      continue;
    }
    const p = paket[m]?.find((x) => x.id === a.paket);
    if (p) for (const f of fiturMode(m)) if (!p.fitur.includes(f.id)) kunci.push(`FITUR:${m}:${f.id}`);
    if (a.sampai) {
      const sisa = sisaHari(a.sampai, kini);
      if (sisa < 0) kunci.push(`BACA:${m}`);
      else if (sisa <= HARI_PERINGATAN) kunci.push(`SEGERA:${m}:${sisa}`);
    }
  }
  return kunci;
}

const modeSah = (m: unknown): m is ModeUsaha => MODES.includes(m as ModeUsaha);

/**
 * Alasan permintaan ditolak oleh paket, atau null bila boleh.
 * `divisiAkun` dari database (pasti); `modeAktif` dari cookie perangkat (hanya pengarah tampilan).
 * Bila mode tidak diketahui, fitur / baca-saja hanya berlaku jika terkunci di semua mode terkait.
 */
export function ditolakPaket(kunci: readonly string[], jalur: string, divisiAkun?: string | null, modeAktif?: string | null, metode = 'GET'): string | null {
  if (!kunci.length || berawalan(jalur, '/api/profile') || berawalan(jalur, '/profile')) return null;
  for (const m of [divisiAkun, modeAktif]) {
    if (modeSah(m) && kunci.includes(`MODE:${m}`)) return `Mode ${MODE_LABEL[m]} belum aktif di paket Anda. Hubungi Administrator.`;
  }
  const mode = modeSah(divisiAkun) ? divisiAkun : modeSah(modeAktif) ? modeAktif : null;
  const calon = mode ? [mode] : MODES;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(metode) && calon.every((m) => kunci.includes(`BACA:${m}`))) {
    return 'Masa langganan sudah habis. Data masih bisa dilihat, tetapi tidak bisa diubah. Hubungi Administrator.';
  }
  const fitur = fiturDariJalur(jalur);
  const terkait = fitur ? calon.filter((m) => fitur.mode.includes(m)) : [];
  return fitur && terkait.length && terkait.every((m) => kunci.includes(`FITUR:${m}:${fitur.id}`))
    ? `Fitur ${fitur.label} belum aktif di paket Anda. Hubungi Administrator.`
    : null;
}

// ---------- Validasi isian Administrator ----------

const teks = (v: unknown, maks: number) => (typeof v === 'string' ? v.trim().slice(0, maks) : '');

const tanggalSah = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

export function rapikanPaket(input: unknown): DaftarPaket | null {
  const hasil: DaftarPaket = {};
  for (const m of MODES) {
    const daftar = (input as Record<string, unknown> | null)?.[m] ?? [];
    if (!Array.isArray(daftar) || daftar.length > 10) return null;
    const rapi = daftar.map((p) => ({
      id: String(p?.id ?? ''),
      nama: teks(p?.nama, 40),
      fitur: fiturMode(m).map((f) => f.id).filter((id) => Array.isArray(p?.fitur) && p.fitur.includes(id)),
    }));
    const unik = (nilai: string[]) => new Set(nilai).size === nilai.length;
    if (rapi.some((p) => !/^[a-z0-9-]{1,24}$/.test(p.id) || !p.nama)) return null;
    if (!unik(rapi.map((p) => p.id)) || !unik(rapi.map((p) => p.nama.toLowerCase()))) return null;
    hasil[m] = rapi;
  }
  return hasil;
}

// ---------- Membership (pembeli langganan) ----------

// Alamat tiap member: hikimori.com/<slug>. Slug dari nama usaha: huruf kecil, spasi dibuang, hanya
// huruf, angka, titik, minus, garis bawah (karakter lain tidak aman di URL).
const SLUG_TERLARANG = new Set([
  'api', 'admin', 'login', 'pos', 'select-mode', 'forgot-password', 'dashboard', 'profile', 'inventory', 'users', 'logs',
  'barang-keluar', 'barang-masuk', 'barang-rusak', 'biaya-operasional', 'cabang', 'cash-opname', 'expedisi', 'hutang', 'jurnal',
  'kalkulator-hpp', 'keuangan', 'kontak', 'laporan-keuangan', 'laporan-operasional', 'laporan-penjualan', 'laporan-rusak-retur',
  'monitor-franchise', 'monitor-salesman', 'mutasi-barang', 'neraca', 'order-franchise', 'pengajuan-diskon', 'pengaturan-perusahaan',
  'pengeluaran', 'penjualan', 'piutang', 'po-loading', 'produk-terjual', 'produksi-dapur', 'profil-usaha', 'promo', 'retur-barang',
  'saldo-awal', 'setoran', 'stock-balancing', 'stok-kritis', 'suplier', 'supplier', 'surat-jalan', 'target-komisi', 'uang',
  'sewa', 'alat', 'servis', 'rak', 'jadwal-kirim', 'templat', 'pindai', 'proyek',
  '_next', 'static', 'public', 'favicon.ico', 'robots.txt', 'sitemap.xml', 'manifest.webmanifest',
]);

export function buatSlug(namaUsaha: string): string {
  return String(namaUsaha).toLowerCase().replace(/[^a-z0-9._-]/g, '').replace(/^[._-]+/, '').slice(0, 60);
}

const BERKAS_STATIS = /\.(png|jpe?g|svg|webp|ico|gif|json|webmanifest|js|css|map|txt|xml|woff2?)$/i;

export const slugTerlarang = (slug: string) => !slug || SLUG_TERLARANG.has(slug) || /^\.+$/.test(slug) || BERKAS_STATIS.test(slug);

/**
 * Pisahkan awalan slug member dari jalur: "/tokomaju/sales" -> { slug: "tokomaju", rest: "/sales" }.
 * Jalur API, nama halaman bawaan, dan berkas statis tidak pernah dianggap slug.
 */
export function uraiJalur(pathname: string): { slug: string | null; rest: string } {
  const m = /^\/([^/]+)(\/.*)?$/.exec(pathname);
  if (!m || slugTerlarang(m[1])) return { slug: null, rest: pathname };
  return { slug: m[1], rest: m[2] || '/' };
}

/**
 * Kunci paket SATU member (dari barisnya di membership): mode lain tertutup, paket + masa aktif
 * mengikuti kunciEfektif. Paket kosong = semua fitur mode itu terbuka.
 */
export function kunciMember(m: { mode: ModeUsaha; paket: string; sampai: string | null }, katalog: DaftarPaket, kini = hariIni()): string[] {
  const aktif: PaketAktif = { [m.mode]: { paket: m.paket, sampai: m.sampai } };
  const lain = MODES.filter((x) => x !== m.mode).map((x) => `MODE:${x}`);
  return [...lain, ...kunciEfektif(katalog, aktif, kini)];
}

export type GolonganMasa = 'habis' | 'segera' | 'aman' | 'tanpa';

/** Keadaan masa langganan satu member: habis, segera (sisa <= HARI_PERINGATAN), aman, atau tanpa batas. */
export function golonganMasa(sampai: string | null, kini = hariIni()): GolonganMasa {
  if (!sampai) return 'tanpa';
  const sisa = sisaHari(sampai, kini);
  return sisa < 0 ? 'habis' : sisa <= HARI_PERINGATAN ? 'segera' : 'aman';
}

/**
 * Tanggal berakhir baru sesudah perpanjang `bulan` bulan. Dihitung dari tanggal akhir bila masih berlaku,
 * dari hari ini bila sudah habis atau tanpa batas. Tanggal 29-31 dipangkas ke akhir bulan tujuan.
 */
export function perpanjangTanggal(sampai: string | null, bulan: number, kini = hariIni()): string {
  const dasar = sampai && sampai >= kini ? sampai : kini;
  const [t, b, h] = dasar.split('-').map(Number);
  const tujuan = b - 1 + bulan;
  const akhirBulan = new Date(Date.UTC(t, tujuan + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t, tujuan, Math.min(h, akhirBulan))).toISOString().slice(0, 10);
}

/** Teks bebas untuk sel CSV: awalan = + - @ (juga tab/CR) dilumpuhkan agar Excel tidak menjalankannya sebagai rumus. */
export const amanCsv = (teks: string) => (/^[=+\-@\t\r]/.test(teks) ? `'${teks}` : teks);

/** Pesan WhatsApp untuk pemilik usaha member agar memperpanjang langganan. */
export function pesanIngatMember(p: { pemilik: string; namaUsaha: string; sampai: string; sisa: number }): string {
  const keadaan =
    p.sisa < 0 ? `sudah berakhir ${-p.sisa} hari lalu (${p.sampai})`
    : p.sisa === 0 ? `berakhir hari ini (${p.sampai})`
    : `berakhir ${p.sisa} hari lagi (${p.sampai})`;
  return `Halo ${p.pemilik || 'Bapak/Ibu'},\nLangganan aplikasi ${p.namaUsaha} ${keadaan}.\nHubungi kami bila ingin memperpanjang agar semua fitur tetap bisa dipakai. Terima kasih.`;
}

export interface Member {
  namaUsaha: string;
  pemilik: string;
  hp: string;
  mode: ModeUsaha;
  paket: string;
  mulai: string | null;
  sampai: string | null;
  alamat: string;
  catatan: string;
}

export function rapikanMember(input: unknown, paket: DaftarPaket): { data: Member } | { galat: string } {
  const b = (input ?? {}) as Record<string, unknown>;
  const namaUsaha = teks(b.namaUsaha, 80);
  if (!namaUsaha) return { galat: 'Nama usaha wajib diisi' };
  if (!modeSah(b.mode)) return { galat: 'Pilih mode' };
  const id = teks(b.paket, 24);
  if (id && !paket[b.mode]?.some((p) => p.id === id)) return { galat: 'Paket tidak ada untuk mode ini' };
  const mulai = b.mulai || null;
  const sampai = b.sampai || null;
  if ((mulai && !tanggalSah(mulai)) || (sampai && !tanggalSah(sampai))) return { galat: 'Tanggal tidak sah' };
  if (mulai && sampai && String(sampai) < String(mulai)) return { galat: 'Tanggal berakhir mendahului tanggal mulai' };
  const alamat = teks(b.alamat, 200);
  // alamat ditampilkan sebagai tautan: hanya http(s)
  if (alamat && !/^https?:\/\//i.test(alamat)) return { galat: 'Alamat aplikasi harus diawali https://' };
  return {
    data: {
      namaUsaha, mode: b.mode, paket: id, alamat,
      pemilik: teks(b.pemilik, 80), hp: teks(b.hp, 30), catatan: teks(b.catatan, 300),
      mulai: mulai as string | null, sampai: sampai as string | null,
    },
  };
}

// ---------- Akun ----------

const PIMPINAN = ['Direktur Utama', 'Manager', 'Manager Umum', 'Finance & Accounting'];
const OPERASIONAL = [
  ...PIMPINAN,
  'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang', 'Kepala Expedisi', 'Staff Expedisi',
  'Salesman', 'Sales Canvas', 'Sales Motoris', 'Admin Salesman', 'Staff Admin Salesman',
  'Agen', 'Sales Agent', 'Admin Agen', 'Staff Admin Agen',
];

const PERSEWAAN = [...PIMPINAN, 'Kepala Gudang', 'Wakil Gudang', 'Staff Gudang', ROLE_MEKANIK, 'Kepala Expedisi', 'Staff Expedisi', 'Salesman', 'Admin Salesman'];

export const PILIHAN_MODE = ['ALL', 'MANUFAKTUR', 'FNB', 'UMKM', 'SEWA'] as const;
export type PilihanMode = (typeof PILIHAN_MODE)[number];

export function rolePerMode(mode: PilihanMode): string[] {
  if (mode === 'UMKM') return ['Pengelola UMKM'];
  if (mode === 'SEWA') return PERSEWAAN;
  return mode === 'ALL' ? PIMPINAN : OPERASIONAL;
}

/** Alasan role dan divisi tidak cocok untuk Mode Persewaan, atau null bila cocok. */
export function galatRoleSewa(role: string, divisi: string): string | null {
  if (role === ROLE_MEKANIK && divisi !== 'SEWA') return 'Role Mekanik hanya untuk Mode Persewaan';
  if (divisi === 'SEWA' && !PERSEWAAN.includes(role)) return `Role ${role} tidak dipakai di Mode Persewaan`;
  return null;
}

// ---------- Administrator ----------

// Administrator mengendalikan akun & paket; tidak membuka data usaha sama sekali (tolak secara bawaan).
const IZIN_ADMIN = ['/admin', '/api/admin', '/api/users', '/api/profile'];

export function ruteAdminDiizinkan(pathname: string): boolean {
  if (!pathname.startsWith('/api/') && /\.(png|jpe?g|svg|webp|ico|json|webmanifest|js|css|txt|woff2?)$/i.test(pathname)) return true;
  return IZIN_ADMIN.some((a) => berawalan(pathname, a));
}

export interface AkunOwner {
  username: string;
  sandi: string;
  email: string | null;
}

/** Akun Owner usaha dari formulir member. data null = kolom akun dikosongkan (dibuat nanti). */
export function rapikanOwner(input: unknown, nama: string): { data: AkunOwner | null } | { galat: string } {
  const b = (input ?? {}) as Record<string, unknown>;
  const isi = (v: unknown) => (typeof v === 'string' ? v : '');
  const username = isi(b.ownerUsername).trim().toLowerCase();
  const sandi = isi(b.ownerSandi);
  const email = isi(b.ownerEmail).trim().toLowerCase();
  if (!username && !sandi && !email) return { data: null };
  if (!nama) return { galat: 'Nama owner wajib diisi' };
  if (!/^[a-z0-9._-]{3,50}$/.test(username)) return { galat: 'Username owner 3-50 karakter: huruf kecil, angka, titik, minus, garis bawah' };
  if (sandi.length < 6 || sandi.length > 128) return { galat: 'Sandi owner harus 6-128 karakter' };
  if (email && (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { galat: 'Email owner tidak sah' };
  return { data: { username, sandi, email: email || null } };
}

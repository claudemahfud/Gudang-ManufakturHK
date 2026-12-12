'use client';

import { useEffect, useState } from 'react';
import { Download, MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { exportToCsv } from '@/shared/lib/export';
import { amanCsv, buatSlug, golonganMasa, HARI_PERINGATAN, MODE_LABEL, MODES, pesanIngatMember, sisaHari, type Member } from '@/shared/lib/langganan';
import { nomorWa } from '@/shared/lib/tagih';
import { PanelBackup } from './TabBackup';
import PanelMember from './PanelMember';
import PanduanSupabase from './PanduanSupabase';
import { isian, kartu, kirim, label, tombol, tombolGaris, type Pesan, type Pusat } from './umum';

type Baris = Member & { id: number; slug: string; dbInfo: string; dbTersambung: boolean; batasAkun: number | null };
type Isian = Member & { id?: number; slug?: string; dbInfo?: string; dbTersambung?: boolean; dbUrl?: string; dbHapus?: boolean; batasAkun?: number | null; ownerUsername?: string; ownerSandi?: string; ownerEmail?: string };

const KOSONG: Isian = { namaUsaha: '', pemilik: '', hp: '', mode: 'MANUFAKTUR', paket: '', mulai: null, sampai: null, alamat: '', catatan: '' };

type Filter = 'semua' | 'aman' | 'segera' | 'habis' | 'tanpadb';
const RINGKAS: [Filter, string, string][] = [
  ['semua', 'Semua member', 'bg-white text-slate-900'],
  ['aman', 'Aktif aman', 'bg-emerald-50 text-emerald-900'],
  ['segera', `Habis ≤ ${HARI_PERINGATAN} hari`, 'bg-amber-50 text-amber-900'],
  ['habis', 'Sudah habis', 'bg-red-50 text-red-900'],
  ['tanpadb', 'Supabase belum tersambung', 'bg-slate-50 text-slate-800'],
];

function statusMasa(sampai: string | null) {
  if (!sampai) return { teks: 'Tanpa batas', warna: 'bg-slate-100 text-slate-800' };
  const sisa = sisaHari(sampai);
  if (sisa < 0) return { teks: 'Habis', warna: 'bg-red-100 text-red-900' };
  if (sisa <= HARI_PERINGATAN) return { teks: sisa === 0 ? 'Habis hari ini' : `Sisa ${sisa} hari`, warna: 'bg-amber-100 text-amber-900' };
  return { teks: 'Aktif', warna: 'bg-emerald-100 text-emerald-900' };
}

export default function TabMember({ pusat, beri, muatUlang }: { pusat: Pusat; beri: Pesan; muatUlang: () => void }) {
  const [daftar, setDaftar] = useState<Baris[] | null>(null);
  const [form, setForm] = useState<Isian | null>(null);
  const [cari, setCari] = useState('');
  const [filter, setFilter] = useState<Filter>('semua');
  const [sibuk, setSibuk] = useState(false);

  const muat = async () => {
    const j = await kirim('/api/admin/membership', 'GET');
    if (j.success) setDaftar(j.data as Baris[]);
    else beri(j.message || 'Gagal memuat member', false);
  };

  useEffect(() => {
    // pengambilan data awal; setState terjadi sesudah await
    // eslint-disable-next-line react-hooks/set-state-in-effect
    muat();
    // sekali saat tab dibuka
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const jalankan = async (url: string, method: string, body?: unknown) => {
    setSibuk(true);
    const j = await kirim(url, method, body);
    setSibuk(false);
    beri(j.message || (j.success ? 'Disimpan' : 'Gagal'), j.success);
    if (j.success) {
      setForm(null);
      await muat();
      muatUlang();
    }
  };

  const paketMode = (m: Member['mode']) => pusat.paket[m] ?? [];
  const namaPaket = (m: Baris) => (m.paket ? paketMode(m.mode).find((p) => p.id === m.paket)?.nama ?? 'Paket dihapus' : 'Tanpa paket');
  const ubah = (isi: Partial<Isian>) => setForm((f) => (f ? { ...f, ...isi } : f));
  const teks = (kunci: 'namaUsaha' | 'pemilik' | 'hp' | 'alamat' | 'catatan', judul: string, lain?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className={label}>
      {judul}
      <input value={form![kunci]} onChange={(e) => ubah({ [kunci]: e.target.value })} autoComplete="off" className={isian} {...lain} />
    </label>
  );
  const q = cari.trim().toLowerCase();
  const cocokFilter = (m: Baris) =>
    filter === 'semua' || (filter === 'tanpadb' ? !m.dbTersambung : golonganMasa(m.sampai) === filter);
  const tampil = daftar?.filter((m) => cocokFilter(m) && (!q || `${m.namaUsaha} ${m.pemilik} ${m.hp}`.toLowerCase().includes(q)));
  const hitung = (f: Filter) => daftar?.filter((m) => (f === 'semua' ? true : f === 'tanpadb' ? !m.dbTersambung : golonganMasa(m.sampai) === f)).length ?? 0;

  const perpanjang = async (m: Baris, bulan: number) => {
    setSibuk(true);
    const j = await kirim('/api/admin/membership', 'PATCH', { id: m.id, bulan });
    setSibuk(false);
    beri(j.message || (j.success ? 'Diperpanjang' : 'Gagal'), j.success);
    if (j.success) {
      await muat();
      muatUlang();
    }
  };

  // Mengikuti saringan dan pencarian yang tampil; tanpa sambungan database (hanya ya/tidak)
  const ekspor = () =>
    exportToCsv({
      filename: 'daftar-member',
      data: tampil ?? [],
      columns: [
        { header: 'Nama usaha', accessor: (m) => amanCsv(m.namaUsaha) },
        { header: 'Pemilik', accessor: (m) => amanCsv(m.pemilik) },
        { header: 'HP', accessor: (m) => amanCsv(m.hp) },
        { header: 'Mode', accessor: (m) => MODE_LABEL[m.mode] },
        { header: 'Paket', accessor: (m) => amanCsv(namaPaket(m)) },
        { header: 'Mulai', accessor: (m) => m.mulai },
        { header: 'Berlaku sampai', accessor: (m) => m.sampai },
        { header: 'Status', accessor: (m) => statusMasa(m.sampai).teks },
        { header: 'Alamat', accessor: (m) => `/${m.slug}` },
        { header: 'Supabase tersambung', accessor: (m) => (m.dbTersambung ? 'Ya' : 'Tidak') },
        { header: 'Batas akun', accessor: (m) => m.batasAkun ?? 'Tanpa batas' },
        { header: 'Catatan', accessor: (m) => amanCsv(m.catatan) },
      ],
    });

  // wa.me gratis: pesan siap kirim ke pemilik; tanpa nomor, Administrator memilih kontak sendiri
  const ingatkan = (m: Baris) => {
    if (!m.sampai) return;
    const teksWa = pesanIngatMember({ pemilik: m.pemilik, namaUsaha: m.namaUsaha, sampai: m.sampai, sisa: sisaHari(m.sampai) });
    window.open(`https://wa.me/${nomorWa(m.hp)}?text=${encodeURIComponent(teksWa)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <>
      <div role="group" aria-label="Saring member" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {RINGKAS.map(([f, judul, warna]) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-xl border px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${filter === f ? 'border-violet-700 ring-1 ring-violet-700' : 'border-slate-200'} ${warna}`}
          >
            <span className="block text-xl font-extrabold leading-tight">{hitung(f)}</span>
            <span className="block text-[11px] font-semibold">{judul}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="Cari usaha, pemilik, atau HP"
          aria-label="Cari member"
          className={`${isian} mt-0 sm:w-72`}
        />
        <div className="flex gap-2">
          <button type="button" disabled={!tampil?.length} className={`${tombolGaris} flex items-center gap-1.5`} onClick={ekspor}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Ekspor CSV
          </button>
          <button type="button" className={`${tombol} flex items-center gap-1.5`} onClick={() => setForm({ ...KOSONG })}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Tambah Member
          </button>
        </div>
      </div>

      {form && (
        <form
          className={`${kartu} space-y-3`}
          onSubmit={(e) => {
            e.preventDefault();
            jalankan('/api/admin/membership', form.id ? 'PUT' : 'POST', form);
          }}
        >
          <h2 className="text-sm font-extrabold">{form.id ? 'Edit member' : 'Tambah member'}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teks('namaUsaha', 'Nama usaha', { required: true, maxLength: 80 })}
            <label className={label}>
              Mode
              <select value={form.mode} onChange={(e) => ubah({ mode: e.target.value as Member['mode'], paket: '' })} className={isian}>
                {MODES.map((m) => (
                  <option key={m} value={m}>{MODE_LABEL[m]}</option>
                ))}
              </select>
            </label>
            <label className={label}>
              Paket
              <select value={form.paket} onChange={(e) => ubah({ paket: e.target.value })} className={isian}>
                <option value="">Tanpa paket</option>
                {paketMode(form.mode).map((p) => (
                  <option key={p.id} value={p.id}>{p.nama}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>
                Mulai
                <input type="date" value={form.mulai ?? ''} onChange={(e) => ubah({ mulai: e.target.value || null })} className={isian} />
              </label>
              <label className={label}>
                Berlaku sampai
                <input type="date" value={form.sampai ?? ''} min={form.mulai ?? undefined} onChange={(e) => ubah({ sampai: e.target.value || null })} className={isian} />
              </label>
            </div>
            <label className={label}>
              Batas akun aktif (kosong = tanpa batas)
              <input type="number" min={1} max={100000} value={form.batasAkun ?? ''} onChange={(e) => ubah({ batasAkun: e.target.value ? Number(e.target.value) : null })} className={isian} />
            </label>
            {teks('alamat', 'Domain member (opsional)', { type: 'url', placeholder: 'https://', maxLength: 200 })}
            {teks('catatan', 'Catatan', { maxLength: 300 })}
          </div>
          <p className="text-xs text-slate-600">
            Alamat di domain utama: <strong>/{buatSlug(form.namaUsaha) || '...'}</strong> (halaman: /{buatSlug(form.namaUsaha) || '...'}/dashboard, /sales, dan seterusnya). Nama usaha juga menjadi Nama Perusahaan di profil member. Mengubah nama usaha mengubah alamat: pengguna member perlu login ulang.
          </p>
          <fieldset className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <legend className="px-1 text-xs font-extrabold">Akun Owner usaha</legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {teks('pemilik', 'Nama owner', { maxLength: 80, required: !!(form.ownerUsername || form.ownerSandi) })}
              {teks('hp', 'No. telepon', { type: 'tel', maxLength: 30 })}
              {(!form.id || !form.dbTersambung) && (
                <>
                  <label className={label}>
                    Email
                    <input type="email" value={form.ownerEmail ?? ''} onChange={(e) => ubah({ ownerEmail: e.target.value })} maxLength={100} autoComplete="off" className={isian} />
                  </label>
                  <label className={label}>
                    Username
                    <input value={form.ownerUsername ?? ''} onChange={(e) => ubah({ ownerUsername: e.target.value.toLowerCase() })} pattern="[a-z0-9._\-]{3,50}" title="3-50 karakter: huruf kecil, angka, titik, minus, garis bawah" maxLength={50} autoComplete="off" spellCheck={false} className={isian} />
                  </label>
                  <label className={label}>
                    Sandi (minimal 6 karakter)
                    <input type="password" value={form.ownerSandi ?? ''} onChange={(e) => ubah({ ownerSandi: e.target.value })} minLength={6} maxLength={128} autoComplete="new-password" className={isian} />
                  </label>
                </>
              )}
            </div>
            <p className="mt-2 text-xs text-slate-600">
              {!form.id || !form.dbTersambung
                ? 'Akun ini berperan Direktur Utama dan disimpan di database usaha tersebut, jadi Supabase di bawah wajib diisi. Email dipakai untuk lupa sandi. Kosongkan email, username, dan sandi bila akunnya dibuat nanti.'
                : 'Username, sandi, dan email akun diubah di bagian "Database dan akun" di bawah formulir ini.'}
            </p>
          </fieldset>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <h3 className="text-xs font-extrabold">Database Supabase {form.namaUsaha}</h3>
            <PanduanSupabase key={form.id ?? 'baru'} terbuka={!form.dbTersambung} />
            <p className="mt-1 text-xs text-slate-600">
              {form.dbTersambung && !form.dbHapus ? `Tersambung: ${form.dbInfo}. Isi kolom di bawah hanya untuk menggantinya.` : 'Belum tersambung.'}
            </p>
            <label className={`${label} mt-2`}>
              Connection string Supabase
              <input
                type="password"
                value={form.dbUrl ?? ''}
                onChange={(e) => ubah({ dbUrl: e.target.value, dbHapus: false })}
                placeholder="postgresql://postgres.xxxx:sandi@aws-0-....pooler.supabase.com:6543/postgres"
                autoComplete="off"
                spellCheck={false}
                className={isian}
              />
            </label>
            {form.dbTersambung && (
              <label className="mt-2 flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" checked={!!form.dbHapus} onChange={(e) => ubah({ dbHapus: e.target.checked, dbUrl: '' })} />
                Putuskan sambungan Supabase
              </label>
            )}
            <p className="mt-2 text-xs text-slate-600">Disimpan terenkripsi dan tidak pernah ditampilkan lagi. Sambungan diuji saat disimpan; database kosong langsung dibuatkan tabel.</p>
          </div>
          {form.id && form.dbTersambung && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <PanelBackup beri={beri} muatUlang={muatUlang} memberId={form.id} judul={`Backup data ${form.namaUsaha}`} nama={`milik ${form.namaUsaha}`} />
            </div>
          )}
          <div className="flex gap-2">
            <button type="submit" disabled={sibuk} className={tombol}>{sibuk ? 'Menyimpan...' : 'Simpan'}</button>
            <button type="button" className={tombolGaris} onClick={() => setForm(null)}>Batal</button>
          </div>
        </form>
      )}

      {form?.id && form.dbTersambung && (
        <PanelMember key={form.id} beri={beri} muatUlang={muatUlang} pusat={pusat} member={{ id: form.id, nama: form.namaUsaha, mode: form.mode }} />
      )}

      <section aria-label="Daftar membership" className={kartu}>
        {!tampil ? (
          <p className="text-sm text-slate-600">Memuat...</p>
        ) : !tampil.length ? (
          <p className="text-sm text-slate-600">{q || filter !== 'semua' ? 'Tidak ada member yang cocok.' : 'Belum ada member.'}</p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {tampil.map((m) => {
              const s = statusMasa(m.sampai);
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
                      {m.namaUsaha}
                      <span className={`rounded-md px-1.5 py-0.5 text-[11px] ${s.warna}`}>{s.teks}</span>
                    </p>
                    <p className="text-xs text-slate-600">
                      {[m.pemilik, m.hp, MODE_LABEL[m.mode], namaPaket(m), m.sampai && `s.d. ${m.sampai}`].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-xs text-slate-600">
                      Alamat: <a href={`/${m.slug}/login`} target="_blank" rel="noreferrer" className="font-semibold text-violet-800 underline">/{m.slug}</a>
                      {m.dbTersambung ? '' : ' · database belum tersambung'}
                    </p>
                    {(m.alamat || m.catatan) && (
                      <p className="break-all text-xs text-slate-600">
                        {m.alamat && <a href={m.alamat} target="_blank" rel="noreferrer" className="mr-2 font-semibold text-violet-800 underline">{m.alamat}</a>}
                        {m.catatan}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label={`Perpanjang ${m.namaUsaha}`}
                      disabled={sibuk}
                      value=""
                      onChange={(e) => {
                        const bulan = Number(e.target.value);
                        if (bulan && window.confirm(`Perpanjang ${m.namaUsaha} ${bulan} bulan?`)) perpanjang(m, bulan);
                      }}
                      className={`${tombolGaris} bg-white`}
                    >
                      <option value="">Perpanjang...</option>
                      {[1, 3, 6, 12].map((b) => (
                        <option key={b} value={b}>+{b} bulan</option>
                      ))}
                    </select>
                    {m.sampai && golonganMasa(m.sampai) !== 'aman' && (
                      <button type="button" className={`${tombolGaris} flex items-center gap-1 border-emerald-300 text-emerald-800 hover:bg-emerald-50`} aria-label={`Ingatkan ${m.namaUsaha} lewat WhatsApp`} onClick={() => ingatkan(m)}>
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> Ingatkan
                      </button>
                    )}
                    <button type="button" disabled={sibuk} className={`${tombolGaris} flex items-center gap-1`} aria-label={`Edit ${m.namaUsaha}`} onClick={() => setForm({ ...m })}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={sibuk}
                      className={`${tombolGaris} flex items-center gap-1 border-red-300 text-red-800 hover:bg-red-50`}
                      aria-label={`Hapus ${m.namaUsaha}`}
                      onClick={() => {
                        if (window.confirm(`Hapus member "${m.namaUsaha}" dari daftar? Tidak bisa dibatalkan.`)) {
                          jalankan(`/api/admin/membership?id=${m.id}`, 'DELETE');
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Hapus
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

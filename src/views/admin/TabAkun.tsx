'use client';

import { useCallback, useEffect, useState } from 'react';
import { MODE_LABEL, PILIHAN_MODE, rolePerMode, type PilihanMode } from '@/shared/lib/langganan';
import type { ModeUsaha } from '@/shared/lib/mode';
import { isian, kartu, kirim, label, tombol, tombolGaris, type Pesan, type Pusat } from './umum';

interface Akun {
  username: string;
  namaLengkap: string;
  role: string;
  aktif: boolean;
  divisiAssigned: string | null;
  cabang: string | null;
}

const namaMode = (m: string | null) => (m && m in MODE_LABEL ? MODE_LABEL[m as keyof typeof MODE_LABEL] : 'Semua Mode');

/** `member`: kelola akun SATU member (database miliknya) dari Edit member; tanpa itu = akun database utama. */
export default function TabAkun({ pusat, beri, muatUlang, member }: { pusat: Pusat; beri: Pesan; muatUlang: () => void; member?: { id: number; mode: ModeUsaha } }) {
  const dasar = member ? `/api/admin/membership/${member.id}/akun` : '/api/users';
  const [akun, setAkun] = useState<Akun[] | null>(null);
  const [mode, setMode] = useState<PilihanMode | ''>('');
  const [role, setRole] = useState('');
  const [nama, setNama] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [cabang, setCabang] = useState('Pusat');
  const [sibuk, setSibuk] = useState(false);
  const [gantiSandi, setGantiSandi] = useState<string | null>(null);
  const [sandiBaru, setSandiBaru] = useState('');
  const [batas, setBatas] = useState(pusat.batasAkun ? String(pusat.batasAkun) : '');

  const muat = useCallback(async () => {
    const j = await kirim(dasar, 'GET');
    if (j.success) setAkun(j.data as Akun[]);
    else beri(j.message || 'Gagal memuat akun', false);
  }, [beri, dasar]);

  useEffect(() => {
    // pengambilan data awal; setState terjadi sesudah await
    // eslint-disable-next-line react-hooks/set-state-in-effect
    muat();
    // sekali saat tab dibuka
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const jalankan = async (url: string, method: string, body: unknown, berhasil: string) => {
    setSibuk(true);
    const j = await kirim(url, method, body);
    setSibuk(false);
    beri(j.success ? berhasil : j.message || 'Gagal', j.success);
    if (j.success) {
      await muat();
      muatUlang();
    }
    return j.success;
  };

  const tambah = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await jalankan(
      dasar, 'POST',
      { username, namaLengkap: nama.trim(), role, password, divisiAssigned: mode, cabang },
      `Akun @${username.trim().toLowerCase()} dibuat`
    );
    if (ok) {
      setMode('');
      setRole('');
      setNama('');
      setUsername('');
      setPassword('');
      setCabang('Pusat');
    }
  };

  const daftarRole = mode ? rolePerMode(mode) : [];
  const alamat = (a: Akun) => `${dasar}/${encodeURIComponent(a.username)}`;
  // Member hanya punya satu mode: pimpinan (Semua Mode) dan operasional mode itu; kunci paket pusat tidak berlaku
  const modeTerbuka = PILIHAN_MODE.filter((m) => (member ? m === 'ALL' || m === member.mode : !pusat.kunci.includes(`MODE:${m}`)));

  return (
    <>
      {!member && (
        <form
          className={`${kartu} flex flex-wrap items-end gap-2`}
          onSubmit={(e) => {
            e.preventDefault();
            jalankan('/api/admin/pusat', 'PUT', { batasAkun: batas ? Number(batas) : null }, 'Batas akun disimpan');
          }}
        >
          <label className={label}>
            Batas akun aktif (kosong = tanpa batas, terpakai {pusat.akunAktif})
            <input type="number" min={1} max={10000} value={batas} onChange={(e) => setBatas(e.target.value)} className={isian} />
          </label>
          <button type="submit" disabled={sibuk} className={tombol}>Simpan batas</button>
        </form>
      )}

      <form onSubmit={tambah} className={`${kartu} space-y-3`}>
        <h2 className="text-sm font-extrabold">Tambah akun</h2>
        <fieldset>
          <legend className={label}>1. Mode</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {modeTerbuka.map((m) => (
              <label key={m} className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-bold focus-within:ring-2 focus-within:ring-violet-500 ${mode === m ? 'border-violet-700 bg-violet-50 text-violet-900' : 'border-slate-300 text-slate-700'}`}>
                <input
                  type="radio"
                  name="mode"
                  className="sr-only"
                  checked={mode === m}
                  onChange={() => {
                    setMode(m);
                    setRole(rolePerMode(m).length === 1 ? rolePerMode(m)[0] : '');
                  }}
                />
                {m === 'ALL' ? 'Semua Mode' : MODE_LABEL[m]}
              </label>
            ))}
          </div>
        </fieldset>
        {mode && (
          <label className={`${label} max-w-sm`}>
            2. Role
            <select value={role} onChange={(e) => setRole(e.target.value)} required className={isian}>
              <option value="">Pilih role</option>
              {daftarRole.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        )}
        {role && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={label}>
                Nama lengkap
                <input value={nama} onChange={(e) => setNama(e.target.value)} required autoComplete="off" className={isian} />
              </label>
              <label className={label}>
                Username
                <input value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} autoComplete="off" className={isian} />
              </label>
              <label className={label}>
                Sandi awal (min. 6)
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} autoComplete="new-password" className={isian} />
              </label>
              {mode !== 'UMKM' && (
                <label className={label}>
                  Cabang
                  {member ? (
                    <input value={cabang} onChange={(e) => setCabang(e.target.value)} list={`cabang-${member.id}`} className={isian} />
                  ) : (
                    <select value={cabang} onChange={(e) => setCabang(e.target.value)} className={isian}>
                      {[...new Set(['Pusat', ...pusat.cabang])].map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  )}
                </label>
              )}
            </div>
            <button type="submit" disabled={sibuk} className={tombol}>
              {sibuk ? 'Menyimpan...' : '3. Selesai'}
            </button>
          </>
        )}
      </form>

      <section aria-labelledby="daftar-akun" className={kartu}>
        <h2 id="daftar-akun" className="text-sm font-extrabold">Daftar akun</h2>
        {member && akun && (
          <datalist id={`cabang-${member.id}`}>
            {[...new Set(['Pusat', ...akun.map((a) => a.cabang || 'Pusat')])].map((c) => <option key={c} value={c} />)}
          </datalist>
        )}
        {!akun ? (
          <p className="mt-2 text-sm text-slate-600">Memuat...</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-200">
            {akun.map((a) => (
              <li key={a.username} className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">
                      {a.namaLengkap} <span className="font-normal text-slate-600">@{a.username}</span>
                    </p>
                    <p className="text-xs text-slate-600">
                      {a.role} · {namaMode(a.divisiAssigned)} · {a.cabang || 'Pusat'} ·{' '}
                      <span className={a.aktif ? 'font-semibold text-emerald-800' : 'font-semibold text-red-800'}>{a.aktif ? 'Aktif' : 'Dibatasi'}</span>
                    </p>
                  </div>
                  {a.role !== 'Administrator' && (
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" disabled={sibuk} className={tombolGaris} onClick={() => jalankan(alamat(a), 'PUT', { aktif: !a.aktif }, a.aktif ? `@${a.username} dibatasi` : `@${a.username} dibuka kembali`)}>
                        {a.aktif ? 'Batasi' : 'Buka batasan'}
                      </button>
                      <button type="button" disabled={sibuk} className={tombolGaris} aria-expanded={gantiSandi === a.username} onClick={() => { setGantiSandi(gantiSandi === a.username ? null : a.username); setSandiBaru(''); }}>
                        Ganti sandi
                      </button>
                      <button
                        type="button"
                        disabled={sibuk}
                        className={`${tombolGaris} border-red-300 text-red-800 hover:bg-red-50`}
                        onClick={() => {
                          if (window.confirm(`Hapus akun @${a.username}? Tidak bisa dibatalkan. Untuk menutup akses sementara, pakai "Batasi".`)) {
                            jalankan(alamat(a), 'DELETE', undefined, `@${a.username} dihapus`);
                          }
                        }}
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
                {gantiSandi === a.username && (
                  <form
                    className="mt-2 flex flex-wrap items-end gap-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (await jalankan(`${alamat(a)}/password`, 'PUT', { password: sandiBaru }, `Sandi @${a.username} diganti`)) setGantiSandi(null);
                    }}
                  >
                    <label className={label}>
                      Sandi baru
                      <input type="password" value={sandiBaru} onChange={(e) => setSandiBaru(e.target.value)} required minLength={6} autoComplete="new-password" className={isian} />
                    </label>
                    <button type="submit" disabled={sibuk} className={tombol}>Simpan</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

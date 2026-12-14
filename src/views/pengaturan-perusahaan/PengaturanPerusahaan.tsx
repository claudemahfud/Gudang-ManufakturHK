'use client';

// ============================================================
// PAGE: Pengaturan Perusahaan
// Route: /pengaturan-perusahaan — hanya Direktur Utama yang bisa mengubah.
// Direktur menentukan apakah diskon besar, kosongkan keranjang POS, dan
// hapus transaksi wajib PIN supervisor. PIN disimpan ter-hash di server.
// ============================================================

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { ShieldAlert, CheckCircle2, AlertCircle, Lock, Building2, Upload, Trash2, Factory, Coffee } from 'lucide-react';
import { punyaRole } from '@/shared/lib/auth/roles';
import { useDivision } from '@/shared/context/DivisionContext';
import {
  DEFAULT_IDENTITAS,
  invalidateIdentitasCache,
  type IdentitasPerusahaan,
} from '@/shared/lib/identitas-perusahaan';
import { KELIPATAN_PEMBULATAN } from '@/shared/lib/kasir-hitung';
import { MODE_LABEL } from '@/shared/lib/langganan';
import { PASAL_BAWAAN } from '@/shared/lib/sewa-hitung';

async function kecilkanLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const sisi = 256;
    const skala = Math.min(1, sisi / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * skala));
    c.height = Math.max(1, Math.round(img.naturalHeight * skala));
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface PengaturanPin {
  wajibPin: boolean;
  maxDiskonTanpaPin: number;
  pinVoidCart: boolean;
  pinHapusTransaksi: boolean;
  pinSudahDiatur: boolean;
  kasirPajakPersen: number;
  kasirLayananPersen: number;
  kasirPembulatan: number;
  sewaPpn: boolean;
  sewaPph23: boolean;
  sewaPasal: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

export default function PengaturanPerusahaanView() {
  const { data: session } = useSession();
  const { division, isManufaktur } = useDivision();
  const bolehUbah = punyaRole(session?.user as { role?: string; roles?: string[] } | undefined, ['Direktur Utama']);

  const [data, setData] = useState<PengaturanPin | null>(null);
  const [identitas, setIdentitas] = useState<IdentitasPerusahaan>(DEFAULT_IDENTITAS[division]);
  const [savingIdentitas, setSavingIdentitas] = useState(false);
  const [msgIdentitas, setMsgIdentitas] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pinBaru, setPinBaru] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/pengaturan')
      .then((r) => r.json())
      .then((j) => (j.success ? setData(j.data) : setMessage({ type: 'error', text: j.message })))
      .catch(() => setMessage({ type: 'error', text: 'Gagal memuat pengaturan' }));
  }, []);

  useEffect(() => {
    setIdentitas(DEFAULT_IDENTITAS[division]);
    fetch(`/api/pengaturan/identitas?divisi=${division}`)
      .then((r) => r.json())
      .then((j) => {
        if (j?.success && j?.data) setIdentitas(j.data);
      })
      .catch(() => {});
  }, [division]);

  const simpanIdentitas = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingIdentitas(true);
    setMsgIdentitas(null);
    try {
      const res = await fetch('/api/pengaturan/identitas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...identitas, divisi: division }),
      });
      const j = await res.json();
      if (!j.success) throw new Error(j.message || 'Gagal menyimpan identitas perusahaan');
      setIdentitas(j.data);
      invalidateIdentitasCache(division);
      setMsgIdentitas({ type: 'success', text: j.message || 'Identitas & KOP perusahaan disimpan' });
    } catch (err) {
      setMsgIdentitas({ type: 'error', text: err instanceof Error ? err.message : 'Gagal menyimpan' });
    } finally {
      setSavingIdentitas(false);
    }
  };

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/pengaturan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, pinBaru: pinBaru || undefined }),
      });
      const j = await res.json();
      if (!j.success) throw new Error(j.message || 'Gagal menyimpan');
      setData(j.data);
      setPinBaru('');
      setMessage({ type: 'success', text: 'Pengaturan disimpan' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Gagal menyimpan' });
    } finally {
      setSaving(false);
    }
  };

  const ubahSakelar = (kunci: 'sewaPpn' | 'sewaPph23') => data && simpanSewa({ sewaPpn: data.sewaPpn, sewaPph23: data.sewaPph23, [kunci]: !data[kunci] });
  const simpanSewa = async (isi: object) => {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const j = await (await fetch('/api/pengaturan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isi),
      })).json();
      if (!j.success) throw new Error(j.message || 'Gagal menyimpan');
      setData((d) => (d ? { ...d, sewaPpn: j.data.sewaPpn, sewaPph23: j.data.sewaPph23, sewaPasal: j.data.sewaPasal } : d));
      setMessage({ type: 'success', text: j.message });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Gagal menyimpan' });
    } finally {
      setSaving(false);
    }
  };

  const set = <K extends keyof PengaturanPin>(key: K, value: PengaturanPin[K]) =>
    setData((d) => (d ? { ...d, [key]: value } : d));

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="judul-utama">Pengaturan Perusahaan</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Identitas, Logo, KOP Dokumen &amp; PIN Supervisor</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold ${
            isManufaktur
              ? 'bg-blue-50 border-blue-200 text-blue-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {isManufaktur ? <Factory className="w-3.5 h-3.5 text-blue-600" /> : division === 'FNB' ? <Coffee className="w-3.5 h-3.5 text-emerald-600" /> : <Building2 className="w-3.5 h-3.5 text-emerald-600" />}
          Mode Aktif: {MODE_LABEL[division]}
        </span>
      </header>

      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
        Pengaturan Identitas, Logo, dan KOP Surat di bawah ini <strong>khusus untuk mode {MODE_LABEL[division]}</strong> dan otomatis diterapkan ke seluruh dokumen KOP (PDF A4 &amp; Formulir A5). Untuk mengatur perusahaan mode lain, silakan login ke mode tersebut.
      </div>

      {!bolehUbah && (
        <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-700 flex items-center gap-2">
          <Lock className="w-4 h-4" /> Hanya Direktur Utama yang dapat mengubah pengaturan ini.
        </div>
      )}

      {/* 1. IDENTITAS, LOGO & KOP SURAT PERUSAHAAN */}
      <form onSubmit={simpanIdentitas} className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
          <div>
            <h2 className="text-sm font-extrabold text-gray-900">
              Profil, Logo &amp; KOP Perusahaan ({MODE_LABEL[division]})
            </h2>
            <p className="text-[11px] text-gray-500">Otomatis terhubung ke semua KOP Surat PDF &amp; Formulir A5</p>
          </div>
        </div>

        {msgIdentitas && (
          <div
            role="status"
            className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
              msgIdentitas.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {msgIdentitas.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {msgIdentitas.text}
          </div>
        )}

        <fieldset disabled={!bolehUbah || savingIdentitas} className="space-y-4">
          {/* Upload Logo Perusahaan */}
          <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-xl bg-gray-50 border border-gray-200">
            {identitas.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={identitas.logo}
                alt="Logo Perusahaan"
                className="w-16 h-16 rounded-xl object-contain bg-white border border-gray-200 p-1 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-emerald-600 text-white font-black text-lg flex items-center justify-center shrink-0">
                HK
              </div>
            )}
            <div className="flex-1 min-w-[200px] space-y-1.5">
              <div className="text-xs font-bold text-gray-800">Logo Perusahaan ({MODE_LABEL[division]})</div>
              <p className="text-[11px] text-gray-500">Format JPG, PNG, atau WebP. Otomatis disimpan sebagai WebP untuk semua KOP dokumen.</p>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{identitas.logo ? 'Ganti Logo' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const dataUrl = await kecilkanLogo(file);
                        setIdentitas((p) => ({ ...p, logo: dataUrl }));
                      } catch {
                        setMsgIdentitas({ type: 'error', text: 'Gagal membaca file logo' });
                      }
                    }}
                  />
                </label>
                {identitas.logo && (
                  <button
                    type="button"
                    onClick={() => setIdentitas((p) => ({ ...p, logo: null }))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Logo
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-gray-700">
              Nama Perusahaan / Brand *
              <input
                required
                value={identitas.namaPerusahaan}
                onChange={(e) => setIdentitas((p) => ({ ...p, namaPerusahaan: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold text-gray-700">
              Badan Hukum &amp; Sub-Judul *
              <input
                required
                value={identitas.badanHukum}
                onChange={(e) => setIdentitas((p) => ({ ...p, badanHukum: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </label>
          </div>

          <label className="block text-xs font-semibold text-gray-700">
            Bidang Usaha / Tagline KOP
            <input
              value={identitas.tagline}
              onChange={(e) => setIdentitas((p) => ({ ...p, tagline: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </label>

          <label className="block text-xs font-semibold text-gray-700">
            Alamat Lengkap *
            <input
              required
              value={identitas.alamat}
              onChange={(e) => setIdentitas((p) => ({ ...p, alamat: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block text-xs font-semibold text-gray-700">
              Telepon / WA
              <input
                value={identitas.telepon}
                onChange={(e) => setIdentitas((p) => ({ ...p, telepon: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold text-gray-700">
              Email Resmi
              <input
                value={identitas.email}
                onChange={(e) => setIdentitas((p) => ({ ...p, email: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold text-gray-700">
              Website
              <input
                value={identitas.website}
                onChange={(e) => setIdentitas((p) => ({ ...p, website: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block text-xs font-semibold text-gray-700">
              NIB
              <input
                value={identitas.nib}
                onChange={(e) => setIdentitas((p) => ({ ...p, nib: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-mono"
              />
            </label>
            <label className="block text-xs font-semibold text-gray-700">
              NPWP
              <input
                value={identitas.npwp}
                onChange={(e) => setIdentitas((p) => ({ ...p, npwp: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-mono"
              />
            </label>
            <label className="block text-xs font-semibold text-gray-700">
              Izin Kemenkumham
              <input
                value={identitas.izinKemenkumham}
                onChange={(e) => setIdentitas((p) => ({ ...p, izinKemenkumham: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-mono"
              />
            </label>
          </div>

          {bolehUbah && (
            <button
              type="submit"
              disabled={savingIdentitas}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {savingIdentitas ? 'Menyimpan...' : `Simpan Profil & KOP (${MODE_LABEL[division]})`}
            </button>
          )}
        </fieldset>
      </form>

      {division === 'SEWA' && data && (
        <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3" aria-labelledby="judul-pajak">
          <div>
            <h2 id="judul-pajak" className="text-sm font-extrabold text-gray-900">Pajak &amp; Aturan</h2>
            <p className="text-xs text-gray-500">Berlaku untuk transaksi baru. Mematikan sakelar hanya mematikan pemeriksaan di aplikasi.</p>
          </div>
          {([
            ['sewaPpn', 'PPN', 'Usaha Anda Pengusaha Kena Pajak dan memungut PPN.'],
            ['sewaPph23', 'PPh 23', 'Penyewa berbadan usaha memotong PPh 23 dari tagihan sewa.'],
          ] as const).map(([k, judul, ket]) => (
            <button
              key={k}
              type="button"
              role="switch"
              aria-checked={data[k]}
              disabled={!bolehUbah || saving}
              onClick={() => ubahSakelar(k)}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-gray-200 px-3 py-2.5 text-left disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-violet-500 outline-none"
            >
              <span>
                <span className="block text-sm font-semibold text-gray-900">{judul}</span>
                <span className="block text-xs text-gray-500">{ket}</span>
              </span>
              <span className={`flex shrink-0 items-center gap-2 text-xs font-bold ${data[k] ? 'text-emerald-700' : 'text-gray-600'}`}>
                {data[k] ? 'Aktif' : 'Mati'}
                <span aria-hidden="true" className={`flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${data[k] ? 'bg-emerald-600' : 'bg-gray-400'}`}>
                  <span className={`h-5 w-5 rounded-full bg-white transition-transform ${data[k] ? 'translate-x-5' : ''}`} />
                </span>
              </span>
            </button>
          ))}
          <details className="rounded-xl border border-gray-200">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-gray-900">Pasal perjanjian sewa</summary>
            <form key={data.sewaPasal ?? ''} className="space-y-2 border-t border-gray-200 p-3" onSubmit={(e) => { e.preventDefault(); void simpanSewa({ sewaPasal: String(new FormData(e.currentTarget).get('pasal') ?? '') }); }}>
              <p className="text-xs text-gray-600">Berlaku untuk kontrak yang disetujui setelah ini. Pisahkan tiap pasal dengan satu baris kosong. Minta penasihat hukum meninjau isinya.</p>
              <textarea name="pasal" aria-label="Pasal perjanjian sewa" rows={14} maxLength={20000} disabled={!bolehUbah} defaultValue={data.sewaPasal ?? PASAL_BAWAAN} className="w-full rounded-xl border border-gray-300 p-3 text-sm text-gray-900" />
              {bolehUbah && (
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={saving} className="h-11 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">Simpan pasal</button>
                  {data.sewaPasal && <button type="button" disabled={saving} onClick={() => confirm('Kembalikan ke pasal bawaan?') && void simpanSewa({ sewaPasal: null })} className="h-11 rounded-xl border border-gray-300 px-5 text-sm font-semibold text-gray-800">Pakai pasal bawaan</button>}
                </div>
              )}
            </form>
          </details>
        </section>
      )}

      {/* 2. PENGATURAN PIN SUPERVISOR */}
      <div className="flex items-center gap-2 pt-2">
        <ShieldAlert className="w-4 h-4 text-amber-500" />
        <h2 className="text-sm font-extrabold text-gray-900">Keamanan PIN Supervisor</h2>
      </div>

      {message && (
        <div
          role="status"
          className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {message.text}
        </div>
      )}

      {data && (
        <form onSubmit={simpan} className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
          <fieldset disabled={!bolehUbah || saving} className="space-y-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={data.wajibPin}
                onChange={(e) => set('wajibPin', e.target.checked)}
                className="mt-0.5"
              />
              <span className="text-sm">
                <span className="font-semibold text-gray-900">Wajibkan PIN supervisor</span>
                <span className="block text-xs text-gray-500">
                  Bila tidak dicentang, semua aksi di bawah berjalan tanpa PIN.
                </span>
              </span>
            </label>

            {data.wajibPin && (
              <div className="pl-6 space-y-3">
                <label className="block text-sm">
                  <span className="font-semibold text-gray-800">Diskon POS tanpa PIN maksimal (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={data.maxDiskonTanpaPin}
                    onChange={(e) => set('maxDiskonTanpaPin', Number(e.target.value))}
                    className="mt-1 w-32 border border-gray-300 rounded-xl px-3 py-2 text-sm font-mono"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={data.pinVoidCart}
                    onChange={(e) => set('pinVoidCart', e.target.checked)}
                  />
                  PIN saat kasir mengosongkan keranjang POS
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={data.pinHapusTransaksi}
                    onChange={(e) => set('pinHapusTransaksi', e.target.checked)}
                  />
                  PIN saat menghapus transaksi barang keluar / penjualan
                </label>
              </div>
            )}

            <label className="block text-sm">
              <span className="font-semibold text-gray-800">
                {data.pinSudahDiatur ? 'Ganti PIN supervisor' : 'Buat PIN supervisor'} (4-6 angka)
              </span>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={pinBaru}
                onChange={(e) => setPinBaru(e.target.value.replace(/\D/g, ''))}
                placeholder={data.pinSudahDiatur ? 'Kosongkan bila tidak diganti' : 'Wajib bila PIN diaktifkan'}
                className="mt-1 w-48 border border-gray-300 rounded-xl px-3 py-2 text-sm font-mono tracking-widest"
              />
            </label>
            {division === 'FNB' && (
              <div className="pt-4 border-t border-gray-100 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Kasir F&amp;B: pajak, layanan, pembulatan</h3>
                  <p className="text-xs text-gray-500">Layanan dihitung dari harga sesudah diskon, pajak dari harga + layanan. Isi 0 bila tidak dipakai.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {([['kasirLayananPersen', 'Biaya layanan (%)'], ['kasirPajakPersen', 'Pajak restoran PB1 (%)']] as const).map(([k, label]) => (
                    <label key={k} className="block text-sm">
                      <span className="font-semibold text-gray-800">{label}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        required
                        value={data[k]}
                        onChange={(e) => set(k, Number(e.target.value))}
                        className="mt-1 w-full border border-gray-300 rounded-xl px-3 py-2 text-sm font-mono"
                      />
                    </label>
                  ))}
                  <label className="block text-sm">
                    <span className="font-semibold text-gray-800">Pembulatan total</span>
                    <select
                      value={data.kasirPembulatan}
                      onChange={(e) => set('kasirPembulatan', Number(e.target.value))}
                      className="mt-1 w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
                    >
                      {KELIPATAN_PEMBULATAN.map((n) => (
                        <option key={n} value={n}>
                          {n ? `Terdekat Rp ${n.toLocaleString('id-ID')}` : 'Tanpa pembulatan'}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}
          </fieldset>

          <div className="flex items-center justify-between pt-3 border-t border-gray-100">
            <span className="text-[11px] text-gray-500">
              {data.updatedBy ? `Terakhir diubah oleh ${data.updatedBy}` : 'Belum pernah diatur'}
            </span>
            {bolehUbah && (
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

'use client';

// Profil Usaha (Mode UMKM): nama, alamat, telepon, dan logo untuk struk & dokumen.
import { useEffect, useState } from 'react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import { DEFAULT_IDENTITAS, invalidateIdentitasCache, type IdentitasPerusahaan } from '@/shared/lib/identitas-perusahaan';
import { input, kartu, kirim, label, tombolUtama, usePesan } from './bersama';

const bacaBerkas = (f: File) =>
  new Promise<string>((ok, gagal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => gagal(new Error('Gagal membaca berkas'));
    r.readAsDataURL(f);
  });

export default function ProfilUsaha() {
  const { beri, tampil } = usePesan();
  const [form, setForm] = useState<IdentitasPerusahaan>(DEFAULT_IDENTITAS.UMKM);
  const [siap, setSiap] = useState(false);
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    fetch('/api/pengaturan/identitas?divisi=UMKM')
      .then((r) => r.json())
      .then((j) => {
        if (!j.success) return beri(j.message || 'Gagal memuat profil', true);
        setForm(j.data);
        setSiap(true);
      })
      .catch(() => beri('Gagal memuat profil', true));
  }, [beri]);

  const ubah = (k: 'namaPerusahaan' | 'alamat' | 'telepon') => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const pilihLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const berkas = e.target.files?.[0];
    if (!berkas) return;
    if (berkas.size > 2_000_000) return beri('Logo maksimal 2 MB', true);
    // server mengecilkan dan mengubahnya menjadi WebP
    const logo = await bacaBerkas(berkas);
    setForm((f) => ({ ...f, logo }));
  };

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sibuk) return;
    setSibuk(true);
    const hasil = await kirim('/api/pengaturan/identitas', { ...form, divisi: 'UMKM', alamat: form.alamat.trim() || '-' }, 'PUT');
    setSibuk(false);
    if (!hasil.ok) return beri(hasil.pesan || 'Gagal menyimpan', true);
    invalidateIdentitasCache('UMKM');
    beri('Profil usaha disimpan');
  };

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul="Profil Usaha" sub="Dipakai pada struk, pesan WhatsApp, dan dokumen." />
      <form onSubmit={simpan} className={`${kartu} grid max-w-2xl gap-3`}>
        <label className={label}>Nama usaha<input type="text" required maxLength={150} value={form.namaPerusahaan} onChange={ubah('namaPerusahaan')} className={input} /></label>
        <label className={label}>Alamat<input type="text" maxLength={300} value={form.alamat === '-' ? '' : form.alamat} onChange={ubah('alamat')} className={input} /></label>
        <label className={label}>Telepon / WhatsApp<input type="tel" maxLength={60} value={form.telepon === '-' ? '' : form.telepon} onChange={ubah('telepon')} className={input} /></label>
        <div className="flex flex-wrap items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {form.logo && <img src={form.logo} alt="Logo usaha" className="h-16 w-16 rounded-xl border border-slate-200 object-contain" />}
          <label className={label}>Logo (boleh kosong)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={pilihLogo} className="block text-sm" /></label>
          {form.logo && <button type="button" onClick={() => setForm((f) => ({ ...f, logo: null }))} className="h-9 rounded-lg border border-red-300 px-3 text-xs font-semibold text-red-700">Hapus logo</button>}
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={sibuk || !siap} className={`${tombolUtama} w-full sm:w-auto`}>Simpan</button>
        </div>
      </form>
    </div>
  );
}

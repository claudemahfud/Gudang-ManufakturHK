'use client';

const LANGKAH: { judul: string; isi: React.ReactNode }[] = [
  {
    judul: 'Buat proyek baru',
    isi: (
      <>
        Buka <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="font-semibold text-violet-800 underline">supabase.com/dashboard</a>, masuk atau daftar, lalu tekan <b>New project</b>. Satu usaha memakai satu proyek sendiri.
      </>
    ),
  },
  {
    judul: 'Isi data proyek',
    isi: (
      <>
        Beri nama sesuai nama usaha. Tekan <b>Generate a password</b> untuk <b>Database Password</b>, lalu <b>salin dan simpan</b> sandinya. Pilih Region <b>Southeast Asia (Singapore)</b>, tekan <b>Create new project</b>, tunggu sekitar 2 menit.
      </>
    ),
  },
  {
    judul: 'Ambil connection string',
    isi: (
      <>
        Di halaman proyek tekan tombol <b>Connect</b> (bagian atas). Cari <b>Transaction pooler</b> (port <b>6543</b>) dan salin alamatnya. Jangan pakai <i>Direct connection</i>: server web tidak bisa menjangkaunya.
      </>
    ),
  },
  {
    judul: 'Pasang sandinya',
    isi: (
      <>
        Ganti tulisan <code>[YOUR-PASSWORD]</code> dengan Database Password tadi, tanpa kurung siku. Bila sandi memuat tanda seperti @ # / ? : buat ulang sandi yang hanya huruf dan angka (Project Settings, Database, <b>Reset database password</b>).
      </>
    ),
  },
  {
    judul: 'Tempel dan simpan',
    isi: (
      <>
        Tempel di kolom <b>Connection string</b> di bawah, isi akun Owner, lalu <b>Simpan</b>. Tabel aplikasi dibuat otomatis. Berikan alamat login, username, dan sandi kepada Owner.
      </>
    ),
  },
];

/** Tutorial membuat dan menghubungkan proyek Supabase baru, ditampilkan di formulir member. */
export default function PanduanSupabase({ terbuka }: { terbuka: boolean }) {
  return (
    <details open={terbuka} className="mt-2 rounded-lg border border-slate-200 bg-white p-3">
      <summary className="cursor-pointer text-xs font-extrabold">Panduan: membuat dan menghubungkan Supabase baru</summary>
      <ol className="mt-2 space-y-2">
        {LANGKAH.map((l, i) => (
          <li key={l.judul} className="flex gap-2 text-xs text-slate-600">
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-violet-100 font-extrabold text-violet-800" aria-hidden="true">{i + 1}</span>
            <p><b className="text-slate-900">{l.judul}.</b> {l.isi}</p>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-slate-600">
        Paket gratis Supabase membatasi jumlah proyek aktif per akun dan menjeda proyek yang lama tidak dipakai (tekan <b>Restore</b> di dashboard Supabase).
        Jangan kirim connection string lewat chat umum: isinya memberi akses penuh ke data usaha.
      </p>
    </details>
  );
}

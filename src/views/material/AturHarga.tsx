'use client';

// Satuan dan harga satu barang (Mode Persewaan), dibuka dari Master Barang.
import { useState } from 'react';
import Bingkai from '@/shared/components/ui/Bingkai';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { daftarSatuan, type Khusus, type SatuanMaterial, type Tingkat } from '@/shared/lib/material-hitung';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { Galat, hariIni, Isian, IsianRupiah, kirim, Kosong, Lencana, Pilihan, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';
import { Sakelar, type Pabrik, type Pelanggan } from './bersama';

interface Aturan {
  sku: string; namaBarang: string; satuanDasar: string | null; satuanUtama: string | null; ecer: number; modal: number | null; satuan: SatuanMaterial[]; tingkat: Tingkat[];
  khusus: (Khusus & { id: string; pelanggan: string; proyek: string | null })[] | null; umurMaksHari: number | null; tumpukanMaks: number | null; wajibSertifikat: boolean;
  pabrik: Pabrik[] | null; riwayat: Pabrik[] | null; bolehAtur: boolean; direktur: boolean;
}

export default function AturHarga({ sku, nama, tutup, berubah }: { sku: string; nama: string; tutup: () => void; berubah: () => void }) {
  const url = `/api/material/barang/${encodeURIComponent(sku)}`;
  const { data, galat, muat } = useMuat<Aturan>(url);
  const { beri, tampil } = usePesan();
  const [bagian, setBagian] = useState<'harga' | 'khusus' | 'pabrik'>('harga');
  const [sibuk, setSibuk] = useState(false);
  const simpan = async (body: object, sukses: string, method = 'POST') => {
    if (sibuk) return false;
    setSibuk(true);
    const h = await kirim(url, body, method);
    setSibuk(false);
    beri(h.ok ? sukses : h.pesan || 'Gagal menyimpan', !h.ok);
    if (h.ok) { void muat(); berubah(); }
    return h.ok;
  };
  const pilihan = [['harga', 'Satuan & harga'], ...(data?.khusus ? [['khusus', 'Harga khusus'] as const] : []), ...(data?.pabrik ? [['pabrik', 'Harga pabrik'] as const] : [])] as const;
  return (
    <Bingkai judul="Satuan & Harga" sub={nama} onClose={tutup} lebar="max-w-2xl">
      <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:px-6">
        {tampil}
        {galat && !data && <Galat teks={galat} ulang={muat} />}
        {!data && !galat && <MemuatProgres teks="Memuat harga..." />}
        {data && (
          <>
            <div role="group" aria-label="Bagian" className="flex gap-1 overflow-x-auto rounded-xl bg-slate-200 p-1">
              {pilihan.map(([k, t]) => <button key={k} type="button" aria-pressed={bagian === k} onClick={() => setBagian(k)} className={`h-11 flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-bold ${bagian === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700'}`}>{t}</button>)}
            </div>
            {bagian === 'harga' && <SatuanHarga a={data} sibuk={sibuk} simpan={(b) => void simpan(b, 'Satuan dan harga tersimpan', 'PUT')} />}
            {bagian === 'khusus' && <HargaKhusus a={data} sibuk={sibuk} simpan={simpan} />}
            {bagian === 'pabrik' && <DaftarPabrik a={data} sibuk={sibuk} simpan={simpan} />}
          </>
        )}
      </div>
    </Bingkai>
  );
}

const tetap = (a: Pick<Aturan, 'satuanDasar' | 'satuanUtama' | 'satuan'>) => daftarSatuan(a).filter((s) => s.isi !== null) as { nama: string; isi: number }[];
const pilihSatuan = (s: { nama: string }[]) => s.map((x) => [x.nama, x.nama] as const);

function SatuanHarga({ a, sibuk, simpan }: { a: Aturan; sibuk: boolean; simpan: (b: object) => void }) {
  // Harga tersimpan per satuan dasar. Ditampilkan per satuan yang membuat harganya rupiah bulat, agar menyimpan ulang tidak menggesernya
  const bulat = (harga: number) => tetap(a).find((s) => Math.abs(harga * s.isi - Math.round(harga * s.isi)) < 1e-6) ?? tetap(a).reduce((x, y) => (y.isi > x.isi ? y : x));
  const utama = bulat(a.ecer);
  const [f, setF] = useState(() => ({
    satuanDasar: a.satuanDasar || 'pcs', satuanUtama: a.satuanUtama || a.satuanDasar || 'pcs', umurMaksHari: String(a.umurMaksHari ?? ''), tumpukanMaks: String(a.tumpukanMaks ?? ''), wajibSertifikat: a.wajibSertifikat,
    ecer: { harga: a.ecer ? String(Math.round(a.ecer * utama.isi)) : '', satuan: utama.nama },
  }));
  const [satuan, setSatuan] = useState(() => a.satuan.map((s, i) => ({ id: i, nama: s.nama, isi: s.isi === null ? '' : String(s.isi), berubah: s.isi === null })));
  const [tingkat, setTingkat] = useState(() => a.tingkat.map((t, i) => { const s = bulat(t.harga); return { id: i, nama: t.nama, minQty: String(t.minQty / s.isi), satuan: s.nama, harga: String(Math.round(t.harga * s.isi)) }; }));
  const kini = tetap({ satuanDasar: f.satuanDasar, satuanUtama: f.satuanUtama, satuan: satuan.filter((s) => s.nama).map((s) => ({ nama: s.nama, isi: s.berubah ? null : Number(s.isi) || null })) });
  /** Satuan ganti nama: harga yang memakainya ikut. */
  const gantiNama = (lama: string, baru: string) => {
    if ([f.satuanDasar, ...satuan.map((s) => s.nama)].filter((n) => n === lama).length !== 1) return; // nama kembar sesaat waktu mengetik
    const ikut = (s: string) => (s === lama ? baru : s);
    setF((x) => ({ ...x, satuanUtama: ikut(x.satuanUtama), ecer: { ...x.ecer, satuan: ikut(x.ecer.satuan) } }));
    setTingkat((l) => l.map((t) => ({ ...t, satuan: ikut(t.satuan) })));
  };
  const ubahSatuan = (id: number, v: Partial<(typeof satuan)[number]>) => {
    const s = satuan.find((x) => x.id === id);
    if (v.nama !== undefined && s) gantiNama(s.nama, v.nama);
    setSatuan((l) => l.map((x) => (x.id === id ? { ...x, ...v } : x)));
  };
  // Satuan yang sudah dihapus tetap tampak di pilihan, supaya pemakai memilih gantinya sendiri
  const opsi = (nilai: string, daftar: { nama: string }[] = kini) => pilihSatuan(daftar.some((s) => s.nama === nilai) ? daftar : [...daftar, { nama: nilai }]);
  const ubahTingkat = (id: number, v: Partial<(typeof tingkat)[number]>) => setTingkat((l) => l.map((s) => (s.id === id ? { ...s, ...v } : s)));
  return (
    <form onSubmit={(e) => { e.preventDefault(); simpan({ ...f, satuan: satuan.map((s) => ({ nama: s.nama, isi: s.berubah ? null : Number(s.isi) })), tingkat }); }}>
      <fieldset disabled={!a.bolehAtur} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Isian nama="Satuan terkecil" wajib nilai={f.satuanDasar} ubah={(v) => { gantiNama(f.satuanDasar, v); setF((x) => ({ ...x, satuanDasar: v })); }} bantuan="Stok dihitung dalam satuan ini. Contoh: sak, batang, liter." />
          <Pilihan nama="Satuan yang paling sering dipakai" nilai={f.satuanUtama} ubah={(v) => setF({ ...f, satuanUtama: v })} opsi={opsi(f.satuanUtama, [{ nama: f.satuanDasar }, ...satuan.filter((s) => s.nama)])} />
        </div>
        <div className="space-y-3">
          <p className="text-sm font-bold text-slate-900">Satuan lain</p>
          {satuan.map((s) => (
            <div key={s.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="grid grid-cols-2 gap-3">
                <Isian nama="Nama satuan" wajib nilai={s.nama} ubah={(v) => ubahSatuan(s.id, { nama: v })} petunjuk="Contoh: palet" />
                {!s.berubah && <Isian nama={`Isi (${f.satuanDasar || 'pcs'})`} jenis="number" min={0} langkah="any" wajib nilai={s.isi} ubah={(v) => ubahSatuan(s.id, { isi: v })} />}
              </div>
              <Sakelar nama="Isi berbeda setiap kiriman" bantuan="Contoh: rit. Isinya diketik saat jual atau terima." hidup={s.berubah} ubah={(v) => ubahSatuan(s.id, { berubah: v })} mati={!a.bolehAtur} />
              <button type="button" onClick={() => setSatuan((l) => l.filter((x) => x.id !== s.id))} className={tombolKedua}>Hapus satuan</button>
            </div>
          ))}
          <button type="button" onClick={() => setSatuan((l) => [...l, { id: Date.now(), nama: '', isi: '', berubah: false }])} className={tombolKedua}>Tambah satuan</button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <IsianRupiah nama="Harga ecer" wajib nilai={f.ecer.harga} ubah={(v) => setF({ ...f, ecer: { ...f.ecer, harga: v } })} />
          <Pilihan nama="Per" nilai={f.ecer.satuan} ubah={(v) => setF({ ...f, ecer: { ...f.ecer, satuan: v } })} opsi={opsi(f.ecer.satuan)} />
        </div>
        <div className="space-y-3">
          <p className="text-sm font-bold text-slate-900">Harga bila beli banyak</p>
          {tingkat.map((t) => (
            <div key={t.id} className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-3">
              <Isian nama="Nama" wajib nilai={t.nama} ubah={(v) => ubahTingkat(t.id, { nama: v })} petunjuk="Contoh: Grosir" />
              <Pilihan nama="Satuan" nilai={t.satuan} ubah={(v) => ubahTingkat(t.id, { satuan: v })} opsi={opsi(t.satuan)} />
              <Isian nama="Mulai jumlah" jenis="number" min={0} langkah="any" wajib nilai={t.minQty} ubah={(v) => ubahTingkat(t.id, { minQty: v })} />
              <IsianRupiah nama={`Harga per ${t.satuan}`} wajib nilai={t.harga} ubah={(v) => ubahTingkat(t.id, { harga: v })} />
              <button type="button" onClick={() => setTingkat((l) => l.filter((x) => x.id !== t.id))} className={`${tombolKedua} col-span-2 justify-self-start`}>Hapus tingkat</button>
            </div>
          ))}
          <button type="button" onClick={() => setTingkat((l) => [...l, { id: Date.now(), nama: '', minQty: '', satuan: f.ecer.satuan, harga: '' }])} className={tombolKedua}>Tambah tingkat harga</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Isian nama="Batas umur di gudang (hari)" jenis="number" min={1} nilai={f.umurMaksHari} ubah={(v) => setF({ ...f, umurMaksHari: v })} bantuan="Contoh: 90 untuk semen. Kosong = tidak dipantau." />
          <Isian nama={`Paling banyak di satu tempat (${f.satuanDasar || 'pcs'})`} jenis="number" min={1} nilai={f.tumpukanMaks} ubah={(v) => setF({ ...f, tumpukanMaks: v })} bantuan="Peringatan saat menaruh di rak. Kosong = tanpa batas." />
        </div>
        <Sakelar nama="Wajib lampirkan sertifikat" bantuan={a.direktur ? 'Barang tidak bisa diterima tanpa sertifikat pabrik.' : 'Hanya Direktur Utama yang bisa mengubah.'} hidup={f.wajibSertifikat} ubah={(v) => setF({ ...f, wajibSertifikat: v })} mati={!a.direktur} />
        {a.bolehAtur ? <button type="submit" disabled={sibuk} className={tombolUtama}>{sibuk ? 'Menyimpan...' : 'Simpan'}</button> : <p className="text-sm text-slate-600">Harga diatur Direktur atau Manager.</p>}
      </fieldset>
    </form>
  );
}

type Simpan = (b: object, sukses: string) => Promise<boolean>;

function HargaKhusus({ a: semua, sibuk, simpan }: { a: Aturan; sibuk: boolean; simpan: Simpan }) {
  const a = { ...semua, khusus: semua.khusus ?? [] };
  const s = tetap(a);
  const kosong = { kontakId: '', proyekId: '', harga: '', satuan: s[0].nama, mulai: hariIni(), sampai: '' };
  const [f, setF] = useState(kosong);
  const kontak = useMuat<Pelanggan[]>('/api/kontak?divisi=SEWA');
  const proyek = useMuat<{ id: string; nama: string }[]>(f.kontakId && `/api/proyek?kontak=${f.kontakId}`);
  return (
    <div className="space-y-4">
      {a.khusus.length === 0 && <Kosong>Belum ada harga khusus pelanggan.</Kosong>}
      <ul className="space-y-2">
        {a.khusus.map((k) => (
          <li key={k.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
            <span className="min-w-0"><span className="block font-bold text-slate-900">{k.pelanggan}{k.proyek && `, ${k.proyek}`}</span><span className="text-slate-600">{formatRupiah(k.harga * s[0].isi)} per {s[0].nama}, mulai {formatTanggal(k.mulai)}{k.sampai && ` sampai ${formatTanggal(k.sampai)}`}</span></span>
            {a.bolehAtur && <button type="button" disabled={sibuk} onClick={() => { if (window.confirm(`Hapus harga khusus ${k.pelanggan}?`)) void simpan({ aksi: 'hapus-khusus', id: k.id }, 'Harga khusus dihapus'); }} className={tombolKedua}>Hapus</button>}
          </li>
        ))}
      </ul>
      {a.bolehAtur && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await simpan({ aksi: 'khusus', ...f }, 'Harga khusus tersimpan')) setF(kosong); }} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2">
          <Pilihan nama="Pelanggan" wajib nilai={f.kontakId} ubah={(v) => setF({ ...f, kontakId: v, proyekId: '' })} opsi={[['', 'Pilih pelanggan'], ...(kontak.data ?? []).filter((k) => k.tipe !== 'supplier').map((k) => [k.id, k.nama] as const)]} />
          <Pilihan nama="Proyek" nilai={f.proyekId} ubah={(v) => setF({ ...f, proyekId: v })} opsi={[['', 'Semua proyek'], ...(proyek.data ?? []).map((p) => [p.id, p.nama] as const)]} />
          <IsianRupiah nama="Harga" wajib nilai={f.harga} ubah={(v) => setF({ ...f, harga: v })} />
          <Pilihan nama="Per" nilai={f.satuan} ubah={(v) => setF({ ...f, satuan: v })} opsi={pilihSatuan(s)} />
          <Isian nama="Mulai" jenis="date" wajib nilai={f.mulai} ubah={(v) => setF({ ...f, mulai: v })} />
          <Isian nama="Sampai (boleh kosong)" jenis="date" min={f.mulai} nilai={f.sampai} ubah={(v) => setF({ ...f, sampai: v })} />
          <button type="submit" disabled={sibuk} className={`${tombolUtama} sm:col-span-2 sm:justify-self-start`}>Tambah harga khusus</button>
        </form>
      )}
    </div>
  );
}

function DaftarPabrik({ a, sibuk, simpan }: { a: Aturan; sibuk: boolean; simpan: Simpan }) {
  const semua = daftarSatuan(a);
  const utama = tetap(a)[0];
  const kosong = { supplier: '', harga: '', satuan: semua[0].nama, isi: '', waktuKirimHari: '', berlakuSejak: hariIni() };
  const [f, setF] = useState(kosong);
  const kontak = useMuat<Pelanggan[]>('/api/kontak?divisi=SEWA');
  const baris = (p: Pabrik) => `${formatRupiah(Math.round((p.harga / p.isi) * utama.isi))} per ${utama.nama}`;
  return (
    <div className="space-y-4">
      {a.pabrik?.length === 0 && <Kosong>Belum ada harga pabrik. Harga juga tercatat sendiri saat barang masuk.</Kosong>}
      <ul className="space-y-2">
        {a.pabrik?.map((p, i) => (
          <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
            <span className="min-w-0"><span className="block font-bold text-slate-900">{p.supplier}</span><span className="text-slate-600">{baris(p)}, sejak {formatTanggal(p.berlakuSejak)}{p.waktuKirimHari !== null && `, kirim ${p.waktuKirimHari} hari`}</span></span>
            {i === 0 && a.pabrik!.length > 1 && <Lencana warna="hijau">Termurah</Lencana>}
          </li>
        ))}
      </ul>
      <form onSubmit={async (e) => { e.preventDefault(); if (await simpan({ aksi: 'pabrik', ...f }, 'Harga pabrik tersimpan')) setF(kosong); }} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2">
        <Pilihan nama="Pabrik" wajib nilai={f.supplier} ubah={(v) => setF({ ...f, supplier: v })} opsi={[['', 'Pilih pabrik'], ...(kontak.data ?? []).filter((k) => k.tipe !== 'pelanggan').map((k) => [k.nama, k.nama] as const)]} />
        <IsianRupiah nama="Harga" wajib nilai={f.harga} ubah={(v) => setF({ ...f, harga: v })} />
        <Pilihan nama="Per" nilai={f.satuan} ubah={(v) => setF({ ...f, satuan: v, isi: '' })} opsi={pilihSatuan(semua)} />
        {semua.find((s) => s.nama === f.satuan)?.isi === null && <Isian nama={`Isi 1 ${f.satuan} (${a.satuanDasar || 'pcs'})`} jenis="number" min={0} langkah="any" wajib nilai={f.isi} ubah={(v) => setF({ ...f, isi: v })} />}
        <Isian nama="Lama kirim (hari, boleh kosong)" jenis="number" min={0} nilai={f.waktuKirimHari} ubah={(v) => setF({ ...f, waktuKirimHari: v })} />
        <Isian nama="Berlaku sejak" jenis="date" wajib nilai={f.berlakuSejak} ubah={(v) => setF({ ...f, berlakuSejak: v })} />
        <button type="submit" disabled={sibuk} className={`${tombolUtama} sm:col-span-2 sm:justify-self-start`}>Catat harga pabrik</button>
      </form>
      {(a.riwayat?.length ?? 0) > (a.pabrik?.length ?? 0) && (
        <details className="text-sm text-slate-700">
          <summary className="cursor-pointer py-2 font-bold">Riwayat harga</summary>
          <ul className="space-y-1">{a.riwayat!.map((p) => <li key={p.id}>{formatTanggal(p.berlakuSejak)}: {p.supplier}, {baris(p)}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

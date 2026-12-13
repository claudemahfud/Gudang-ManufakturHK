'use client';

// Rak (Mode Persewaan): Denah, Penempatan, Opname.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import LabelQr, { type IsiLabel } from '@/shared/components/LabelQr';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { formatTanggal } from '@/shared/lib/utils';
import { BarisTab, Formulir, Galat, Isian, kartu, Kosong, Lencana, Pilihan, tombolKedua, tombolUtama, useMuat, usePesan, useTab } from '@/views/sewa/bersama';

interface Kotak { kode: string; lorong: string; rak: string; tingkat: number; posisi: string; bebanMaksKg: number | null; barang: number; alat: number; bebanKg: number }
interface Belum { sku: string; namaBarang: string; qty: number }
interface DataRak {
  bangunan: { id: number; kode: string; nama: string; cabang: string }[];
  cabang: string[];
  pilih: number | null;
  denah: Kotak[];
  belum: Belum[];
  antrean: { kode: string; terakhir: string | null; barang: number }[];
  hak: { tata: boolean; gudang: boolean };
}
interface IsiRak { kode: string; barang: { sku: string; namaBarang: string; qty: number }[]; alat: { kode: string; merek: string; tipe: string }[]; terakhirOpname: string | null }

const TAB = [['denah', 'Denah'], ['tempat', 'Penempatan'], ['opname', 'Opname']] as const;
const statusKotak = (k: Kotak) => (k.bebanMaksKg && k.bebanKg >= k.bebanMaksKg ? 'Penuh' : k.barang + k.alat > 0 ? 'Terisi' : 'Kosong');
const WARNA = { Kosong: 'border-slate-300 bg-white text-slate-600', Terisi: 'border-emerald-400 bg-emerald-50 text-emerald-900', Penuh: 'border-red-400 bg-red-50 text-red-900' };

type Dialog =
  | { jenis: 'bangunan' } | { jenis: 'rak' } | { jenis: 'area' }
  | { jenis: 'tempat'; barang: Belum } | { jenis: 'pindah'; dari: string; barang: { sku: string; namaBarang: string; qty: number } }
  | { jenis: 'hitung'; isi: IsiRak } | { jenis: 'isi'; isi: IsiRak };

export default function Rak() {
  const { beri, tampil } = usePesan();
  const [tab, pilihTab] = useTab(TAB);
  const [gedung, setGedung] = useState('');
  const { data, galat, muat } = useMuat<DataRak>(`/api/rak${gedung ? `?bangunan=${gedung}` : ''}`);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [sibuk, setSibuk] = useState(false);
  const [label, setLabel] = useState<IsiLabel[] | null>(null);
  const isi = (k: string) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  const lorong = useMemo(() => {
    const m = new Map<string, Kotak[]>();
    for (const k of data?.denah ?? []) m.set(k.lorong, [...(m.get(k.lorong) ?? []), k]);
    return [...m];
  }, [data]);

  if (!data) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat rak..." />;
  const { hak } = data;
  const nama = data.bangunan.find((b) => b.id === data.pilih);

  const buka = (d: Dialog, awal: Record<string, string> = {}) => {
    setF(awal);
    setDialog(d);
  };
  const simpan = async (body: Record<string, unknown>, sukses: string) => {
    setSibuk(true);
    const res = await fetch('/api/rak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bangunanId: data.pilih, ...body }) }).then((r) => r.json()).catch(() => null);
    setSibuk(false);
    if (!res?.success) {
      beri(res?.message || 'Koneksi terputus. Periksa jaringan lalu coba lagi.', true);
      return null;
    }
    const peringatan = res.data?.peringatanBeban as string | null | undefined;
    beri(peringatan ? `${sukses}. Perhatian: ${peringatan}` : sukses, Boolean(peringatan));
    setDialog(null);
    await muat();
    return res.data;
  };
  const lihat = async (kode: string, untuk: 'isi' | 'hitung') => {
    const res = await fetch(`/api/rak/${encodeURIComponent(kode)}`).then((r) => r.json()).catch(() => null);
    if (!res?.success) return beri(res?.message || 'Gagal memuat isi rak', true);
    const rak = res.data as IsiRak;
    buka({ jenis: untuk, isi: rak }, untuk === 'hitung' ? Object.fromEntries(rak.barang.map((b) => [b.sku, ''])) : {});
  };
  const kirimDialog = () => {
    if (!dialog) return;
    if (dialog.jenis === 'bangunan') return simpan({ aksi: 'bangunan', kode: f.kode, nama: f.nama, cabang: f.cabang }, 'Bangunan tersimpan').then((b) => b && setGedung(String((b as { id: number }).id)));
    if (dialog.jenis === 'rak') return simpan({ aksi: 'rak', ...f }, 'Rak dibuat');
    if (dialog.jenis === 'area') return simpan({ aksi: 'area', ...f }, 'Area lantai dibuat');
    if (dialog.jenis === 'tempat') return simpan({ aksi: 'tempatkan', sku: dialog.barang.sku, kode: f.kode, qty: f.qty }, `${dialog.barang.namaBarang} ditempatkan di ${f.kode}`);
    if (dialog.jenis === 'pindah') return simpan({ aksi: 'pindah', sku: dialog.barang.sku, dari: dialog.dari, kode: f.kode, qty: f.qty }, `${dialog.barang.namaBarang} dipindah ke ${f.kode}`);
    if (dialog.jenis === 'hitung') {
      return simpan({ aksi: 'opname', kode: dialog.isi.kode, items: dialog.isi.barang.map((b) => ({ sku: b.sku, tercatat: b.qty, aktual: f[b.sku] })) }, `Hitungan ${dialog.isi.kode} tersimpan`);
    }
  };
  const alamat = data.denah.map((k) => k.kode);
  const isianAlamat = (
    <>
      <Isian nama="Alamat rak" nilai={f.kode ?? ''} ubah={(v) => isi('kode')(v.toUpperCase())} wajib daftar="daftar-alamat" petunjuk="Contoh: G1-A-01-1-01" />
      <datalist id="daftar-alamat">{alamat.map((a) => <option key={a} value={a} />)}</datalist>
    </>
  );

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul="Rak" sub="Letak barang di gudang. Jumlah di rak selalu bagian dari stok barang." />
      <BarisTab daftar={TAB} tab={tab} pilih={pilihTab} nama="Bagian halaman Rak" />

      {data.bangunan.length > 1 && (
        <Pilihan nama="Bangunan" nilai={String(data.pilih ?? '')} ubah={setGedung} opsi={data.bangunan.map((b) => [String(b.id), `${b.kode} ${b.nama}`] as const)} />
      )}

      {!nama && (
        <Kosong>
          Belum ada bangunan gudang.{' '}
          {hak.tata ? 'Buat bangunan pertama, misalnya G1, lalu buat raknya.' : 'Minta Kepala Gudang atau pimpinan membuatnya.'}
          {hak.tata && <span className="mt-4 block"><button type="button" onClick={() => buka({ jenis: 'bangunan' }, { kode: 'G1', cabang: data.cabang[0] ?? 'Pusat' })} className={tombolUtama}>Buat bangunan</button></span>}
        </Kosong>
      )}

      {nama && tab === 'denah' && (
        <>
          <div className="flex flex-wrap gap-2">
            {hak.tata && <button type="button" onClick={() => buka({ jenis: 'rak' }, { lorong: 'A', rakDari: '1', rakSampai: '1', tingkat: '3', posisi: '2', bebanMaksKg: '' })} className={tombolUtama}>Buat rak</button>}
            {hak.tata && <button type="button" onClick={() => buka({ jenis: 'area' }, { lorong: '', jumlah: '1' })} className={tombolKedua}>Buat area lantai</button>}
            {hak.tata && <button type="button" onClick={() => buka({ jenis: 'bangunan' }, { cabang: nama.cabang })} className={tombolKedua}>Tambah bangunan</button>}
            {data.denah.length > 0 && <button type="button" onClick={() => setLabel(data.denah.map((k) => ({ kode: k.kode, teks: nama.nama })))} className={tombolKedua}>Cetak semua label</button>}
          </div>
          {lorong.length === 0 && <Kosong>Bangunan {nama.nama} belum punya rak.</Kosong>}
          {lorong.map(([l, kotak]) => (
            <section key={l} aria-label={`Lorong ${l}`} className={kartu}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-black text-slate-900">Lorong {l} <span className="font-normal text-slate-600">({kotak.length} alamat)</span></h2>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setLabel(kotak.map((k) => ({ kode: k.kode, teks: nama.nama })))} className="h-11 rounded-lg px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-50">Cetak label</button>
                  {hak.tata && <button type="button" disabled={sibuk} onClick={() => confirm(`Hapus lorong ${l} beserta ${kotak.length} alamatnya?`) && void simpan({ aksi: 'hapus-lorong', lorong: l }, `Lorong ${l} dihapus`)} className="h-11 rounded-lg px-3 text-xs font-bold text-red-700 hover:bg-red-50">Hapus</button>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {kotak.map((k) => {
                  const s = statusKotak(k);
                  return (
                    <button key={k.kode} type="button" onClick={() => void lihat(k.kode, 'isi')} className={`min-h-14 rounded-xl border p-2 text-left ${WARNA[s]}`}>
                      <span className="block truncate text-xs font-black">{k.kode}</span>
                      <span className="block text-xs">{s}{k.barang > 0 && `, ${k.barang} barang`}{k.alat > 0 && `, ${k.alat} alat`}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}

      {nama && tab === 'tempat' && (
        <section aria-label="Barang belum ditempatkan" className="space-y-2">
          <p className="text-sm text-slate-700">Barang yang sudah ada di stok tetapi belum punya alamat rak. Untuk memindah barang, buka rak asalnya di Denah.</p>
          {data.belum.length === 0 && <Kosong>Semua barang sudah ditempatkan.</Kosong>}
          {data.belum.map((b) => (
            <div key={b.sku} className={`${kartu} flex items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">{b.namaBarang}</p>
                <p className="text-xs text-slate-600">{b.qty.toLocaleString('id-ID')} belum ditempatkan</p>
              </div>
              {hak.gudang && data.denah.length > 0 && <button type="button" onClick={() => buka({ jenis: 'tempat', barang: b }, { kode: '', qty: String(b.qty) })} className={tombolUtama}>Tempatkan</button>}
            </div>
          ))}
        </section>
      )}

      {nama && tab === 'opname' && (
        <section aria-label="Rak yang perlu dihitung" className="space-y-2">
          <p className="text-sm text-slate-700">Hitung satu rak setiap hari. Yang paling lama belum dihitung ada di atas.</p>
          {data.antrean.length === 0 && <Kosong>Belum ada rak yang berisi barang.</Kosong>}
          {data.antrean.map((r) => (
            <div key={r.kode} className={`${kartu} flex items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">{r.kode}</p>
                <p className="text-xs text-slate-600">{r.barang} barang, {r.terakhir ? `terakhir dihitung ${formatTanggal(r.terakhir)}` : 'belum pernah dihitung'}</p>
              </div>
              {hak.gudang && <button type="button" onClick={() => void lihat(r.kode, 'hitung')} className={tombolUtama}>Hitung</button>}
            </div>
          ))}
        </section>
      )}

      {dialog && dialog.jenis !== 'isi' && (
        <Formulir
          judul={{ bangunan: 'Bangunan gudang', rak: 'Buat rak', area: 'Buat area lantai', tempat: 'Tempatkan barang', pindah: 'Pindah barang', hitung: 'Hitung isi rak' }[dialog.jenis]}
          sub={dialog.jenis === 'tempat' || dialog.jenis === 'pindah' ? dialog.barang.namaBarang : dialog.jenis === 'hitung' ? dialog.isi.kode : undefined}
          tombol="Simpan" sibuk={sibuk} tutup={() => setDialog(null)} simpan={() => void kirimDialog()}
        >
          {dialog.jenis === 'bangunan' && (
            <>
              <Isian nama="Kode, contoh G1" nilai={f.kode ?? ''} ubah={(v) => isi('kode')(v.toUpperCase())} wajib />
              <Isian nama="Nama bangunan" nilai={f.nama ?? ''} ubah={isi('nama')} wajib petunjuk="Contoh: Gudang Utama" />
              {data.cabang.length > 1 && <Pilihan nama="Cabang" nilai={f.cabang ?? ''} ubah={isi('cabang')} opsi={data.cabang.map((c) => [c, c] as const)} />}
            </>
          )}
          {dialog.jenis === 'rak' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Isian nama="Lorong (huruf)" nilai={f.lorong} ubah={(v) => isi('lorong')(v.toUpperCase())} wajib />
                <Isian nama="Batas beban per tingkat (kg)" nilai={f.bebanMaksKg} ubah={isi('bebanMaksKg')} jenis="number" min={1} bantuan="Boleh kosong" />
                <Isian nama="Rak nomor" nilai={f.rakDari} ubah={isi('rakDari')} jenis="number" min={1} maks={99} wajib />
                <Isian nama="Sampai nomor" nilai={f.rakSampai} ubah={isi('rakSampai')} jenis="number" min={1} maks={99} wajib />
                <Isian nama="Tingkat per rak" nilai={f.tingkat} ubah={isi('tingkat')} jenis="number" min={1} wajib />
                <Isian nama="Posisi per tingkat" nilai={f.posisi} ubah={isi('posisi')} jenis="number" min={1} wajib />
              </div>
              <p className="text-xs text-slate-600">Akan dibuat {Math.max(0, (Number(f.rakSampai) - Number(f.rakDari) + 1) * Number(f.tingkat) * Number(f.posisi)) || 0} alamat.</p>
            </>
          )}
          {dialog.jenis === 'area' && (
            <>
              <Isian nama="Nama area, contoh LAP untuk lapangan" nilai={f.lorong} ubah={(v) => isi('lorong')(v.toUpperCase())} wajib />
              <Isian nama="Jumlah petak" nilai={f.jumlah} ubah={isi('jumlah')} jenis="number" min={1} maks={99} wajib />
            </>
          )}
          {(dialog.jenis === 'tempat' || dialog.jenis === 'pindah') && (
            <>
              {isianAlamat}
              <Isian nama="Jumlah" nilai={f.qty} ubah={isi('qty')} jenis="number" min={1} maks={dialog.barang.qty} wajib bantuan={`Paling banyak ${dialog.barang.qty.toLocaleString('id-ID')}`} />
            </>
          )}
          {dialog.jenis === 'hitung' && (
            <>
              <p className="text-sm text-slate-700">Isi jumlah yang benar-benar ada. Selisihnya langsung mengubah stok dan pembukuan.</p>
              {dialog.isi.barang.map((b) => (
                <Isian key={b.sku} nama={b.namaBarang} nilai={f[b.sku] ?? ''} ubah={isi(b.sku)} jenis="number" min={0} wajib bantuan={f[b.sku] && Number(f[b.sku]) !== b.qty ? `Tercatat ${b.qty.toLocaleString('id-ID')}, selisih ${(Number(f[b.sku]) - b.qty).toLocaleString('id-ID')}` : undefined} />
              ))}
            </>
          )}
        </Formulir>
      )}

      {dialog?.jenis === 'isi' && (
        <Formulir judul={dialog.isi.kode} sub="Isi alamat ini" tombol="Cetak label" sibuk={false} tutup={() => setDialog(null)} simpan={() => { setLabel([{ kode: dialog.isi.kode, teks: nama?.nama ?? '' }]); setDialog(null); }}>
          {dialog.isi.barang.length + dialog.isi.alat.length === 0 && <p className="text-sm text-slate-600">Alamat ini kosong.</p>}
          {dialog.isi.barang.map((b) => (
            <div key={b.sku} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
              <p className="min-w-0 text-sm"><span className="block truncate font-bold text-slate-900">{b.namaBarang}</span><span className="text-slate-600">{b.qty.toLocaleString('id-ID')}</span></p>
              {hak.gudang && <button type="button" onClick={() => buka({ jenis: 'pindah', dari: dialog.isi.kode, barang: b }, { kode: '', qty: String(b.qty) })} className={tombolKedua}>Pindah</button>}
            </div>
          ))}
          {dialog.isi.alat.map((a) => (
            <Link key={a.kode} href={`/alat/${a.kode}`} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm font-bold text-slate-900">
              {a.kode} {a.merek} {a.tipe}<Lencana warna="biru">Alat</Lencana>
            </Link>
          ))}
          {dialog.isi.terakhirOpname && <p className="text-xs text-slate-600">Terakhir dihitung {formatTanggal(dialog.isi.terakhirOpname)}</p>}
        </Formulir>
      )}
      {label && <LabelQr label={label} tutup={() => setLabel(null)} />}
    </div>
  );
}

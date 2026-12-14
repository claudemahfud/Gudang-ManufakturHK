'use client';

// Templat jenis alat: awalan kode, umur pakai, isian awal sewa, sakelar surat K3 dan lisensi.
import { useState } from 'react';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { Formulir, Galat, Isian, IsianRupiah, kartu, kirim, Kosong, Lencana, Pilihan, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';
import { PERIKSA_BAWAAN, SATUAN_TARIF, type Perlengkapan, type SatuanTarif } from '@/shared/lib/sewa-hitung';
import { formatRupiah } from '@/shared/lib/utils';
import { pilihanBarang, type Katalog } from '@/views/material/bersama';
import { Centang, IsianLain, TombolHapus } from '@/views/sewa/potongan';

interface Jadwal { id: string; nama: string; tiapJam: number | null; tiapKm: number | null; tiapHari: number | null }
interface Sewa { tarifSatuan: string; denganOperator: boolean; periksa: string[] }
interface Jenis extends Sewa { jadwal: Jadwal[]; tarif: number | null; minPakai: number; perlengkapan: Perlengkapan[]; id: number; nama: string; awalan: string; pola: string; umurBulan: number | null; wajibK3: boolean; wajibLisensi: boolean }
interface Isi extends Sewa { jadwal: { id: string | null; nama: string; tiapJam: string; tiapKm: string; tiapHari: string }[]; tarif: string; minPakai: string; perlengkapan: { nama: string; jumlah: string; sku: string | null }[]; id: number | null; nama: string; awalan: string; pola: string; umurBulan: string; wajibK3: boolean; wajibLisensi: boolean }

export default function Templat() {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<{ jenis: Jenis[]; bolehSakelar: boolean }>('/api/templat');
  const [f, setF] = useState<Isi | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const barang = useMuat<Katalog>(f ? '/api/material/barang' : '');
  if (!data) return galat ? <Galat teks={galat} ulang={muat} /> : <MemuatProgres teks="Memuat templat..." />;

  const simpan = async (body: object, sukses: string, method = 'POST') => {
    setSibuk(true);
    const h = await kirim('/api/templat', body, method);
    setSibuk(false);
    if (!h.ok) return beri(h.pesan || 'Gagal menyimpan', true);
    beri(sukses);
    setF(null);
    void muat();
  };
  const sakelar = (k: 'wajibK3' | 'wajibLisensi', teks: string) => f && (
    <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800">
      {teks}
      <input type="checkbox" role="switch" disabled={!data.bolehSakelar} checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} className="h-5 w-5 accent-emerald-700" />
    </label>
  );

  return (
    <div className="space-y-4">
      {tampil}
      <HeaderHalaman judul="Templat Jenis Alat" sub="Isian bawaan saat alat baru diterima." />
      <button type="button" onClick={() => setF({ id: null, nama: '', awalan: '', pola: 'unit', umurBulan: '', wajibK3: false, wajibLisensi: false, tarif: '', tarifSatuan: 'hari', minPakai: '', denganOperator: false, periksa: PERIKSA_BAWAAN, perlengkapan: [], jadwal: [] })} className={tombolUtama}>Tambah jenis</button>
      {data.jenis.length === 0 && <Kosong>Belum ada jenis alat.</Kosong>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.jenis.map((j) => (
          <article key={j.id} className={`${kartu} space-y-2`}>
            <p className="text-sm"><span className="block font-black text-slate-900">{j.nama}</span><span className="text-slate-600">Kode {j.awalan}-001, {j.pola === 'unit' ? 'dicatat per unit' : 'dicatat per jumlah'}{j.umurBulan ? `, umur ${j.umurBulan} bulan` : ''}{j.tarif ? `. Sewa ${formatRupiah(j.tarif)} ${SATUAN_TARIF[j.tarifSatuan as SatuanTarif]}` : ''}</span></p>
            <div className="flex flex-wrap gap-1">{j.wajibK3 && <Lencana warna="biru">Wajib surat K3</Lencana>}{j.wajibLisensi && <Lencana warna="biru">Operator wajib lisensi</Lencana>}{j.jadwal.length > 0 && <Lencana warna="abu">{j.jadwal.length} jadwal servis</Lencana>}</div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setF({ ...j, umurBulan: String(j.umurBulan ?? ''), tarif: j.tarif ? String(j.tarif) : '', minPakai: j.minPakai ? String(j.minPakai) : '', periksa: j.periksa.length || j.pola === 'jumlah' ? j.periksa : PERIKSA_BAWAAN, perlengkapan: j.perlengkapan.map((p) => ({ nama: p.nama, jumlah: String(p.jumlah), sku: p.sku ?? null })), jadwal: j.jadwal.map((x) => ({ id: x.id, nama: x.nama, tiapJam: String(x.tiapJam ?? ''), tiapKm: String(x.tiapKm ?? ''), tiapHari: String(x.tiapHari ?? '') })) })} className={tombolKedua}>Ubah</button>
              <button type="button" disabled={sibuk} onClick={() => confirm(`Hapus jenis ${j.nama}?`) && void simpan({ id: j.id }, `${j.nama} dihapus`, 'DELETE')} className="h-11 rounded-xl px-3 text-sm font-bold text-red-700 hover:bg-red-50">Hapus</button>
            </div>
          </article>
        ))}
      </div>
      {f && (
        <Formulir judul={f.id ? 'Ubah jenis alat' : 'Tambah jenis alat'} tombol="Simpan" sibuk={sibuk} tutup={() => setF(null)} simpan={() => void simpan({ ...f, umurBulan: f.umurBulan || null, periksa: f.periksa.filter((x) => x.trim()), perlengkapan: f.perlengkapan.filter((p) => p.nama.trim()) }, `${f.nama} tersimpan`)}>
          <Isian nama="Nama" nilai={f.nama} ubah={(v) => setF({ ...f, nama: v })} wajib petunjuk="Contoh: Excavator" />
          {!f.id && <Isian nama="Awalan kode (2 sampai 5 huruf)" nilai={f.awalan} ubah={(v) => setF({ ...f, awalan: v.toUpperCase() })} wajib petunjuk="Contoh: EXC" />}
          {!f.id && <Pilihan nama="Cara mencatat" nilai={f.pola} ubah={(v) => setF({ ...f, pola: v })} opsi={[['unit', 'Per unit, tiap alat punya kartu'], ['jumlah', 'Per jumlah, misalnya scaffolding']]} />}
          <Isian nama="Umur pakai (bulan, boleh kosong)" nilai={f.umurBulan} ubah={(v) => setF({ ...f, umurBulan: v })} jenis="number" min={1} maks={600} />
          <div className="grid grid-cols-2 gap-3">
            <IsianRupiah nama="Tarif sewa" nilai={f.tarif} ubah={(v) => setF({ ...f, tarif: v })} bantuan="Isian awal penawaran" />
            <Pilihan nama="Dihitung" nilai={f.tarifSatuan} ubah={(v) => setF({ ...f, tarifSatuan: v })} opsi={Object.entries(SATUAN_TARIF).filter(([n]) => n !== 'jam' || f.pola === 'unit')} />
          </div>
          <IsianLain judul="Minimum, operator, perlengkapan, pemeriksaan">
            {f.tarifSatuan !== 'paket' && <Isian nama={`Pemakaian minimum (${f.tarifSatuan})`} jenis="number" min={0} langkah="any" nilai={f.minPakai} ubah={(v) => setF({ ...f, minPakai: v })} bantuan="Kosong = tanpa minimum" />}
            <Centang nama="Disewakan dengan operator" hidup={f.denganOperator} ubah={(v) => setF({ ...f, denganOperator: v })} />
            <p className="text-xs font-bold text-slate-700">Perlengkapan yang ikut</p>
            {f.perlengkapan.map((p, i) => {
              const ubah = (isi: Partial<typeof p>) => setF({ ...f, perlengkapan: f.perlengkapan.map((x, j) => (j === i ? { ...x, ...isi } : x)) });
              return (
                <div key={i} className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">{p.sku === null ? <Isian nama="Nama" nilai={p.nama} ubah={(v) => ubah({ nama: v })} petunjuk="Contoh: Bucket" /> : <Pilihan nama="Barang habis pakai (dijual)" wajib nilai={p.sku} ubah={(v) => ubah({ sku: v, nama: barang.data?.barang.find((b) => b.sku === v)?.namaBarang ?? '' })} opsi={pilihanBarang(barang.data?.barang ?? [])} />}</div>
                  <div className="w-20"><Isian nama="Jumlah" jenis="number" min={1} wajib nilai={p.jumlah} ubah={(v) => ubah({ jumlah: v })} /></div>
                  <TombolHapus nama={p.nama || 'perlengkapan'} hapus={() => setF({ ...f, perlengkapan: f.perlengkapan.filter((_, j) => j !== i) })} />
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setF({ ...f, perlengkapan: [...f.perlengkapan, { nama: '', jumlah: '1', sku: null }] })} className={tombolKedua}>Tambah perlengkapan</button>
              {!!barang.data?.barang.length && <button type="button" onClick={() => setF({ ...f, perlengkapan: [...f.perlengkapan, { nama: '', jumlah: '1', sku: '' }] })} className={tombolKedua}>Tambah barang habis pakai</button>}
            </div>
            <label className="block text-xs font-bold text-slate-700">Yang diperiksa saat keluar dan kembali, satu per baris
              <textarea rows={6} value={f.periksa.join('\n')} onChange={(e) => setF({ ...f, periksa: e.target.value.split('\n') })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm font-normal text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200" />
            </label>
          </IsianLain>
          <IsianLain judul={`Jadwal servis (${f.jadwal.length})`}>
            <p className="text-sm text-slate-700">Isi salah satu atau lebih. Yang lebih dulu tercapai yang diingatkan.</p>
            {f.jadwal.map((x, i) => {
              const ubah = (isi: Partial<typeof x>) => setF({ ...f, jadwal: f.jadwal.map((y, j) => (j === i ? { ...y, ...isi } : y)) });
              return (
                <div key={i} className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <div className="flex items-end gap-2"><div className="min-w-0 flex-1"><Isian nama="Nama servis" wajib nilai={x.nama} ubah={(v) => ubah({ nama: v })} petunjuk="Contoh: Ganti oli" /></div><TombolHapus nama={x.nama || 'jadwal servis'} hapus={() => setF({ ...f, jadwal: f.jadwal.filter((_, j) => j !== i) })} /></div>
                  <div className="grid grid-cols-3 gap-2">
                    {f.pola === 'unit' && <Isian nama="Tiap jam" jenis="number" min={1} nilai={x.tiapJam} ubah={(v) => ubah({ tiapJam: v })} />}
                    {f.pola === 'unit' && <Isian nama="Tiap km" jenis="number" min={1} nilai={x.tiapKm} ubah={(v) => ubah({ tiapKm: v })} />}
                    <Isian nama="Tiap hari" jenis="number" min={1} nilai={x.tiapHari} ubah={(v) => ubah({ tiapHari: v })} />
                  </div>
                </div>
              );
            })}
            <button type="button" onClick={() => setF({ ...f, jadwal: [...f.jadwal, { id: null, nama: '', tiapJam: '', tiapKm: '', tiapHari: '' }] })} className={tombolKedua}>Tambah jadwal servis</button>
          </IsianLain>
          {sakelar('wajibK3', 'Wajib surat K3')}
          {sakelar('wajibLisensi', 'Operator wajib lisensi')}
          {!data.bolehSakelar && <p className="text-xs text-slate-600">Dua sakelar ini hanya diubah Direktur Utama.</p>}
        </Formulir>
      )}
    </div>
  );
}

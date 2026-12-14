'use client';

// Penawaran sewa: yang wajib tampil, sisanya di "Isian lain" yang sudah berisi nilai bawaan dari Templat.
import { useState } from 'react';
import { geserHari, perkiraan, SATUAN_TARIF, type SatuanTarif } from '@/shared/lib/sewa-hitung';
import { formatRupiah } from '@/shared/lib/utils';
import { barisBaru, hitungBaris, IsiBaris, kirimBaris, type Baris, type Katalog } from '@/views/material/bersama';
import { Formulir, Galat, Isian, IsianRupiah, Pilihan, tombolKedua, useMuat, usePesan } from './bersama';
import { Centang, hariWib, IsianLain, TombolHapus, useAksi, type AlatKalender, type Kontrak, type Pilihan as DataPilihan } from './potongan';

interface Unit { id: number; alatId: string; jumlah: string; tarif: string; satuan: string; minimum: string; mobilisasi: string; demobilisasi: string; denganOperator: boolean; operatorId: string; perlengkapan: { nama: string; jumlah: string; sku: string | null }[] }
let nomor = 0;
const unitBaru = (isi: Partial<Unit> = {}): Unit => ({ id: ++nomor, alatId: '', jumlah: '1', tarif: '', satuan: 'hari', minimum: '', mobilisasi: '', demobilisasi: '', denganOperator: false, operatorId: '', perlengkapan: [], ...isi });
const t0 = (n: number) => (n ? String(n) : '');

export default function FormSewa({ lama, tutup, selesai }: { lama?: Kontrak; tutup: () => void; selesai: (id: string) => void }) {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<DataPilihan>('/api/sewa/pilihan');
  const uang = lama?.uang;
  const [f, setF] = useState({
    kontakId: lama?.kontakId ?? '', proyekId: lama?.proyekId ?? '', alamat: lama?.alamat ?? '', mulai: lama?.mulai ?? hariWib(), selesai: lama?.selesai ?? '', berlakuSampai: lama ? lama.berlakuSampai ?? '' : geserHari(hariWib(), 14),
    deposit: t0(uang?.deposit ?? 0), tempoHari: String(lama?.tempoHari ?? 14), bbm: lama?.bbm ?? 'penyewa', hentiTagih: lama?.hentiTagih ?? 'tiba', hujanDitagih: lama?.hujanDitagih ?? false, dendaPerHari: t0(uang?.dendaPerHari ?? 0), catatan: lama?.catatan ?? '',
  });
  const [unit, setUnit] = useState<Unit[]>(() => lama ? lama.unit.map((u) => unitBaru({
    alatId: u.alatId, jumlah: String(u.jumlah), tarif: t0(u.tarif ?? 0), satuan: u.satuan, minimum: t0(u.minimum), mobilisasi: t0(u.mobilisasi ?? 0), demobilisasi: t0(u.demobilisasi ?? 0), denganOperator: u.denganOperator, operatorId: u.operatorId ?? '',
    perlengkapan: u.perlengkapan.map((p) => ({ nama: p.nama, jumlah: String(p.jumlah), sku: p.sku ?? null })),
  })) : [unitBaru()]);
  const [material, setMaterial] = useState<Baris[]>(() => uang?.material.map((m) => barisBaru({ sku: m.sku, qty: String(m.qty), satuan: m.satuan, isi: m.isi ? String(m.isi) : '', harga: m.harga === null ? '' : String(m.harga) })) ?? []);
  const katalog = useMuat<Katalog>(material.length ? `/api/material/barang?kontak=${f.kontakId}` : '');
  const rentang = f.mulai && f.selesai && f.selesai >= f.mulai;
  const kalender = useMuat<AlatKalender[]>(rentang ? `/api/sewa/kalender?dari=${f.mulai}&sampai=${f.selesai}` : '');
  const { sibuk, jalankan } = useAksi<{ id: string }>(lama ? `/api/sewa/kontrak/${lama.id}` : '/api/sewa/kontrak', beri);

  const ganti = (id: number, isi: Partial<Unit>) => setUnit((s) => s.map((u) => (u.id === id ? { ...u, ...isi } : u)));
  const pilihAlat = (id: number, alatId: string) => {
    const a = data?.unit.find((x) => x.id === alatId);
    ganti(id, a ? {
      alatId, jumlah: '1', tarif: t0(a.tarif ?? 0), satuan: a.satuan, minimum: t0(a.minimum ?? 0), denganOperator: a.denganOperator, operatorId: '', perlengkapan: a.perlengkapan.filter((p) => !p.sku).map((p) => ({ nama: p.nama, jumlah: String(p.jumlah), sku: null })),
    } : { alatId });
    // Barang habis pakai dari templat ditawarkan sebagai penjualan; boleh dihapus
    const tambah = a?.perlengkapan.flatMap((p) => { const b = data?.habisPakai.find((x) => x.sku === p.sku); return b && !material.some((r) => r.sku === b.sku) ? [barisBaru({ sku: b.sku, qty: String(p.jumlah), satuan: b.satuan })] : []; }) ?? [];
    if (tambah.length) setMaterial((s) => [...s, ...tambah]);
  };
  const dipakai = (alatId: string) => kalender.data?.find((a) => a.id === alatId)?.pakai.filter((p) => p.status !== 'kembali') ?? [];
  const proyek = data?.proyek.filter((p) => p.kontakId === f.kontakId) ?? [];
  const jumlahMaterial = material.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.harga) || 0), 0);
  const total = rentang ? unit.reduce((s, u) => s + perkiraan({ jumlah: Number(u.jumlah) || 0, tarif: Number(u.tarif) || 0, satuan: u.satuan as SatuanTarif, minimum: Number(u.minimum) || 0, mobilisasi: Number(u.mobilisasi) || 0, demobilisasi: Number(u.demobilisasi) || 0 }, f.mulai, f.selesai), 0) : 0;

  const simpan = async () => {
    const h = await jalankan({
      ...f, proyekId: f.proyekId || null, unit: unit.map(({ id: _i, ...u }) => ({ ...u, operatorId: u.denganOperator ? u.operatorId || null : null, perlengkapan: u.perlengkapan.filter((p) => p.nama.trim()) })),
      material: material.filter((r) => r.sku).map(kirimBaris),
    }, lama ? 'PUT' : 'POST');
    if (h) selesai(h.data.id);
  };

  return (
    <Formulir judul={lama ? `Ubah ${lama.noPenawaran}` : 'Penawaran baru'} sub="Alat baru dikunci saat penawaran disetujui." tombol="Simpan penawaran" sibuk={sibuk || !data} tutup={tutup} simpan={() => void simpan()} lebar="max-w-2xl">
      {tampil}
      {galat && !data && <Galat teks={galat} ulang={muat} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Pilihan nama="Pelanggan" wajib nilai={f.kontakId} ubah={(v) => setF({ ...f, kontakId: v, proyekId: '', alamat: '' })} opsi={[['', 'Pilih pelanggan'], ...(data?.pelanggan ?? []).map((k) => [k.id, k.nama] as const)]} />
        {proyek.length > 0 && <Pilihan nama="Proyek" nilai={f.proyekId} ubah={(v) => setF({ ...f, proyekId: v, alamat: proyek.find((p) => p.id === v)?.alamat ?? '' })} opsi={[['', 'Tanpa proyek'], ...proyek.map((p) => [p.id, p.nama] as const)]} />}
        <Isian nama="Mulai sewa" jenis="date" wajib nilai={f.mulai} ubah={(v) => setF({ ...f, mulai: v })} />
        <Isian nama="Selesai sewa" jenis="date" wajib min={f.mulai} nilai={f.selesai} ubah={(v) => setF({ ...f, selesai: v })} />
      </div>
      {data?.pelanggan.length === 0 && <p className="text-sm font-semibold text-amber-900">Belum ada pelanggan. Tambahkan dulu di menu Kontak.</p>}

      <fieldset className="space-y-3">
        <legend className="mb-1 text-xs font-bold text-slate-700">Alat yang disewa</legend>
        {unit.map((u, i) => {
          const a = data?.unit.find((x) => x.id === u.alatId);
          const bentrok = dipakai(u.alatId).filter((p) => p.kontrakId !== lama?.id);
          return (
            <div key={u.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Pilihan nama={`Alat ${i + 1}`} wajib nilai={u.alatId} ubah={(v) => pilihAlat(u.id, v)}
                    opsi={[['', 'Pilih alat'], ...(data?.unit ?? []).map((x) => [x.id, `${x.kode} ${x.jenis} ${x.merek}${x.pola === 'unit' && dipakai(x.id).length ? ' (terpakai)' : ''}`] as const)]} />
                </div>
                {unit.length > 1 && <TombolHapus nama={`alat ${i + 1}`} hapus={() => setUnit((s) => s.filter((x) => x.id !== u.id))} />}
              </div>
              {a && (
                <>
                  {bentrok.length > 0 && <p className="text-sm font-semibold text-amber-900">{a.pola === 'unit' ? 'Sudah dipakai' : 'Sebagian dipakai'}: {bentrok.map((p) => `${p.pelanggan}${a.pola === 'jumlah' ? ` ${p.jumlah}` : ''}`).join(', ')}.</p>}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {a.pola === 'jumlah' && <Isian nama={`Jumlah (punya ${a.jumlah})`} jenis="number" min={1} maks={a.jumlah} wajib nilai={u.jumlah} ubah={(v) => ganti(u.id, { jumlah: v })} />}
                    <IsianRupiah nama="Tarif" wajib nilai={u.tarif} ubah={(v) => ganti(u.id, { tarif: v })} />
                    <Pilihan nama="Dihitung" nilai={u.satuan} ubah={(v) => ganti(u.id, { satuan: v })} opsi={Object.entries(SATUAN_TARIF).filter(([n]) => n !== 'jam' || a.pola === 'unit')} />
                  </div>
                  <IsianLain judul="Minimum, angkut, operator, perlengkapan">
                    <div className="grid grid-cols-2 gap-3">
                      {u.satuan !== 'paket' && <Isian nama={`Minimum (${u.satuan})`} jenis="number" min={0} langkah="any" nilai={u.minimum} ubah={(v) => ganti(u.id, { minimum: v })} bantuan="Kosong = tanpa minimum" />}
                      <IsianRupiah nama="Biaya antar" nilai={u.mobilisasi} ubah={(v) => ganti(u.id, { mobilisasi: v })} />
                      <IsianRupiah nama="Biaya jemput" nilai={u.demobilisasi} ubah={(v) => ganti(u.id, { demobilisasi: v })} />
                    </div>
                    <Centang nama="Dengan operator kita" hidup={u.denganOperator} ubah={(v) => ganti(u.id, { denganOperator: v })} />
                    {u.denganOperator && <Pilihan nama="Operator" nilai={u.operatorId} ubah={(v) => ganti(u.id, { operatorId: v })} opsi={[['', 'Ditentukan nanti'], ...(data?.operator ?? []).map((o) => [o.id, o.nama] as const)]} />}
                    <p className="text-xs font-bold text-slate-700">Perlengkapan yang ikut dan diperiksa saat kembali</p>
                    {u.perlengkapan.map((p, j) => {
                      const ubah = (isi: Partial<typeof p>) => ganti(u.id, { perlengkapan: u.perlengkapan.map((x, k) => (k === j ? { ...x, ...isi } : x)) });
                      return (
                        <div key={j} className="flex items-end gap-2">
                          <div className="min-w-0 flex-1"><Isian nama="Nama" nilai={p.nama} ubah={(v) => ubah({ nama: v })} petunjuk="Contoh: Bucket" /></div>
                          <div className="w-20"><Isian nama="Jumlah" jenis="number" min={1} wajib nilai={p.jumlah} ubah={(v) => ubah({ jumlah: v })} /></div>
                          <TombolHapus nama={p.nama || 'perlengkapan'} hapus={() => ganti(u.id, { perlengkapan: u.perlengkapan.filter((_, k) => k !== j) })} />
                        </div>
                      );
                    })}
                    <button type="button" onClick={() => ganti(u.id, { perlengkapan: [...u.perlengkapan, { nama: '', jumlah: '1', sku: null }] })} className={tombolKedua}>Tambah perlengkapan</button>
                  </IsianLain>
                </>
              )}
            </div>
          );
        })}
        <button type="button" onClick={() => setUnit((s) => [...s, unitBaru()])} className={tombolKedua}>Tambah alat</button>
      </fieldset>

      <IsianLain>
        <Isian nama="Alamat pemakaian" nilai={f.alamat} ubah={(v) => setF({ ...f, alamat: v })} bantuan="Kosong = alamat proyek atau pelanggan" />
        <div className="grid gap-3 sm:grid-cols-2">
          <IsianRupiah nama="Uang titipan" nilai={f.deposit} ubah={(v) => setF({ ...f, deposit: v })} bantuan="Dikembalikan setelah alat kembali" />
          <Isian nama="Tempo bayar (hari)" jenis="number" min={0} maks={365} wajib nilai={f.tempoHari} ubah={(v) => setF({ ...f, tempoHari: v })} />
          <Pilihan nama="BBM ditanggung" nilai={f.bbm} ubah={(v) => setF({ ...f, bbm: v })} opsi={[['penyewa', 'Penyewa'], ['pemilik', 'Pemilik alat']]} />
          <Pilihan nama="Tagihan berhenti saat" nilai={f.hentiTagih} ubah={(v) => setF({ ...f, hentiTagih: v })} opsi={[['tiba', 'Alat tiba di gudang'], ['lapor', 'Penyewa lapor selesai']]} />
          <IsianRupiah nama="Denda telat per hari" nilai={f.dendaPerHari} ubah={(v) => setF({ ...f, dendaPerHari: v })} bantuan="Kosong = tanpa denda" />
          <Isian nama="Penawaran berlaku sampai" jenis="date" nilai={f.berlakuSampai} ubah={(v) => setF({ ...f, berlakuSampai: v })} />
        </div>
        <Centang nama="Jam berhenti karena hujan tetap ditagih" hidup={f.hujanDitagih} ubah={(v) => setF({ ...f, hujanDitagih: v })} />
        <Isian nama="Catatan untuk pelanggan" nilai={f.catatan} ubah={(v) => setF({ ...f, catatan: v })} />
      </IsianLain>

      {material.length === 0
        ? <button type="button" onClick={() => setMaterial([barisBaru()])} className={tombolKedua}>Tambah material ke penawaran</button>
        : (
          <div className="space-y-2">
            <IsiBaris baris={material} ubah={setMaterial} barang={katalog.data?.barang ?? []} harga={{ nama: 'Harga', wajib: false, bantuan: 'Kosong = harga yang berlaku' }}
              bawah={(r, b) => { const x = hitungBaris(b, r); return x.isi !== null && !r.harga && b.ecer > 0 ? <p className="text-sm text-slate-700">Harga ecer {formatRupiah(b.ecer * x.isi)} per {r.satuan}</p> : null; }} />
            <button type="button" onClick={() => setMaterial([])} className="h-11 rounded-xl px-3 text-sm font-bold text-red-700 hover:bg-red-50">Tanpa material</button>
            <p className="text-xs text-slate-600">Material menjadi pesanan saat penawaran disetujui, lalu dikirim dan ditagih lewat Penjualan.</p>
          </div>
        )}
      <dl aria-live="polite" className="flex justify-between rounded-xl bg-slate-100 p-3 text-base font-bold text-slate-900"><dt>Perkiraan{jumlahMaterial > 0 && ' dengan material'}</dt><dd className="tabular-nums">{formatRupiah(total + jumlahMaterial)}</dd></dl>
    </Formulir>
  );
}

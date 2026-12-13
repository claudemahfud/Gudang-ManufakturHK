'use client';

// Pengajuan Harga (Mode Persewaan): sales minta harga di bawah tingkat, pimpinan memutuskan, berlaku untuk satu penjualan.
import { useState } from 'react';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { daftarSatuan } from '@/shared/lib/material-hitung';
import { formatTanggal } from '@/shared/lib/utils';
import { Formulir, Galat, Isian, IsianRupiah, kartu, kirim, Kosong, Lencana, Pilihan, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';
import { hitungBaris, barisBaru, pilihanBarang, type Katalog, type Pelanggan } from './bersama';

interface Pengajuan { id: string; tanggal: string; salesman: string; pelanggan: string; namaBarang: string; diskonPct: string; alasan: string | null; status: string; approvedBy: string | null; dipakai: string | null }
const STATUS: Record<string, readonly [string, 'kuning' | 'hijau' | 'merah']> = { pending: ['Menunggu', 'kuning'], approved: ['Disetujui', 'hijau'], rejected: ['Ditolak', 'merah'] };

export default function PengajuanHarga() {
  const { beri, tampil } = usePesan();
  const { data, galat, muat } = useMuat<Pengajuan[]>('/api/material/harga-nego');
  const kat = useMuat<Katalog>('/api/material/barang');
  const [buka, setBuka] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const putus = async (p: Pengajuan, setuju: boolean) => {
    if (sibuk) return;
    setSibuk(true);
    const h = await kirim('/api/material/harga-nego', { id: p.id, setuju }, 'PATCH');
    setSibuk(false);
    beri(h.ok ? (setuju ? 'Harga disetujui' : 'Pengajuan ditolak') : h.pesan || 'Gagal menyimpan', !h.ok);
    void muat();
  };
  return (
    <section className="space-y-4">
      {tampil}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Pengajuan Harga</h1>
          <p className="text-sm text-slate-600">Untuk harga di bawah harga yang berlaku. Persetujuan berlaku untuk satu penjualan dengan jumlah yang sama.</p>
        </div>
        <button type="button" onClick={() => setBuka(true)} className={tombolUtama}>Ajukan harga</button>
      </header>
      {galat && !data && <Galat teks={galat} ulang={muat} />}
      {!data && !galat && <MemuatProgres teks="Memuat pengajuan..." />}
      {data?.length === 0 && <Kosong>Belum ada pengajuan.</Kosong>}
      <ul className="space-y-3">
        {data?.map((p) => (
          <li key={p.id} className={`${kartu} space-y-2`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0"><h2 className="font-bold text-slate-900">{p.namaBarang}</h2><p className="text-sm text-slate-600">{p.pelanggan}, diajukan {p.salesman}, {formatTanggal(p.tanggal)}</p></div>
              <Lencana warna={STATUS[p.status]?.[1] ?? 'kuning'}>{p.dipakai ? `Dipakai ${p.dipakai}` : STATUS[p.status]?.[0] ?? p.status}</Lencana>
            </div>
            <p className="text-sm text-slate-800">{p.alasan} <span className="text-slate-600">({Number(p.diskonPct).toLocaleString('id-ID')}% di bawah harga berlaku)</span></p>
            {p.status === 'pending' && kat.data?.pimpinan && (
              <div className="flex gap-2">
                <button type="button" disabled={sibuk} onClick={() => void putus(p, true)} className={tombolUtama}>Setujui</button>
                <button type="button" disabled={sibuk} onClick={() => void putus(p, false)} className={tombolKedua}>Tolak</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {buka && kat.data && <Ajukan kat={kat.data} tutup={() => setBuka(false)} selesai={() => { setBuka(false); beri('Pengajuan terkirim'); void muat(); }} />}
    </section>
  );
}

function Ajukan({ kat, tutup, selesai }: { kat: Katalog; tutup: () => void; selesai: () => void }) {
  const { beri, tampil } = usePesan();
  const kontak = useMuat<Pelanggan[]>('/api/kontak?divisi=SEWA');
  const [f, setF] = useState({ kontakId: '', sku: '', qty: '', satuan: '', isi: '', harga: '', alasan: '' });
  const [sibuk, setSibuk] = useState(false);
  const b = kat.barang.find((x) => x.sku === f.sku);
  const simpan = async () => {
    setSibuk(true);
    const h = await kirim('/api/material/harga-nego', f);
    setSibuk(false);
    if (h.ok) return selesai();
    beri(h.pesan || 'Gagal menyimpan', true);
  };
  return (
    <Formulir judul="Ajukan Harga" tombol="Kirim pengajuan" sibuk={sibuk} tutup={tutup} simpan={() => void simpan()}>
      {tampil}
      <Pilihan nama="Pelanggan" wajib nilai={f.kontakId} ubah={(v) => setF({ ...f, kontakId: v })} opsi={[['', 'Pilih pelanggan'], ...(kontak.data ?? []).filter((k) => k.tipe !== 'supplier').map((k) => [k.id, k.nama] as const)]} />
      <Pilihan nama="Barang" wajib nilai={f.sku} ubah={(sku) => { const x = kat.barang.find((y) => y.sku === sku); setF({ ...f, sku, satuan: x ? daftarSatuan(x)[0].nama : '', isi: '', harga: '' }); }} opsi={pilihanBarang(kat.barang)} />
      {b && (
        <div className="grid grid-cols-2 gap-3">
          <Isian nama="Jumlah" jenis="number" min={0} langkah="any" wajib nilai={f.qty} ubah={(v) => setF({ ...f, qty: v })} />
          <Pilihan nama="Satuan" nilai={f.satuan} ubah={(v) => setF({ ...f, satuan: v, isi: '', harga: '' })} opsi={daftarSatuan(b).map((s) => [s.nama, s.nama] as const)} />
          {hitungBaris(b, barisBaru(f)).berubah && <Isian nama={`Isi 1 ${f.satuan} (${b.satuanDasar || 'pcs'})`} jenis="number" min={0} langkah="any" wajib nilai={f.isi} ubah={(v) => setF({ ...f, isi: v })} />}
          <IsianRupiah nama={`Harga yang diminta per ${f.satuan}`} wajib nilai={f.harga} ubah={(v) => setF({ ...f, harga: v })} />
        </div>
      )}
      <Isian nama="Alasan" wajib nilai={f.alasan} ubah={(v) => setF({ ...f, alasan: v })} petunjuk="Contoh: pesaing menawarkan harga lebih murah" />
    </Formulir>
  );
}

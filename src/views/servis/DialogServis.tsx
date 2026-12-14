'use client';

// Formulir perintah kerja: buka, suku cadang, jasa bengkel, selesai, tagih, batal. Dipakai mekanik di ponsel.
import { useState } from 'react';
import { daftarSatuan } from '@/shared/lib/material-hitung';
import type { KeadaanAlat } from '@/shared/lib/servis';
import { JENIS_WO } from '@/shared/lib/servis-hitung';
import type { BarangSuku, RincianWo } from '@/shared/lib/servis-lihat';
import FotoNota from '@/views/biaya-operasional/FotoNota';
import { Formulir, Isian, IsianRupiah, Kosong, Lencana, Pilihan, useMuat, usePesan } from '@/views/sewa/bersama';
import { Centang, hariWib, IsianLain, useAksi, type Kiriman } from '@/views/sewa/potongan';

export type Wo = Kiriman<RincianWo> & { hak: { kerja: boolean; uang: boolean } };
export const WARNA_KEADAAN = { aman: ['Aman', 'hijau'], 'tanpa-meter': ['Meter kosong', 'abu'], segera: ['Segera', 'kuning'], lewat: ['Lewat', 'merah'] } as const;
export const LencanaServis = ({ keadaan }: { keadaan: keyof typeof WARNA_KEADAAN }) => <Lencana warna={WARNA_KEADAAN[keadaan][1]}>{WARNA_KEADAAN[keadaan][0]}</Lencana>;
export const LencanaWo = ({ status }: { status: string }) => <Lencana warna={status === 'buka' ? 'kuning' : status === 'selesai' ? 'hijau' : 'abu'}>{status === 'buka' ? 'Dikerjakan' : status === 'selesai' ? 'Selesai' : 'Batal'}</Lencana>;

const alihkan = (daftar: string[], id: string, hidup: boolean) => (hidup ? [...daftar, id] : daftar.filter((x) => x !== id));
const opsiJenis = Object.entries(JENIS_WO);

export function DialogBukaWo({ unit, awal, tutup, selesai }: { unit: KeadaanAlat[]; awal?: string; tutup: () => void; selesai: (id: string) => void }) {
  const bisa = unit.filter((u) => !u.woId);
  const perlu = (id: string) => bisa.find((u) => u.id === id)?.jadwal.filter((j) => j.status === 'lewat' || j.status === 'segera').map((j) => j.id) ?? [];
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi<{ id: string }>('/api/servis', beri);
  const [f, setF] = useState(() => ({ alatId: awal ?? '', jenis: 'rutin', jadwalId: perlu(awal ?? ''), keluhan: '', mekanik: '', mulai: hariWib(), penanggung: 'pemilik', foto: [] as string[] }));
  const [proses, setProses] = useState(false);
  const u = bisa.find((x) => x.id === f.alatId);
  const rutin = f.jenis === 'rutin';
  const simpan = async () => {
    const h = await jalankan({ ...f, jadwalId: rutin ? f.jadwalId : [], penanggung: u?.kontrakId ? f.penanggung : 'pemilik' });
    if (h) selesai(h.data.id);
  };
  return (
    <Formulir judul="Buka perintah kerja" sub="Alat di gudang tidak bisa disewakan sampai servisnya selesai" tombol="Buka" sibuk={sibuk || proses} tutup={tutup} simpan={() => void simpan()}>
      {tampil}
      <Pilihan nama="Alat" wajib nilai={f.alatId} ubah={(alatId) => setF({ ...f, alatId, jadwalId: perlu(alatId) })} opsi={[['', 'Pilih alat'], ...bisa.map((x) => [x.id, [x.kode, x.jenis, x.merek, x.tipe].filter(Boolean).join(' ')] as const)]} />
      {u?.pelanggan && <p className="text-sm text-slate-700">Sedang disewa {[u.pelanggan, u.tempat].filter(Boolean).join(', ')}. Alat tetap berstatus Disewa selama dikerjakan di sana.</p>}
      <Pilihan nama="Pekerjaan" nilai={f.jenis} ubah={(jenis) => setF({ ...f, jenis })} opsi={opsiJenis} />
      {rutin && u?.jadwal.map((j) => <Centang key={j.id} nama={`${j.nama}, ${j.teks}`} hidup={f.jadwalId.includes(j.id)} ubah={(v) => setF({ ...f, jadwalId: alihkan(f.jadwalId, j.id, v) })} />)}
      <Isian nama={rutin ? 'Catatan (boleh kosong)' : 'Keluhan atau masalah'} wajib={!rutin} nilai={f.keluhan} ubah={(keluhan) => setF({ ...f, keluhan })} petunjuk="Contoh: Selang hidrolik bocor" />
      {u?.kontrakId && <Pilihan nama="Biaya ditanggung" nilai={f.penanggung} ubah={(penanggung) => setF({ ...f, penanggung })} opsi={[['pemilik', 'Kita'], ['penyewa', 'Penyewa']]} />}
      <IsianLain>
        <Isian nama="Mekanik atau bengkel" nilai={f.mekanik} ubah={(mekanik) => setF({ ...f, mekanik })} />
        <Isian nama="Mulai" jenis="date" wajib maks={hariWib()} nilai={f.mulai} ubah={(mulai) => setF({ ...f, mulai })} />
      </IsianLain>
      <FotoNota kecil label="Foto sebelum dikerjakan" foto={f.foto} maks={4} onChange={(foto) => setF((s) => ({ ...s, foto }))} onProses={setProses} />
    </Formulir>
  );
}

interface Props { w: Wo; tutup: () => void; selesai: (pesan: string) => void }
export type AksiWo = 'selesai' | 'suku' | 'jasa' | 'tagih' | 'batal';

export function DialogSelesaiWo({ w, tutup, selesai }: Props) {
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi(`/api/servis/${w.id}`, beri);
  const [f, setF] = useState({ selesai: hariWib(), tindakan: '', mekanik: w.mekanik, jadwalId: w.dikerjakan.map((d) => d.id), hourMeter: '', kilometer: '', foto: [] as string[] });
  const [proses, setProses] = useState(false);
  const pilih = w.jadwal.filter((j) => f.jadwalId.includes(j.id));
  const meter = (nama: string, kunci: 'hourMeter' | 'kilometer', wajib: boolean, terakhir: number | null) => (
    <Isian nama={wajib ? nama : `${nama} (boleh kosong)`} jenis="number" min={0} langkah={kunci === 'hourMeter' ? '0.1' : '1'} wajib={wajib} nilai={f[kunci]} ubah={(v) => setF({ ...f, [kunci]: v })} bantuan={terakhir !== null ? `Terakhir ${terakhir.toLocaleString('id-ID')}` : undefined} />
  );
  return (
    <Formulir judul="Selesaikan servis" sub={`${w.nomor}, ${w.unit.kode}`} tombol="Selesai" sibuk={sibuk || proses} tutup={tutup} simpan={() => void jalankan({ aksi: 'selesai', ...f }).then((h) => h && selesai(`${w.nomor} selesai`))}>
      {tampil}
      <Isian nama="Pekerjaan yang dilakukan" wajib nilai={f.tindakan} ubah={(tindakan) => setF({ ...f, tindakan })} petunjuk="Contoh: Ganti oli dan filter" />
      {w.jadwal.length > 0 && <p className="text-xs font-bold text-slate-700">Servis yang dikerjakan. Jatuh tempo berikutnya dihitung dari sini.</p>}
      {w.jadwal.map((j) => <Centang key={j.id} nama={j.nama} hidup={f.jadwalId.includes(j.id)} ubah={(v) => setF({ ...f, jadwalId: alihkan(f.jadwalId, j.id, v) })} />)}
      {w.unit.pola === 'unit' && (
        <div className="grid grid-cols-2 gap-3">
          {meter('Hour meter', 'hourMeter', pilih.some((j) => j.tiapJam !== null), w.unit.meter)}
          {meter('Kilometer', 'kilometer', pilih.some((j) => j.tiapKm !== null), w.unit.kilometer)}
        </div>
      )}
      <IsianLain>
        <Isian nama="Tanggal selesai" jenis="date" wajib min={w.mulai} maks={hariWib()} nilai={f.selesai} ubah={(v) => setF({ ...f, selesai: v })} />
        <Isian nama="Mekanik atau bengkel" nilai={f.mekanik} ubah={(mekanik) => setF({ ...f, mekanik })} />
      </IsianLain>
      <FotoNota kecil label="Foto sesudah dikerjakan" foto={f.foto} maks={4} onChange={(foto) => setF((s) => ({ ...s, foto }))} onProses={setProses} />
    </Formulir>
  );
}

const pilihanSuku = (barang: BarangSuku[]) => [['', 'Pilih barang'], ...barang.map((b) => [b.sku, `${b.namaBarang}, sisa ${b.stok.toLocaleString('id-ID')} ${b.satuanDasar || 'pcs'}`] as const)] as (readonly [string, string])[];
export const useBarangServis = () => useMuat<{ cabang: string; barang: BarangSuku[] }>('/api/servis/barang');
export const PilihBarang = ({ barang, nilai, ubah, nama = 'Barang' }: { barang: BarangSuku[]; nilai: string; ubah: (sku: string) => void; nama?: string }) => <Pilihan nama={nama} wajib nilai={nilai} ubah={ubah} opsi={pilihanSuku(barang)} />;

function DialogSuku({ w, tutup, selesai }: Props) {
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi(`/api/servis/${w.id}`, beri);
  const { data, galat } = useBarangServis();
  const [f, setF] = useState({ sku: '', qty: '1', satuan: '', isi: '' });
  const b = data?.barang.find((x) => x.sku === f.sku);
  const satuan = b ? daftarSatuan(b) : [];
  const berubah = satuan.find((s) => s.nama === f.satuan)?.isi === null;
  return (
    <Formulir judul="Pakai suku cadang" sub={data ? `Stok cabang ${data.cabang} langsung berkurang` : w.unit.kode} tombol="Simpan" sibuk={sibuk || !data} tutup={tutup} simpan={() => void jalankan({ aksi: 'suku', ...f }).then((h) => h && selesai('Suku cadang tersimpan'))}>
      {tampil}
      {galat && <p role="alert" className="text-sm font-semibold text-red-800">{galat}</p>}
      {data && !data.barang.length && <Kosong>Belum ada barang berstok di cabang {data.cabang}. Catat dulu di Barang Masuk.</Kosong>}
      {data && data.barang.length > 0 && <PilihBarang barang={data.barang} nilai={f.sku} ubah={(sku) => { const x = data.barang.find((y) => y.sku === sku); setF({ ...f, sku, satuan: x ? daftarSatuan(x)[0].nama : '', isi: '' }); }} />}
      {b && (
        <div className="grid grid-cols-2 gap-3">
          <Isian nama="Jumlah" jenis="number" min={0} langkah="any" wajib nilai={f.qty} ubah={(qty) => setF({ ...f, qty })} />
          <Pilihan nama="Satuan" nilai={f.satuan} ubah={(s) => setF({ ...f, satuan: s, isi: '' })} opsi={satuan.map((s) => [s.nama, s.nama] as const)} />
          {berubah && <Isian nama={`Isi 1 ${f.satuan} (${b.satuanDasar || 'pcs'})`} jenis="number" min={0} langkah="any" wajib nilai={f.isi} ubah={(isi) => setF({ ...f, isi })} />}
        </div>
      )}
    </Formulir>
  );
}

function DialogJasa({ w, tutup, selesai }: Props) {
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi(`/api/servis/${w.id}`, beri);
  const [f, setF] = useState({ bengkel: '', uraian: '', jumlah: '', tanggal: hariWib(), metode: 'transfer', jatuhTempo: '' });
  return (
    <Formulir judul="Jasa bengkel luar" sub={`${w.nomor}, ${w.unit.kode}`} tombol="Simpan" sibuk={sibuk} tutup={tutup} simpan={() => void jalankan({ aksi: 'jasa', ...f }).then((h) => h && selesai('Jasa tersimpan'))}>
      {tampil}
      <Isian nama="Nama bengkel" wajib nilai={f.bengkel} ubah={(bengkel) => setF({ ...f, bengkel })} />
      <IsianRupiah nama="Biaya" wajib nilai={f.jumlah} ubah={(jumlah) => setF({ ...f, jumlah })} />
      <Pilihan nama="Dibayar" nilai={f.metode} ubah={(metode) => setF({ ...f, metode })} opsi={[['transfer', 'Bank'], ['tunai', 'Tunai'], ['hutang', 'Belum dibayar, jadi hutang']]} />
      {f.metode === 'hutang' && <Isian nama="Jatuh tempo (boleh kosong)" jenis="date" min={f.tanggal} nilai={f.jatuhTempo} ubah={(jatuhTempo) => setF({ ...f, jatuhTempo })} bantuan="Kosong = 30 hari. Dibayar dari menu Hutang." />}
      <IsianLain>
        <Isian nama="Pekerjaan" nilai={f.uraian} ubah={(uraian) => setF({ ...f, uraian })} />
        <Isian nama="Tanggal" jenis="date" wajib maks={hariWib()} nilai={f.tanggal} ubah={(tanggal) => setF({ ...f, tanggal })} />
      </IsianLain>
    </Formulir>
  );
}

function DialogTagih({ w, tutup, selesai }: Props) {
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi(`/api/servis/${w.id}`, beri);
  const [jumlah, setJumlah] = useState(String(w.uang?.ditagih || ''));
  return (
    <Formulir judul="Tagih ke penyewa" sub={`${w.kontrak?.nomor}, ${w.kontrak?.pelanggan}`} tombol="Simpan" sibuk={sibuk} tutup={tutup} simpan={() => void jalankan({ aksi: 'tagih', jumlah }).then((h) => h && selesai(Number(jumlah) ? 'Masuk ke tagihan kontrak' : 'Tagihan dihapus'))}>
      {tampil}
      <IsianRupiah nama="Jumlah yang ditagih" nilai={jumlah} ubah={setJumlah} bantuan="Masuk ke tagihan sewa berikutnya sebagai ganti rugi. Kosong = tidak ditagih, biayanya ditanggung kita." />
    </Formulir>
  );
}

function DialogBatal({ w, tutup, selesai }: Props) {
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi(`/api/servis/${w.id}`, beri);
  const [alasan, setAlasan] = useState('');
  return (
    <Formulir judul="Batalkan perintah kerja" sub={`${w.nomor}, ${w.unit.kode}`} tombol="Batalkan perintah kerja" sibuk={sibuk} tutup={tutup} simpan={() => void jalankan({ aksi: 'batal', alasan }).then((h) => h && selesai(`${w.nomor} dibatalkan`))}>
      {tampil}
      <Isian nama="Alasan" wajib nilai={alasan} ubah={setAlasan} bantuan="Alat kembali ke status sebelumnya." />
    </Formulir>
  );
}

const DIALOG: Record<AksiWo, (p: Props) => React.ReactNode> = { selesai: DialogSelesaiWo, suku: DialogSuku, jasa: DialogJasa, tagih: DialogTagih, batal: DialogBatal };
export function DialogWo({ aksi, ...p }: Props & { aksi: AksiWo }) {
  const Isi = DIALOG[aksi];
  return <Isi {...p} />;
}

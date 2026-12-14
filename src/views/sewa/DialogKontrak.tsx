'use client';

// Dialog halaman kontrak selain serah terima: keputusan penawaran, adendum, operator, tagihan, dan uang titipan.
import { useState } from 'react';
import { geserHari } from '@/shared/lib/sewa-hitung';
import { formatRupiah, formatTanggal } from '@/shared/lib/utils';
import { Formulir, Isian, IsianRupiah, Pilihan, tombolKedua, useMuat, usePesan } from './bersama';
import { hariWib, IsianIzin, TombolHapus, useAksi, type AlatKalender, type Kontrak, type Uang, type UnitKontrak } from './potongan';

interface Props { k: Kontrak; tutup: () => void; selesai: (pesan: string) => void }
const METODE = [['transfer', 'Bank'], ['tunai', 'Tunai']] as const;
const JENIS = { deposit: 'Uang titipan', dimuka: 'Sewa di muka' } as const;

export type AksiRingkas = 'setujui' | 'batal' | 'perpanjang' | 'ganti' | 'pindah' | 'lapor-selesai' | 'operator' | 'batal-alat' | 'batal-tagihan' | 'batal-titipan';
const JUDUL: Record<AksiRingkas, [string, string]> = {
  setujui: ['Setujui penawaran', 'Setujui'], batal: ['Batalkan', 'Batalkan'], perpanjang: ['Perpanjang sewa', 'Perpanjang'], ganti: ['Ganti alat', 'Ganti alat'], pindah: ['Pindah lokasi', 'Setujui pindah'],
  'lapor-selesai': ['Penyewa lapor selesai', 'Simpan'], operator: ['Tugaskan operator', 'Simpan'], 'batal-alat': ['Batalkan satu alat', 'Batalkan alat'], 'batal-tagihan': ['Batalkan tagihan', 'Batalkan tagihan'], 'batal-titipan': ['Batalkan catatan uang', 'Batalkan catatan'],
};

/** Aksi yang isiannya satu sampai tiga kolom. `ref` = nomor tagihan atau id catatan uang. */
export function DialogRingkas({ k, aksi, rujukan = '', tutup, selesai }: Props & { aksi: AksiRingkas; rujukan?: string }) {
  const { beri, tampil } = usePesan();
  const { sibuk, butuhIzin, jalankan } = useAksi(`/api/sewa/kontrak/${k.id}`, beri);
  const jalan = k.unit.filter((u) => (u.status === 'dipesan' || u.status === 'keluar') && !u.hentiPada);
  const calon = aksi === 'batal-alat' ? jalan.filter((u) => u.status === 'dipesan') : aksi === 'ganti' ? jalan.filter((u) => u.tunggal) : jalan.filter((u) => u.denganOperator);
  const [f, setF] = useState({
    unit: calon[0]?.id ?? '', alatId: '', operatorId: calon[0]?.operatorId ?? '', tanggal: aksi === 'lapor-selesai' ? k.laporSelesai ?? hariWib() : hariWib(), selesai: geserHari(k.selesai > hariWib() ? k.selesai : hariWib(), 1),
    proyekId: k.proyekId ?? '', alamat: k.alamat, alasan: '', izin: '',
  });
  const isi = (n: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [n]: v }));
  const u = k.unit.find((x) => x.id === f.unit);
  const alat = useMuat<AlatKalender[]>(aksi === 'ganti' && u ? `/api/sewa/kalender?dari=${f.tanggal}&sampai=${u.selesai > f.tanggal ? u.selesai : f.tanggal}` : '');
  const operator = useMuat<{ operator: { id: string; nama: string; aktif: boolean }[] }>(aksi === 'operator' ? '/api/sewa/operator' : '');
  const proyek = useMuat<{ id: string; nama: string; aktif: boolean }[]>(aksi === 'pindah' ? `/api/proyek?kontak=${k.kontakId}` : '');
  const [judul, tombol] = JUDUL[aksi];

  const kirim = async (tambahan: object = {}) => {
    const h = await jalankan({ aksi, ...f, kontrakUnitId: f.unit, noFaktur: rujukan, titipanId: rujukan, ...tambahan });
    if (h) selesai({ setujui: 'Disetujui, alat sudah dipesan', batal: 'Dibatalkan', perpanjang: 'Sewa diperpanjang', ganti: 'Alat diganti', pindah: 'Lokasi diperbarui', 'lapor-selesai': 'Tersimpan', operator: 'Operator tersimpan', 'batal-alat': 'Alat dibatalkan', 'batal-tagihan': 'Tagihan dibatalkan', 'batal-titipan': 'Catatan dibatalkan' }[aksi]);
  };

  return (
    <Formulir judul={judul} sub={rujukan && aksi === 'batal-tagihan' ? rujukan : `${k.nomor}, ${k.pelanggan}`} tombol={tombol} sibuk={sibuk} tutup={tutup} simpan={() => void kirim()}>
      {tampil}
      {aksi === 'setujui' && <p className="text-sm text-slate-700">Alat dikunci {formatTanggal(k.mulai)} sampai {formatTanggal(k.selesai)} dan nomor kontrak dibuat.{k.uang && k.uang.material.length > 0 && ' Material menjadi pesanan di Penjualan.'}</p>}
      {aksi === 'perpanjang' && <Isian nama="Selesai sewa yang baru" jenis="date" wajib min={geserHari(k.selesai, 1)} nilai={f.selesai} ubah={isi('selesai')} bantuan={`Sekarang ${formatTanggal(k.selesai)}. Tercatat sebagai adendum.`} />}
      {aksi === 'ganti' && (
        <>
          <Pilihan nama="Alat yang diganti" wajib nilai={f.unit} ubah={isi('unit')} opsi={calon.map((x) => [x.id, `${x.kode} ${x.merek}`] as const)} />
          {u?.status === 'keluar' && <Isian nama="Tanggal ganti" jenis="date" wajib min={u.keluarPada ?? undefined} maks={hariWib()} nilai={f.tanggal} ubah={isi('tanggal')} bantuan="Alat lama berhenti dihitung pada tanggal ini" />}
          <Pilihan nama="Alat pengganti yang kosong" wajib nilai={f.alatId} ubah={isi('alatId')} opsi={[['', alat.data ? 'Pilih alat' : 'Memuat...'], ...(alat.data ?? []).filter((x) => x.pola === 'unit' && x.status === 'tersedia' && !x.pakai.some((p) => p.status !== 'kembali')).map((x) => [x.id, `${x.kode} ${x.jenis} ${x.merek}`] as const)]} />
        </>
      )}
      {aksi === 'batal-alat' && <Pilihan nama="Alat yang tidak jadi diambil" wajib nilai={f.unit} ubah={isi('unit')} opsi={calon.map((x) => [x.id, `${x.kode} ${x.merek}`] as const)} />}
      {aksi === 'pindah' && (
        <>
          {!!proyek.data?.length && <Pilihan nama="Proyek" nilai={f.proyekId} ubah={isi('proyekId')} opsi={[['', 'Tanpa proyek'], ...proyek.data.filter((p) => p.aktif || p.id === f.proyekId).map((p) => [p.id, p.nama] as const)]} />}
          <Isian nama="Alamat yang baru" wajib nilai={f.alamat} ubah={isi('alamat')} bantuan="Tercatat sebagai adendum" />
        </>
      )}
      {aksi === 'lapor-selesai' && (
        <>
          <Isian nama="Tanggal penyewa memberi tahu" jenis="date" wajib min={k.mulai} maks={hariWib()} nilai={f.tanggal} ubah={isi('tanggal')} bantuan={k.hentiTagih === 'lapor' ? 'Tagihan berhenti pada tanggal ini' : 'Catatan saja. Tagihan berhenti saat alat tiba di gudang.'} />
          {k.laporSelesai && <button type="button" disabled={sibuk} onClick={() => void kirim({ tanggal: '' })} className={tombolKedua}>Cabut laporan selesai</button>}
        </>
      )}
      {aksi === 'operator' && (
        <>
          <Pilihan nama="Alat" wajib nilai={f.unit} ubah={(v) => setF({ ...f, unit: v, operatorId: k.unit.find((x) => x.id === v)?.operatorId ?? '' })} opsi={calon.map((x) => [x.id, `${x.kode} ${x.merek}`] as const)} />
          <Pilihan nama="Operator" nilai={f.operatorId} ubah={isi('operatorId')} opsi={[['', operator.data ? 'Belum ditentukan' : 'Memuat...'], ...(operator.data?.operator ?? []).filter((o) => o.aktif || o.id === f.operatorId).map((o) => [o.id, o.nama] as const)]} />
        </>
      )}
      {['batal', 'ganti', 'batal-alat', 'batal-tagihan', 'batal-titipan'].includes(aksi) && <Isian nama="Alasan" wajib nilai={f.alasan} ubah={isi('alasan')} />}
      {butuhIzin && <IsianIzin nilai={f.izin} ubah={isi('izin')} />}
    </Formulir>
  );
}

const JENIS_TAMBAHAN = [['lain', 'Biaya lain'], ['mobilisasi', 'Mobilisasi'], ['denda', 'Denda atau ganti rugi']] as const;
/** Ubah tanggal batas dan biaya tambahan rancangan, atau membuat rancangan baru. */
export function DialogRancangan({ k, uang, tutup, selesai }: Props & { uang: Uang }) {
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi(`/api/sewa/kontrak/${k.id}`, beri);
  const r = uang.rancangan;
  const [sampai, setSampai] = useState(r?.sampai ?? hariWib());
  const [tambahan, setTambahan] = useState(() => r?.baris.filter((b) => b.manual).map((b) => ({ jenis: b.jenis as string, uraian: b.uraian, jumlah: String(b.total) })) ?? []);
  const ubah = (i: number, isi: Partial<(typeof tambahan)[number]>) => setTambahan((s) => s.map((t, j) => (j === i ? { ...t, ...isi } : t)));
  return (
    <Formulir judul={r ? 'Ubah rancangan tagihan' : 'Buat tagihan'} sub={`${k.nomor}, ${k.pelanggan}`} tombol="Simpan rancangan" sibuk={sibuk} tutup={tutup} simpan={() => void jalankan({ aksi: 'rancangan', sampai, tambahan }).then((h) => h && selesai('Rancangan tagihan tersimpan'))}>
      {tampil}
      {r?.akhir ? <p className="text-sm text-slate-700">Tagihan akhir sampai {formatTanggal(r.sampai)}, semua alat sudah kembali.</p> : <Isian nama="Tagih pemakaian sampai" jenis="date" wajib maks={hariWib()} nilai={sampai} ubah={setSampai} />}
      <p className="text-sm text-slate-700">Sewa, mobilisasi, denda telat, dan ganti rugi dihitung otomatis. Tambahkan di sini hanya yang belum terhitung.</p>
      {tambahan.map((t, i) => (
        <section key={i} aria-label={`Biaya tambahan ${i + 1}`} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
          <Isian nama="Keterangan" wajib nilai={t.uraian} ubah={(v) => ubah(i, { uraian: v })} />
          <div className="grid grid-cols-2 gap-3"><Pilihan nama="Jenis" nilai={t.jenis} ubah={(v) => ubah(i, { jenis: v })} opsi={JENIS_TAMBAHAN} /><IsianRupiah nama="Jumlah" wajib nilai={t.jumlah} ubah={(v) => ubah(i, { jumlah: v })} /></div>
          <TombolHapus nama={`biaya ${i + 1}`} hapus={() => setTambahan((s) => s.filter((_, j) => j !== i))} />
        </section>
      ))}
      <button type="button" onClick={() => setTambahan((s) => [...s, { jenis: 'lain', uraian: '', jumlah: '' }])} className={tombolKedua}>Tambah biaya</button>
    </Formulir>
  );
}

export const IsiTagihan = ({ t }: { t: { baris: { uraian: string; total: number }[]; subtotal: number; ppn: number; pph23: number; total: number } }) => (
  <dl className="divide-y divide-slate-100 text-sm">
    {t.baris.map((b, i) => <div key={i} className="flex justify-between gap-3 py-2"><dt className="text-slate-700">{b.uraian}</dt><dd className="shrink-0 tabular-nums text-slate-900">{formatRupiah(b.total)}</dd></div>)}
    {t.ppn > 0 && <div className="flex justify-between gap-3 py-2"><dt className="text-slate-700">PPN</dt><dd className="tabular-nums text-slate-900">{formatRupiah(t.ppn)}</dd></div>}
    <div className="flex justify-between gap-3 py-2 font-bold text-slate-900"><dt>Total tagihan</dt><dd className="tabular-nums">{formatRupiah(t.total)}</dd></div>
    {t.pph23 > 0 && <div className="flex justify-between gap-3 py-2"><dt className="text-slate-700">PPh 23 yang dipotong penyewa</dt><dd className="tabular-nums text-slate-900">{formatRupiah(t.pph23)}</dd></div>}
  </dl>
);

export function DialogTerbit({ k, uang, tutup, selesai }: Props & { uang: Uang }) {
  const { beri, tampil } = usePesan();
  const { sibuk, butuhIzin, jalankan } = useAksi<{ noFaktur: string }>(`/api/sewa/kontrak/${k.id}`, beri);
  const [f, setF] = useState({ tanggal: hariWib(), izin: '' });
  const r = uang.rancangan;
  if (!r) return null;
  return (
    <Formulir judul="Terbitkan tagihan" sub={`${k.nomor}, ${k.pelanggan}`} tombol="Terbitkan" sibuk={sibuk} tutup={tutup} simpan={() => void jalankan({ aksi: 'terbit', tagihanId: r.id, ...f }).then((h) => h && selesai(`${h.data.noFaktur} terbit`))}>
      {tampil}
      <div className="rounded-xl border border-slate-200 bg-white p-3"><IsiTagihan t={r} /></div>
      {uang.saldo.dimuka > 0 && <p className="text-sm text-slate-700">Sewa dibayar di muka {formatRupiah(uang.saldo.dimuka)} otomatis mengurangi tagihan ini.</p>}
      <Isian nama="Tanggal tagihan" jenis="date" wajib min={r.sampai} maks={hariWib()} nilai={f.tanggal} ubah={(v) => setF({ ...f, tanggal: v })} />
      {butuhIzin && <IsianIzin nilai={f.izin} ubah={(v) => setF({ ...f, izin: v })} />}
    </Formulir>
  );
}

export type AksiUang = 'terima-titipan' | 'pakai-titipan' | 'kembalikan-titipan';
const JUDUL_UANG: Record<AksiUang, string> = { 'terima-titipan': 'Terima uang', 'pakai-titipan': 'Pakai untuk tagihan', 'kembalikan-titipan': 'Kembalikan uang' };
export function DialogTitipan({ k, uang, aksi, tutup, selesai }: Props & { uang: Uang; aksi: AksiUang }) {
  const { beri, tampil } = usePesan();
  const { sibuk, butuhIzin, jalankan } = useAksi<{ nomor: string }>(`/api/sewa/kontrak/${k.id}`, beri);
  const belum = uang.tagihan.filter((t) => t.sisa > 0);
  const terima = aksi === 'terima-titipan';
  const jumlahAwal = (jenis: 'deposit' | 'dimuka', faktur = belum[0]) => {
    const n = terima ? (jenis === 'deposit' ? Math.max(0, uang.deposit - uang.saldo.deposit) : 0) : aksi === 'pakai-titipan' ? Math.min(uang.saldo[jenis], faktur?.sisa ?? 0) : uang.saldo[jenis];
    return n ? String(n) : '';
  };
  const jenisAwal = terima || uang.saldo.deposit > 0 ? 'deposit' : 'dimuka';
  const [f, setF] = useState({ jenis: jenisAwal as 'deposit' | 'dimuka', jumlah: jumlahAwal(jenisAwal), metode: 'transfer', tanggal: hariWib(), noFaktur: belum[0]?.noFaktur ?? '', izin: '' });
  const pilihan = (Object.keys(JENIS) as ('deposit' | 'dimuka')[]).filter((j) => terima || uang.saldo[j] > 0);
  return (
    <Formulir judul={JUDUL_UANG[aksi]} sub={`${k.nomor}, ${k.pelanggan}`} tombol="Simpan" sibuk={sibuk} tutup={tutup} simpan={() => void jalankan({ aksi, ...f }).then((h) => h && selesai(`${h.data.nomor} tersimpan`))}>
      {tampil}
      <Pilihan nama="Jenis uang" nilai={f.jenis} ubah={(v) => { const jenis = v as 'deposit' | 'dimuka'; setF({ ...f, jenis, jumlah: jumlahAwal(jenis, belum.find((t) => t.noFaktur === f.noFaktur)) }); }} opsi={pilihan.map((j) => [j, `${JENIS[j]}${terima ? '' : `, sisa ${formatRupiah(uang.saldo[j])}`}`] as const)} />
      {aksi === 'pakai-titipan' && <Pilihan nama="Tagihan" wajib nilai={f.noFaktur} ubah={(v) => setF({ ...f, noFaktur: v, jumlah: jumlahAwal(f.jenis, belum.find((t) => t.noFaktur === v)) })} opsi={belum.map((t) => [t.noFaktur, `${t.noFaktur}, sisa ${formatRupiah(t.sisa)}`] as const)} />}
      <IsianRupiah nama="Jumlah" wajib nilai={f.jumlah} ubah={(v) => setF({ ...f, jumlah: v })} />
      {aksi !== 'pakai-titipan' && (
        <div className="grid grid-cols-2 gap-3">
          <Pilihan nama={terima ? 'Uang masuk ke' : 'Uang keluar dari'} nilai={f.metode} ubah={(v) => setF({ ...f, metode: v })} opsi={METODE} />
          <Isian nama="Tanggal" jenis="date" wajib maks={hariWib()} nilai={f.tanggal} ubah={(v) => setF({ ...f, tanggal: v })} />
        </div>
      )}
      {butuhIzin && <IsianIzin nilai={f.izin} ubah={(v) => setF({ ...f, izin: v })} />}
    </Formulir>
  );
}

export const namaUnit = (u: Pick<UnitKontrak, 'kode' | 'jenis' | 'merek' | 'tipe'>) => [u.kode, u.jenis, u.merek, u.tipe].filter(Boolean).join(' ');

'use client';

// Serah terima keluar dan masuk, pemeriksaan alat kembali, dan timesheet. Dipakai petugas gudang di ponsel.
import { useState } from 'react';
import { GOLONGAN, SEBAB_HENTI } from '@/shared/lib/sewa-hitung';
import { formatTanggal } from '@/shared/lib/utils';
import FotoNota from '@/views/biaya-operasional/FotoNota';
import { Formulir, Isian, IsianRupiah, Pilihan, tombolKedua, usePesan } from './bersama';
import { Centang, DeretFoto, hariWib, IsianIzin, IsianLain, TandaTangan, TombolHapus, useAksi, type Kontrak, type UnitKontrak } from './potongan';

interface Props { k: Kontrak; tutup: () => void; selesai: (pesan: string) => void }
const MAKS_FOTO = 20; // sama dengan batas server untuk satu serah terima
const BBM = [['', 'Tidak dicatat'], ['0', 'Kosong'], ['25', 'Seperempat'], ['50', 'Setengah'], ['75', 'Tiga perempat'], ['100', 'Penuh']] as const;

interface Baris { pilih: boolean; jumlah: string; hilang: string; hourMeter: string; kilometer: string; bbm: string; periksa: Record<string, boolean>; ada: Record<string, string>; catatan: string; foto: string[] }
const awal = (u: UnitKontrak, masuk: boolean): Baris => ({
  pilih: true, jumlah: String(u.sisa), hilang: '', hourMeter: masuk ? '' : String(u.hourMeter ?? ''), kilometer: masuk ? '' : String(u.kilometer ?? ''), bbm: '',
  periksa: Object.fromEntries(u.periksa.map((n) => [n, true])), ada: Object.fromEntries(u.perlengkapan.filter((p) => !p.sku).map((p) => [p.nama, String(p.jumlah)])), catatan: '', foto: [],
});

export function DialogSerah({ k, arah, tutup, selesai }: Props & { arah: 'keluar' | 'masuk' }) {
  const masuk = arah === 'masuk';
  const unit = k.unit.filter((u) => u.status === (masuk ? 'keluar' : 'dipesan'));
  const { beri, tampil } = usePesan();
  const { sibuk, butuhIzin, jalankan } = useAksi<{ nomor: string }>(`/api/sewa/kontrak/${k.id}`, beri);
  const [baris, setBaris] = useState<Record<string, Baris>>(() => Object.fromEntries(unit.map((u) => [u.id, awal(u, masuk)])));
  const [f, setF] = useState({ tanggal: hariWib(), penerima: '', catatan: '', ttdPetugas: '', ttdPenyewa: '', izin: '' });
  const [proses, setProses] = useState(false);
  const ubah = (id: string, isi: Partial<Baris>) => setBaris((s) => ({ ...s, [id]: { ...s[id], ...isi } }));
  const jumlahFoto = unit.reduce((s, u) => s + (baris[u.id].pilih ? baris[u.id].foto.length : 0), 0);

  const simpan = async () => {
    const pilih = unit.filter((u) => baris[u.id].pilih);
    if (!pilih.length) return beri('Pilih alat yang diserahterimakan', true);
    if (!f.ttdPetugas || !f.ttdPenyewa) return beri('Tanda tangan petugas dan penyewa wajib diisi', true);
    const h = await jalankan({
      aksi: arah, ...f,
      baris: pilih.map((u) => {
        const b = baris[u.id];
        return { kontrakUnitId: u.id, jumlah: b.jumlah, hilang: b.hilang, hourMeter: b.hourMeter, kilometer: b.kilometer, bbm: b.bbm, catatan: b.catatan, foto: b.foto, periksa: u.periksa.map((nama) => ({ nama, baik: b.periksa[nama] })), perlengkapan: Object.entries(b.ada).map(([nama, ada]) => ({ nama, ada })) };
      }),
    });
    if (h) selesai(`${h.data.nomor} tersimpan`);
  };

  return (
    <Formulir judul={masuk ? 'Serah terima kembali' : 'Serah terima keluar'} sub={`${k.nomor}, ${k.pelanggan}`} tombol="Simpan berita acara" sibuk={sibuk || proses} tutup={tutup} simpan={() => void simpan()} lebar="max-w-2xl">
      {tampil}
      {unit.map((u) => {
        const b = baris[u.id];
        const meter = u.satuan === 'jam';
        return (
          <section key={u.id} aria-label={u.kode} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <Centang nama={`${u.kode} ${u.merek} ${u.tipe}${u.jumlah > 1 ? `, ${masuk ? u.sisa : u.jumlah} buah` : ''}${u.hentiPada ? ' (sudah diganti)' : ''}`} hidup={b.pilih} ubah={(v) => ubah(u.id, { pilih: v })} />
            {b.pilih && (
              <>
                {u.pola === 'jumlah' && masuk && (
                  <div className="grid grid-cols-2 gap-3">
                    <Isian nama="Kembali" jenis="number" min={0} maks={u.sisa} wajib nilai={b.jumlah} ubah={(v) => ubah(u.id, { jumlah: v })} bantuan={`Di penyewa ${u.sisa}`} />
                    <Isian nama="Hilang" jenis="number" min={0} maks={u.sisa} nilai={b.hilang} ubah={(v) => ubah(u.id, { hilang: v })} bantuan="Kosong = tidak ada" />
                  </div>
                )}
                {u.pola === 'unit' && (
                  <div className="grid grid-cols-2 gap-3">
                    <Isian nama={`Hour meter${meter ? '' : ' (boleh kosong)'}`} jenis="number" min={0} langkah="0.1" wajib={meter} nilai={b.hourMeter} ubah={(v) => ubah(u.id, { hourMeter: v })} bantuan={u.hourMeter !== null ? `Terakhir ${u.hourMeter.toLocaleString('id-ID')}` : undefined} />
                    <Pilihan nama="Isi BBM" nilai={b.bbm} ubah={(v) => ubah(u.id, { bbm: v })} opsi={BBM} />
                  </div>
                )}
                <FotoNota kecil label="Foto kondisi alat" foto={b.foto} maks={Math.min(4, b.foto.length + MAKS_FOTO - jumlahFoto)} onChange={(foto) => ubah(u.id, { foto })} onProses={setProses} />
                <IsianLain judul={`Kondisi${Object.keys(b.ada).length ? ' dan perlengkapan' : ''}`}>
                  {u.pola === 'unit' && <Isian nama="Kilometer (boleh kosong)" jenis="number" min={0} nilai={b.kilometer} ubah={(v) => ubah(u.id, { kilometer: v })} bantuan={u.kilometer !== null ? `Terakhir ${u.kilometer.toLocaleString('id-ID')}` : undefined} />}
                  <p className="text-xs font-bold text-slate-700">Hilangkan centang bila tidak baik</p>
                  {u.periksa.map((n) => <Centang key={n} nama={n} hidup={b.periksa[n]} ubah={(v) => ubah(u.id, { periksa: { ...b.periksa, [n]: v } })} />)}
                  {u.perlengkapan.filter((p) => !p.sku).map((p) => masuk
                    ? <Isian key={p.nama} nama={`${p.nama} yang kembali (dari ${p.jumlah})`} jenis="number" min={0} maks={p.jumlah} wajib nilai={b.ada[p.nama]} ubah={(v) => ubah(u.id, { ada: { ...b.ada, [p.nama]: v } })} />
                    : <p key={p.nama} className="text-sm text-slate-700">Ikut: {p.nama} {p.jumlah}</p>)}
                  <Isian nama="Catatan" nilai={b.catatan} ubah={(v) => ubah(u.id, { catatan: v })} />
                </IsianLain>
              </>
            )}
          </section>
        );
      })}
      <div className="grid gap-3 sm:grid-cols-2">
        <Isian nama="Tanggal" jenis="date" wajib maks={hariWib()} nilai={f.tanggal} ubah={(v) => setF({ ...f, tanggal: v })} />
        <Isian nama="Nama wakil penyewa" wajib nilai={f.penerima} ubah={(v) => setF({ ...f, penerima: v })} />
      </div>
      <Isian nama="Catatan (boleh kosong)" nilai={f.catatan} ubah={(v) => setF({ ...f, catatan: v })} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TandaTangan nama="petugas" ubah={(v) => setF((s) => ({ ...s, ttdPetugas: v }))} />
        <TandaTangan nama="wakil penyewa" ubah={(v) => setF((s) => ({ ...s, ttdPenyewa: v }))} />
      </div>
      {butuhIzin && <IsianIzin nilai={f.izin} ubah={(v) => setF({ ...f, izin: v })} />}
    </Formulir>
  );
}

/** Keadaan satu alat saat keluar atau kembali, untuk dibandingkan berdampingan. */
function Keadaan({ judul, s }: { judul: string; s: Kontrak['serah'][number]['unit'][number] | undefined }) {
  if (!s) return <div><p className="text-xs font-bold text-slate-700">{judul}</p><p className="text-sm text-slate-600">Tidak ada catatan</p></div>;
  const buruk = s.periksa.filter((p) => !p.baik).map((p) => p.nama);
  const kurang = s.perlengkapan.filter((p) => p.ada < p.jumlah).map((p) => `${p.nama} ${p.ada} dari ${p.jumlah}`);
  return (
    <div className="min-w-0 space-y-1 text-sm text-slate-700">
      <p className="text-xs font-bold text-slate-700">{judul}</p>
      <p>{[s.hourMeter !== null && `HM ${s.hourMeter.toLocaleString('id-ID')}`, s.kilometer !== null && `KM ${s.kilometer.toLocaleString('id-ID')}`, s.bbm !== null && `BBM ${s.bbm}%`].filter(Boolean).join(', ') || 'Meter tidak dicatat'}</p>
      {buruk.length > 0 && <p className="font-semibold text-red-800">Tidak baik: {buruk.join(', ')}</p>}
      {kurang.length > 0 && <p className="font-semibold text-red-800">Kurang: {kurang.join(', ')}</p>}
      {s.catatan && <p>{s.catatan}</p>}
      <DeretFoto foto={s.foto} nama={`${s.kode} ${judul.toLowerCase()}`} />
    </div>
  );
}

interface Temuan { uraian: string; golongan: string; biaya: string; foto: string[] }
export function DialogInspeksi({ k, tutup, selesai }: Props) {
  const tunggu = k.serah.filter((s) => s.arah === 'masuk').flatMap((s) => s.unit).filter((x) => !x.inspeksiPada);
  const x = tunggu[0];
  const keluar = k.serah.filter((s) => s.arah === 'keluar').flatMap((s) => s.unit).find((y) => y.kontrakUnitId === x?.kontrakUnitId);
  const u = k.unit.find((y) => y.id === x?.kontrakUnitId);
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi<{ noBar: string | null }>(`/api/sewa/kontrak/${k.id}`, beri);
  const [temuan, setTemuan] = useState<Temuan[]>(() => x?.perlengkapan.filter((p) => p.ada < p.jumlah).map((p) => ({ uraian: `${p.nama} kurang ${p.jumlah - p.ada}`, golongan: 'hilang', biaya: '', foto: [] })) ?? []);
  const [hilang, setHilang] = useState(String(x?.jumlahHilang || ''));
  const [servis, setServis] = useState(false);
  const [proses, setProses] = useState(false);
  if (!x || !u) return null;
  const ubah = (i: number, isi: Partial<Temuan>) => setTemuan((s) => s.map((t, j) => (j === i ? { ...t, ...isi } : t)));
  const jumlahFoto = temuan.reduce((s, t) => s + t.foto.length, 0);
  const simpan = async () => {
    const h = await jalankan({ aksi: 'inspeksi', serahUnitId: x.id, temuan, jumlahHilang: hilang, perluServis: servis });
    if (h) selesai(`${x.kode} selesai diperiksa${h.data.noBar ? `, ${h.data.noBar}` : ''}`);
  };
  return (
    <Formulir judul={`Periksa ${x.kode}`} sub={tunggu.length > 1 ? `${tunggu.length} alat menunggu pemeriksaan` : 'Bandingkan dengan keadaan saat keluar'} tombol="Selesai diperiksa" sibuk={sibuk || proses} tutup={tutup} simpan={() => void simpan()} lebar="max-w-2xl">
      {tampil}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-3"><Keadaan judul="Saat keluar" s={keluar} /><Keadaan judul="Saat kembali" s={x} /></div>
      {temuan.map((t, i) => (
        <section key={i} aria-label={`Temuan ${i + 1}`} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
          <Isian nama={`Temuan ${i + 1}`} wajib nilai={t.uraian} ubah={(v) => ubah(i, { uraian: v })} petunjuk="Contoh: Kaca depan pecah" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Pilihan nama="Golongan" nilai={t.golongan} ubah={(v) => ubah(i, { golongan: v })} opsi={Object.entries(GOLONGAN)} />
            {(t.golongan === 'baru' || t.golongan === 'hilang') && <IsianRupiah nama="Biaya ganti rugi" nilai={t.biaya} ubah={(v) => ubah(i, { biaya: v })} bantuan="Boleh kosong, Finance bisa menambahkannya di tagihan" />}
          </div>
          <FotoNota kecil label="Foto temuan" foto={t.foto} maks={Math.min(4, t.foto.length + MAKS_FOTO - jumlahFoto)} onChange={(foto) => ubah(i, { foto })} onProses={setProses} />
          <TombolHapus nama={`temuan ${i + 1}`} hapus={() => setTemuan((s) => s.filter((_, j) => j !== i))} />
        </section>
      ))}
      <button type="button" onClick={() => setTemuan((s) => [...s, { uraian: '', golongan: 'baru', biaya: '', foto: [] }])} className={tombolKedua}>Tambah temuan</button>
      {u.pola === 'jumlah' && <Isian nama={`Jumlah hilang (dari ${x.jumlah})`} jenis="number" min={0} maks={x.jumlah} nilai={hilang} ubah={setHilang} bantuan="Kosong = tidak ada. Yang hilang dikeluarkan dari daftar alat." />}
      {u.pola === 'unit' && <Centang nama="Alat ini hilang, tidak kembali" hidup={hilang === '1'} ubah={(v) => setHilang(v ? '1' : '')} />}
      {u.pola === 'unit' && hilang !== '1' && <Centang nama="Perlu servis dulu, belum boleh disewakan" hidup={servis} ubah={setServis} />}
    </Formulir>
  );
}

export function DialogTimesheet({ k, tutup, selesai }: Props) {
  const unit = k.unit.filter((u) => u.keluarPada);
  const { beri, tampil } = usePesan();
  const { sibuk, jalankan } = useAksi<{ jamKerja: number }>(`/api/sewa/kontrak/${k.id}`, beri);
  /** Isian untuk satu alat pada satu hari: catatan yang sudah ada, atau lanjutan meter terakhir. */
  const isian = (unitId: string, tanggal: string) => {
    const u = unit.find((x) => x.id === unitId);
    const milik = k.timesheet.filter((t) => t.kontrakUnitId === unitId);
    const ada = milik.find((t) => t.tanggal === tanggal);
    if (ada) return { unitId, tanggal, hmAwal: String(ada.hmAwal ?? ''), hmAkhir: String(ada.hmAkhir ?? ''), jamKerja: ada.hmAwal === null ? String(ada.jamKerja) : '', jamHenti: String(ada.jamHenti || ''), sebab: ada.sebab ?? 'hujan', operator: ada.operator, paraf: ada.paraf, catatan: ada.catatan };
    const keluar = k.serah.filter((s) => s.arah === 'keluar').flatMap((s) => s.unit).find((x) => x.kontrakUnitId === unitId);
    const sebelum = milik.filter((t) => t.tanggal < tanggal && t.hmAkhir !== null).at(-1)?.hmAkhir ?? keluar?.hourMeter;
    return { unitId, tanggal, hmAwal: String(sebelum ?? ''), hmAkhir: '', jamKerja: '', jamHenti: '', sebab: 'hujan', operator: u?.operator ?? '', paraf: milik.at(-1)?.paraf ?? '', catatan: '' };
  };
  const pertama = unit.find((u) => u.status === 'keluar' && u.satuan === 'jam' && !u.timesheetHariIni) ?? unit.find((u) => u.status === 'keluar') ?? unit[0];
  const [f, setF] = useState(() => isian(pertama?.id ?? '', hariWib()));
  const pakaiMeter = f.hmAkhir !== '';
  const jam = pakaiMeter ? Math.max(0, Number(f.hmAkhir) - Number(f.hmAwal)) : Number(f.jamKerja) || 0;
  const simpan = async () => {
    const h = await jalankan({ aksi: 'timesheet', kontrakUnitId: f.unitId, tanggal: f.tanggal, hmAwal: pakaiMeter ? f.hmAwal : '', hmAkhir: f.hmAkhir, jamKerja: f.jamKerja, jamHenti: f.jamHenti, sebab: f.sebab, operator: f.operator, paraf: f.paraf, catatan: f.catatan });
    if (h) selesai(`Timesheet ${formatTanggal(f.tanggal)} tersimpan, ${h.data.jamKerja.toLocaleString('id-ID')} jam kerja`);
  };
  return (
    <Formulir judul="Timesheet" sub={`${k.nomor}, ${k.pelanggan}`} tombol="Simpan" sibuk={sibuk} tutup={tutup} simpan={() => void simpan()}>
      {tampil}
      <div className="grid grid-cols-2 gap-3">
        <Pilihan nama="Alat" nilai={f.unitId} ubah={(v) => setF(isian(v, f.tanggal))} opsi={unit.map((u) => [u.id, `${u.kode} ${u.merek}`] as const)} />
        <Isian nama="Tanggal" jenis="date" wajib maks={hariWib()} nilai={f.tanggal} ubah={(v) => setF(isian(f.unitId, v))} />
        <Isian nama="Hour meter awal" jenis="number" min={0} langkah="0.1" wajib={pakaiMeter} nilai={f.hmAwal} ubah={(v) => setF({ ...f, hmAwal: v })} />
        <Isian nama="Hour meter akhir" jenis="number" min={f.hmAwal || 0} langkah="0.1" nilai={f.hmAkhir} ubah={(v) => setF({ ...f, hmAkhir: v })} />
      </div>
      {!pakaiMeter && <Isian nama="Atau isi jam kerja" jenis="number" min={0} maks={24} langkah="0.25" nilai={f.jamKerja} ubah={(v) => setF({ ...f, jamKerja: v })} bantuan="Bila alat tidak punya hour meter" />}
      <Isian nama="Paraf wakil penyewa (nama)" nilai={f.paraf} ubah={(v) => setF({ ...f, paraf: v })} />
      <IsianLain judul="Alat berhenti, operator, catatan">
        <div className="grid grid-cols-2 gap-3">
          <Isian nama="Jam berhenti" jenis="number" min={0} maks={24} langkah="0.25" nilai={f.jamHenti} ubah={(v) => setF({ ...f, jamHenti: v })} />
          <Pilihan nama="Sebabnya" nilai={f.sebab} ubah={(v) => setF({ ...f, sebab: v })} opsi={Object.entries(SEBAB_HENTI)} />
        </div>
        <Isian nama="Operator" nilai={f.operator} ubah={(v) => setF({ ...f, operator: v })} />
        <Isian nama="Catatan" nilai={f.catatan} ubah={(v) => setF({ ...f, catatan: v })} />
      </IsianLain>
      <p aria-live="polite" className="rounded-xl bg-slate-100 p-3 text-sm font-bold text-slate-900">Jam kerja {jam.toLocaleString('id-ID', { maximumFractionDigits: 2 })}</p>
    </Formulir>
  );
}

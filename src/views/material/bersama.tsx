'use client';

// Potongan bersama formulir material Mode Persewaan: katalog, baris barang, dan pembandingan harga pabrik.
import { Plus, Trash2 } from 'lucide-react';
import { daftarSatuan, keDasar, type Khusus, type SatuanMaterial, type Tingkat } from '@/shared/lib/material-hitung';
import { formatRupiah } from '@/shared/lib/utils';
import FotoNota from '@/views/biaya-operasional/FotoNota';
import { Isian, IsianRupiah, Pilihan, tombolKedua, useMuat } from '@/views/sewa/bersama';

export interface Barang {
  sku: string; namaBarang: string; satuanDasar: string | null; satuanUtama: string | null; ecer: number; modal: number | null; wajibSertifikat: boolean; stok: number;
  satuan: SatuanMaterial[]; tingkat: Tingkat[]; khusus: Khusus[];
}
export interface Katalog { ppn: boolean; lihatModal: boolean; pimpinan: boolean; /** Bisa membuka halaman Pengajuan Harga. */ bolehAjukan: boolean; barang: Barang[] }
export interface Pelanggan { id: string; nama: string; tipe: string; alamat: string | null }
export interface Pabrik { harga: number; isi: number; satuan: string; supplier: string; waktuKirimHari: number | null; berlakuSejak: string; id: string }

/** Satu baris barang di formulir. Angka disimpan sebagai teks isian. */
export interface Baris { id: number; sku: string; qty: string; satuan: string; isi: string; harga: string; sertifikat: string[]; /** Baris asal di pesanan atau PO: barang tidak bisa diganti. */ asal?: string; catatan?: string }
let nomor = 0;
export const barisBaru = (isi: Partial<Baris> = {}): Baris => ({ id: ++nomor, sku: '', qty: '', satuan: '', isi: '', harga: '', sertifikat: [], ...isi });

/** Isi satuan yang dipilih dan jumlahnya dalam satuan dasar; null bila belum bisa dihitung. */
export function hitungBaris(b: Barang | undefined, r: Baris) {
  const s = b && daftarSatuan(b).find((x) => x.nama === r.satuan);
  const isi = s ? (s.isi ?? (Number(r.isi) || null)) : null;
  return { isi, berubah: s?.isi === null, qtyDasar: isi ? keDasar(Number(r.qty), isi) : null };
}

export const kirimBaris = (r: Baris) => ({ sku: r.sku, qty: Number(r.qty), satuan: r.satuan, isi: r.isi || null, harga: r.harga || null });
export const pilihanBarang = (barang: Barang[]) => [['', 'Pilih barang'], ...barang.map((b) => [b.sku, b.namaBarang] as const)] as (readonly [string, string])[];

/** Pabrik termurah untuk satu barang, hanya bagi yang boleh melihat harga modal. */
export function HargaPabrik({ sku, isi, satuan, pilih }: { sku: string; isi: number; satuan: string; pilih?: (harga: string, supplier: string) => void }) {
  const { data } = useMuat<{ pabrik: Pabrik[] | null }>(`/api/material/barang/${encodeURIComponent(sku)}`);
  const daftar = data?.pabrik?.slice(0, 3) ?? [];
  if (!daftar.length) return null;
  return (
    <p className="text-xs text-slate-600">
      Harga pabrik per {satuan}:{' '}
      {daftar.map((p, i) => {
        const harga = Math.round((p.harga / p.isi) * isi);
        const teks = `${p.supplier} ${formatRupiah(harga)}${i === 0 && daftar.length > 1 ? ' (termurah)' : ''}`;
        return <span key={p.id}>{i > 0 && ', '}{pilih ? <button type="button" onClick={() => pilih(String(harga), p.supplier)} className="font-bold text-emerald-800 underline">{teks}</button> : teks}</span>;
      })}
    </p>
  );
}

/** Daftar barang yang bisa ditambah dan dihapus. `bawah` menampilkan keterangan per baris. */
export function IsiBaris({ baris, ubah, barang, harga, sertifikat, prosesFoto, bawah }: {
  baris: Baris[]; ubah: (f: (lama: Baris[]) => Baris[]) => void; barang: Barang[];
  /** Nama isian harga; kosong = harga tidak ditampilkan. */
  harga?: { nama: string; wajib: boolean; bantuan?: string };
  sertifikat?: boolean; prosesFoto?: (sedang: boolean) => void; bawah?: (r: Baris, b: Barang) => React.ReactNode;
}) {
  const ganti = (id: number, isi: Partial<Baris>) => ubah((lama) => lama.map((r) => (r.id === id ? { ...r, ...isi } : r)));
  const dariPesanan = baris.some((r) => r.asal);
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-xs font-bold text-slate-700">Barang</legend>
      {baris.map((r, i) => {
        const b = barang.find((x) => x.sku === r.sku);
        const h = hitungBaris(b, r);
        return (
          <div key={r.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                {r.asal ? <p className="text-sm font-bold text-slate-900">{b?.namaBarang ?? r.sku}{r.catatan && <span className="block text-xs font-normal text-slate-600">{r.catatan}</span>}</p> : (
                  <Pilihan nama={`Barang ${i + 1}`} nilai={r.sku} wajib opsi={pilihanBarang(barang)} ubah={(sku) => { const x = barang.find((y) => y.sku === sku); ganti(r.id, { sku, satuan: x ? daftarSatuan(x)[0].nama : '', isi: '', harga: '', sertifikat: [] }); }} />
                )}
              </div>
              {baris.length > 1 && <button type="button" aria-label={`Hapus barang ${i + 1}`} onClick={() => ubah((lama) => lama.filter((x) => x.id !== r.id))} className={`${tombolKedua} px-3`}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>}
            </div>
            {b && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Isian nama="Jumlah" jenis="number" min={0} langkah="any" wajib nilai={r.qty} ubah={(qty) => ganti(r.id, { qty })} />
                  <Pilihan nama="Satuan" nilai={r.satuan} ubah={(satuan) => ganti(r.id, { satuan, isi: '', harga: '' })} opsi={daftarSatuan(b).map((s) => [s.nama, s.nama] as const)} />
                  {h.berubah && <Isian nama={`Isi 1 ${r.satuan} (${b.satuanDasar || 'pcs'})`} jenis="number" min={0} langkah="any" wajib nilai={r.isi} ubah={(isi) => ganti(r.id, { isi })} />}
                  {harga && <IsianRupiah nama={`${harga.nama} per ${r.satuan}`} wajib={harga.wajib} nilai={r.harga} ubah={(v) => ganti(r.id, { harga: v })} bantuan={harga.bantuan} />}
                </div>
                {bawah?.(r, b)}
                {sertifikat && (b.wajibSertifikat || r.sertifikat.length > 0) && <FotoNota foto={r.sertifikat} onChange={(s) => ganti(r.id, { sertifikat: s })} onProses={prosesFoto ?? (() => {})} label={b.wajibSertifikat ? 'Sertifikat (wajib)' : 'Sertifikat'} />}
              </>
            )}
          </div>
        );
      })}
      {!dariPesanan && <button type="button" onClick={() => ubah((lama) => [...lama, barisBaru()])} className={`${tombolKedua} inline-flex items-center gap-2`}><Plus className="h-4 w-4" aria-hidden="true" /> Tambah barang</button>}
    </fieldset>
  );
}

/** Sakelar hidup/mati. */
export function Sakelar({ nama, hidup, ubah, bantuan, mati }: { nama: string; hidup: boolean; ubah: (v: boolean) => void; bantuan?: string; mati?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={hidup} disabled={mati} onClick={() => ubah(!hidup)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-emerald-400 outline-none">
      <span className="text-sm font-bold text-slate-900">{nama}{bantuan && <span className="block text-xs font-normal text-slate-600">{bantuan}</span>}</span>
      <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${hidup ? 'bg-emerald-700' : 'bg-slate-400'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${hidup ? 'left-[22px]' : 'left-0.5'}`} /></span>
    </button>
  );
}

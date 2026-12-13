'use client';

// Sertifikat pabrik untuk satu barang masuk (Mode Persewaan): lihat dan tambah.
import { useState } from 'react';
import Bingkai from '@/shared/components/ui/Bingkai';
import MemuatProgres from '@/shared/components/ui/MemuatProgres';
import { adalahPdf } from '@/shared/lib/biaya-aturan';
import FotoNota from '@/views/biaya-operasional/FotoNota';
import { Galat, kirim, Kosong, tombolKedua, tombolUtama, useMuat, usePesan } from '@/views/sewa/bersama';

export default function Sertifikat({ masuk, tutup }: { masuk: { id: string; namaBarang: string; noFaktur: string | null }; tutup: () => void }) {
  const url = `/api/material/sertifikat/${masuk.id}`;
  const { data, galat, muat } = useMuat<{ id: string; nama: string; data: string }[]>(url);
  const { beri, tampil } = usePesan();
  const [berkas, setBerkas] = useState<string[]>([]);
  const [sibuk, setSibuk] = useState(false);
  const simpan = async () => {
    setSibuk(true);
    const h = await kirim(url, { berkas });
    setSibuk(false);
    beri(h.ok ? 'Sertifikat tersimpan' : h.pesan || 'Gagal menyimpan', !h.ok);
    if (h.ok) { setBerkas([]); void muat(); }
  };
  return (
    <Bingkai judul="Sertifikat" sub={[masuk.namaBarang, masuk.noFaktur].filter(Boolean).join(', faktur ')} onClose={tutup}>
      <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:px-6">
        {tampil}
        {galat && !data && <Galat teks={galat} ulang={muat} />}
        {!data && !galat && <MemuatProgres teks="Memuat sertifikat..." />}
        {data?.length === 0 && <Kosong>Belum ada sertifikat.</Kosong>}
        <ul className="space-y-3">
          {data?.map((s) => (
            <li key={s.id} className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {!adalahPdf(s.data) && <img src={s.data} alt={s.nama} className="w-full rounded-xl border border-slate-200" />}
              <a href={s.data} download={`${s.nama.replace(/[^\w ]/g, '')} ${masuk.namaBarang}`} className={`${tombolKedua} inline-flex items-center`}>Unduh {s.nama}</a>
            </li>
          ))}
        </ul>
        <FotoNota foto={berkas} onChange={setBerkas} onProses={setSibuk} label="Tambah sertifikat" />
        {berkas.length > 0 && <button type="button" disabled={sibuk} onClick={() => void simpan()} className={tombolUtama}>{sibuk ? 'Menyimpan...' : 'Simpan sertifikat'}</button>}
      </div>
    </Bingkai>
  );
}

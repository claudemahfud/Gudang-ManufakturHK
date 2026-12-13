'use client';

// Pindai QR rak atau alat, lalu buka isinya.
import { useCallback, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import CameraBarcodeScanner from '@/shared/components/ui/CameraBarcodeScanner';
import HeaderHalaman from '@/shared/components/ui/HeaderHalaman';
import { kodeDariPindaian } from '@/shared/lib/rak-aturan';
import { Isian, kartu, tombolUtama, usePesan } from '@/views/sewa/bersama';

const tanpaLangganan = () => () => {};

export default function BukaPindai() {
  const router = useRouter();
  const { beri, tampil } = usePesan();
  const [kamera, setKamera] = useState(false);
  const [kode, setKode] = useState('');
  const bisa = useSyncExternalStore(tanpaLangganan, () => 'BarcodeDetector' in window && Boolean(navigator.mediaDevices), () => false);

  const buka = useCallback((teks: string) => {
    const k = kodeDariPindaian(teks);
    if (!k) return beri('QR ini bukan label rak atau alat', true);
    router.push(`/pindai/${k}`);
  }, [beri, router]);
  const tutup = useCallback(() => setKamera(false), []);

  return (
    <div className="mx-auto max-w-lg space-y-4">
      {tampil}
      <HeaderHalaman judul="Pindai QR" sub="Arahkan ke label di rak atau alat." />
      <div className={`${kartu} space-y-3 text-center`}>
        {bisa ? (
          <button type="button" onClick={() => setKamera(true)} className={`${tombolUtama} w-full`}>Buka pemindai</button>
        ) : (
          <p className="text-sm font-semibold text-slate-800">Buka kamera ponsel lalu arahkan ke QR. Halamannya terbuka sendiri.</p>
        )}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); buka(kode); }} className={`${kartu} space-y-3`}>
        <Isian nama="Atau ketik kodenya" nilai={kode} ubah={(v) => setKode(v.toUpperCase())} wajib petunjuk="Contoh: EXC-001" />
        <button type="submit" className={`${tombolUtama} w-full`}>Buka</button>
      </form>
      {kamera && <CameraBarcodeScanner isOpen onClose={tutup} onScan={buka} title="Pindai QR rak atau alat" />}
    </div>
  );
}

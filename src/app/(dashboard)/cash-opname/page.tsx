import { redirect } from 'next/navigation';

// Buka dan tutup shift kasir hanya dilakukan di halaman POS, bukan di website utama.
export default function CashOpnamePage() {
  redirect('/pos');
}

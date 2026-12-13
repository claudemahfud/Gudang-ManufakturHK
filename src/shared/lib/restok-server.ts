import { sql } from 'drizzle-orm';
import { db } from '@/shared/lib/db';
import { PO_STATUS } from '@/shared/lib/po-status';
import { HARI_RIWAYAT } from '@/shared/lib/restok';

/**
 * Per SKU: pcs yang keluar HARI_RIWAYAT hari terakhir (penjualan, bahan menu saat dipesan, bahan produksi)
 * dan jumlah PO yang belum diterima, dipisah per satuan.
 */
export async function pemakaianDanPesanan(cabang?: string) {
  const sejak = sql`now() - make_interval(days => ${HARI_RIWAYAT})`;
  const diCabang = (kolom: string) => (cabang ? sql`and ${sql.raw(kolom)} = ${cabang}` : sql``);

  const keluar = await db.execute<{ sku: string; qty: string }>(sql`
    select sku, sum(qty) as qty from (
      select k.sku, k.qty::numeric as qty from barang_keluar k
        where not k.langsung and k.tanggal >= ${sejak} ${diCabang('k.cabang')}
      union all
      select e->>'sku', (e->>'qty')::numeric from barang_keluar k, jsonb_array_elements(k.pakai_bahan->'bahan') e
        where k.tanggal >= ${sejak} ${diCabang('k.cabang')}
      union all
      select b.bahan_sku, b.qty::numeric from produksi_bahan b join produksi p on p.id = b.produksi_id
        where p.tanggal >= ${sejak} ${diCabang('p.cabang')}
    ) t group by sku`);

  const pesanan = await db.execute<{ sku: string; satuan: string; qty: string }>(sql`
    select i.sku, i.satuan, sum(greatest(i.qty_order - i.qty_terima, 0)) as qty
    from po_loading_items i join po_loading p on p.id = i.po_loading_id
    where p.status in (${PO_STATUS.PROSES}, ${PO_STATUS.SEBAGIAN}) ${diCabang('p.cabang')}
    group by i.sku, i.satuan`);

  return {
    keluar: new Map([...keluar].map((r) => [r.sku, Number(r.qty)])),
    pesanan: [...pesanan].map((r) => ({ sku: r.sku, satuan: r.satuan, qty: Number(r.qty) })),
  };
}

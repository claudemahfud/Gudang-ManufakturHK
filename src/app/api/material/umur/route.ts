import { db } from '@/shared/lib/db';
import { stokTua } from '@/shared/lib/material';
import { ROLES_MATERIAL } from '@/shared/lib/material-api';
import { ruteSewa } from '@/shared/lib/sewa-api';

// GET: barang yang melewati atau mendekati batas umur
export const GET = ruteSewa('MATERIAL_UMUR', ROLES_MATERIAL, async () => stokTua(db));

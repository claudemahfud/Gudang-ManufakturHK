import * as dasar from '@/app/api/users/route';
import { denganMember } from '@/shared/lib/tenant-admin';

// Kelola akun SATU member dari Edit member. Aturan, validasi, dan kuota memakai kode /api/users yang sama,
// dijalankan di database member (kuota dari batas akun member).
type Konteks = { params: Promise<{ id: string }> };

export const GET = (_req: Request, { params }: Konteks) => denganMember(params, () => dasar.GET());
export const POST = (req: Request, { params }: Konteks) => denganMember(params, () => dasar.POST(req));
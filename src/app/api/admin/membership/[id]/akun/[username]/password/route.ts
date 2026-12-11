import * as dasar from '@/app/api/users/[username]/password/route';
import { denganMember } from '@/shared/lib/tenant-admin';

type Konteks = { params: Promise<{ id: string; username: string }> };

export const PUT = (req: Request, { params }: Konteks) =>
  denganMember(params, async () => dasar.PUT(req, { params: params.then(({ username }) => ({ username })) }));
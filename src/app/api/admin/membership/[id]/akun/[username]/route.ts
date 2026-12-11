import * as dasar from '@/app/api/users/[username]/route';
import { denganMember } from '@/shared/lib/tenant-admin';

type Konteks = { params: Promise<{ id: string; username: string }> };

const sisa = ({ params }: Konteks) => params.then(({ username }) => ({ params: Promise.resolve({ username }) }));

export const PUT = (req: Request, k: Konteks) => denganMember(k.params, async () => dasar.PUT(req, await sisa(k)));
export const DELETE = (req: Request, k: Konteks) => denganMember(k.params, async () => dasar.DELETE(req, await sisa(k)));
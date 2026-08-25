import { ApiFailure, handle } from '@/lib/api/respond';
import { requireUser } from '@/lib/api/guard';

export const GET = handle(async () => {
  const session = await requireUser();
  if (!session) throw new ApiFailure('UNAUTHENTICATED', 'Please sign in.');
  return Response.json(session.user);
});

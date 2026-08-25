import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { handle } from '@/lib/api/respond';
import { clearSessionCookie, deleteSession } from '@/lib/auth/session';

export const POST = handle(async () => {
  const token = (await cookies()).get('session')?.value;
  await deleteSession(token);
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
});

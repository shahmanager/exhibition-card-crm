export function loginDestination(next: string | null, role: 'manager' | 'collector'): string {
  // `next` originates from middleware, but keep this boundary safe if someone opens
  // /login with a hand-written query string.
  if (next?.startsWith('/') && !next.startsWith('//')) return next;
  return role === 'manager' ? '/dashboard' : '/capture';
}

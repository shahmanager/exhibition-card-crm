'use client';

import { LogOut } from 'lucide-react';
import { useState } from 'react';

import { clearCardDeskBrowserState } from '@/lib/auth/login-browser-state';
import { cn } from '@/lib/utils';

export function SignOutButton({ compact = false, className }: { compact?: boolean; className?: string }) {
  const [busy, setBusy] = useState(false);

  async function signOut() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error('Sign out failed.');
      await clearCardDeskBrowserState({
        serviceWorker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
        cacheStorage: 'caches' in window ? window.caches : undefined,
      });
      window.location.replace('/login');
    } catch {
      window.alert('Could not sign out. Check your connection and try again.');
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void signOut()}
      disabled={busy}
      aria-label="Sign out"
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-3 text-body text-text-muted',
        'hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        'disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
    >
      <LogOut size={18} strokeWidth={1.5} />
      {!compact && <span>{busy ? 'Signing out…' : 'Sign out'}</span>}
    </button>
  );
}
